"""Build site/data/paths.json and reports/build_report.md from raw/ + curation/paths.toml.

Usage:  uv run scripts/build.py
"""
import json
import re
import tomllib
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "raw"

TITLED = re.compile(r"\b(GM|IM|FM|WGM|WIM)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)")
LEVEL_PL = re.compile(r"^(Beginner|Improver|Intermediate|Advanced) Level \|")
UNIT_PL = re.compile(r"^(Beginner|Improver|Intermediate|Advanced) - \d+\.Unit")

TOPIC_CATEGORIES = [
    ("Openings", r"Opening|Gambit|Defense - |Caro-Kann|Ruy|Italian|Sicilian|French|London|Catalan|English|Queen's Gambit|King's Gambit|Tricks and Traps"),
    ("Endgames", r"Endgame"),
    ("Tactics & Checkmates", r"Tactic|Checkmate|Mating"),
    ("Visualization & Calculation", r"Visuali|Calculat|Vision"),
    ("Strategy & Thinking", r"Strateg|Positional|Prophyla|Decision|Exchanges|Understanding|Essentials|Mastergames|analyze"),
]


def load_raw():
    playlists = {}
    for f in (RAW / "playlists").glob("*.json"):
        d = json.loads(f.read_text(encoding="utf-8"))
        playlists[d["id"]] = {"id": d["id"], "title": d["title"], "videos": [e["id"] for e in d["entries"]]}
    videos = {}
    def add(e):
        v = videos.setdefault(e["id"], {"id": e["id"], "title": e["title"], "duration": e.get("duration"), "views": e.get("view_count")})
        if v["duration"] is None:
            v["duration"] = e.get("duration")
    for e in json.loads((RAW / "channel_videos.json").read_text(encoding="utf-8"))["entries"]:
        add(e)
    for f in (RAW / "playlists").glob("*.json"):
        for e in json.loads(f.read_text(encoding="utf-8"))["entries"]:
            add(e)
    for v in videos.values():
        m = TITLED.search(v["title"])
        v["coach"] = f"{m.group(1)} {m.group(2)}" if m else None
    return playlists, videos


