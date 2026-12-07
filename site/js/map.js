// The map: three views of the same graph. A city metro map (themes are lines, units are stations, levels
// are districts, units with secondary themes are interchanges), a line map (the x axis is the study order)
// and the original grid of themes x levels.
import { DATA, watched, openUnits, pending, sumDur, countWatched, rerender } from "./state.js";
import { ui, $, closest, esc, fmtHours, pct } from "./util.js";
import { videoRow } from "./courses.js";
import { bulkRow } from "./bulk.js";

/**
 * @type {{
 *   mode: MapMode | null, zooms: Partial<Record<MapMode, number>>, route: boolean,
 *   selected: string | null, focus: string | null,
 *   scroll: { left: number, top: number, pageY?: number, keep?: boolean } | null,
 *   panelScroll: number, centered: Partial<Record<MapMode, boolean>>,
 * }}
 * focus = the theme locked from the legend
 */
const mapState = {
  mode: null, zooms: {}, route: false, selected: null, focus: null,
  scroll: null, panelScroll: 0, centered: {},
};
const zoomOf = () => (mapState.mode && mapState.zooms[mapState.mode]) ?? 1;

/** @type {Record<MapMode, [string, string]>} */
const MAP_MODES = {
  city: ["City", "Each theme is a line, each unit a station, each level a district. Interchanges are units that cover two themes."],
  metro: ["Line", "Each theme is a line, each unit a station. Read left to right: that is the study order."],
  grid: ["Grid", "Every unit by theme and level: follow a row to see how a theme develops."],
};
/** @param {string | undefined} m @returns {m is MapMode} */
const isMapMode = (m) => m !== undefined && Object.hasOwn(MAP_MODES, m);

export function renderMap() {
  const mode = mapState.mode ??= DATA.metro ? "city" : "metro";
  const modes = (/** @type {MapMode[]} */ (Object.keys(MAP_MODES))).filter((m) => m !== "city" || DATA.metro);
  const toggle = `<div class="segctl" role="group" aria-label="Map style">${modes.map((m) =>
    `<button class="${mode === m ? "on" : ""}" data-map-mode="${m}">${MAP_MODES[m][0]}</button>`).join("")}</div>`;
  return `<div class="level-head"><h2>Map</h2>
      <span class="stats">${MAP_MODES[mode][1]}</span>
      <span class="spacer"></span>${toggle}</div>` +
    (mode === "city" ? renderCity() : mode === "metro" ? renderMetro() : renderGrid());
}

/* ---------- themes ---------- */
/** @param {string} key */
const themeIndex = (key) => DATA.themes.findIndex((t) => t.key === key);
/** Each theme has its line colour (CSS --t1..--t8, in theme order). @param {string} key */
const themeColor = (key) => `var(--t${themeIndex(key) + 1})`;
/** @param {string} key */
const themeName = (key) => DATA.themes.find((t) => t.key === key)?.name ?? key;

/* ---------- line map layout ---------- */
// Zoom scales the spacing only: stations and text keep their size (and labels hide when too tight).
const M = { COL: 100, ROW: 84, GAP: 36, PAD: 28, HEAD: 50, R: 15, LABEL_W: 138, Y0: 26 };

/** @param {number} [z] @returns {MetroLayout} */
function metroLayout(z = zoomOf()) {
  const themeIdx = new Map(DATA.themes.map((t, i) => [t.key, i]));
  /** @type {Station[]} */
  const stations = [];
  let col = 0;
  const bands = DATA.levels.map((l, li) => {
    const x0 = (M.PAD + col * M.COL + li * M.GAP) * z;
    const units = l.units.flatMap((u, i) => {
      const theme = u.theme, row = theme == null ? undefined : themeIdx.get(theme);
      return theme == null || row === undefined ? [] : [{ u, i, theme, row }];
    });
    /** @param {Unit} u */
    const order = (u) => (u.status === "unplaced" ? 1e3 : u.seq ?? 0);
    units.sort((a, b) => order(a.u) - order(b.u));
    for (const { u, i, theme, row } of units) {
      stations.push({
        key: `${l.key}:${i}`, level: l, u, theme, row,
        x: (M.PAD + col++ * M.COL + li * M.GAP + M.COL / 2) * z, y: row * M.ROW * z + M.Y0,
        idx: stations.length, done: countWatched(u.videos), total: u.videos.length,
        extra: u.status === "unplaced", lines: [theme],
      });
    }
    return { level: l, x0, x1: (M.PAD + col * M.COL + li * M.GAP) * z };
  });
  const W = bands[bands.length - 1].x1 + M.PAD * z, H = DATA.themes.length * M.ROW * z + 8;
  return { stations, bands, W, H, byKey: new Map(stations.map((s) => [s.key, s])),
    line: (t) => stations.filter((s) => s.lines.includes(t)) };
}

// The station to study next: in the level you are working on (the last one started and not finished,
// else the first unfinished), the first unit with an unwatched lesson.
/** @param {MapLayout} L @returns {Station | undefined} */
function nextStation(L) {
  const lv = DATA.levels.map((l) => ({ l, ids: l.units.filter((u) => u.status !== "unplaced").flatMap((u) => u.videos) }));
  const started = lv.filter(({ ids }) => countWatched(ids) > 0 && countWatched(ids) < ids.length);
  const cur = (started[started.length - 1] || lv.find(({ ids }) => countWatched(ids) < ids.length))?.l;
  return cur && L.stations.find((s) => s.level === cur && !s.extra && s.done < s.total);
}

