import csv
import json
import os
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

CATEGORY_RULES = {
    "Movie Explain": [
        "movie explain", "explained in hindi", "ending explained", "film explain",
        "movie recap", "story explained", "bollywood", "hollywood", "south movie",
        "web series", "trailer", "cinema", "box office", "horror story", "film"
    ],
    "Islam": [
        "islam", "islamic", "quran", "quraan", "surah", "hadith", "hadees",
        "bayan", "mufti", "maulana", "tariq jameel", "zakir naik", "namaz",
        "salah", "ramadan", "ramzan", "sunnah", "seerah", "allah", "prophet",
        "deen", "deeni", "ilmi", "tafsir", "tafseer", "tajweed", "dua", "zikr",
        "masjid", "umrah", "hajj", "nasheed"
    ],
    "Tech": [
        "tech", "technology", "unboxing", "smartphone", "iphone", "android",
        "laptop", "software", "coding", "programming", "python", "javascript",
        "github", "developer", "artificial intelligence", "chatgpt", "gemini",
        "gadget", "pc build", "cyber", "linux", "windows", "excel", "ai", "app"
    ],
    "Study": [
        "learn", "study", "course", "tutorial", "lecture", "classes", "academy",
        "upsc", "ssc", "neet", "jee", "exam", "english speaking", "marathi",
        "grammar", "math", "maths", "science", "history", "geography", "ias",
        "current affairs", "gk", "tedx", "ted-ed", "podcast", "book summary",
        "self improvement", "productivity", "motivation", "education"
    ],
    "Health": [
        "health", "healthy", "doctor", "medical", "medicine", "fitness",
        "workout", "gym", "yoga", "diet", "weight loss", "nutrition",
        "ayurveda", "home remedies", "gharelu nuskhe", "hospital", "diabetes",
        "skin care", "hair fall", "mental health"
    ],
    "Finance": [
        "finance", "stock market", "share market", "trading", "nifty",
        "mutual fund", "sip", "investment", "investing", "money", "business",
        "startup", "entrepreneur", "tax", "income tax", "gst", "crypto",
        "bitcoin", "personal finance", "wealth"
    ],
    "News": [
        "news", "breaking news", "live news", "aaj tak", "ndtv", "bbc",
        "al jazeera", "republic", "abp", "zeenews", "dhruv rathee",
        "nitish rajput", "geopolitics", "politics", "election", "headlines"
    ],
    "Travel": [
        "travel", "traveller", "traveler", "vlog", "vlogs", "tour", "tourism",
        "trip", "explore", "expedition", "adventure", "backpacking", "motovlog"
    ],
    "Cooking": [
        "recipe", "recipes", "cooking", "kitchen", "food", "biryani",
        "street food", "chef", "baking", "masala"
    ],
    "Sports": [
        "cricket", "ipl", "football", "fifa", "highlights", "sports",
        "virat kohli", "rohit sharma", "bcci", "t20"
    ],
    "Gaming": [
        "gaming", "gamer", "gameplay", "pubg", "bgmi", "free fire",
        "minecraft", "gta", "valorant", "esports"
    ]
}

COMPILED_RULES = {
    cat: [re.compile(r"\b" + re.escape(kw) + r"\b", re.IGNORECASE) for kw in kws]
    for cat, kws in CATEGORY_RULES.items()
}


def detect_category(channel_title, video_texts):
    scores = {}
    vid_blob = " ".join(video_texts)
    for cat, patterns in COMPILED_RULES.items():
        score = 0
        for pat in patterns:
            if pat.search(channel_title):
                score += 3
            if vid_blob and pat.search(vid_blob):
                score += 2
        if score >= 2:
            scores[cat] = score
    if not scores:
        return "Uncategorized"
    return max(scores, key=scores.get)


