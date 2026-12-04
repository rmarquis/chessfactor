"""Fetch the Chessfactor channel's playlists and videos from YouTube into raw/.

Usage:  uv run scripts/fetch.py
Requires uv (yt-dlp is run through `uvx`). No API key is needed.
"""
import json
import subprocess
import sys
from pathlib import Path

CHANNEL = "https://www.youtube.com/@Chessfactor"
ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"


def ytdlp_json(url: str) -> dict:
    out = subprocess.run(
        ["uvx", "yt-dlp", "--flat-playlist", "-J", url],
        capture_output=True, text=True, encoding="utf-8", check=True,
    )
    return json.loads(out.stdout)


def save(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def main() -> None:
    index = ytdlp_json(f"{CHANNEL}/playlists")
    save(RAW / "channel_playlists.json", index)
    ids = [e["id"] for e in index["entries"]]
    print(f"{len(ids)} playlists")
    for i, pid in enumerate(ids, 1):
        data = ytdlp_json(f"https://www.youtube.com/playlist?list={pid}")
        save(RAW / "playlists" / f"{pid}.json", data)
        print(f"  [{i}/{len(ids)}] {len(data['entries']):3} {data['title']}", file=sys.stderr)
    videos = ytdlp_json(f"{CHANNEL}/videos")
    save(RAW / "channel_videos.json", videos)
    print(f"{len(videos['entries'])} channel videos")


if __name__ == "__main__":
    main()
