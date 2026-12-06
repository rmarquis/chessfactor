"use strict";

const STORE = "chesspaths.watched.v1";
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let DATA = null;
const watched = new Set(JSON.parse(localStorage.getItem(STORE) || "[]"));
const openUnits = new Set();          // details keys the user has expanded
let queue = [], queuePos = -1;        // player playlist (video ids)

const save = () => localStorage.setItem(STORE, JSON.stringify([...watched]));

/* ---------- titles ---------- */
const DROP = /^(beginner|improver|intermediate|advanced)( level)?$|^[23]d( reupload)?$|^(gm|im|fm|wgm|wim) /i;
function splitTitle(v) {
  const parts = v.title.split("|").map((s) => s.trim()).filter(Boolean);
  const main = parts.shift() || v.title;
  const tags = parts.filter((p) => !DROP.test(p)).slice(0, 2);
  return { main, sub: [v.coach, ...tags].filter(Boolean).join(" · ") };
}
function fmtDur(s) {
  if (!s) return "";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}
function fmtHours(s) { const h = s / 3600; return h >= 1 ? `${h.toFixed(1)} h` : `${Math.round(s / 60)} min`; }
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const sumDur = (ids) => ids.reduce((t, id) => t + (DATA.videos[id]?.duration || 0), 0);
const countWatched = (ids) => ids.filter((id) => watched.has(id)).length;

/* ---------- rendering ---------- */
function videoRow(id, i, nextId) {
  const v = DATA.videos[id];
  const t = splitTitle(v);
  const cls = [watched.has(id) && "watched", id === nextId && "next"].filter(Boolean).join(" ");
  return `<li class="${cls}" data-id="${esc(id)}">
    <span class="idx">${i}</span>
    <input type="checkbox" ${watched.has(id) ? "checked" : ""} aria-label="Watched">
    <button class="v-title" data-play="${esc(id)}">${esc(t.main)}<span class="v-sub">${esc(t.sub)}</span></button>
    <span class="dur">${fmtDur(v.duration)}</span>
  </li>`;
}

function unitBlock(key, head, badge, note, ids, nextId) {
  const done = countWatched(ids);
  const isOpen = openUnits.has(key) || ids.includes(nextId);
  return `<details class="unit ${done === ids.length ? "complete" : ""}" data-key="${esc(key)}" ${isOpen ? "open" : ""}>
    <summary>
      <span class="unit-num">${esc(head.num)}</span>
      <span class="unit-title">${esc(head.title)}${badge}</span>
      <span class="unit-meta">${done}/${ids.length} · ${fmtHours(sumDur(ids))}</span>
      <span class="bar"><span style="width:${pct(done, ids.length)}%"></span></span>
    </summary>
    ${note ? `<p class="unit-note">${esc(note)}</p>` : ""}
    <ol class="videos" data-queue="${esc(ids.join(","))}">${ids.map((id, i) => videoRow(id, i + 1, nextId)).join("")}</ol>
  </details>`;
}

// Units are numbered 1..n per level in the learning views (`seq`, set on load). Where a unit comes from
// (an official playlist, or our reconstruction) and its original number are shown on the About page only.
const STATUS = { confirmed: "Official unit", inferred: "Reconstructed", unplaced: "Extra" };

function renderLevel(level) {
  const all = level.units.flatMap((u) => u.videos);
  const nextId = all.find((id) => !watched.has(id));
  const done = countWatched(all);
  let n = 0;
  const units = level.units.map((u, i) => {
    const num = u.status === "unplaced" ? "Extra" : `Unit ${u.seq}`;
    if (u.status !== "unplaced") n++;
    return unitBlock(`${level.key}:${i}`, { num, title: u.title }, "", "", u.videos, nextId);
  }).join("");
  return `<div class="level-head">
      <h2>${esc(level.name)} <small class="stats">· rating ${esc(level.rating)}</small></h2>
      <span class="stats">${n} units · ${all.length} lessons · ${fmtHours(sumDur(all))} · ${done} watched</span>
      <a class="map-link" href="#map">View on the map</a>
      <span class="spacer"></span>
      ${nextId ? `<button data-play="${esc(nextId)}" data-continue>${done ? "Continue" : "Start"}</button>` : "<strong>Level complete 🎉</strong>"}
    </div>
    <div class="bar level-bar"><span style="width:${pct(done, all.length)}%"></span></div>
    ${units}`;
}

function renderTopics() {
  const byCat = new Map();
  for (const t of DATA.topics) {
    if (!byCat.has(t.category)) byCat.set(t.category, []);
    byCat.get(t.category).push(t);
  }
  const order = ["Openings", "Strategy & Thinking", "Tactics & Checkmates", "Endgames", "Visualization & Calculation", "Other", "Livestreams"];
  return `<div class="level-head"><h2>Topic tracks</h2>
      <span class="stats">ChessFactor's other playlists, outside the level paths</span></div>` +
    order.filter((c) => byCat.has(c)).map((c) =>
      `<h3 class="cat">${esc(c)}</h3>` + byCat.get(c).map((t) => {
        const ids = t.videos.filter((id) => DATA.videos[id]);
        const nextId = ids.find((id) => !watched.has(id));
        const parts = t.title.split("|").map((s) => s.trim()).filter(Boolean);
        const fmt = parts.find((s) => /^[23]D$/.test(s));       // the same course published in 3D and 2D
        const title = parts[0] + (fmt ? ` · ${fmt}` : "") + (t.first_move ? ` (${t.first_move})` : "");
        return unitBlock(`topic:${t.id}`, { num: `${ids.length} videos`, title }, "", "", ids, openUnits.has(`topic:${t.id}`) ? nextId : null);
      }).join("")
    ).join("");
}