/** @param {number} cx @param {number} cy @param {number} r @param {number} a */
const arcPt = (cx, cy, r, a) => `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`;
/** A ring segment per lesson around the station, filled when watched. @param {Station} s @param {number} r */
function ring(s, r) {
  if (s.total <= 1) return `<circle class="seg${s.done ? " w" : ""}" cx="${s.x}" cy="${s.y}" r="${r}"/>`;
  const step = (2 * Math.PI) / s.total, gap = Math.min(0.18, step * 0.3);
  return s.u.videos.map((id, k) => {
    const a0 = k * step + gap / 2, a1 = (k + 1) * step - gap / 2;
    return `<path class="seg${watched.has(id) ? " w" : ""}" d="M${arcPt(s.x, s.y, r, a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${arcPt(s.x, s.y, r, a1)}"/>`;
  }).join("");
}
/** A station label in at most `lines` lines of about `max` characters. @param {string} text */
function wrapLabel(text, max = 15, lines = 3) {
  /** @type {string[]} */
  const out = [];
  for (const w of text.replace(/\s*[-:&]\s*/g, (m) => m.trim() === "-" ? " – " : m).split(/\s+/)) {
    const last = out[out.length - 1];
    if (last !== undefined && (last + " " + w).length <= max) out[out.length - 1] = last + " " + w;
    else out.push(w);
  }
  if (out.length > lines) {                // the rest goes on the last line, cut to fit
    const rest = out.splice(lines - 1).join(" ");
    const cut = rest.slice(0, max - 1);
    out.push((rest[max - 1] === " " ? cut : cut.replace(/\s+\S*$/, "")).replace(/[\s,:–]+$/, "") + "…");
  }
  return out;
}
/** @param {Unit} u */
const unitNum = (u) => (u.status === "unplaced" ? "+" : `${u.seq}`);
/** @param {Station} s */
const unitWhat = (s) => (s.extra ? "Extra lessons" : `Unit ${s.u.seq}`);

function renderMetro() {
  const L = metroLayout();
  const z = zoomOf();
  const next = nextStation(L);
  const themes = DATA.themes;

  const bands = L.bands.map((b, i) => `<rect class="band${i % 2 ? " odd" : ""}" x="${b.x0}" y="0" width="${b.x1 - b.x0}" height="${L.H}"/>`).join("");
  const lines = themes.map((t) => {
    const st = L.stations.filter((s) => s.theme === t.key);
    return st.slice(1).map((s, k) => {
      const a = st[k], dashed = a.extra || s.extra;
      return `<line class="track${a.done === a.total && a.total ? " travelled" : ""}${dashed ? " dashed" : ""}" data-theme="${t.key}"
        x1="${a.x}" y1="${a.y}" x2="${s.x}" y2="${s.y}" style="--c:${themeColor(t.key)}"/>`;
    }).join("");
  }).join("");
  // the study route: through each level's units in order, hopping between lines
  const route = L.bands.map((b) => {
    const st = L.stations.filter((s) => s.level === b.level && !s.extra);
    if (st.length < 2) return "";
    const d = st.map((s, k) => {
      if (!k) return `M${s.x} ${s.y}`;
      const a = st[k - 1], mx = (a.x + s.x) / 2;
      return `C${mx} ${a.y} ${mx} ${s.y} ${s.x} ${s.y}`;
    }).join(" ");
    return `<path class="route" data-level="${b.level.key}" d="${d}"/>`;
  }).join("");
  const stations = L.stations.map((s) => {
    const r = s.extra ? M.R - 4 : M.R;
    const cls = ["st", s.extra && "extra", s.done === s.total && "complete",
      s.key === mapState.selected && "sel", next === s && "next"].filter(Boolean).join(" ");
    const label = wrapLabel(s.u.title, 16, 2).map((ln, k) => `<tspan x="${s.x}" dy="${k ? 13 : 0}">${esc(ln)}</tspan>`).join("");
    const what = unitWhat(s);
    return `<g class="${cls}" data-st="${esc(s.key)}" data-theme="${s.theme}" style="--c:${themeColor(s.theme)}" tabindex="0" role="button"
        aria-label="${esc(`${s.level.name}, ${what}: ${s.u.title}. ${s.done} of ${s.total} watched`)}">
      <title>${esc(`${s.level.name} · ${what}\n${s.u.title}\n${s.done}/${s.total} lessons watched · ${fmtHours(sumDur(s.u.videos))}`)}</title>
      ${next === s ? `<circle class="pulse" cx="${s.x}" cy="${s.y}" r="${r + 6}"/>` : ""}
      <circle class="hit" cx="${s.x}" cy="${s.y}" r="${M.R + 12}"/>
      <circle class="disc" cx="${s.x}" cy="${s.y}" r="${r}"/>
      ${ring(s, r)}
      <text class="num" x="${s.x}" y="${s.y + 4}">${esc(unitNum(s.u))}</text>
      <text class="lbl" x="${s.x}" y="${s.y + r + 17}">${label}</text>
    </g>`;
  }).join("");

  const head = L.bands.map((b) => {
    const ids = b.level.units.flatMap((u) => u.videos);
    return `<g class="lvl" data-level="${b.level.key}" tabindex="0" role="button" aria-label="Show the ${esc(b.level.name)} route">
      <rect x="${b.x0}" y="0" width="${b.x1 - b.x0}" height="${M.HEAD}"/>
      <text x="${b.x0 + 10}" y="22" class="lvl-name">${esc(b.level.name)}</text>
      <text x="${b.x0 + 10}" y="40" class="lvl-sub">${esc(b.level.rating)} · ${pct(countWatched(ids), ids.length)}%</text></g>`;
  }).join("");
  const rows = themes.map((t) => {
    const ids = L.stations.filter((s) => s.theme === t.key).flatMap((s) => s.u.videos);
    return `<button class="mrow${mapState.focus === t.key ? " on" : ""}" data-focus="${t.key}" style="--c:${themeColor(t.key)};height:${M.ROW * z}px;padding-top:${M.Y0 - 9}px"
        title="Show only this line" aria-pressed="${mapState.focus === t.key}">
      <span class="swatch"></span><span>${esc(t.name)}<small>${countWatched(ids)}/${ids.length}</small></span></button>`;
  }).join("");

  return metroFrame(L, next, z < 0.78, `<div class="metro-canvas" style="width:max-content">
          <div class="metro-corner"></div>
          <svg class="metro-head" width="${L.W}" height="${M.HEAD}" viewBox="0 0 ${L.W} ${M.HEAD}">${head}</svg>
          <div class="metro-rows">${rows}</div>
          <svg class="metro-svg" width="${L.W}" height="${L.H}" viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="Metro map of the units">
            ${bands}<g class="routes">${route}</g>${lines}${stations}</svg>
        </div>`);
}

