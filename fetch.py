import csv
import json
import os
import re
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone

CSV_FILE = "subscriptions.csv"
STATE_FILE = "state.json"
OUT_FILE = "videos.json"
MAX_VIDEOS_PER_CHANNEL = 6
MAX_TOTAL_VIDEOS = 2500
MAX_DETAIL_FETCH = 450

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
    "Cookie": "SOCS=CAESEwgDEgk0ODE3Nzk3MjQaAmVuIAEaBgiA_LyaBg; CONSENT=YES+cb",
}

NS = {
    "atom": "http://www.w3.org/2005/Atom",
    "yt": "http://www.youtube.com/xml/schemas/2015",
    "media": "http://search.yahoo.com/mrss/",
}


def fetch_url(url, timeout=12):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="ignore")


def format_seconds(sec):
    try:
        sec = int(float(sec))
    except Exception:
        return ""
    if sec <= 0:
        return ""
    h, m, s = sec // 3600, (sec % 3600) // 60, sec % 60
    return f"{h}:{m:02d}:{s:02d}" if h > 0 else f"{m}:{s:02d}"


def parse_iso_duration(iso_str):
    m = re.match(r"PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", iso_str or "")
    if not m:
        return 0
    return int(m.group(1) or 0) * 3600 + int(m.group(2) or 0) * 60 + int(m.group(3) or 0)


def clean_summary(raw_text, max_len=900):
    if not raw_text:
        return ""
    lines = [ln.strip() for ln in str(raw_text).splitlines() if ln.strip()]
    skip_starts = (
        "http://", "https://", "follow us", "follow me", "subscribe",
        "instagram:", "twitter:", "facebook:", "telegram:", "whatsapp:",
        "for business", "business inquiry", "disclaimer:"
    )
    filtered = [ln for ln in lines if not any(ln.lower().startswith(p) for p in skip_starts) and not re.fullmatch(r"(#\S+\s*)+", ln)]
    text = re.sub(r"\n{3,}", "\n\n", "\n".join(filtered) if filtered else "\n".join(lines)).strip()
    return (text[:max_len].rsplit(" ", 1)[0] + "...") if len(text) > max_len else text


def resolve_channel_id(cid, url):
    if cid.startswith("UC") and len(cid) == 24:
        return cid
    target = url if url.startswith("http") else f"https://www.youtube.com/{cid}"
    try:
        html = fetch_url(target, timeout=10)
        for pat in (r'"channelId"\s*:\s*"(UC[a-zA-Z0-9_-]{22})"', r'"externalId"\s*:\s*"(UC[a-zA-Z0-9_-]{22})"', r'channel/(UC[a-zA-Z0-9_-]{22})'):
            m = re.search(pat, html)
            if m:
                return m.group(1)
    except Exception:
        pass
    return ""


def fetch_channel_rss(ch):
    cid = ch["resolved_id"]
    if not cid:
        return ch["id"], [], None
    items, latest_pub = [], ""
    try:
        root = ET.fromstring(fetch_url(f"https://www.youtube.com/feeds/videos.xml?channel_id={cid}", timeout=12))
        entries = root.findall("atom:entry", NS)
        if not entries:
            return ch["id"], [], "NONE"
        for idx, entry in enumerate(entries):
            pub_el = entry.find("atom:published", NS)
            published = (pub_el.text or "").strip() if pub_el is not None else ""
            if published and published > latest_pub:
                latest_pub = published
            if idx >= MAX_VIDEOS_PER_CHANNEL:
                continue
            vid_el = entry.find("yt:videoId", NS)
            if vid_el is None or not vid_el.text:
                continue
            vid_id = vid_el.text.strip()
            title_el = entry.find("atom:title", NS)
            link_el = entry.find("atom:link", NS)
            desc_el = entry.find("media:group/media:description", NS)
            raw_desc = (desc_el.text or "").strip() if desc_el is not None else ""
            if not raw_desc:
                for el in entry.iter():
                    if el.tag.endswith("description") and el.text and el.text.strip():
                        raw_desc = el.text.strip()
                        break
            link = link_el.attrib.get("href", f"https://www.youtube.com/watch?v={vid_id}") if link_el is not None else f"https://www.youtube.com/watch?v={vid_id}"
            title = (title_el.text or "").strip() if title_el is not None else vid_id
            items.append({
                "id": vid_id, "title": title, "channel": ch["title"], "channel_id": ch["id"],
                "category": ch["category"], "link": link,
                "thumb": f"https://i.ytimg.com/vi/{vid_id}/hqdefault.jpg",
                "published": published,
                "is_short": "/shorts/" in link.lower() or "#shorts" in title.lower(),
                "duration": "", "duration_seconds": 0, "summary": clean_summary(raw_desc),
            })
        return ch["id"], items, (latest_pub or "NONE")
    except Exception:
        return ch["id"], [], None