function renderSearch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const where = new Map();
  const addWhere = (id, label) => { if (!where.has(id)) where.set(id, []); where.get(id).push(label); };
  for (const l of DATA.levels) l.units.forEach((u) => u.videos.forEach((id) => addWhere(id, `${l.name} › ${u.title}`)));
  for (const t of DATA.topics) t.videos.forEach((id) => addWhere(id, t.title.split("|")[0].trim()));
  const hits = Object.values(DATA.videos).filter((v) => {
    const hay = `${v.title} ${v.coach || ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (!hits.length) return `<p class="empty">No lessons match “${esc(q)}”.</p>`;
  const rows = hits.map((v, i) => videoRow(v.id, i + 1, null).replace('<span class="v-sub">',
    `<span class="v-sub">${esc((where.get(v.id) || []).slice(0, 2).join(" · "))} — `)).join("");
  return `<div class="level-head"><h2>${hits.length} lessons</h2><span class="stats">matching “${esc(q)}”</span></div>
    <details class="unit" open><summary><span class="unit-num"></span><span class="unit-title">Results</span><span class="unit-meta"></span></summary>
    <ol class="videos" data-queue="${esc(hits.map((v) => v.id).join(","))}">${rows}</ol></details>`;
}

/* ---------- map ---------- */
// Three views of the same graph: a city metro map (themes are lines, units are stations, levels are
// districts, units with secondary themes are interchanges), a line map (the x axis is the study order)
// and the original grid of themes x levels.
const mapState = {
  mode: null, zooms: {}, route: false, selected: null, focus: null, // focus = theme locked from the legend
  scroll: null, panelScroll: 0, centered: {},
};
const zoomOf = () => mapState.zooms[mapState.mode] ?? 1;
let pendingUnit = null;

const MAP_MODES = {
  city: ["City", "Each theme is a line, each unit a station, each level a district. Interchanges are units that cover two themes."],
  metro: ["Line", "Each theme is a line, each unit a station. Read left to right: that is the study order."],
  grid: ["Grid", "Every unit by theme and level: follow a row to see how a theme develops."],
};
function renderMap() {
  mapState.mode ??= DATA.metro ? "city" : "metro";
  const modes = Object.keys(MAP_MODES).filter((m) => m !== "city" || DATA.metro);
  const toggle = `<div class="segctl" role="group" aria-label="Map style">${modes.map((m) =>
    `<button class="${mapState.mode === m ? "on" : ""}" data-map-mode="${m}">${MAP_MODES[m][0]}</button>`).join("")}</div>`;
  return `<div class="level-head"><h2>Map</h2>
      <span class="stats">${MAP_MODES[mapState.mode][1]}</span>
      <span class="spacer"></span>${toggle}</div>` +
    (mapState.mode === "city" ? renderCity() : mapState.mode === "metro" ? renderMetro() : renderGrid());
}

/* --- metro layout --- */
// Zoom scales the spacing only: stations and text keep their size (and labels hide when too tight).
const M = { COL: 100, ROW: 84, GAP: 36, PAD: 28, HEAD: 50, R: 15, LABEL_W: 138, Y0: 26 };

function metroLayout(z = zoomOf()) {
  const themeIdx = new Map((DATA.themes || []).map((t, i) => [t.key, i]));
  const stations = [];
  let col = 0;
  const bands = DATA.levels.map((l, li) => {
    const x0 = (M.PAD + col * M.COL + li * M.GAP) * z;
    const units = l.units.map((u, i) => ({ u, i })).filter(({ u }) => themeIdx.has(u.theme));
    const order = (u) => (u.status === "unplaced" ? 1e3 : u.seq);
    units.sort((a, b) => order(a.u) - order(b.u));
    for (const { u, i } of units) {
      stations.push({ key: `${l.key}:${i}`, level: l, u, theme: u.theme, row: themeIdx.get(u.theme),
        x: (M.PAD + col++ * M.COL + li * M.GAP + M.COL / 2) * z });
    }
    return { level: l, x0, x1: (M.PAD + col * M.COL + li * M.GAP) * z };
  });
  stations.forEach((s) => {
    s.y = s.row * M.ROW * z + M.Y0;
    s.done = countWatched(s.u.videos);
    s.total = s.u.videos.length;
    s.extra = s.u.status === "unplaced";
    s.lines = [s.theme];
  });
  stations.forEach((s, i) => (s.idx = i));
  const W = bands[bands.length - 1].x1 + M.PAD * z, H = DATA.themes.length * M.ROW * z + 8;
  return { stations, bands, W, H, byKey: new Map(stations.map((s) => [s.key, s])),
    line: (t) => stations.filter((s) => s.lines.includes(t)) };
}

// The station to study next: in the level you are working on (the last one started and not finished,
// else the first unfinished), the first unit with an unwatched lesson.
function nextStation(L) {
  const lv = DATA.levels.map((l) => ({ l, ids: l.units.filter((u) => u.status !== "unplaced").flatMap((u) => u.videos) }));
  const started = lv.filter(({ ids }) => countWatched(ids) > 0 && countWatched(ids) < ids.length);
  const cur = (started[started.length - 1] || lv.find(({ ids }) => countWatched(ids) < ids.length))?.l;
  return cur && L.stations.find((s) => s.level === cur && !s.extra && s.done < s.total);
}

const arcPt = (cx, cy, r, a) => `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`;
function ring(s, r) {
  if (s.total <= 1) return `<circle class="seg${s.done ? " w" : ""}" cx="${s.x}" cy="${s.y}" r="${r}"/>`;
  const step = (2 * Math.PI) / s.total, gap = Math.min(0.18, step * 0.3);
  return s.u.videos.map((id, k) => {
    const a0 = k * step + gap / 2, a1 = (k + 1) * step - gap / 2;
    return `<path class="seg${watched.has(id) ? " w" : ""}" d="M${arcPt(s.x, s.y, r, a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${arcPt(s.x, s.y, r, a1)}"/>`;
  }).join("");
}
function wrapLabel(text, max = 15, lines = 3) {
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
const unitNum = (u) => (u.status === "unplaced" ? "+" : `${u.seq}`);

function renderMetro() {
  const L = metroLayout();
  const z = zoomOf();
  const next = nextStation(L);
  const themes = DATA.themes;
  const color = (key) => `var(--t${themes.findIndex((t) => t.key === key) + 1})`;

  const bands = L.bands.map((b, i) => `<rect class="band${i % 2 ? " odd" : ""}" x="${b.x0}" y="0" width="${b.x1 - b.x0}" height="${L.H}"/>`).join("");
  const lines = themes.map((t) => {
    const st = L.stations.filter((s) => s.theme === t.key);
    return st.slice(1).map((s, k) => {
      const a = st[k], dashed = a.extra || s.extra;
      return `<line class="track${a.done === a.total && a.total ? " travelled" : ""}${dashed ? " dashed" : ""}" data-theme="${t.key}"
        x1="${a.x}" y1="${a.y}" x2="${s.x}" y2="${s.y}" style="--c:${color(t.key)}"/>`;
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
    const what = s.extra ? "Extra lessons" : `Unit ${s.u.seq}`;
    return `<g class="${cls}" data-st="${esc(s.key)}" data-theme="${s.theme}" style="--c:${color(s.theme)}" tabindex="0" role="button"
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
    return `<button class="mrow${mapState.focus === t.key ? " on" : ""}" data-focus="${t.key}" style="--c:${color(t.key)};height:${M.ROW * z}px;padding-top:${M.Y0 - 9}px"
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

// toolbar, legend, scroll area and side panel, shared by the city and line maps
function metroFrame(L, next, far, canvas, extraLegend = "", overlay = "") {
  const sel = mapState.selected && L.byKey.get(mapState.selected);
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

/* --- city map --- */
// Positions come from curation/metro_layout.json (scripts/metro_layout.py), in grid units on an
// octilinear grid. Zoom scales the grid; stations and text keep their size.
const CITY = { CELL: 104, PAD: 84, R: 15, GAP: 7 };

// one-bend octilinear route between two grid points (same rule as the layout script)
function cityRoute(a, b, opt) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  if (!dx || !dy || Math.abs(dx) === Math.abs(dy)) return [a, b];
  const m = Math.min(Math.abs(dx), Math.abs(dy)), sx = Math.sign(dx), sy = Math.sign(dy);
  return [a, opt === 0 ? [a[0] + sx * m, a[1] + sy * m] : [b[0] - sx * m, b[1] - sy * m], b];
}
// shift a polyline sideways by d px (parallel tracks), joining offset segments at their intersection
function offsetLine(pts, d) {
  if (!d) return pts;
  const n = pts.slice(1).map((q, i) => {
    const p = pts[i], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    return [-(q[1] - p[1]) / len, (q[0] - p[0]) / len];
  });
  const out = [[pts[0][0] + n[0][0] * d, pts[0][1] + n[0][1] * d]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [a, b] = [n[i - 1], n[i]], k = d / (1 + a[0] * b[0] + a[1] * b[1]);   // miter join
    out.push([pts[i][0] + (a[0] + b[0]) * k, pts[i][1] + (a[1] + b[1]) * k]);
  }
  const l = n[n.length - 1], e = pts[pts.length - 1];
  out.push([e[0] + l[0] * d, e[1] + l[1] * d]);
  return out;
}
// polyline as a path with rounded bends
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

function cityLayout(z = zoomOf()) {
  const base = metroLayout(1);                   // stations in study order, with progress
  const C = CITY.CELL * z, P = CITY.PAD;
  const px = ([x, y]) => [P + x * C, P + y * C];
  const stations = base.stations.filter((s) => DATA.metro.stations[s.key]);
  stations.forEach((s, i) => {
    s.idx = i;
    s.grid = DATA.metro.stations[s.key];
    [s.x, s.y] = px(s.grid);
    s.lines = [s.theme, ...(s.u.also || [])];
  });
  const byKey = new Map(stations.map((s) => [s.key, s]));
  const line = (t) => stations.filter((s) => !s.extra && s.lines.includes(t));
  // unique track edges; lines sharing one run side by side
  const edges = new Map();
  const addEdge = (a, b, t) => {
    const k = [a.key, b.key].sort().join("|");
    if (!edges.has(k)) edges.set(k, { a: byKey.get(k.split("|")[0]), b: byKey.get(k.split("|")[1]), lines: [] });
    edges.get(k).lines.push(t);
  };
  for (const t of DATA.themes.map((t) => t.key)) {
    const seq = line(t);
    seq.slice(1).forEach((b, i) => addEdge(seq[i], b, t));
  }
  // extra lessons: a short branch off their line, from its last station so far (as in the layout script)
  for (const s of stations.filter((s) => s.extra)) {
    s.anchor = line(s.theme).filter((x) => x.idx < s.idx).pop();
    if (s.anchor) addEdge(s.anchor, s, s.theme);
  }
  for (const [k, e] of edges) e.pts = cityRoute(e.a.grid, e.b.grid, DATA.metro.bends[k] ?? 0).map(px);
  // a district hugs its stations
  const districts = DATA.levels.map((l, i) => {
    const g = stations.filter((s) => s.level === l).map((s) => s.grid);
    if (!g.length) return null;
    const xs = g.map((p) => p[0]), ys = g.map((p) => p[1]);
    const [x0, y0] = px([Math.min(...xs) - 0.5, Math.min(...ys) - 0.5]), [x1, y1] = px([Math.max(...xs) + 0.5, Math.max(...ys) + 0.6]);
    return { level: l, n: i + 1, x0, y0, x1, y1 };
  }).filter(Boolean);
  const W = Math.max(...districts.map((d) => d.x1)) + P / 2, H = Math.max(...districts.map((d) => d.y1)) + P / 2;
  return { stations, byKey, line, edges: [...edges.values()], districts, W, H };
}

// Labels: try a few places around each station and keep the one that covers the fewest tracks,
// stations and labels already placed.
function placeLabels(L) {
  const pts = [];                                        // sample points along every track
  for (const e of L.edges) e.pts.slice(1).forEach((q, i) => {
    const p = e.pts[i], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 6);
    for (let k = 0; k <= n; k++) pts.push([p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n]);
  });
  const boxes = L.stations.map((s) => ({ x0: s.x - 20, y0: s.y - 20, x1: s.x + 20, y1: s.y + 20 }));
  const hit = (b, x0, y0, x1, y1) => b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0;
  // zone names first: in whichever corner of the district (above or below it) crosses the fewest tracks
  const inBox = (x0, y0, x1, y1) => pts.reduce((n, p) => n + (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1), 0);
  const placed = L.districts.map((d) => {
    const w = 46 + d.level.name.length * 9.5;
    const c = [[d.x0, d.y0 - 26], [d.x1 - w, d.y0 - 26], [d.x0, d.y1 + 2], [d.x1 - w, d.y1 + 2]]
      .map(([x, y], i) => ({ x0: x, y0: y, x1: x + w, y1: y + 24, cost: inBox(x, y, x + w, y + 24) + i * 0.5 }))
      .sort((a, b) => a.cost - b.cost)[0];
    d.tag = c;
    return c;
  });
  for (const s of L.stations) {
    const lines = wrapLabel(s.u.title, 16, 2);
    const w = Math.max(...lines.map((l) => l.length)) * 6.1 + 4, h = lines.length * 13, r = CITY.R + 6;
    const cands = [
      ["s", s.x - w / 2, s.y + r], ["n", s.x - w / 2, s.y - r - h], ["e", s.x + r, s.y - h / 2], ["w", s.x - r - w, s.y - h / 2],
      ["se", s.x + r - 6, s.y + r - 6], ["ne", s.x + r - 6, s.y - r - h + 6], ["sw", s.x - r - w + 6, s.y + r - 6], ["nw", s.x - r - w + 6, s.y - r - h + 6],
    ];
    let best = null;
    cands.forEach(([side, x0, y0], order) => {
      const x1 = x0 + w, y1 = y0 + h;
      let cost = order * 0.3;                            // prefer below, above, right, left
      for (const p of pts) if (p[0] > x0 && p[0] < x1 && p[1] > y0 && p[1] < y1) cost += 1;
      boxes.forEach((b, i) => { if (L.stations[i] !== s && hit(b, x0, y0, x1, y1)) cost += 40; });
      placed.forEach((b) => { if (hit(b, x0, y0, x1, y1)) cost += 60; });
      if (!best || cost < best.cost) best = { side, x0, y0, x1, y1, cost };
    });
    placed.push(best);
    s.label = { lines, ...best };
  }
}

function renderCity() {
  const z = zoomOf();
  const L = cityLayout(z);
  placeLabels(L);
  L.W = Math.max(L.W, ...L.stations.map((s) => s.label.x1 + 12));       // room for labels at the edges
  L.H = Math.max(L.H, ...L.stations.map((s) => s.label.y1 + 12), ...L.districts.map((d) => d.tag.y1 + 8));
  const next = nextStation(L);
  const tIdx = new Map(DATA.themes.map((t, i) => [t.key, i]));
  const color = (k) => `var(--t${tIdx.get(k) + 1})`;

  const districts = L.districts.map((d) => {
    const ids = d.level.units.flatMap((u) => u.videos);
    return `<g class="district">
      <rect x="${d.x0}" y="${d.y0}" width="${d.x1 - d.x0}" height="${d.y1 - d.y0}" rx="22"/>
      <text class="zone-n" x="${d.tag.x0 + 14}" y="${d.tag.y0 + 16}">${d.n}</text>
      <text class="zone-name" x="${d.tag.x0 + 30}" y="${d.tag.y0 + 16}">${esc(d.level.name)}
        <tspan class="zone-sub">${pct(countWatched(ids), ids.length)}%</tspan><title>${esc(`${d.level.name} · rating ${d.level.rating}`)}</title></text></g>`;
  }).join("");
  const tracks = L.edges.flatMap((e) => {
    const ls = [...e.lines].sort((a, b) => tIdx.get(a) - tIdx.get(b));
    const first = e.a.idx < e.b.idx ? e.a : e.b, travelled = first.total > 0 && first.done === first.total;
    return ls.map((t, k) => `<path class="track${travelled ? " travelled" : ""}${e.a.extra || e.b.extra ? " dashed" : ""}" data-theme="${t}"
      style="--c:${color(t)}" d="${roundedPath(offsetLine(e.pts, (k - (ls.length - 1) / 2) * CITY.GAP))}"/>`);
  }).join("");
  const route = DATA.levels.map((l) => {
    const st = L.stations.filter((s) => s.level === l && !s.extra);
    if (st.length < 2) return "";
    const d = st.map((s, k) => (k ? `L${s.x} ${s.y}` : `M${s.x} ${s.y}`)).join(" ");
    return `<path class="route" data-level="${l.key}" d="${d}"/>`;
  }).join("");
  const stations = L.stations.map((s) => {
    const ix = s.lines.length > 1, r = s.extra ? CITY.R - 4 : CITY.R;
    const cls = ["st", ix && "ix", s.extra && "extra", s.done === s.total && "complete",
      s.key === mapState.selected && "sel", next === s && "next"].filter(Boolean).join(" ");
    const lb = s.label, anchor = { e: "start", ne: "start", se: "start", w: "end", nw: "end", sw: "end" }[lb.side] || "middle";
    const lx = anchor === "start" ? lb.x0 + 2 : anchor === "end" ? lb.x1 - 2 : (lb.x0 + lb.x1) / 2;
    const label = lb.lines.map((ln, k) => `<tspan x="${lx}" dy="${k ? 13 : 0}">${esc(ln)}</tspan>`).join("");
    const what = s.extra ? "Extra lessons" : `Unit ${s.u.seq}`;
    const names = s.lines.map((k) => DATA.themes[tIdx.get(k)].name).join(" & ");
    return `<g class="${cls}" data-st="${esc(s.key)}" data-theme="${s.lines.join(" ")}" style="--c:${color(s.theme)}" tabindex="0" role="button"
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
    return `<button class="mrow${mapState.focus === t.key ? " on" : ""}" data-focus="${t.key}" style="--c:${color(t.key)}"
        title="Show only this line" aria-pressed="${mapState.focus === t.key}">
      <span class="swatch"></span><span>${esc(t.name)}<small>${countWatched(ids)}/${ids.length}</small></span></button>`;
  }).join("");

  return metroFrame(L, next, z < 0.6, `<svg class="metro-svg city-svg" width="${L.W}" height="${L.H}" viewBox="0 0 ${L.W} ${L.H}" role="img" aria-label="City metro map of the units">
        ${districts}<g class="routes">${route}</g>${tracks}${stations}</svg>`,
    `<span><svg width="22" height="22"><circle cx="11" cy="11" r="9" class="lg-ix"/><circle cx="11" cy="11" r="5" class="lg-ring"/></svg>interchange: a unit on two lines</span>`,
    `<div class="city-lines" role="group" aria-label="Lines">${legend}</div>`);
}

