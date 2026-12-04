"""Parse raw/wayback/ (archived chessfactor.com pages) into raw/wayback/parsed.json.

- explore snapshots -> per-path stats (units, hours, exercises, topic composition) and featured courses
- course pages      -> title, level, instructor, lessons (title, duration)

Usage:  uv run scripts/parse_wayback.py
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WB = ROOT / "raw" / "wayback"


def tokens(fragment: str) -> list[str]:
    fragment = re.sub(r"<(script|style)\b.*?</\1>", " ", fragment, flags=re.S | re.I)
    out = [html.unescape(t).strip() for t in re.split(r"<[^>]+>", fragment)]
    return [re.sub(r"\s+", " ", t) for t in out if t and t not in (">",) and not t.startswith("<")]


def num(s: str):
    return float(s) if "." in s else int(s)


def parse_explore(text: str) -> dict:
    paths = []
    for block in text.split('class="explore__paths-item"')[1:]:
        t = tokens(block.split("explore__paths-item")[0])
        name = t[0]
        desc = max((x for x in t if len(x) > 80), key=len, default="")
        comp = {}
        i = t.index("Path composition") + 1
        while not re.fullmatch(r"[\d.]+", t[i]):
            comp[t[i]] = num(t[i + 1])
            i += 2
        units = num(t[t.index("Units") - 1])
        hours = num(t[t.index("Hours of video") - 1])
        exercises = num(t[t.index("Exercises") - 1])
        paths.append({"name": name, "units": units, "hours": hours, "exercises": exercises,
                      "composition": comp, "description": desc})
    courses = sorted({int(c) for c in re.findall(r'href="/courses/(\d+)/description/"', text)})
    return {"paths": paths, "featured_courses": courses}


def parse_course(text: str) -> dict:
    t = tokens(text)
    title = re.sub(r"^Course description - | - Chessfactor$", "", t[0])
    get = lambda label: t[t.index(label) - 1] if label in t else None
    lessons = []
    if "Course structure" in t:
        rest = t[t.index("Course structure") + 1:]
        i = 0
        while i < len(rest) and re.fullmatch(r"Lesson \d+", rest[i]):
            lesson = {"n": int(rest[i].split()[1]), "title": rest[i + 1], "duration": rest[i + 2], "parts": []}
            i += 3
            while i < len(rest) and not re.fullmatch(r"Lesson \d+", rest[i]):
                if i + 1 < len(rest) and re.fullmatch(r"\d+:\d+(:\d+)?", rest[i + 1]):
                    lesson["parts"].append({"title": rest[i], "duration": rest[i + 1]})
                    i += 2
                elif re.fullmatch(r"[A-Z][a-zA-Z]* ?.*", rest[i]) and rest[i] in ("GM", "IM") or rest[i].startswith(("GM ", "IM ", "FM ", "WGM ", "WIM ")):
                    break
                else:
                    i += 1
            lessons.append(lesson)
            if i < len(rest) and not re.fullmatch(r"Lesson \d+", rest[i]):
                break
    instr = next((x for x in t if re.fullmatch(r"(GM|IM|FM|WGM|WIM|CM|NM) [A-Z][\w'-]+( [A-Z][\w'-]+)*", x)), None)
    about = t[t.index("About the course") + 1] if "About the course" in t else ""
    return {"title": title, "level": get("Level"), "lessons_total": get("Total lessons"),
            "hours": get("Hours of video"), "exercises": get("Exercises"), "pgn": get("PGN-Files"),
            "instructor": instr, "about": about, "lessons": lessons}


def main() -> None:
    index = json.loads((WB / "index.json").read_text(encoding="utf-8"))
    out = {"explore": [], "courses": {}}
    for snap in index["explore"]:
        data = parse_explore((WB / snap["file"]).read_text(encoding="utf-8"))
        out["explore"].append({"timestamp": snap["timestamp"], "url": snap["url"], **data})
    for cid, meta in index["courses"].items():
        data = parse_course((WB / meta["file"]).read_text(encoding="utf-8"))
        out["courses"][cid] = {"timestamp": meta["timestamp"], **data}
    (WB / "parsed.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")

    print("Path stats per snapshot (units / hours / exercises):")
    names = [p["name"] for p in out["explore"][0]["paths"]]
    print(f"{'snapshot':<15}" + "".join(f"{n:>22}" for n in names))
    for s in out["explore"]:
        cells = {p["name"]: f"{p['units']}/{p['hours']}/{p['exercises']}" for p in s["paths"]}
        print(f"{s['timestamp'][:8]:<15}" + "".join(f"{cells.get(n, '-'):>22}" for n in names) + ("  " + s["url"].split("?")[-1] if "?" in s["url"] else ""))
    print("\nCourses:")
    for cid, c in sorted(out["courses"].items(), key=lambda kv: int(kv[0])):
        print(f"  {cid:>4} [{c['level']}] {c['title']} — {c['instructor']} — {c['lessons_total']} lessons, {c['hours']} h, {c['exercises']} ex")
        for l in c["lessons"]:
            print(f"        L{l['n']} {l['title']} ({l['duration']})" + "".join(f"\n            · {p['title']} {p['duration']}" for p in l["parts"]))


if __name__ == "__main__":
    main()
