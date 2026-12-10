import csv
import json
import re
import time
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone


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
        return []
    category = row["category"]
    fallback_title = row["title"]
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    videos = []

    for attempt in range(2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=15) as resp:
                xml_data = resp.read()
            root = ET.fromstring(xml_data)

            ch_title = fallback_title
            for child in root:
                if child.tag.endswith("title") and child.text:
                    ch_title = child.text.strip()
                    break

            entries = [el for el in root if el.tag.endswith("entry")]
            for entry in entries[:3]:
                vid_id, title, link, published = "", "", "", ""
                for child in entry:
                    tag = child.tag
                    if tag.endswith("videoId") and child.text:
                        vid_id = child.text.strip()
                    elif tag.endswith("title") and child.text:
                        title = child.text.strip()
                    elif tag.endswith("link"):
                        link = child.attrib.get("href", "")
                    elif tag.endswith("published") and child.text:
                        published = child.text.strip()
                if vid_id and title:
                    videos.append({
                        "id": vid_id,
                        "channel_id": raw_id if not raw_id.startswith("UC") else channel_id,
                        "title": title,
                        "link": link or f"https://www.youtube.com/watch?v={vid_id}",
                        "published": published,
                        "channel": ch_title,
                        "category": category,
                        "thumb": f"https://i.ytimg.com/vi/{vid_id}/mqdefault.jpg",
                        "is_short": "/shorts/" in link
                    })
            break
        except Exception:
            time.sleep(1)

    return videos


def main():
    channels = []
    with open("subscriptions.csv", "r", encoding="utf-8-sig") as f:
        reader = csv.reader(f)
        for row in reader:
            if not row:
                continue
            cid = row[0].strip()
            if not cid or cid.lower() == "channel id":
                continue
            url = row[1].strip() if len(row) > 1 else ""
            title = row[2].strip() if len(row) > 2 else cid
            cat = row[3].strip() if len(row) > 3 and row[3].strip() else "Uncategorized"
            channels.append({"id": cid, "url": url, "title": title, "category": cat})

    all_videos = []
    with ThreadPoolExecutor(max_workers=5) as executor:
        for res in executor.map(fetch_channel, channels):
            all_videos.extend(res)

    all_videos.sort(key=lambda x: x["published"], reverse=True)
    output = {
        "updated_at": datetime.now(timezone.utc).isoformat(),
        "total_channels": len(channels),
        "videos": all_videos
    }
    with open("videos.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False)


if __name__ == "__main__":
    main()
