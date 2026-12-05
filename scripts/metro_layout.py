# /// script
# requires-python = ">=3.11"
# ///
"""Lay out the city metro map: put every unit (station) on an octilinear grid.

Each theme is a line through its units in study order; a unit with secondary themes (`also` in
curation/paths.toml) is an interchange. Each level is a district, a rectangle of the grid; the
districts form a loop (Elementary -> Beginner -> Improver -> Intermediate -> Advanced).

Simulated annealing moves stations inside their district and picks, for each edge, which way it
bends (straight then diagonal, or diagonal then straight) to minimise: line length, bends, sharp
turns at stations, crossings, overlapping tracks, and lines running through stations not on them.

Reads site/data/paths.json (run scripts/build.py first), writes curation/metro_layout.json, which
build.py merges into paths.json. Positions listed under "pinned" in that file are kept as they are:
pin a station by hand and re-run to lay out the rest around it.

    uv run scripts/metro_layout.py [--iterations N] [--seed S]
"""
import argparse
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "site" / "data" / "paths.json"
OUT = ROOT / "curation" / "metro_layout.json"

# district rectangles, in grid units (x0, y0, x1, y1), inclusive; one station per grid point
DISTRICTS = {
    "elementary":   (0, 8, 2, 12),
    "beginner":     (0, 0, 7, 6),
    "improver":     (9, 0, 17, 6),
    "intermediate": (12, 8, 17, 14),
    "advanced":     (4, 8, 10, 14),
}

W = dict(length=1.0, bend=2.5, cross=10.0, through=60.0, overlap=40.0, turn45=1.0, turn90=4.0, turn135=12.0,
         turn180=30.0, near=3.0)


def load():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    themes = [t["key"] for t in d["themes"]]
    stations, lines, spurs = {}, {t: [] for t in themes}, []
    for l in d["levels"]:
        units = [(i, u) for i, u in enumerate(l["units"]) if u["theme"] in themes]
        order = lambda iu: 1000 if iu[1]["status"] == "unplaced" else (iu[1]["number"] or iu[1]["guessed_number"])
        for i, u in sorted(units, key=order):
            key = f"{l['key']}:{i}"
            if u["status"] == "unplaced":
                # extra lessons are a short branch off their line, from its last station so far
                stations[key] = {"level": l["key"], "lines": [], "title": u["title"]}
                if lines[u["theme"]]:
                    spurs.append((lines[u["theme"]][-1], key, u["theme"]))
                continue
            stations[key] = {"level": l["key"], "lines": [u["theme"], *u.get("also", [])], "title": u["title"]}
            for t in stations[key]["lines"]:
                lines[t].append(key)
    return themes, stations, lines, spurs


# ---------- geometry ----------
def route(a, b, opt):
    """Octilinear polyline from a to b with at most one bend; opt picks which part comes first."""
    (x1, y1), (x2, y2) = a, b
    dx, dy = x2 - x1, y2 - y1
    if dx == 0 or dy == 0 or abs(dx) == abs(dy):
        return [a, b]
    m = min(abs(dx), abs(dy))
    sx, sy = (dx > 0) - (dx < 0), (dy > 0) - (dy < 0)
    if opt == 0:   # diagonal first
        bend = (x1 + sx * m, y1 + sy * m)
    else:          # straight first
        bend = (x2 - sx * m, y2 - sy * m)
    return [a, bend, b]


def segs(pts):
    return list(zip(pts, pts[1:]))


def cross(o, a, b):
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])


def on_seg(p, a, b):
    return (cross(a, b, p) == 0 and min(a[0], b[0]) <= p[0] <= max(a[0], b[0])
            and min(a[1], b[1]) <= p[1] <= max(a[1], b[1]))


def seg_pair_cost(s, t):
    """Cost between two segments: a proper crossing, or collinear overlap (per unit of length)."""
    (a, b), (c, d) = s, t
    d1, d2, d3, d4 = cross(c, d, a), cross(c, d, b), cross(a, b, c), cross(a, b, d)
    if d1 == d2 == 0:      # collinear: overlap length
        ux, uy = b[0] - a[0], b[1] - a[1]
        n = math.hypot(ux, uy)
        if n == 0:
            return 0.0
        pa = 0.0; pb = n
        pc = ((c[0] - a[0]) * ux + (c[1] - a[1]) * uy) / n
        pd = ((d[0] - a[0]) * ux + (d[1] - a[1]) * uy) / n
        ov = min(pb, max(pc, pd)) - max(pa, min(pc, pd))
        return W["overlap"] * ov if ov > 1e-9 else 0.0
    if ((d1 > 0) != (d2 > 0)) and ((d3 > 0) != (d4 > 0)) and d1 and d2 and d3 and d4:
        return W["cross"]
    return 0.0