function metroPanel(s, L) {
  const theme = DATA.themes.find((t) => t.key === s.theme);
  const tname = (k) => DATA.themes.find((t) => t.key === k).name;
  const tcolor = (k) => `var(--t${DATA.themes.findIndex((t) => t.key === k) + 1})`;
  const nav = (x, dir, label) => x
    ? `<button class="nav" data-st="${esc(x.key)}"><small>${dir === -1 ? "← " : ""}${esc(label)}${dir === 1 ? " →" : ""}</small>${esc(x.u.title)}<em>${esc(x.level.name)}</em></button>`
    : `<span class="nav none"></span>`;
  const nextId = s.u.videos.find((id) => !watched.has(id));
  const what = s.extra ? "Extra lessons" : `Unit ${s.u.seq}`;
  return `<aside class="metro-panel" style="--c:var(--t${DATA.themes.indexOf(theme) + 1})" aria-label="Unit details">
    <div class="mp-head">
      <span class="mp-theme">${s.lines.map((k) => `<span class="swatch" style="--c:${tcolor(k)}"></span>`).join("")}
        ${s.lines.length > 1 ? `Interchange · ${s.lines.map((k) => esc(tname(k))).join(" & ")}` : `${esc(theme.name)} line`}</span>
      <button class="icon" data-metro="close" aria-label="Close">✕</button>
    </div>
    <div class="mp-kicker">${esc(s.level.name)} · ${esc(what)}</div>
    <h3>${esc(s.u.title)}</h3>
    <div class="mp-stats">${s.done}/${s.total} watched · ${fmtHours(sumDur(s.u.videos))}</div>
    <div class="bar"><span style="width:${pct(s.done, s.total)}%"></span></div>
    <div class="mp-actions">
      ${nextId ? `<button data-play="${esc(nextId)}" data-queue="${esc(s.u.videos.join(","))}">${s.done ? "Continue" : "Start"}</button>` : "<strong>Unit complete ✓</strong>"}
      <a href="#${s.level.key}" data-goto-unit="${esc(s.key)}">Open in ${esc(s.level.name)}</a>
    </div>
    <ol class="videos" data-queue="${esc(s.u.videos.join(","))}">${s.u.videos.map((id, i) => videoRow(id, i + 1, nextId)).join("")}</ol>
    <div class="mp-nav">${s.lines.map((k) => {
      const line = L.line(k), li = line.indexOf(s);
      if (li < 0) return s.anchor ? `<h4><span class="swatch" style="--c:${tcolor(k)}"></span> A branch of the ${esc(tname(k))} line</h4>
      <div class="nav-pair">${nav(s.anchor, -1, "Branches off")}<span class="nav none"></span></div>` : "";
      return `<h4><span class="swatch" style="--c:${tcolor(k)}"></span> Along the ${esc(tname(k))} line</h4>
      <div class="nav-pair">${nav(line[li - 1], -1, "Before")}${nav(line[li + 1], 1, "After")}</div>`;
    }).join("")}
      <h4>In study order <kbd>←</kbd><kbd>→</kbd></h4>
      <div class="nav-pair">${nav(L.stations[s.idx - 1], -1, "Previous")}${nav(L.stations[s.idx + 1], 1, "Next")}</div>
    </div>
  </aside>`;
}