def main():
    playlists, videos = load_raw()
    cur = tomllib.loads((ROOT / "curation" / "paths.toml").read_text(encoding="utf-8"))
    problems, used = [], Counter()
    levels_out = []

    # Misspelt coach names in YouTube titles, so one coach isn't counted twice.
    for wrong, right in cur.get("coach_spellings", {}).items():
        hits = [v for v in videos.values() if v["coach"] == wrong]
        if not hits:
            problems.append(f"coach spellings: no lesson credits {wrong!r}")
        for v in hits:
            v["coach"] = right

    # Coach playlists: their lessons whose title names no coach are by that playlist's coach.
    for pid, coach in cur.get("coach_playlists", {}).items():
        if pid not in playlists:
            problems.append(f"coach playlists: unknown playlist {pid}")
            continue
        for vid in playlists[pid]["videos"]:
            if vid in videos and not videos[vid]["coach"]:
                videos[vid]["coach"] = coach
    for vid, coach in cur.get("coach_videos", {}).items():
        if vid not in videos:
            problems.append(f"coach videos: unknown video {vid}")
        elif videos[vid]["coach"]:
            problems.append(f"coach videos: {vid} already has a coach ({videos[vid]['coach']})")
        else:
            videos[vid]["coach"] = coach

    for lvl in cur["level"]:
        units_out = []
        for u in lvl["unit"]:
            ids = playlists[u["playlist"]]["videos"] if "playlist" in u else u["videos"]
            for vid in ids:
                if vid not in videos:
                    problems.append(f"{lvl['name']} / {u['title']}: unknown video id {vid}")
                used[vid] += 1
                if u.get("coach") and vid in videos and not videos[vid]["coach"]:
                    videos[vid]["coach"] = u["coach"]     # coach of a unit whose titles don't name one
            units_out.append({
                "number": u.get("number"), "guessed_number": u.get("guessed_number"),
                "title": u["title"], "status": u["status"], "theme": u.get("theme"), "also": u.get("also", []),
                "source_playlist": u.get("playlist"), "note": u.get("note"),
                "videos": [vid for vid in ids if vid in videos],
            })
        theme_keys = {t["key"] for t in cur.get("theme", [])}
        for u in lvl["unit"]:
            if u["status"] not in ("confirmed", "inferred"):
                problems.append(f"{lvl['name']} / {u['title']}: status must be confirmed or inferred, not {u['status']!r}")
            if u.get("theme") not in theme_keys:
                problems.append(f"{lvl['name']} / {u['title']}: missing or unknown theme {u.get('theme')!r}")
            for a in u.get("also", []):
                if a not in theme_keys or a == u.get("theme"):
                    problems.append(f"{lvl['name']} / {u['title']}: bad secondary theme {a!r}")
        nums = [u.get("number") or u.get("guessed_number") for u in lvl["unit"]]
        if None in nums:
            problems.append(f"{lvl['name']}: a unit has no number or guessed_number")
        elif nums != sorted(set(nums)):
            problems.append(f"{lvl['name']}: unit numbers are duplicated or out of order: {nums}")
        path_ids = [v for u in units_out for v in u["videos"]]
        levels_out.append({"key": lvl["key"], "name": lvl["name"], "rating": lvl["rating"],
                           "source_playlist": lvl["playlist"], "official": lvl.get("official"),
                           "path_hours": round(sum(videos[v]["duration"] or 0 for v in path_ids) / 3600, 2),
                           "units": units_out})

    # Every video of a level playlist should be placed: in that level, or (when the curation moved it, e.g. to
    # keep a series together) in another one, which the report counts.
    coverage = []
    placed_anywhere = {v for lo in levels_out for u in lo["units"] for v in u["videos"]}
    for lvl, lo in zip(cur["level"], levels_out):
        placed = {v for u in lo["units"] for v in u["videos"]}
        lp = playlists[lvl["playlist"]]["videos"]
        moved = [v for v in lp if v not in placed and v in placed_anywhere]
        missing = [v for v in lp if v not in placed_anywhere]
        extra = len(placed - set(lp))
        coverage.append((lvl["name"], len(lp), len(lp) - len(missing) - len(moved), extra, len(moved)))
        for v in missing:
            problems.append(f"{lvl['name']} level playlist video not placed: {v} {videos[v]['title']}")

    for vid, n in used.items():
        if n > 1:
            problems.append(f"video used in {n} units: {vid} {videos[vid]['title']}")

    # Topic tracks: every other playlist, as-is (playlists that are a level's source are not repeated).
    level_sources = {lvl["playlist"] for lvl in cur["level"]}
    topics = []
    for p in sorted(playlists.values(), key=lambda p: p["title"]):
        if LEVEL_PL.match(p["title"]) or UNIT_PL.match(p["title"]) or p["id"] in level_sources:
            continue
        cat = next((c for c, rx in TOPIC_CATEGORIES if re.search(rx, p["title"], re.I)), "Other")
        if p["title"] == "Livestreams":
            cat = "Livestreams"
        topics.append({"id": p["id"], "title": p["title"], "category": cat, "videos": p["videos"]})

    # First move of each opening playlist, shown after its title: every opening playlist must be listed.
    moves = cur.get("opening_moves", {})
    for pid in moves:
        if pid not in playlists:
            problems.append(f"opening moves: unknown playlist {pid}")
    for t in topics:
        if t["category"] == "Openings":
            if t["id"] not in moves:
                problems.append(f"opening moves: playlist not listed: {t['title']}")
            elif moves[t["id"]]:
                t["first_move"] = moves[t["id"]]

    # City map layout (scripts/metro_layout.py): one position per themed unit
    metro = None
    layout_file = ROOT / "curation" / "metro_layout.json"
    if layout_file.exists():
        metro = json.loads(layout_file.read_text(encoding="utf-8"))
        metro.pop("_comment", None)
        want = {f"{lo['key']}:{i}" for lo in levels_out for i, u in enumerate(lo["units"]) if u["theme"]}
        if set(metro["stations"]) != want:
            problems.append("metro layout is stale (units changed): run scripts/metro_layout.py")

    referenced = {v for lo in levels_out for u in lo["units"] for v in u["videos"]} | {v for t in topics for v in t["videos"]}
    out = {
        "source": "https://www.youtube.com/@Chessfactor",
        "themes": [{"key": t["key"], "name": t["name"]} for t in cur.get("theme", [])],
        "levels": levels_out,
        "topics": topics,
        "metro": metro,
        "videos": {vid: videos[vid] for vid in sorted(referenced)},
        "unlisted_in_playlists": sorted(set(videos) - referenced),
    }
    (ROOT / "site" / "data").mkdir(parents=True, exist_ok=True)
    (ROOT / "site" / "data" / "paths.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    # Report
    L = ["# Build report", ""]
    L += ["| Level | Units (confirmed / inferred) | Official units | Path hours (official) | Videos in path | Level playlist covered | Level playlist placed in another level | Added beyond level playlist |",
          "|---|---|---|---|---|---|---|---|"]
    for lo, (name, n, cov, extra, moved) in zip(levels_out, coverage):
        st = Counter(u["status"] for u in lo["units"])
        nv = sum(len(u["videos"]) for u in lo["units"])
        off = lo["official"] or {}
        share = f" = {100 * lo['path_hours'] / off['hours']:.0f}%" if off.get("hours") else ""
        L.append(f"| {name} | {st['confirmed']} / {st['inferred']} | {off.get('units', '?')} "
                 f"| {lo['path_hours']:.1f} h ({off.get('hours', '?')} h{share}) | {nv} | {cov}/{n} | {moved} | {extra} |")
    L += ["", "Official figures: chessfactor.com/explore/ via the Wayback Machine (2019-2024)."]

    # Themes: units per theme and level, and our hours per official category vs the published composition.
    themes = cur.get("theme", [])
    hours = lambda ids: sum(videos[v]["duration"] or 0 for v in ids) / 3600
    L += ["", "## Themes", "", "| Theme | " + " | ".join(lo["name"] for lo in levels_out) + " |",
          "|---|" + "---|" * len(levels_out)]
    for t in themes:
        cells = []
        for lo in levels_out:
            us = [u for u in lo["units"] if u["theme"] == t["key"]]
            cells.append(", ".join(str(u["number"] or u["guessed_number"]) for u in us) or "")
        L.append(f"| {t['name']} | " + " | ".join(cells) + " |")
    cats = ["strategy", "tactics", "opening", "positional", "endgame"]
    to_cat = {t["key"]: t["official"] for t in themes}
    L += ["", "Share of path hours per official category, ours (official):", "",
          "| Level | " + " | ".join(c.capitalize() for c in cats) + " |", "|---|" + "---|" * len(cats)]
    for lo in levels_out:
        comp = (lo["official"] or {}).get("composition")
        path = lo["units"]
        total = hours([v for u in path for v in u["videos"]]) or 1
        ours = {c: 100 * hours([v for u in path if to_cat.get(u["theme"]) == c for v in u["videos"]]) / total for c in cats}
        L.append(f"| {lo['name']} | " + " | ".join(f"{ours[c]:.0f}% ({comp[c]}%)" if comp else f"{ours[c]:.0f}%" for c in cats) + " |")
    L += ["", f"Topic tracks: {len(topics)} playlists, categories: " + ", ".join(f"{c} ({n})" for c, n in Counter(t['category'] for t in topics).most_common()),
          f"Catalog: {len(videos)} videos; {len(out['unlisted_in_playlists'])} are in no path and no playlist.", ""]
    for lo in levels_out:
        L += [f"## {lo['name']} ({lo['rating']})", ""]
        for u in lo["units"]:
            n = u["number"] or u["guessed_number"]
            num = f"Unit {n}" + ("" if u["number"] else " (guessed number)")
            L.append(f"### {num}: {u['title']} — *{u['status']}*")
            if u["note"]:
                L.append(f"> {u['note']}")
            L.append("")
            for i, vid in enumerate(u["videos"], 1):
                v = videos[vid]
                L.append(f"{i}. [{v['title']}](https://youtu.be/{vid})")
            L.append("")
    L += ["## Videos in no playlist and no path", ""]
    L += [f"- [{videos[v]['title']}](https://youtu.be/{v})" for v in sorted(out["unlisted_in_playlists"], key=lambda v: videos[v]["title"])]
    L += ["", "## Problems", ""] + ([f"- {p}" for p in problems] or ["None."])
    (ROOT / "reports").mkdir(exist_ok=True)
    (ROOT / "reports" / "build_report.md").write_text("\n".join(L) + "\n", encoding="utf-8")

    print("\n".join(L[:8]))
    print(f"\n{len(problems)} problems")
    for p in problems:
        print("  -", p)


if __name__ == "__main__":
    main()