/**
 * Toolbar, legend, scroll area and side panel, shared by the city and line maps.
 * @param {MapLayout} L
 * @param {Station | undefined} next
 * @param {boolean} far zoomed out: hide the labels
 * @param {string} canvas
 */
function metroFrame(L, next, far, canvas, extraLegend = "", overlay = "") {
  const sel = mapState.selected ? L.byKey.get(mapState.selected) : undefined;
  return `<div class="metro-bar">
      <button class="ghost" data-metro="next" ${next ? "" : "disabled"}>Where am I?</button>
      <label class="check"><input type="checkbox" data-metro="route" ${mapState.route ? "checked" : ""}> Study route</label>
      <span class="spacer"></span>
      <span class="zoom" role="group" aria-label="Zoom">
        <button class="ghost" data-metro="out" aria-label="Zoom out">−</button>
        <button class="ghost" data-metro="fit" title="Fit to the window">Fit</button>
        <button class="ghost" data-metro="in" aria-label="Zoom in">+</button></span>
    </div>
    <div class="metro-legend"><span><svg width="18" height="18"><circle cx="9" cy="9" r="6" class="lg-ring"/></svg>a ring segment per lesson, filled when watched</span>
      <span><b>4</b> unit number in its level · <b>+</b> extra lessons</span>
      <span><svg width="18" height="18"><circle cx="9" cy="9" r="7" class="lg-next"/></svg>next up</span>
      ${extraLegend}
      <span>Click a line name to follow it · drag to pan · Ctrl+wheel to zoom</span></div>
    ${overlay}<div class="metro metro-${mapState.mode}${sel ? " has-panel" : ""}${far ? " far" : ""}${mapState.route ? " show-route" : ""}">
      <div class="metro-scroll" tabindex="-1">${canvas}</div>
      ${sel ? metroPanel(sel, L) : ""}
    </div>`;
}

/* ---------- city map layout ---------- */
// Positions come from curation/metro_layout.json (scripts/metro_layout.py), in grid units on an
// octilinear grid. Zoom scales the grid; stations and text keep their size.
const CITY = { CELL: 104, PAD: 84, R: 15, GAP: 7 };

/**
 * One-bend octilinear route between two grid points (same rule as the layout script).
 * @param {GridPoint} a @param {GridPoint} b @param {0 | 1} opt which of the two bends
 * @returns {GridPoint[]}
 */
function cityRoute(a, b, opt) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (!dx || !dy || Math.abs(dx) === Math.abs(dy)) return [a, b];
  const m = Math.min(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy);
  return [a, opt === 0 ? [a[0] + sx * m, a[1] + sy * m] : [b[0] - sx * m, b[1] - sy * m], b];
}
/**
 * Shift a polyline sideways by d px (parallel tracks), joining offset segments at their intersection.
 * @param {Point[]} pts @param {number} d @returns {Point[]}
 */
function offsetLine(pts, d) {
  if (!d) return pts;
  const n = pts.slice(1).map((q, i) => {
    const p = pts[i], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
  });
  /** @type {Point[]} */
  const out = [[pts[0][0] + n[0][0] * d, pts[0][1] + n[0][1] * d]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b] = [n[i - 1], n[i]], k = d / (1 + a[0] * b[0] + a[1] * b[1]);   // miter join
    out.push([pts[i][0] + (a[0] + b[0]) * k, pts[i][1] + (a[1] + b[1]) * k]);
  }
  const l = n[n.length - 1], e = pts[pts.length - 1];
  out.push([e[0] + l[0] * d, e[1] + l[1] * d]);
  return out;
}
/** A polyline as a path with rounded bends. @param {Point[]} pts */
function roundedPath(pts, r = 16) {
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [p, q, n] = [pts[i - 1], pts[i], pts[i + 1]];
    const l1 = Math.hypot(q[0] - p[0], q[1] - p[1]), l2 = Math.hypot(n[0] - q[0], n[1] - q[1]);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    const a = [q[0] - (q[0] - p[0]) / l1 * rr, q[1] - (q[1] - p[1]) / l1 * rr];
    const b = [q[0] + (n[0] - q[0]) / l2 * rr, q[1] + (n[1] - q[1]) / l2 * rr];
    d += ` L${a[0].toFixed(1)} ${a[1].toFixed(1)} Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)}`;
  }
  const e = pts[pts.length - 1];
  return d + ` L${e[0].toFixed(1)} ${e[1].toFixed(1)}`;
}

/** Placeholders until placeLabels runs. */
const NO_LABEL = { side: "s", x0: 0, y0: 0, x1: 0, y1: 0, cost: 0, lines: [] };
const NO_TAG = { x0: 0, y0: 0, x1: 0, y1: 0, cost: 0 };