/* --- metro interactions --- */
const labelW = () => $(".metro-rows")?.offsetWidth || 0;    // the line map's sticky line names column
const headH = () => $(".metro-head")?.getBoundingClientRect().height || 0;   // ...and its sticky level header
const topH = () => { const t = $(".top"); return t && getComputedStyle(t).position === "sticky" ? t.offsetHeight : 0; };
// the map scrolls sideways in its box and up/down with the page
function metroScrollTo(key, smooth = true, vertical = true) {
  const sc = $(".metro-scroll"), g = sc && sc.querySelector(`.st[data-st="${CSS.escape(key)}"]`);
  if (!g) return;
  const c = g.querySelector(".disc"), lw = labelW(), hh = headH();
  const x = lw + c.cx.baseVal.value, y = hh + c.cy.baseVal.value;
  const behavior = smooth ? "smooth" : "auto";
  sc.scrollTo({ left: x - lw - (sc.clientWidth - lw) / 2, behavior });
  if (vertical) {
    const r = c.getBoundingClientRect(), th = topH();
    window.scrollBy({ top: (r.top + r.bottom) / 2 - (th + (innerHeight - th) / 2), behavior });
  }
}
function metroSelect(key, scroll = true) {
  mapState.selected = key;
  mapState.panelScroll = 0;
  render();
  const g = key && $(`.metro .st[data-st="${CSS.escape(key)}"]`);
  if (g && scroll) {
    const sc = $(".metro-scroll"), r = g.getBoundingClientRect(), b = sc.getBoundingClientRect();
    if (r.left < b.left + labelW() || r.right > b.right || r.top < topH() || r.bottom > innerHeight) metroScrollTo(key);
    g.focus({ preventScroll: true });
  }
}
function metroZoom(z, ax, ay) {
  const sc = $(".metro-scroll");
  z = Math.max(0.4, Math.min(2, z));
  if (!sc || z === zoomOf()) return;
  const lw = labelW(), hh = headH();
  const b = sc.getBoundingClientRect();
  const visTop = Math.max(b.top, topH()), visBottom = Math.min(b.bottom, innerHeight);   // the part on screen
  ax = Math.max(ax ?? (sc.clientWidth + lw) / 2, lw); ay = Math.max(ay ?? (visTop + visBottom) / 2 - b.top, hh);
  const k = z / zoomOf();
  // keep the map point under (ax, ay) in place
  const left = (sc.scrollLeft + ax - lw) * k - (ax - lw);
  const pageY = scrollY + (ay - hh) * (k - 1);
  mapState.zooms[mapState.mode] = z;
  mapState.scroll = { left, top: 0, pageY, keep: true };
  render();
}
// theme: one theme key or several, space-separated (an interchange highlights all its lines)
function metroFocus(theme) {
  const want = theme ? theme.split(" ") : [];
  document.querySelectorAll(".metro [data-theme]").forEach((el) =>
    el.classList.toggle("dim", want.length > 0 && !el.dataset.theme.split(" ").some((t) => want.includes(t))));
}
function metroLevel(levelKey) {
  document.querySelectorAll(".metro .route").forEach((el) => el.classList.toggle("hot", el.dataset.level === levelKey));
}

