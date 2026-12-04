"""Download archived chessfactor.com pages from the Wayback Machine into raw/wayback/.

Fetches every 200-status snapshot of /explore/ (all query variants) and the latest snapshot of each
/courses/<id>/description/ page. Files are saved untouched ("id_" mode = original HTML, no Wayback toolbar).

Usage:  uv run scripts/wayback.py
"""
import gzip
import json
import re
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "raw" / "wayback"
CDX = "https://web.archive.org/cdx/search/cdx"
UA = {"User-Agent": "chess-paths-research/1.0"}


def get(url: str, tries: int = 4) -> bytes:
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                data = r.read()
            return gzip.decompress(data) if data[:2] == bytes((0x1F, 0x8B)) else data  # some captures are stored gzipped
        except Exception as e:  # archive.org is slow and flaky; back off and retry
            if i == tries - 1:
                raise
            print(f"    retry {i + 1} after {e}")
            time.sleep(5 * (i + 1))


def cdx(prefix: str) -> list[list[str]]:
    q = urllib.parse.urlencode({"url": prefix, "matchType": "prefix", "output": "json",
                                "fl": "timestamp,original,statuscode", "filter": "statuscode:200"})
    rows = json.loads(get(f"{CDX}?{q}") or b"[]")
    return rows[1:] if rows else []


def fetch(ts: str, original: str, dest: Path) -> None:
    if dest.exists():
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(get(f"https://web.archive.org/web/{ts}id_/{original}"))
    print(f"  saved {dest.relative_to(ROOT)}")
    time.sleep(1.5)


def main() -> None:
    index = {"explore": [], "courses": {}}
    for ts, orig, _ in cdx("www.chessfactor.com/explore/"):
        query = urllib.parse.urlparse(orig).query
        name = f"explore_{ts}" + (f"_{re.sub(r'[^a-z0-9]+', '-', query.lower())}" if query else "") + ".html"
        fetch(ts, orig, OUT / "explore" / name)
        index["explore"].append({"timestamp": ts, "url": orig, "file": f"explore/{name}"})

    latest = {}
    for ts, orig, _ in cdx("www.chessfactor.com/courses/"):
        m = re.search(r"/courses/(\d+)/description/?$", orig)
        if m and ts > latest.get(m.group(1), ("",))[0]:
            latest[m.group(1)] = (ts, orig)
    for cid, (ts, orig) in sorted(latest.items(), key=lambda kv: int(kv[0])):
        fetch(ts, orig, OUT / "courses" / f"course_{cid}.html")
        index["courses"][cid] = {"timestamp": ts, "url": orig, "file": f"courses/course_{cid}.html"}

    (OUT / "index.json").write_text(json.dumps(index, indent=1), encoding="utf-8")
    print(f"{len(index['explore'])} explore snapshots, {len(index['courses'])} course pages")


if __name__ == "__main__":
    main()
