// The course views: a level's units, the topic tracks, and search results.
import { DATA, watched, openUnits, sumDur, countWatched, levelDone } from "./state.js";
import { esc, fmtDur, fmtHours, pct, splitTitle } from "./util.js";
import { icon, levelMark } from "./icons.js";
import { bulkRow, bulkMenu } from "./bulk.js";

/**
 * One lesson row.
 * @param {string} id
 * @param {number} i position shown in the list
 * @param {string | null | undefined} nextId the lesson to watch next, highlighted
 */
export function videoRow(id, i, nextId) {
  const v = DATA.videos[id];
  const t = splitTitle(v);
  const cls = [watched.has(id) && "watched", id === nextId && "next"].filter(Boolean).join(" ");
  return `<li class="${cls}" data-id="${esc(id)}">
    <span class="idx">${i}</span>
    <input type="checkbox" ${watched.has(id) ? "checked" : ""} aria-label="Watched">
    <button class="v-title" data-play="${esc(id)}">${icon("triangle", "v-play")}<span class="v-text">${esc(t.main)}<span class="v-sub">${esc(t.sub)}</span></span></button>
    <span class="dur">${fmtDur(v.duration)}</span>
  </li>`;
}

/**
 * A unit's progress, as on the map's stations: a ring that fills as lessons are watched, around a label.
 * @param {number} done @param {number} total @param {string} label
 */
function progressRing(done, total, label) {
  const r = 16, c = 2 * Math.PI * r, f = total ? done / total : 0;
  return `<svg class="ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="ring-track" cx="20" cy="20" r="${r}"/>${f
    ? `<circle class="ring-fill" cx="20" cy="20" r="${r}" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 20 20)"/>` : ""}
    <text x="20" y="24.5">${esc(label)}</text></svg>`;
}

/**
 * A collapsible card of lessons (a unit or a topic track).
 * @param {string} key remembers whether the card is open
 * @param {{ mark: string, kicker: string, title: string }} head the ring's label, a word before the counts, the title
 * @param {string} note
 * @param {string[]} ids
 * @param {string | null | undefined} nextId
 */
function unitBlock(key, head, note, ids, nextId) {
  const done = countWatched(ids), here = nextId != null && ids.includes(nextId);
  const isOpen = openUnits.has(key) || here;
  const cls = ["unit", done === ids.length && "complete", here && "current"].filter(Boolean).join(" ");
  return `<details class="${cls}" data-key="${esc(key)}" ${isOpen ? "open" : ""}>
    <summary>
      ${progressRing(done, ids.length, head.mark)}
      <span class="unit-head"><span class="unit-title">${esc(head.title)}</span>
        <span class="unit-sub">${head.kicker ? `${esc(head.kicker)} · ` : ""}${done}/${ids.length} watched · ${fmtHours(sumDur(ids))}</span></span>
      ${icon("chevron", "unit-chev")}
    </summary>
    ${note ? `<p class="unit-note">${esc(note)}</p>` : ""}
    ${bulkRow(ids)}
    <ol class="videos" data-queue="${esc(ids.join(","))}">${ids.map((id, i) => videoRow(id, i + 1, nextId)).join("")}</ol>
  </details>`;
}

// Units are numbered 1..n per level in the learning views (`seq`, set on load). Where a unit comes from
// (an official playlist, or our reconstruction) and its original number are shown on the About page only.

/** @param {Level} level */
export function renderLevel(level) {
  const all = level.units.flatMap((u) => u.videos);
  const nextId = all.find((id) => !watched.has(id));
  const done = countWatched(all);
  const units = level.units.map((u, i) =>
    unitBlock(`${level.key}:${i}`, { mark: `${u.seq}`, kicker: `Unit ${u.seq}`, title: u.title }, "", u.videos, nextId)).join("");
  // data-level: playing or ticking a lesson here makes this the level being studied (state.js, setStudying)
  return `<div data-level="${esc(level.key)}"><div class="level-head">
      <div class="level-head-main">
        <h2 class="level-title"><span class="level-badge${levelDone(level) ? " done" : ""}">${levelMark(level, DATA.levels.indexOf(level) + 1)}</span>${esc(level.name)} <small class="stats">· rating ${esc(level.rating)}</small></h2>
        <span class="stats">${level.units.length} units · ${all.length} lessons · ${fmtHours(sumDur(all))} · ${done} watched
          <a class="map-link" href="#map">${icon("map")}View on the map</a></span>
      </div>
      <span class="level-go">${nextId ? `<button class="with-ico" data-play="${esc(nextId)}" data-continue>${icon("triangle")}${done ? "Continue" : "Start"}</button>` : `<strong class="level-done">${icon("check")}Level complete</strong>`}</span>
    </div>
    <div class="level-bar-row"><div class="bar level-bar"><span style="width:${pct(done, all.length)}%"></span></div>${bulkMenu(all, level.name)}</div>
    ${units}</div>`;
}

/** The topic categories, in order, with their icons. @type {[string, import("./icons.js").IconName][]} */
export const TOPIC_ORDER = [["Openings", "book"], ["Strategy & Thinking", "bulb"], ["Tactics & Checkmates", "bolt"], ["Endgames", "flag"],
  ["Visualization & Calculation", "eye"], ["Other", "grid"], ["Livestreams", "live"]];

export function renderTopics() {
  /** @type {Map<string, Topic[]>} */
  const byCat = new Map();
  for (const t of DATA.topics) byCat.set(t.category, [...(byCat.get(t.category) ?? []), t]);
  return `<div class="level-head"><h2>Topic tracks</h2>
      <span class="stats">ChessFactor's other playlists, outside the level paths</span></div>` +
    TOPIC_ORDER.map(([c, ic]) => {
      const topics = byCat.get(c);
      if (!topics) return "";
      // one bordered list per category; each track's ring shows its place in the list, as a unit's shows its number
      return `<h3 class="cat" data-cat="${esc(c)}">${icon(ic)}${esc(c)}</h3><div class="unit-list">` + topics.map((t, i) => {
        const ids = t.videos.filter((id) => DATA.videos[id]);
        const nextId = ids.find((id) => !watched.has(id));
        const parts = t.title.split("|").map((s) => s.trim()).filter(Boolean);
        const fmt = parts.find((s) => /^[23]D$/.test(s));       // the same course published in 3D and 2D
        const title = parts[0] + (fmt ? ` · ${fmt}` : "") + (t.first_move ? ` (${t.first_move})` : "");
        return unitBlock(`topic:${t.id}`, { mark: `${i + 1}`, kicker: "", title }, "", ids, openUnits.has(`topic:${t.id}`) ? nextId : null);
      }).join("") + `</div>`;
    }).join("");
}

/** @param {string} q */
export function renderSearch(q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  /** @type {Map<string, string[]>} where each lesson appears */
  const where = new Map();
  /** @param {string} id @param {string} label */
  const addWhere = (id, label) => where.set(id, [...(where.get(id) ?? []), label]);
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
    <details class="unit results" open><summary><span class="unit-head"><span class="unit-title">Results</span></span></summary>
    <ol class="videos" data-queue="${esc(hits.map((v) => v.id).join(","))}">${rows}</ol></details>`;
}