document.addEventListener("click", (e) => {
  const t = e.target;
  const mode = t.closest("[data-map-mode]");
  if (mode) { mapState.mode = mode.dataset.mapMode; render(); return; }
  if (!t.closest(".metro, .metro-bar, .city-lines")) return;
  const st = t.closest("[data-st]");
  if (st) { metroSelect(st.dataset.st === mapState.selected && st.matches("g") ? null : st.dataset.st); return; }
  const f = t.closest("[data-focus]");
  if (f) { mapState.focus = mapState.focus === f.dataset.focus ? null : f.dataset.focus; render(); return; }
  const lvl = t.closest(".lvl");
  if (lvl) {
    const first = $(`.metro .st[data-st^="${CSS.escape(lvl.dataset.level)}:"]`);
    if (first) metroScrollTo(first.dataset.st);
    return;
  }
  const go = t.closest("[data-goto-unit]");
  if (go) { pendingUnit = go.dataset.gotoUnit; openUnits.add(pendingUnit); return; }
  const a = t.closest("[data-metro]");
  if (!a || a.type === "checkbox") return;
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
  if (e.target.matches('[data-metro="route"]')) { mapState.route = e.target.checked; render(); }
});
document.addEventListener("pointerover", (e) => {
  if (!e.target.closest?.(".metro, .city-lines")) return;
  const st = e.target.closest(".st, .mrow");
  metroFocus(st ? st.dataset.theme || st.dataset.focus : mapState.focus);
  const lvl = e.target.closest(".lvl");
  metroLevel(lvl ? lvl.dataset.level : mapState.mode === "metro" ? st?.dataset.st?.split(":")[0] : null);
});
document.addEventListener("pointerleave", (e) => {
  if (e.target.classList?.contains("metro") || e.target.classList?.contains("city-lines")) { metroFocus(mapState.focus); metroLevel(null); }
}, true);
document.addEventListener("keydown", (e) => {
  if (!$(".metro") || $("#player").open || e.target.matches("input, textarea")) return;
  const st = e.target.closest?.(".st, .lvl");
  if (st && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); st.dispatchEvent(new MouseEvent("click", { bubbles: true })); return; }
  if (e.key === "Escape" && mapState.selected) { metroSelect(null); return; }
  if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && mapState.selected) {
    const L = metroLayout(), s = L.byKey.get(mapState.selected);
    const n = s && L.stations[s.idx + (e.key === "ArrowLeft" ? -1 : 1)];
    if (n) { e.preventDefault(); metroSelect(n.key); }
  }
});
// drag to pan with a mouse (touch scrolls natively); Ctrl/⌘+wheel zooms around the pointer
let drag = null;
document.addEventListener("pointerdown", (e) => {
  const sc = e.target.closest?.(".metro-scroll");
  if (!sc || e.pointerType !== "mouse" || e.button !== 0 || e.target.closest(".st, .lvl, .mrow")) return;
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
  const sc = e.target.closest?.(".metro-scroll");
  if (!sc || !(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const b = sc.getBoundingClientRect();
  metroZoom(zoomOf() * (e.deltaY < 0 ? 1.12 : 1 / 1.12), e.clientX - b.left, e.clientY - b.top);
}, { passive: false });

// keep the metro's scroll, panel scroll and focus across re-renders (progress changes re-render the view)
// the zoom at which the map fits the window: the width for the city map, the height for the line map
function fitZoom() {
  const sc = $(".metro-scroll");
  if (mapState.mode === "city") {
    // labels keep their size when zooming, so refine against the real width at each guess
    const avail = sc.clientWidth - 32;            // label widths are estimates: leave a margin
    let z = avail / cityLayout(1).W;
    for (let i = 0; i < 4; i++) z *= avail / cityLayout(z).W;
    return z;
  }
  return (innerHeight - topH() - headH() - 24) / (DATA.themes.length * M.ROW);
}
function metroBeforeRender() {
  const sc = $(".metro-scroll");
  if (sc && !mapState.scroll?.keep) mapState.scroll = { left: sc.scrollLeft, top: sc.scrollTop };
  const p = $(".metro-panel");
  if (p) mapState.panelScroll = p.scrollTop;
}
function metroAfterRender() {
  const sc = $(".metro-scroll");
  if (!sc) return;
  const mode = mapState.mode;
  document.documentElement.style.setProperty("--top-h", `${topH()}px`);   // the station panel sticks below the header
  if (!mapState.centered[mode]) {        // first visit: fit the window (keeping labels readable), then go to the next station
    mapState.centered[mode] = true;
    const fit = Math.max(0.6, Math.min(1, fitZoom()));
    if (Math.abs(fit - zoomOf()) > 0.02) { mapState.zooms[mode] = fit; mapState.centered[mode] = false; render(); return; }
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

/* --- grid: themes x levels --- */
function renderGrid() {
  const themes = DATA.themes || [];
  const levels = DATA.levels;
  const cellUnits = (lvl, theme) => lvl.units.map((u, i) => ({ u, i })).filter(({ u }) => u.theme === theme);
  // the next unit per level = the one holding that level's first unwatched lesson
  const nextUnit = new Map(levels.map((l) => {
    const i = l.units.findIndex((u) => u.status !== "unplaced" && u.videos.some((id) => !watched.has(id)));
    return [l.key, i];
  }));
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

/* ---------- about: how the courses were rebuilt (the archive view) ---------- */
function renderAbout() {
  const plUrl = (id) => `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`;
  const sizes = DATA.levels.map((l) => {
    const off = l.official, n = l.units.filter((u) => u.status !== "unplaced").length;
    const share = off ? Math.round((100 * l.path_hours) / off.hours) : null;
    return `<tr><th scope="row">${esc(l.name)}</th><td>${esc(l.rating)}</td><td>${off ? off.units : "–"}</td><td>${off ? `${off.hours} h` : "–"}</td>
      <td>${off ? off.exercises : "–"}</td><td>${n}</td><td>${l.path_hours.toFixed(1)} h${share != null ? ` <small>(${Math.min(share, 100)}%)</small>` : ""}</td></tr>`;
  }).join("");
  const levels = DATA.levels.map((l) => `
    <h3 class="cat">${esc(l.name)}${l.source_playlist ? ` <a class="pl" href="${plUrl(l.source_playlist)}" target="_blank" rel="noopener">level playlist</a>` : ""}</h3>
    <div class="arch-scroll"><table class="arch"><thead><tr><th>Here</th><th>Original</th><th>Unit</th><th>Source</th><th>Lessons</th></tr></thead><tbody>
    ${l.units.map((u) => `<tr>
      <td>${u.status === "unplaced" ? "Extra" : u.seq}</td>
      <td>${u.number != null ? `Unit ${u.number}` : u.guessed_number != null ? `<span title="our guess">~${u.guessed_number}</span>` : "–"}</td>
      <td><strong>${esc(u.title)}</strong>${u.note ? `<small class="arch-note">${esc(u.note)}</small>` : ""}</td>
      <td><span class="badge ${u.status}">${STATUS[u.status]}</span>${u.source_playlist ? ` <a href="${plUrl(u.source_playlist)}" target="_blank" rel="noopener">playlist</a>` : ""}</td>
      <td>${u.videos.length} · ${fmtHours(sumDur(u.videos))}</td></tr>`).join("")}
    </tbody></table></div>`).join("");
  return `<div class="level-head"><h2>About</h2><span class="stats">How these courses were rebuilt</span></div>
    <div class="about">
      <p>ChessFactor organised its video lessons into learning paths by rating, each split into numbered units, with
        interactive exercises in between. The site is no longer online, but most lessons are still free on
        <a href="https://www.youtube.com/@Chessfactor" target="_blank" rel="noopener">its YouTube channel</a>.
        This site rebuilds the paths from those videos.</p>
      <p>Some units come straight from an official unit playlist, with ChessFactor's own content and order. The others
        we <strong>reconstructed</strong>: the level playlists list lessons in release order, not in course order, so we
        grouped them into units from their titles and series, and their order is our best guess. In the courses,
        units are simply numbered 1, 2, 3… in each level; the tables below give their original (or guessed) numbers.
        Not every lesson of the original paths was published on YouTube, and the exercises are lost.</p>
      <p>The order of reconstructed units is a guess. The public release on YouTube did not follow unit numbers
        (the Beginner path, whose numbers are all known, came out as units 2, 1, 4, 3, 6, 9, 8, 10, 5, 7). Some
        units were found as unlisted videos in a coach's playlist; those are placed after the unit that precedes
        them there. A few lessons sit in another level than their level playlist, to keep a series
        or a coach's lessons together; the unit notes below say why. The missing hours are video that never reached YouTube, not exercises: Beginner's 18.5 h of
        video are all here although it also had 600 exercises.</p>
      <p>The themes of the map, and which units count as interchanges between two themes, are our own tagging.
        Sources, curation and code: <a href="https://github.com/rmarquis/chessfactor" target="_blank" rel="noopener">github.com/rmarquis/chessfactor</a>.</p>
      <h3 class="cat">The original paths</h3>
      <p class="arch-cap">As published on chessfactor.com (Wayback Machine snapshots, 2019–2024), and what is on YouTube today.</p>
      <div class="arch-scroll"><table class="arch"><thead><tr><th>Path</th><th>Rating</th><th>Units</th><th>Video</th><th>Exercises</th>
        <th>Units here</th><th>Video here</th></tr></thead><tbody>${sizes}</tbody></table></div>
      <p class="arch-cap"><span class="badge confirmed">Official unit</span> taken as-is from a ChessFactor unit playlist ·
        <span class="badge inferred">Reconstructed</span> grouped by us · <span class="badge unplaced">Extra</span> level lessons that fit no unit</p>
      ${levels}
    </div>`;
}

function currentRoute() {
  const h = location.hash.slice(1);
  return DATA.levels.some((l) => l.key === h) || h === "topics" || h === "map" || h === "about" ? h : "map";
}

function render() {
  const route = currentRoute();
  const q = $("#search").value.trim();
  $("#tabs").innerHTML = `<a href="#map" ${!q && route === "map" ? 'aria-current="page"' : ""}>Map</a>`
    + DATA.levels.map((l) => {
      const ids = l.units.flatMap((u) => u.videos);
      return `<a href="#${l.key}" ${!q && route === l.key ? 'aria-current="page"' : ""}>${esc(l.name)}<small>${pct(countWatched(ids), ids.length)}%</small></a>`;
    }).join("")
    + `<a href="#topics" ${!q && route === "topics" ? 'aria-current="page"' : ""}>Topics</a>`
    + `<a href="#about" ${!q && route === "about" ? 'aria-current="page"' : ""}>About</a>`;
  renderProgress();
  const scroll = window.scrollY;
  metroBeforeRender();
  $("#view").classList.toggle("wide", !q && route === "map");
  $("#view").innerHTML = q ? renderSearch(q) : route === "topics" ? renderTopics() : route === "map" ? renderMap() : route === "about" ? renderAbout()
    : renderLevel(DATA.levels.find((l) => l.key === route));
  window.scrollTo(0, scroll);
  metroAfterRender();
  if (pendingUnit) {                      // arriving from the map: open and show the chosen unit
    const el = document.querySelector(`details.unit[data-key="${CSS.escape(pendingUnit)}"]`);
    pendingUnit = null;
    if (el) { el.open = true; el.scrollIntoView({ block: "start" }); window.scrollBy(0, -$(".top").offsetHeight - 8); }
  }
}

/* ---------- player ---------- */
function play(id, ids) {
  queue = ids && ids.length ? ids : [id];
  queuePos = queue.indexOf(id);
  const v = DATA.videos[id];
  $("#player-title").textContent = splitTitle(v).main;
  $("#player-frame").src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
  $("#player-yt").href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const last = queuePos === queue.length - 1;
  $("#player-done").textContent = last ? "Mark watched" : "Mark watched & next";
  const dlg = $("#player");
  if (!dlg.open) dlg.showModal();
}
function closePlayer() { $("#player-frame").src = "about:blank"; if ($("#player").open) $("#player").close(); render(); }

/* ---------- events ---------- */
document.addEventListener("click", (e) => {
  const chipEl = e.target.closest("a.chip[data-unit]");
  if (chipEl) { pendingUnit = chipEl.dataset.unit; openUnits.add(pendingUnit); return; }   // the href switches level
  const p = e.target.closest("[data-play]");
  if (!p) return;
  const id = p.dataset.play;
  let ids;
  if (p.hasAttribute("data-continue")) {
    const level = DATA.levels.find((l) => l.key === currentRoute());
    ids = level.units.flatMap((u) => u.videos);
  } else {
    ids = (p.closest("[data-queue]")?.dataset.queue || "").split(",").filter(Boolean);
  }
  play(id, ids);
});
document.addEventListener("change", (e) => {
  if (e.target.matches('ol.videos input[type="checkbox"]')) {
    const id = e.target.closest("li").dataset.id;
    e.target.checked ? watched.add(id) : watched.delete(id);
    save(); render();
  }
});
document.addEventListener("toggle", (e) => {
  if (e.target.matches?.("details.unit")) {
    const k = e.target.dataset.key;
    e.target.open ? openUnits.add(k) : openUnits.delete(k);
  }
}, true);
$("#player-close").addEventListener("click", closePlayer);
$("#player").addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });
$("#player-done").addEventListener("click", () => {
  watched.add(queue[queuePos]); save();
  const next = queue.slice(queuePos + 1).find((id) => !watched.has(id));
  next ? play(next, queue) : closePlayer();
});
/* ---------- progress menu: count, backup hint, export / import ---------- */
// The last export ({ at: ISO date, ids: [...] }) decides the hint: a dot on the button once enough
// lessons are not in any export and the last one (if any) is old.
const EXPORT_STORE = "chesspaths.lastExport.v1";
const HINT_MIN_UNSAVED = 5, HINT_MIN_DAYS = 7;
const lastExport = () => { try { return JSON.parse(localStorage.getItem(EXPORT_STORE)); } catch { return null; } };
function renderProgress() {
  const last = lastExport();
  const inExport = new Set(last?.ids || []);
  const unsaved = [...watched].filter((id) => !inExport.has(id)).length;
  const days = last ? (Date.now() - Date.parse(last.at)) / 864e5 : Infinity;
  const hint = unsaved >= HINT_MIN_UNSAVED && days >= HINT_MIN_DAYS;
  $("#progress-count").textContent = `✓ ${watched.size} watched`;
  $("#hint-dot").hidden = !hint;
  $("#progress-btn").setAttribute("aria-label", `Your progress: ${watched.size} lessons watched${hint ? ", not backed up recently" : ""}`);
  const when = days < 1 ? "today" : days < 2 ? "yesterday" : `${Math.floor(days)} days ago`;
  const status = $("#backup-status");
  status.textContent = !last ? (watched.size ? "Never exported." : "Nothing to back up yet.")
    : `Last export: ${when}` + (unsaved ? ` · ${unsaved} lesson${unsaved === 1 ? "" : "s"} watched since` : " · up to date");
  status.classList.toggle("stale", hint);
}
function toggleProgress(open = $("#progress-panel").hidden) {
  $("#progress-panel").hidden = !open;
  $("#progress-btn").setAttribute("aria-expanded", open);
}
$("#progress-btn").addEventListener("click", () => toggleProgress());
document.addEventListener("click", (e) => { if (!e.target.closest(".progress-menu")) toggleProgress(false); });
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("#progress-panel").hidden) { toggleProgress(false); $("#progress-btn").focus(); }
});