/** @param {number} [z] @returns {CityLayout} */
function cityLayout(z = zoomOf()) {
  const metro = DATA.metro;
  if (!metro) throw new Error("the city map needs curation/metro_layout.json");
  const base = metroLayout(1);                   // stations in study order, with progress
  const C = CITY.CELL * z, P = CITY.PAD;
  /** @param {GridPoint} p @returns {Point} */
  const px = ([x, y]) => [P + x * C, P + y * C];
  /** @type {CityStation[]} */
  const stations = base.stations.filter((s) => metro.stations[s.key]).map((s, i) => {
    const grid = metro.stations[s.key], [x, y] = px(grid);
    return { ...s, idx: i, grid, x, y, lines: [s.theme, ...(s.u.also || [])], label: NO_LABEL };
  });
  const byKey = new Map(stations.map((s) => [s.key, s]));
  /** @param {string} t */
  const line = (t) => stations.filter((s) => !s.extra && s.lines.includes(t));
  // unique track edges; lines sharing one run side by side
  /** @type {Map<string, CityEdge>} */
  const edges = new Map();
  /** @param {CityStation} a @param {CityStation} b @param {string} t */
  const addEdge = (a, b, t) => {
    const [p, q] = a.key < b.key ? [a, b] : [b, a], k = `${p.key}|${q.key}`;
    const e = edges.get(k) ?? { a: p, b: q, lines: [], pts: [] };
    edges.set(k, e);
    e.lines.push(t);
  };
  for (const t of DATA.themes.map((t) => t.key)) {
    const seq = line(t);
    seq.slice(1).forEach((b, i) => addEdge(seq[i], b, t));
  }
  // extra lessons: a short branch off their line, from its last station so far (as in the layout script)
  for (const s of stations.filter((s) => s.extra)) {
    s.anchor = line(s.theme).filter((x) => x.idx < s.idx).pop();
    if (s.anchor) addEdge(/** @type {CityStation} */ (s.anchor), s, s.theme);
  }
  for (const [k, e] of edges) e.pts = cityRoute(e.a.grid, e.b.grid, metro.bends[k] ?? 0).map(px);
  // a district hugs its stations
  const districts = DATA.levels.flatMap((l, i) => {
    const g = stations.filter((s) => s.level === l).map((s) => s.grid);
    if (!g.length) return [];
    const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
    const [x0, y0] = px([Math.min(...xs) - 0.5, Math.min(...ys) - 0.5]), [x1, y1] = px([Math.max(...xs) + 0.5, Math.max(...ys) + 0.6]);
    return [{ level: l, n: i + 1, x0, y0, x1, y1, tag: NO_TAG }];
  });
  const W = Math.max(...districts.map((d) => d.x1)) + P / 2, H = Math.max(...districts.map((d) => d.y1)) + P / 2;
  return { stations, byKey, line, edges: [...edges.values()], districts, W, H };
}

/** @param {Box} b @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
const overlaps = (b, x0, y0, x1, y1) => b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0;

// Labels: try a few places around each station and keep the one that covers the fewest tracks,
// stations and labels already placed.
/** @param {CityLayout} L */
function placeLabels(L) {
  /** @type {Point[]} sample points along every track */
  const pts = [];
  for (const e of L.edges) e.pts.slice(1).forEach((q, i) => {
    const p = e.pts[i], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
    for (let k = 0; k <= n; k++) pts.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
  });
  const boxes = L.stations.map((s) => ({ x0: s.x - 20, y0: s.y - 20, x1: s.x + 20, y1: s.y + 20 }));
  // zone names first: in whichever corner of the district (above or below it) crosses the fewest tracks
  /** @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 */
  const inBox = (x0, y0, x1, y1) => pts.filter((p) => p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1).length;
  /** @type {Box[]} */
  const placed = L.districts.map((d) => {
    const w = 46 + d.level.name.length * 9.5;
    /** @type {Point[]} */
    const corners = [[d.x0, d.y0 - 26], [d.x1 - w, d.y0 - 26], [d.x0, d.y1 + 2], [d.x1 - w, d.y1 + 2]];
    const c = corners
      .map(([x, y], i) => ({ x0: x, y0: y, x1: x + w, y1: y + 24, cost: inBox(x, y, x + w, y + 24) + i * 0.5 }))
      .sort((a, b) => a.cost - b.cost)[0];
    d.tag = c;
    return c;
  });
  for (const s of L.stations) {
    const lines = wrapLabel(s.u.title, 16, 2);
    const w = Math.max(...lines.map((l) => l.length)) * 6.1 + 4, h = lines.length * 13, r = CITY.R + 6;
    /** @type {[string, number, number][]} side, then the top-left corner */
    const cands = [
      ["s", s.x - w / 2, s.y + r], ["n", s.x - w / 2, s.y - r - h], ["e", s.x + r, s.y - h / 2], ["w", s.x - r - w, s.y - h / 2],
      ["se", s.x + r - 6, s.y + r - 6], ["ne", s.x + r - 6, s.y - r - h + 6], ["sw", s.x - r - w + 6, s.y + r - 6], ["nw", s.x - r - w + 6, s.y - r - h + 6],
    ];
    const best = cands.map(([side, x0, y0], order) => {
      const x1 = x0 + w, y1 = y0 + h;
      let cost = order * 0.3;                            // prefer below, above, right, left
      for (const p of pts) if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) cost += 1;
      boxes.forEach((b, i) => { if (L.stations[i] !== s && overlaps(b, x0, y0, x1, y1)) cost += 40; });
      placed.forEach((b) => { if (overlaps(b, x0, y0, x1, y1)) cost += 60; });
      return { side, x0, y0, x1, y1, cost };
    }).reduce((a, b) => (b.cost < a.cost ? b : a));     // the first of the cheapest
    placed.push(best);
    s.label = { lines, ...best };
  }
}

