# chessfactor

Reconstructing the ChessFactor chess learning paths from the lessons that are still freely
available on YouTube ([@Chessfactor](https://www.youtube.com/@Chessfactor)).

ChessFactor organised its video lessons into five learning paths, each split into numbered units.
The official sizes below come from the archived chessfactor.com/explore/ page (unchanged 2019-2024):

| Path         | Rating     | Official units | Official video | On YouTube (our reconstruction) |
|--------------|------------|----------------|----------------|---------------------------------|
| Elementary   | up to 1000 | 2              | 4.75 h         | 4.7 h — complete                |
| Beginner     | 1000+      | 10             | 18.5 h         | 18.2 h — complete               |
| Improver     | 1200+      | 15             | 28.4 h         | 15.3 h (54%)                    |
| Intermediate | 1400+      | 15             | 34 h           | 18.3 h (54%)                    |
| Advanced     | 1600+      | 15             | 27.5 h         | 15.5 h (56%)                    |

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
3. **Lay out the city map** — `scripts/metro_layout.py` places every station on an octilinear grid inside its
   level's district, by simulated annealing (short lines, few bends and crossings, no sharp turns, no line through
   another line's station), and writes `curation/metro_layout.json`, which the build merges in. It reads the built
   `paths.json`, so after changing units: build, lay out, build again (the build reports a stale layout).
   To fix a station by hand, edit its position and add its key to `pinned`: re-runs lay
   out the rest around it.
4. **Build** — `scripts/build.py` produces `site/data/paths.json` (levels, units, topic tracks, video metadata)
   and `reports/build_report.md` (a readable listing with links, plus consistency checks).

## Usage

Requires [uv](https://docs.astral.sh/uv/).

```sh
uv run scripts/fetch.py   # refresh raw/ from YouTube (optional; a snapshot is committed)
uv run scripts/metro_layout.py   # re-lay out the city map (only when units change; takes a few minutes)
uv run scripts/build.py   # regenerate site/data/paths.json and reports/build_report.md
uv run --no-project python -m http.server 8000 -d site   # view the site at http://localhost:8000
```

## The site

`site/` is a static page (no build step, no runtime dependencies) that can be hosted as-is, e.g. on GitHub Pages.
It must be served over HTTP: it loads `data/paths.json` with `fetch`, its scripts are ES modules, and YouTube
embeds do not play from `file://`.

The code is plain JavaScript in ES modules (`site/js/`, entry point `main.js`), type-checked by TypeScript in
strict mode through JSDoc annotations: `site/js/types.d.ts` describes `paths.json` (the contract with
`scripts/build.py`) and the map's shapes. Checking needs [Node.js](https://nodejs.org/), not the site:

```sh
npm install      # once: installs TypeScript
npm run check    # type-check site/js (also runs in CI on every push and pull request)
```

When `scripts/build.py` changes the shape of `paths.json`, update `site/js/types.d.ts` to match.

- A home page (the default, also reached from the logo): a short pitch, *Continue* (or *Start learning*),
  the map, the topic tracks, and a level chooser.
- One tab per level, with units as collapsible cards numbered 1…n in each level, plus *Extra* units for any
  lessons that fit no unit (currently none). Whether a unit is official or reconstructed is not shown in the courses
  or maps, only on the **About** page.
- Embedded player with "Mark watched & next"; watched lessons are saved in the browser (`localStorage`)
- Per-unit and per-level progress, plus a *Continue* button that opens the next unwatched lesson
- **Map**, three views of the same graph, where each theme (Tactics, Pawn Structures, Endgames…) is a coloured line
  and each unit a station:
  - *City*: a city metro map. Each level is a district (fare zones 1–5) and units that clearly cover two themes
    are interchanges where both lines stop (`also` in `curation/paths.toml`). The layout is generated by
    `scripts/metro_layout.py` (see below).
  - *Line*: the stations laid out left to right in study order across the levels.
  - *Grid*: the themes × levels table.

  A station's ring has one segment per lesson, filled as you watch; the next unit pulses. Click a station for a side
  panel with its lessons, a Continue button, and the stations before/after it on each of its lines and in study
  order (←/→). Line names isolate a line; drag to pan, Ctrl+wheel or the buttons to zoom; "Where am I?" jumps to
  the next unit.
- **About**: how the courses were rebuilt, the original path sizes vs what is on YouTube, and every unit with its
  source (official unit playlist, reconstructed or extra), its original or guessed number, and curation notes
- Topic tracks: openings (with their first move: 1.e4, 1.d4, 1.c4), strategy, tactics, endgames, visualization…;
  and search across all lessons

## Notes on the reconstruction

- The level playlists are in release order, not curriculum order, and they are incomplete
  (e.g. some "Part 2" videos are missing). The numbered unit playlists are treated as authoritative.
- The Elementary path is the "Chess Essentials | Getting Started" playlist (its length matches the
  official figure); its split into 2 units is our guess.
- The Beginner path is complete: its 10 official unit playlists add up to the official length. The other
  lessons in the Beginner level playlist are placed in Improver: Key Squares Part 1 with Parts 2-3, the
  fundamental rook endgames (GM Alex Ipatov) as their own unit, and IM Kostya Kavutskiy's mating patterns
  with his active defense lesson.
- Level playlists are a weak signal (the Beginner one holds lessons outside its complete units), so a
  series is kept together across them. From Improver up every official unit has a single coach, so
  inferred units there keep one coach where possible.
- Only 19 unit playlists exist (all of Beginner 1–10; Improver 5, 7, 8, 12, 13; Intermediate 7, 8;
  Advanced 6, 9). All other units are inferred: they get a `guessed_number` that fills the gaps
  between official numbers in a best-guess order. Improver, Intermediate and Advanced had 15 units each,
  so several unit numbers have no candidate on YouTube.
- The order of inferred units is a guess. Public release order does not reliably follow unit numbers
  (Beginner, all official, was released as units 2, 1, 4, 3, 6, 9, 8, 10, 5, 7; Improver's official
  units came out as 8, 13, 12, 7, 5), so it is only a weak hint.
- ChessFactor first uploaded some unit videos **unlisted** (December 2020, before the public release),
  with bare titles such as "Maneuvering - Part I". Some sit in official unit playlists (all of Beginner
  unit 2); 13 others appear only in two playlists of GM Sam Shankland. Those became three units
  (Advanced "Maneuvering and Space", Intermediate "Blockade and Minority Attack" and "The Weakest Piece
  and Opposite-Colored Bishops"), each placed right after the unit that precedes it in his playlist.
- The missing hours are video, not exercises: Beginner's official 18.5 h match its 10 official unit
  playlists (18.2 h) although it also had 600 exercises. The rest of the missing video was never
  published on YouTube, or is unlisted and unreachable without the original site.

## Disclaimer

This is an independent, non-commercial project and is not affiliated with ChessFactor. All videos
belong to their creators and are only linked or embedded from YouTube.

## License

[MIT](LICENSE) — covers the code and curation data in this repository, not the video content.
