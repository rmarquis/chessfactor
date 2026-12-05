# chessfactor

Reconstructing the ChessFactor chess learning paths from the lessons that are still freely
available on YouTube ([@Chessfactor](https://www.youtube.com/@Chessfactor)).

ChessFactor organised its video lessons into five learning paths, each split into numbered units.
The official sizes below come from the archived chessfactor.com/explore/ page (unchanged 2019-2024):

| Path         | Rating     | Official units | Official video | On YouTube (our reconstruction) |
|--------------|------------|----------------|----------------|---------------------------------|
| Elementary   | up to 1000 | 2              | 4.75 h         | 4.7 h — complete                |
| Beginner     | 1000+      | 10             | 18.5 h         | 18.2 h — complete               |
| Improver     | 1200+      | 15             | 28.4 h         | 13.1 h (46%)                    |
| Intermediate | 1400+      | 15             | 34 h           | 15.4 h (45%)                    |
| Advanced     | 1600+      | 15             | 27.5 h         | 13.9 h (51%)                    |

The paths also had 200-830 interactive exercises each; those were not archived and are lost.

The paths themselves are no longer online, but the videos and many playlists still are.
This project rebuilds the paths from the channel's playlists and video titles.

## How it works

1. **Fetch** — `scripts/fetch.py` downloads the channel's playlists and video list (via `yt-dlp`, no API key) into `raw/`.
   `scripts/wayback.py` downloads the archived chessfactor.com pages into `raw/wayback/`, and
   `scripts/parse_wayback.py` extracts the official path figures and course outlines into `raw/wayback/parsed.json`.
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
- **Map**, as a metro map: each theme (Tactics, Pawn Structures, Endgames…) is a coloured line and each unit a
  station, laid out left to right in study order across the levels. A station's ring has one segment per lesson,
  filled as you watch; the next unit pulses. Hover a station to follow its line and its level's route; click it
  to open a side panel with its lessons, a Continue button, and the stations before/after it on its line and in
  study order (←/→). Line names isolate a line; drag to pan, Ctrl+wheel or the buttons to zoom; "Where am I?"
  jumps to the next unit. A Grid toggle keeps the earlier themes × levels table. Themes are set per unit in
  `curation/paths.toml`, and the build report compares them with ChessFactor's official topic mix.
- Topic tracks: openings as a tree by first move (1.e4 / 1.d4 / 1.c4 / gambits & traps, with 3D/2D versions
  side by side), plus strategy, tactics, endgames, visualization…; and search across all lessons

## Notes on the reconstruction

- The level playlists are in release order, not curriculum order, and they are incomplete
  (e.g. some "Part 2" videos are missing). The numbered unit playlists are treated as authoritative.
- The Elementary path is the "Chess Essentials | Getting Started" playlist (its length matches the
  official figure); its split into 2 units is our guess.
- The Beginner path is complete: its 10 official unit playlists add up to the official length. Other
  lessons tagged Beginner (e.g. the fundamental rook endgames) are shown as *Extra*.
- Only 19 unit playlists exist (all of Beginner 1–10; Improver 5, 7, 8, 12, 13; Intermediate 7, 8;
  Advanced 6, 9). All other units are inferred: they get a `guessed_number` that fills the gaps
  between official numbers in a best-guess order. Improver, Intermediate and Advanced had 15 units each,
  so several unit numbers have no candidate on YouTube.

## Disclaimer

This is an independent, non-commercial project and is not affiliated with ChessFactor. All videos
belong to their creators and are only linked or embedded from YouTube.

## License

[MIT](LICENSE) — covers the code and curation data in this repository, not the video content.