/**
 * A level's study route on the city map: an arc from each unit to the next, all bending the same way
 * (so steps that overlap stay apart), with an arrow halfway. Steps from a finished unit are faded.
 * @param {CityStation[]} st the level's units, in study order
 * @param {Level} level
 * @param {boolean} on the route shown when the study route is switched on
 */
function studyRoute(st, level, on) {
  if (st.length < 2) return "";
  const steps = st.slice(1).map((b, k) => {
    const a = st[k], dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const bend = Math.min(0.22 * len, 60);                     // control point to the left of the travel direction
    const cx = (a.x + b.x) / 2 + (dy / len) * bend, cy = (a.y + b.y) / 2 - (dx / len) * bend;
    const d = `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
    // halfway along the curve, its tangent is parallel to the chord
    const mx = (a.x + 2 * cx + b.x) / 4, my = (a.y + 2 * cy + b.y) / 4, ux = dx / len, uy = dy / len;
    const tip = [mx + ux * 5, my + uy * 5], l = [mx - ux * 4 + uy * 4.5, my - uy * 4 - ux * 4.5], r = [mx - ux * 4 - uy * 4.5, my - uy * 4 + ux * 4.5];
    const arrow = [tip, l, r].map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ");
    const done = a.total > 0 && a.done === a.total ? " done" : "";
    return { d, arrow, done };
  });
  return `<g class="croute${on ? " on" : ""}" data-level="${level.key}">
    ${steps.map((s) => `<path class="halo${s.done}" d="${s.d}"/>`).join("")}
    ${steps.map((s) => `<path class="step${s.done}" d="${s.d}"/><polygon class="arrow${s.done}" points="${s.arrow}"/>`).join("")}
  </g>`;
}

/** @type {Record<string, string>} label side -> text-anchor */
const ANCHOR = { e: "start", ne: "start", se: "start", w: "end", nw: "end", sw: "end" };

function renderCity() {
  const z = zoomOf();
  const L = cityLayout(z);
  placeLabels(L);
  L.W = Math.max(L.W, ...L.stations.map((s) => s.label.x1 + 12));       // room for labels at the edges
  L.H = Math.max(L.H, ...L.stations.map((s) => s.label.y1 + 12), ...L.districts.map((d) => d.tag.y1 + 8));
  const next = nextStation(L);

  const districts = L.districts.map((d) => {
    const ids = d.level.units.flatMap((u) => u.videos);
    return `<g class="district" data-level="${d.level.key}">
      <rect x="${d.x0}" y="${d.y0}" width="${d.x1 - d.x0}" height="${d.y1 - d.y0}" rx="22"/>
      <text class="zone-n" x="${d.tag.x0 + 14}" y="${d.tag.y0 + 16}">${d.n}</text>
      <text class="zone-name" x="${d.tag.x0 + 30}" y="${d.tag.y0 + 16}">${esc(d.level.name)}
        <tspan class="zone-sub">${pct(countWatched(ids), ids.length)}%</tspan><title>${esc(`${d.level.name} · rating ${d.level.rating}`)}</title></text></g>`;
  }).join("");
  const tracks = L.edges.flatMap((e) => {
    const ls = [...e.lines].sort((a, b) => themeIndex(a) - themeIndex(b));
    const first = e.a.idx < e.b.idx ? e.a : e.b, travelled = first.total > 0 && first.done === first.total;
    return ls.map((t, k) => `<path class="track${travelled ? " travelled" : ""}${e.a.extra || e.b.extra ? " dashed" : ""}" data-theme="${t}"
      style="--c:${themeColor(t)}" d="${roundedPath(offsetLine(e.pts, (k - (ls.length - 1) / 2) * CITY.GAP))}"/>`);
  }).join("");
  // the study route, one level at a time: the selected station's level, else the one being studied
  // (hovering a district shows its own instead)
  const routeLevel = (mapState.selected && L.byKey.get(mapState.selected)?.level) || next?.level || DATA.levels[0];
  const route = DATA.levels.map((l) => studyRoute(L.stations.filter((s) => s.level === l && !s.extra), l, l === routeLevel)).join("");
  const stations = L.stations.map((s) => {
    const ix = s.lines.length > 1, r = s.extra ? CITY.R - 4 : CITY.R;
    const cls = ["st", ix && "ix", s.extra && "extra", s.done === s.total && "complete",
      s.key === mapState.selected && "sel", next === s && "next"].filter(Boolean).join(" ");
    const lb = s.label, anchor = ANCHOR[lb.side] || "middle";
    const lx = anchor === "start" ? lb.x0 + 2 : anchor === "end" ? lb.x1 - 2 : (lb.x0 + lb.x1) / 2;
    const label = lb.lines.map((ln, k) => `<tspan x="${lx}" dy="${k ? 13 : 0}">${esc(ln)}</tspan>`).join("");
    const what = unitWhat(s);
    const names = s.lines.map(themeName).join(" & ");
    return `<g class="${cls}" data-st="${esc(s.key)}" data-theme="${s.lines.join(" ")}" style="--c:${themeColor(s.theme)}" tabindex="0" role="button"
        aria-label="${esc(`${s.level.name}, ${what}: ${s.u.title}. ${names}. ${s.done} of ${s.total} watched`)}">
      <title>${esc(`${s.level.name} · ${what}\n${s.u.title}\n${ix ? "Interchange: " : ""}${names}\n${s.done}/${s.total} lessons watched · ${fmtHours(sumDur(s.u.videos))}`)}</title>
      ${next === s ? `<circle class="pulse" cx="${s.x}" cy="${s.y}" r="${r + 8}"/>` : ""}
      <circle class="hit" cx="${s.x}" cy="${s.y}" r="${CITY.R + 12}"/>
      ${ix ? `<circle class="ix-ring" cx="${s.x}" cy="${s.y}" r="${r + 5}"/>` : ""}
      <circle class="disc" cx="${s.x}" cy="${s.y}" r="${r}"/>
      ${ring(s, r)}
      <text class="num" x="${s.x}" y="${s.y + 4}">${esc(unitNum(s.u))}</text>
      <text class="lbl" x="${lx}" y="${lb.y0 + 10}" style="text-anchor:${anchor}">${label}</text>
    </g>`;
  }).join("");
  const legend = DATA.themes.map((t) => {
    const ids = L.line(t.key).flatMap((s) => s.u.videos);
    return `<button class="mrow${mapState.focus === t.key ? " on" : ""}" data-focus="${t.key}" style="--c:${themeColor(t.key)}"
        title="Show only this line" aria-pressed="${mapState.focus === t.key}">
      <span class="swatch"></span><span>${esc(t.name)}<small>${countWatched(ids)}/${ids.length}</small></span></button>`;
  }).join("");

  return metroFrame(L, next, z < 0.6, `<svg class="metro-svg city-svg" width="${L.W}" height="${L.H}" viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="City metro map of the units">
        ${districts}${tracks}<g class="routes">${route}</g>${stations}</svg>`,
    `<span><svg width="22" height="22"><circle cx="11" cy="11" r="9" class="lg-ix"/><circle cx="11" cy="11" r="5" class="lg-ring"/></svg>interchange: a unit on two lines</span>`,
    `<div class="city-lines" role="group" aria-label="Lines">${legend}</div>`);
}

/** The side panel of the selected station. @param {Station} s @param {MapLayout} L */
function metroPanel(s, L) {
  /** @param {Station | undefined} x @param {-1 | 1} dir @param {string} label */
  const nav = (x, dir, label) => x
    ? `<button class="nav" data-st="${esc(x.key)}"><small>${dir === -1 ? "← " : ""}${esc(label)}${dir === 1 ? " →" : ""}</small>${esc(x.u.title)}<em>${esc(x.level.name)}</em></button>`
    : `<span class="nav none"></span>`;
  const nextId = s.u.videos.find((id) => !watched.has(id));
  return `<aside class="metro-panel" style="--c:${themeColor(s.theme)}" aria-label="Unit details">
    <div class="mp-head">
      <span class="mp-theme">${s.lines.map((k) => `<span class="swatch" style="--c:${themeColor(k)}"></span>`).join("")}
        ${s.lines.length > 1 ? `Interchange · ${s.lines.map((k) => esc(themeName(k))).join(" & ")}` : `${esc(themeName(s.theme))} line`}</span>
      <button class="icon" data-metro="close" aria-label="Close">✕</button>
    </div>
    <div class="mp-kicker">${esc(s.level.name)} · ${esc(unitWhat(s))}</div>
    <h3>${esc(s.u.title)}</h3>
    <div class="mp-stats">${s.done}/${s.total} watched · ${fmtHours(sumDur(s.u.videos))}</div>
    <div class="bar"><span style="width:${pct(s.done, s.total)}%"></span></div>
    <div class="mp-actions">
      ${nextId ? `<button data-play="${esc(nextId)}" data-queue="${esc(s.u.videos.join(","))}">${s.done ? "Continue" : "Start"}</button>` : "<strong>Unit complete ✓</strong>"}
      <a href="#${s.level.key}" data-goto-unit="${esc(s.key)}">Open in ${esc(s.level.name)}</a>
    </div>
    ${bulkRow(s.u.videos)}
    <ol class="videos" data-queue="${esc(s.u.videos.join(","))}">${s.u.videos.map((id, i) => videoRow(id, i + 1, nextId)).join("")}</ol>
    <div class="mp-nav">${s.lines.map((k) => {
      const line = L.line(k), li = line.indexOf(s);
      if (li < 0) return s.anchor ? `<h4><span class="swatch" style="--c:${themeColor(k)}"></span> A branch of the ${esc(themeName(k))} line</h4>
      <div class="nav-pair">${nav(s.anchor, -1, "Branches off")}<span class="nav none"></span></div>` : "";
      return `<h4><span class="swatch" style="--c:${themeColor(k)}"></span> Along the ${esc(themeName(k))} line</h4>
      <div class="nav-pair">${nav(line[li - 1], -1, "Before")}${nav(line[li + 1], 1, "After")}</div>`;
    }).join("")}
      <h4>In study order <kbd>←</kbd><kbd>→</kbd></h4>
      <div class="nav-pair">${nav(L.stations[s.idx - 1], -1, "Previous")}${nav(L.stations[s.idx + 1], 1, "Next")}</div>
    </div>
  </aside>`;
}

/* ---------- grid: themes x levels ---------- */
function renderGrid() {
  const themes = DATA.themes;
  const levels = DATA.levels;
  /** @param {Level} lvl @param {string} theme */
  const cellUnits = (lvl, theme) => lvl.units.map((u, i) => ({ u, i })).filter(({ u }) => u.theme === theme);
  // the next unit per level = the one holding that level's first unwatched lesson
  const nextUnit = new Map(levels.map((l) => {
    const i = l.units.findIndex((u) => u.status !== "unplaced" && u.videos.some((id) => !watched.has(id)));
    return [l.key, i];
  }));
  /** @param {Level} lvl @param {{ u: Unit, i: number }} cell */
  const chip = (lvl, { u, i }) => {
    const done = countWatched(u.videos), total = u.videos.length;
    const num = u.status === "unplaced" ? "Extra" : `${u.seq}`;
    const cls = ["chip", u.status, done === total && "complete", done > 0 && done < total && "started",
      nextUnit.get(lvl.key) === i && "next"].filter(Boolean).join(" ");
    return `<a class="${cls}" href="#${lvl.key}" data-unit="${esc(`${lvl.key}:${i}`)}"
        title="${esc(`${lvl.name} · ${u.status === "unplaced" ? "Extra" : "Unit " + num} · ${done}/${total} watched`)}">
      <span class="chip-num">${esc(num)}</span><span class="chip-title">${esc(u.title)}</span>
      <span class="bar"><span style="width:${pct(done, total)}%"></span></span></a>`;
  };
  const rows = themes.map((t) => {
    const all = levels.flatMap((l) => cellUnits(l, t.key).flatMap(({ u }) => u.videos));
    return `<div class="map-theme"><strong>${esc(t.name)}</strong><small>${countWatched(all)}/${all.length}</small></div>` +
      levels.map((l) => `<div class="map-cell">${cellUnits(l, t.key).map((x) => chip(l, x)).join("")}</div>`).join("");
  }).join("");
  return `<div class="map-legend"><span class="chip next">Next up</span><span class="chip started">Started</span>
      <span class="chip complete">Complete</span><span class="chip unplaced">Extra</span></div>
    <div class="map-scroll"><div class="map" style="--cols:${levels.length}">
      <div class="map-corner"></div>
      ${levels.map((l) => `<a class="map-level" href="#${l.key}">${esc(l.name)}<small>${esc(l.rating)}</small></a>`).join("")}
      ${rows}
    </div></div>`;
}

/* ---------- interactions ---------- */
const labelW = () => $(".metro-rows")?.offsetWidth || 0;    // the line map's sticky line names column
const headH = () => document.querySelector(".metro-head")?.getBoundingClientRect().height || 0;   // ...and its sticky level header
const topH = () => { const t = $(".top"); return t && getComputedStyle(t).position === "sticky" ? t.offsetHeight : 0; };
/** @param {string} key */
const stationEl = (key) => document.querySelector(`.metro .st[data-st="${CSS.escape(key)}"]`);

// the map scrolls sideways in its box and up/down with the page
/** @param {string} key */
function metroScrollTo(key, smooth = true, vertical = true) {
  const sc = $(".metro-scroll"), c = stationEl(key)?.querySelector(".disc");
  if (!sc || !(c instanceof SVGCircleElement)) return;
  const lw = labelW(), hh = headH();
  const x = lw + c.cx.baseVal.value;
  /** @type {ScrollBehavior} */
  const behavior = smooth ? "smooth" : "auto";
  sc.scrollTo({ left: x - lw - (sc.clientWidth - lw) / 2, behavior });
  if (vertical) {
    const r = c.getBoundingClientRect(), th = topH();
    window.scrollBy({ top: (r.top + r.bottom) / 2 - (th + (innerHeight - th) / 2), behavior });
  }
}
/** @param {string | null} key */
function metroSelect(key, scroll = true) {
  mapState.selected = key;
  mapState.panelScroll = 0;
  rerender();
  const g = key ? stationEl(key) : null, sc = $(".metro-scroll");
  if (key && g instanceof SVGElement && sc && scroll) {
    const r = g.getBoundingClientRect(), b = sc.getBoundingClientRect();
    if (r.left < b.left + labelW() || r.right > b.right || r.top < topH() || r.bottom > innerHeight) metroScrollTo(key);
    g.focus({ preventScroll: true });
  }
}
/**
 * Zoom to z, keeping the map point under (ax, ay) (px in the scroll box; default: its visible centre) in place.
 * @param {number} z @param {number} [ax] @param {number} [ay]
 */
function metroZoom(z, ax, ay) {
  const sc = $(".metro-scroll");
  z = Math.max(0.4, Math.min(2, z));
  if (!sc || !mapState.mode || z === zoomOf()) return;
  const lw = labelW(), hh = headH();
  const b = sc.getBoundingClientRect();
  const visTop = Math.max(b.top, topH()), visBottom = Math.min(b.bottom, innerHeight);   // the part on screen
  ax = Math.max(ax ?? (sc.clientWidth + lw) / 2, lw); ay = Math.max(ay ?? (visTop + visBottom) / 2 - b.top, hh);
  const k = z / zoomOf();
  const left = (sc.scrollLeft + ax - lw) * k - (ax - lw);
  const pageY = scrollY + (ay - hh) * (k - 1);
  mapState.zooms[mapState.mode] = z;
  mapState.scroll = { left, top: 0, pageY, keep: true };
  rerender();
}
/** Dim every line but these: one theme key or several, space-separated (an interchange highlights all its lines). @param {string | null | undefined} theme */
function metroFocus(theme) {
  const want = theme ? theme.split(" ") : [];
  document.querySelectorAll(".metro [data-theme]").forEach((el) =>
    el.classList.toggle("dim", want.length > 0 && !(el.getAttribute("data-theme") ?? "").split(" ").some((t) => want.includes(t))));
}
/** Highlight a level's study route. @param {string | null | undefined} levelKey */
function metroLevel(levelKey) {
  document.querySelectorAll(".metro .route, .metro .croute").forEach((el) => el.classList.toggle("hot", el.getAttribute("data-level") === levelKey));
}

// the zoom at which the map fits the window: the width for the city map, the height for the line map
function fitZoom() {
  const sc = $(".metro-scroll");
  if (mapState.mode === "city") {
    // labels keep their size when zooming, so refine against the real width at each guess
    const avail = (sc ? sc.clientWidth : innerWidth) - 32;    // label widths are estimates: leave a margin
    let z = avail / cityLayout(1).W;
    for (let i = 0; i < 4; i++) z *= avail / cityLayout(z).W;
    return z;
  }
  return (innerHeight - topH() - headH() - 24) / (DATA.themes.length * M.ROW);
}

// keep the metro's scroll, panel scroll and focus across re-renders (progress changes re-render the view)
export function metroBeforeRender() {
  const sc = $(".metro-scroll");
  if (sc && !mapState.scroll?.keep) mapState.scroll = { left: sc.scrollLeft, top: sc.scrollTop };
  const p = $(".metro-panel");
  if (p) mapState.panelScroll = p.scrollTop;
}
export function metroAfterRender() {
  const sc = $(".metro-scroll"), mode = mapState.mode;
  if (!sc || !mode) return;
  document.documentElement.style.setProperty("--top-h", `${topH()}px`);   // the station panel sticks below the header
  if (!mapState.centered[mode]) {        // first visit: fit the window (keeping labels readable), then go to the next station
    mapState.centered[mode] = true;
    const fit = Math.max(0.6, Math.min(1, fitZoom()));
    if (Math.abs(fit - zoomOf()) > 0.02) { mapState.zooms[mode] = fit; mapState.centered[mode] = false; rerender(); return; }
    const n = nextStation(metroLayout());
    if (n) metroScrollTo(n.key, false, false);   // sideways only: the page stays at the top
  } else if (mapState.scroll) {
    sc.scrollLeft = mapState.scroll.left;
    if (mapState.scroll.pageY != null) window.scrollTo(0, mapState.scroll.pageY);
  }
  mapState.scroll = null;
  const p = $(".metro-panel");
  if (p) p.scrollTop = mapState.panelScroll;
  metroFocus(mapState.focus);
}

/** @type {{ sc: Element, x: number, y: number, left: number, top: number } | null} */
let drag = null;

/** Install the map's event handlers (once, at start-up). */
export function initMap() {
  document.addEventListener("click", (e) => {
    const mode = closest(e, "[data-map-mode]");
    if (mode) { if (isMapMode(mode.dataset.mapMode)) mapState.mode = mode.dataset.mapMode; rerender(); return; }
    if (!closest(e, ".metro, .metro-bar, .city-lines")) return;
    const st = closest(e, "[data-st]");
    if (st) { metroSelect(st.dataset.st === mapState.selected && st.matches("g") ? null : st.dataset.st ?? null); return; }
    const f = closest(e, "[data-focus]");
    if (f) { mapState.focus = mapState.focus === f.dataset.focus ? null : f.dataset.focus ?? null; rerender(); return; }
    const lvl = closest(e, ".lvl");
    if (lvl) {
      const first = document.querySelector(`.metro .st[data-st^="${CSS.escape(lvl.dataset.level ?? "")}:"]`)?.getAttribute("data-st");
      if (first) metroScrollTo(first);
      return;
    }
    const go = closest(e, "[data-goto-unit]")?.dataset.gotoUnit;
    if (go) { pending.unit = go; openUnits.add(go); return; }      // the href switches level
    const a = closest(e, "[data-metro]");
    if (!a || (a instanceof HTMLInputElement && a.type === "checkbox")) return;
    const z = zoomOf();
    switch (a.dataset.metro) {
      case "in": metroZoom(z * 1.25); break;
      case "out": metroZoom(z / 1.25); break;
      case "fit": metroZoom(fitZoom()); break;
      case "close": metroSelect(null); break;
      case "next": { const n = nextStation(metroLayout()); if (n) metroSelect(n.key); break; }
    }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.matches('[data-metro="route"]')) { mapState.route = t.checked; rerender(); }
  });
  document.addEventListener("pointerover", (e) => {
    if (!closest(e, ".metro, .city-lines")) return;
    const st = closest(e, ".st, .mrow");
    metroFocus(st ? st.dataset.theme || st.dataset.focus : mapState.focus);
    const lvl = closest(e, ".lvl, .district");
    metroLevel(lvl ? lvl.dataset.level : mapState.mode !== "grid" ? st?.dataset.st?.split(":")[0] : null);
  });
  document.addEventListener("pointerleave", (e) => {
    const t = e.target;
    if (t instanceof Element && (t.classList.contains("metro") || t.classList.contains("city-lines"))) { metroFocus(mapState.focus); metroLevel(null); }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!$(".metro") || ui.player.open || (e.target instanceof Element && e.target.matches("input, textarea"))) return;
    const st = closest(e, ".st, .lvl");
    if (st && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); st.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; }
    if (e.key === "Escape" && mapState.selected) { metroSelect(null); return; }
    if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && mapState.selected) {
      const L = metroLayout(), s = L.byKey.get(mapState.selected);
      const n = s && L.stations[s.idx + (e.key === "ArrowLeft" ? -1 : 1)];
      if (n) { e.preventDefault(); metroSelect(n.key); }
    }
  });
  // drag to pan with a mouse (touch scrolls natively); Ctrl/⌘+wheel zooms around the pointer
  document.addEventListener("pointerdown", (e) => {
    const sc = closest(e, ".metro-scroll");
    if (!sc || e.pointerType !== "mouse" || e.button !== 0 || closest(e, ".st, .lvl, .mrow")) return;
    drag = { sc, x: e.clientX, y: e.clientY, left: sc.scrollLeft, top: scrollY };
    sc.classList.add("dragging");
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag) return;
    drag.sc.scrollLeft = drag.left - (e.clientX - drag.x);
    window.scrollTo(0, drag.top - (e.clientY - drag.y));
  });
  document.addEventListener("pointerup", () => { if (drag) { drag.sc.classList.remove("dragging"); drag = null; } });
  document.addEventListener("wheel", (e) => {
    const sc = closest(e, ".metro-scroll");
    if (!sc || !(e.ctrlKey || e.metaKey)) return;
    e.preventDefault();
    const b = sc.getBoundingClientRect();
    metroZoom(zoomOf() * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX - b.left, e.clientY - b.top);
  }, { passive: false });
}