def resolve_channel_id(cid, url):
    if cid.startswith("UC"):
        return cid
    try:
        target = url if url.startswith("http") else f"https://www.youtube.com/{cid}"
        req = urllib.request.Request(target, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=15) as resp:
            html = resp.read().decode("utf-8", errors="ignore")
        m = re.search(r'"externalId":"(UC[a-zA-Z0-9_-]{22})"', html) or re.search(r'channel_id=(UC[a-zA-Z0-9_-]{22})', html)
        if m:
            return m.group(1)
    except Exception:
        pass
    return ""


def fetch_channel(row):
    raw_id = row["id"]
    channel_id = resolve_channel_id(raw_id, row["url"])
    if not channel_id:
        return row, []

    existing_cat = row["category"]
    fallback_title = row["title"]
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    videos = []
    ch_title = fallback_title
    sample_texts = []

    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                xml_data = resp.read()
            root = ET.fromstring(xml_data)

            for child in root:
                if child.tag.endswith("title") and child.text:
                    ch_title = child.text.strip()
                    break

            entries = [el for el in root if el.tag.endswith("entry")]
            for entry in entries[:3]:
                vid_id, title, link, published, desc = "", "", "", "", ""
                for child in entry.iter():
                    tag = child.tag
                    if tag.endswith("videoId") and child.text and not vid_id:
                        vid_id = child.text.strip()
                    elif tag.endswith("title") and child.text and not title:
                        title = child.text.strip()
                    elif tag.endswith("link") and not link:
                        link = child.attrib.get("href", "")
                    elif tag.endswith("published") and child.text and not published:
                        published = child.text.strip()
                    elif tag.endswith("description") and child.text and not desc:
                        desc = child.text.strip()[:250]
                if vid_id and title:
                    sample_texts.append(f"{title} {desc}")
                    videos.append({
                        "id": vid_id,
                        "channel_id": raw_id if not raw_id.startswith("UC") else channel_id,
                        "title": title,
                        "link": link or f"https://www.youtube.com/watch?v={vid_id}",
                        "published": published,
                        "channel": ch_title,
                        "category": existing_cat,
                        "thumb": f"https://i.ytimg.com/vi/{vid_id}/mqdefault.jpg",
                        "is_short": "/shorts/" in link
                    })
            break
        except Exception:
            time.sleep(1)

    final_cat = existing_cat
    if not final_cat or final_cat == "Uncategorized":
        final_cat = detect_category(ch_title, sample_texts)

    row["title"] = ch_title
    row["category"] = final_cat
    for v in videos:
        v["category"] = final_cat

    return row, videos


def main():
    saved_cats = {}
    if os.path.exists("state.json"):
        try:
            with open("state.json", "r", encoding="utf-8") as sf:
                saved_cats = json.load(sf).get("cats", {})
        except Exception:
            pass

    channels = []
    with open("subscriptions.csv", "r", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        for row in reader:
            if not row:
                continue
            cid = row[0].strip()
            if not cid or cid.lower() == "channel id":
                continue
            url = row[1].strip() if len(row) > 1 else f"http://www.youtube.com/channel/{cid}"
            title = row[2].strip() if len(row) > 2 else cid
            cat = row[3].strip() if len(row) > 3 and row[3].strip() else "Uncategorized"
            if cid in saved_cats and saved_cats[cid]:
                cat = saved_cats[cid]
            channels.append({"id": cid, "url": url, "title": title, "category": cat})

    updated_channels = []
    all_videos = []
    with ThreadPoolExecutor(max_workers=5) as executor:
        for ch_row, res in executor.map(fetch_channel, channels):
            updated_channels.append(ch_row)
            all_videos.extend(res)

    with open("subscriptions.csv", "w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(["Channel Id", "Channel Url", "Channel Title", "Category"])
        for ch in updated_channels:
            cat_val = "" if ch["category"] == "Uncategorized" else ch["category"]
            writer.writerow([ch["id"], ch["url"], ch["title"], cat_val])

    all_videos.sort(key=lambda x: x["published"], reverse=True)
    output = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total_channels": len(updated_channels),
        "videos": all_videos
    }
    with open("videos.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