const VIDEO_ID = /^[\w-]{11}$/;
function flash(msg, isError = false) {
  const el = $("#progress-msg");
  el.textContent = msg;
  el.classList.toggle("error", isError);
  clearTimeout(flash.t);
  flash.t = setTimeout(() => (el.textContent = ""), 6000);
}
$("#export").addEventListener("click", () => {
  const data = { app: "chess-learning-paths", version: 1, exported: new Date().toISOString(), watched: [...watched].sort() };
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `chess-paths-progress-${data.exported.slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  localStorage.setItem(EXPORT_STORE, JSON.stringify({ at: data.exported, ids: data.watched }));
  renderProgress();
  flash(`Exported ${watched.size} watched lessons.`);
});
$("#import").addEventListener("click", () => $("#import-file").click());
$("#import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const ids = Array.isArray(data) ? data : data?.watched;
    if (!Array.isArray(ids)) throw new Error("no 'watched' list found");
    const valid = ids.filter((id) => typeof id === "string" && VIDEO_ID.test(id));
    const added = valid.filter((id) => !watched.has(id));
    added.forEach((id) => watched.add(id));
    save(); render();
    flash(`Imported ${valid.length} lessons (${added.length} new). Existing progress was kept.`);
  } catch (err) {
    flash(`Import failed: ${err.message}`, true);
  }
});
$("#search").addEventListener("input", render);
window.addEventListener("hashchange", () => { $("#search").value = ""; window.scrollTo(0, 0); render(); });

fetch("data/paths.json")
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((d) => {
    for (const l of d.levels) {             // display numbers: 1..n per level, in curriculum order
      let n = 0;
      for (const u of l.units) if (u.status !== "unplaced") u.seq = ++n;
    }
    DATA = d; render();
  })
  .catch((err) => {
    $("#view").innerHTML = `<p class="empty">Could not load data/paths.json (${esc(err.message)}).
      Serve this folder over HTTP, e.g. <code>uv run python -m http.server -d site</code>.</p>`;
  });