def direction(p, q):
    return math.atan2(q[1] - p[1], q[0] - p[0])


def turn_cost(d_in, d_out):
    ang = abs((math.degrees(d_out - d_in) + 180) % 360 - 180)
    if ang < 1: return 0.0
    if ang < 46: return W["turn45"]
    if ang < 91: return W["turn90"]
    if ang < 136: return W["turn135"]
    return W["turn180"]


class Layout:
    def __init__(self, themes, stations, lines, spurs, rng, pinned):
        self.themes, self.st, self.lines, self.rng = themes, stations, lines, rng
        self.pinned = pinned
        # unique geometric edges (a shared stretch of track is one edge)
        self.edges = {}
        for t, seq in lines.items():
            for a, b in zip(seq, seq[1:]):
                self.edges.setdefault(tuple(sorted((a, b))), set()).add(t)
        for a, b, t in spurs:
            self.edges.setdefault(tuple(sorted((a, b))), set()).add(t)
        self.elist = list(self.edges)
        self.inc = {s: [e for e in self.elist if s in e] for s in stations}
        self.opt = {e: rng.randint(0, 1) for e in self.elist}
        self.pos = {}

    # --- cost terms ---
    def pts(self, e):
        a, b = e
        return route(self.pos[a], self.pos[b], self.opt[e])

    def local(self, e):
        p = self.pts(e)
        c = W["length"] * sum(math.dist(u, v) for u, v in segs(p))
        return c + (W["bend"] if len(p) == 3 else 0.0)

    def pair(self, e, f, P=None):
        if e == f:
            return 0.0
        shared = set(e) & set(f)
        total = 0.0
        P = P or {e: segs(self.pts(e)), f: segs(self.pts(f))}
        for s in P[e]:
            for t in P[f]:
                c = seg_pair_cost(s, t)
                if c and shared and c == W["cross"]:
                    # crossings at a shared station are not crossings
                    sp = self.pos[next(iter(shared))]
                    if sp in s or sp in t:
                        c = 0.0
                total += c
        return total

    def through(self, e, s, P=None):
        if s in e:
            return 0.0
        p = self.pos[s]
        return W["through"] if any(on_seg(p, a, b) for a, b in (P[e] if P else segs(self.pts(e)))) else 0.0

    def turns(self, s):
        c = 0.0
        for t in self.st[s]["lines"]:
            seq = self.lines[t]
            i = seq.index(s)
            if 0 < i < len(seq) - 1:
                pin = self.pts(tuple(sorted((seq[i - 1], s))))
                pout = self.pts(tuple(sorted((s, seq[i + 1]))))
                if pin[-1] != self.pos[s]: pin = pin[::-1]
                if pout[0] != self.pos[s]: pout = pout[::-1]
                c += turn_cost(direction(pin[-2], pin[-1]), direction(pout[0], pout[1]))
        return c

    def near(self, s):
        """Stations of different lines right next to each other crowd their labels."""
        x, y = self.pos[s]
        return W["near"] * sum(1 for o, (ox, oy) in self.pos.items()
                               if o != s and max(abs(ox - x), abs(oy - y)) == 1
                               and not set(self.st[o]["lines"]) & set(self.st[s]["lines"]))

    def partial(self, E, S):
        """All cost terms that involve an edge in E or a station in S."""
        E = set(E)
        P = {e: segs(self.pts(e)) for e in self.elist}
        c = sum(self.local(e) for e in E)
        done = set()
        for e in E:
            for f in self.elist:
                if f in E and (f, e) in done:
                    continue
                done.add((e, f))
                c += self.pair(e, f, P)
        c += sum(self.through(e, s, P) for e in E for s in self.st)
        c += sum(self.through(e, s, P) for e in self.elist if e not in E for s in S)
        T = set(S) | {s for e in E for s in e}
        T |= {n for s in list(T) for t in self.st[s]["lines"] for n in self._neighbors(s, t)}
        c += sum(self.turns(s) for s in T)
        c += sum(self.near(s) for s in S) * 2
        return c

    def _neighbors(self, s, t):
        seq = self.lines[t]
        i = seq.index(s)
        return seq[max(0, i - 1):i + 2]

    def total(self):
        return self.partial(self.elist, self.st)

    # --- annealing ---
    def free(self, lvl):
        x0, y0, x1, y1 = DISTRICTS[lvl]
        taken = set(self.pos.values())
        return [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1) if (x, y) not in taken]

    def init(self):
        for s, info in self.st.items():
            if s in self.pinned:
                self.pos[s] = tuple(self.pinned[s])
        for s, info in self.st.items():
            if s not in self.pos:
                self.pos[s] = self.rng.choice(self.free(info["level"]))

    def anneal(self, iters):
        movable = [s for s in self.st if s not in self.pinned]
        cur = self.total()
        best, best_pos, best_opt = cur, dict(self.pos), dict(self.opt)
        t0, t1 = 20.0, 0.05
        for k in range(iters):
            temp = t0 * (t1 / t0) ** (k / iters)
            r = self.rng.random()
            if r < 0.25:                                     # flip a bend
                e = self.rng.choice(self.elist)
                before = self.partial([e], [])
                self.opt[e] ^= 1
                delta = self.partial([e], []) - before
                if delta > 0 and self.rng.random() >= math.exp(-delta / temp):
                    self.opt[e] ^= 1
                else:
                    cur += delta
            elif r < 0.4:                                    # swap two stations of a district
                a = self.rng.choice(movable)
                same = [s for s in movable if s != a and self.st[s]["level"] == self.st[a]["level"]]
                if not same:
                    continue
                b = self.rng.choice(same)
                E = set(self.inc[a]) | set(self.inc[b])
                before = self.partial(E, [a, b])
                self.pos[a], self.pos[b] = self.pos[b], self.pos[a]
                delta = self.partial(E, [a, b]) - before
                if delta > 0 and self.rng.random() >= math.exp(-delta / temp):
                    self.pos[a], self.pos[b] = self.pos[b], self.pos[a]
                else:
                    cur += delta
            else:                                            # move a station to a free point nearby
                s = self.rng.choice(movable)
                x, y = self.pos[s]
                cand = [p for p in self.free(self.st[s]["level"]) if max(abs(p[0] - x), abs(p[1] - y)) <= 2]
                if not cand:
                    continue
                old = self.pos[s]
                before = self.partial(self.inc[s], [s])
                self.pos[s] = self.rng.choice(cand)
                delta = self.partial(self.inc[s], [s]) - before
                if delta > 0 and self.rng.random() >= math.exp(-delta / temp):
                    self.pos[s] = old
                else:
                    cur += delta
            if cur < best - 1e-9:
                best, best_pos, best_opt = cur, dict(self.pos), dict(self.opt)
        self.pos, self.opt = best_pos, best_opt
        return self.total()

    def report(self):
        pairs = [self.pair(e, f) for i, e in enumerate(self.elist) for f in self.elist[i + 1:]]
        n_bad = sum(1 for c in pairs if c)
        n_through = sum(1 for e in self.elist for s in self.st if self.through(e, s))
        bends = sum(1 for e in self.elist if len(self.pts(e)) == 3)
        return (f"{len(self.st)} stations, {len(self.elist)} edges, {bends} bends, "
                f"{n_bad} crossing/overlapping edge pairs, {n_through} pass-throughs")


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--iterations", type=int, default=60000)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--restarts", type=int, default=3)
    args = ap.parse_args()
    themes, stations, lines, spurs = load()
    pinned = {}
    if OUT.exists():
        old = json.loads(OUT.read_text(encoding="utf-8"))
        pinned = {s: old["stations"][s] for s in old.get("pinned", []) if s in old["stations"] and s in stations}
    best = None
    for r in range(args.restarts):
        lay = Layout(themes, stations, lines, spurs, random.Random(args.seed + r), pinned)
        lay.init()
        cost = lay.anneal(args.iterations)
        print(f"restart {r}: cost {cost:.1f} · {lay.report()}")
        if best is None or cost < best[0]:
            best = (cost, lay)
    lay = best[1]
    out = {
        "_comment": "Generated by scripts/metro_layout.py; grid units. List station keys in 'pinned' to keep them in place on re-runs.",
        "pinned": sorted(pinned),
        "districts": {k: list(v) for k, v in DISTRICTS.items()},
        "stations": {s: list(lay.pos[s]) for s in stations},
        "bends": {f"{a}|{b}": lay.opt[(a, b)] for a, b in lay.elist},
    }
    OUT.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} (cost {best[0]:.1f})")


if __name__ == "__main__":
    main()
