# chessfactor

Reconstructing the ChessFactor chess learning paths from the lessons that are still freely
available on YouTube ([@Chessfactor](https://www.youtube.com/@Chessfactor)).

ChessFactor organised its video lessons into four learning paths, each split into numbered units:

| Level        | Rating |
|--------------|--------|
| Beginner     | 1000+  |
| Improver     | 1200+  |
| Intermediate | 1400+  |
| Advanced     | 1600+  |

The paths themselves are no longer online, but the videos and many playlists still are.
This project rebuilds the paths from the channel's playlists and video titles.

## How it works

1. **Fetch** — `scripts/fetch.py` downloads the channel's playlists and video list (via `yt-dlp`, no API key) into `raw/`.
2. **Curate** — `curation/paths.toml` defines every unit of every level. Each unit is either
   - `confirmed`: taken as-is from an official `<Level> - N.Unit: …` playlist, or
   - `inferred`: reconstructed from the level playlist plus title and series analysis, or
   - `unplaced`: level lessons that fit no unit.
3. **Build** — `scripts/build.py` produces `site/data/paths.json` (levels, units, topic tracks, video metadata)
   and `reports/build_report.md` (a readable listing with links, plus consistency checks).

## Usage

Requires [uv](https://docs.astral.sh/uv/).

```sh
uv run scripts/fetch.py   # refresh raw/ from YouTube (optional; a snapshot is committed)
uv run scripts/build.py   # regenerate site/data/paths.json and reports/build_report.md
uv run --no-project python -m http.server 8000 -d site   # view the site at http://localhost:8000
```

## The site

`site/` is a static page (no build step, no dependencies) that can be hosted as-is, e.g. on GitHub Pages.
It must be served over HTTP: it loads `data/paths.json` with `fetch`, and YouTube embeds do not play from `file://`.

- One tab per level, with units as collapsible cards, badged *Official unit*, *Reconstructed* or *Extra*
- Embedded player with "Mark watched & next"; watched lessons are saved in the browser (`localStorage`)
- Per-unit and per-level progress, plus a *Continue* button that opens the next unwatched lesson
- Topic tracks (openings, endgames, visualization…) and search across all lessons

## Notes on the reconstruction

- The level playlists are in release order, not curriculum order, and they are incomplete
  (e.g. some "Part 2" videos are missing). The numbered unit playlists are treated as authoritative.
- Only 19 unit playlists exist (all of Beginner 1–10; Improver 5, 7, 8, 12, 13; Intermediate 7, 8;
  Advanced 6, 9). All other units are inferred: they get a `guessed_number` that fills the gaps
  between official numbers in a best-guess order (Improver Unit 11 has no candidate and is left out).

## Disclaimer

This is an independent, non-commercial project and is not affiliated with ChessFactor. All videos
belong to their creators and are only linked or embedded from YouTube.

## License

[MIT](LICENSE) — covers the code and curation data in this repository, not the video content.