def fetch_innertube_details(vid_id):
    clients = [
        (
            "com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X)",
            {"clientName": "IOS", "clientVersion": "19.29.1", "deviceModel": "iPhone16,2", "hl": "en", "gl": "IN"},
            None,
        ),
        (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
            {"clientName": "TVHTML5_SIMPLY_EMBEDDED_PLAYER", "clientVersion": "2.0", "hl": "en", "gl": "IN"},
            {"embedUrl": "https://www.youtube.com/"},
        ),
    ]
    best_sec, best_desc = 0, ""
    for ua, client_ctx, third_party in clients:
        try:
            body = {"context": {"client": client_ctx}, "videoId": vid_id}
            if third_party:
                body["context"]["thirdParty"] = third_party
            req = urllib.request.Request(
                "https://www.youtube.com/youtubei/v1/player?prettyPrint=false",
                data=json.dumps(body).encode("utf-8"),
                headers={"Content-Type": "application/json", "User-Agent": ua},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                vd = json.loads(resp.read().decode("utf-8", errors="ignore")).get("videoDetails") or {}
            sec = int(vd.get("lengthSeconds") or 0)
            desc = vd.get("shortDescription") or ""
            if sec > 0:
                best_sec = sec
            if desc and not best_desc:
                best_desc = desc
            if best_sec > 0 and best_desc:
                break
        except Exception:
            continue
    return best_sec, best_desc


def fetch_video_details(vid):
    vid_id = vid["id"]
    sec, desc = int(vid.get("duration_seconds") or 0), vid.get("summary") or ""
    it_sec, it_desc = fetch_innertube_details(vid_id)
    if it_sec > 0:
        sec = it_sec
    if not desc and it_desc:
        desc = clean_summary(it_desc)

    if sec <= 0 or not desc:
        try:
            html = fetch_url(f"https://www.youtube.com/watch?v={vid_id}&bpctr=9999999999&has_verified=1", timeout=10)
            if sec <= 0:
                m_len = re.search(r'"lengthSeconds"\s*:\s*"(\d+)"', html)
                if m_len:
                    sec = int(m_len.group(1))
                else:
                    m_ms = re.search(r'"approxDurationMs"\s*:\s*"(\d+)"', html)
                    if m_ms:
                        sec = int(m_ms.group(1)) // 1000
                    else:
                        m_iso = re.search(r'itemprop="duration"\s+content="(PT[^"]+)"', html)
                        if m_iso:
                            sec = parse_iso_duration(m_iso.group(1))
            if '"isShortsEligible":true' in html or f"/shorts/{vid_id}" in html:
                vid["is_short"] = True
            if not desc:
                m_desc = re.search(r'"shortDescription"\s*:\s*"((?:\\.|[^"\\])*)"', html)
                if m_desc:
                    desc = clean_summary(json.loads('"' + m_desc.group(1) + '"'))
        except Exception:
            pass

    if sec > 0:
        vid["duration_seconds"] = sec
        vid["duration"] = format_seconds(sec)
        if sec <= 60:
            vid["is_short"] = True
    if desc:
        vid["summary"] = desc
    return vid


def main():
    state = {}
    if os.path.exists(STATE_FILE):
        try:
            with open(STATE_FILE, "r", encoding="utf-8") as f:
                state = json.load(f)
        except Exception:
            state = {}

    deleted_chs = state.get("deleted", {}) or {}
    custom_cats = state.get("cats", {}) or {}
    custom_names = state.get("names", {}) or {}
    deleted_cats = state.get("deletedCats", {}) or {}

    prev_cache, prev_last_upload = {}, {}
    if os.path.exists(OUT_FILE):
        try:
            with open(OUT_FILE, "r", encoding="utf-8") as f:
                old_data = json.load(f)
                prev_last_upload = old_data.get("channel_last_upload", {}) or {}
                for v in old_data.get("videos", []):
                    if v.get("id"):
                        prev_cache[v["id"]] = v
        except Exception:
            pass

    channels, seen_ids = [], set()
    if os.path.exists(CSV_FILE):
        with open(CSV_FILE, "r", encoding="utf-8-sig", newline="") as f:
            for row in csv.reader(f):
                if not row:
                    continue
                cid = row[0].strip()
                if not cid or cid.lower() == "channel id":
                    continue
                url = row[1].strip() if len(row) > 1 else f"https://www.youtube.com/channel/{cid}"
                title = row[2].strip() if len(row) > 2 else cid
                csv_cat = row[3].strip() if len(row) > 3 else ""
                if cid in deleted_chs or title.lower() in deleted_chs or cid in seen_ids:
                    continue
                seen_ids.add(cid)
                final_cat = custom_cats.get(cid) or csv_cat or "Uncategorized"
                if final_cat in deleted_cats:
                    final_cat = "Uncategorized"
                channels.append({
                    "id": cid, "url": url, "title": custom_names.get(cid) or title, "category": final_cat,
                    "resolved_id": cid if (cid.startswith("UC") and len(cid) == 24) else "",
                })

    for ch in state.get("added", []) or []:
        cid, title = (ch.get("id") or "").strip(), (ch.get("title") or "").strip()
        if not cid or cid in seen_ids or cid in deleted_chs or (title and title.lower() in deleted_chs):
            continue
        seen_ids.add(cid)
        final_cat = custom_cats.get(cid) or (ch.get("csvCat") or "").strip() or "Uncategorized"
        if final_cat in deleted_cats:
            final_cat = "Uncategorized"
        channels.append({
            "id": cid, "url": (ch.get("url") or f"https://www.youtube.com/{cid}").strip(),
            "title": custom_names.get(cid) or title or cid, "category": final_cat,
            "resolved_id": cid if (cid.startswith("UC") and len(cid) == 24) else "",
        })

    unresolved = [c for c in channels if not c["resolved_id"]]
    if unresolved:
        with ThreadPoolExecutor(max_workers=12) as ex:
            futs = {ex.submit(resolve_channel_id, c["id"], c["url"]): c for c in unresolved}
            for fut in as_completed(futs):
                futs[fut]["resolved_id"] = fut.result()

    all_videos, channel_last_upload = [], {}
    for c in channels:
        if c["id"] in prev_last_upload:
            channel_last_upload[c["id"]] = prev_last_upload[c["id"]]

    with ThreadPoolExecutor(max_workers=20) as ex:
        futs = [ex.submit(fetch_channel_rss, ch) for ch in channels if ch["resolved_id"]]
        for fut in as_completed(futs):
            ch_id, vids, last_pub = fut.result()
            all_videos.extend(vids)
            if last_pub is not None:
                channel_last_upload[ch_id] = last_pub

    dedup = {}
    for v in all_videos:
        old = prev_cache.get(v["id"])
        if old:
            if old.get("duration"):
                v["duration"] = old["duration"]
            if old.get("duration_seconds"):
                v["duration_seconds"] = old["duration_seconds"]
            if old.get("is_short"):
                v["is_short"] = True
            if not v.get("summary") and old.get("summary"):
                v["summary"] = old["summary"]
        dedup[v["id"]] = v

    sorted_videos = sorted(dedup.values(), key=lambda x: x.get("published", ""), reverse=True)[:MAX_TOTAL_VIDEOS]
    need_details = [v for v in sorted_videos if not v.get("duration") or not v.get("summary")][:MAX_DETAIL_FETCH]
    if need_details:
        with ThreadPoolExecutor(max_workers=6) as ex:
            list(ex.map(fetch_video_details, need_details))

    with open(OUT_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "updated_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
            "channel_count": len(channels),
            "video_count": len(sorted_videos),
            "channel_last_upload": channel_last_upload,
            "videos": sorted_videos,
        }, f, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    main()
