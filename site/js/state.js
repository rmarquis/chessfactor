// Shared state: the loaded data, the watched lessons, which units are open, and a way to re-render.

const STORE = "chesspaths.watched.v1";
const STUDYING = "chesspaths.studying.v1";   // the key of the level last studied, see studyLevel()

/** data/paths.json. Loaded once at start-up, before the first render, so every view can rely on it. */
export let DATA = /** @type {PathsData} */ (/** @type {unknown} */ (null));

/** @param {PathsData} d */
export function setData(d) {
  for (const l of d.levels) {             // display numbers: 1..n per level, in curriculum order
    let n = 0;
    for (const u of l.units) u.seq = ++n;
  }
  DATA = d;
}

/** @returns {string[]} */
function loadWatched() {
  try {
    const ids = JSON.parse(localStorage.getItem(STORE) || "[]");
    return Array.isArray(ids) ? ids.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}
/** Ids of the watched lessons, saved in this browser. @type {Set<string>} */
export const watched = new Set(loadWatched());
export const save = () => localStorage.setItem(STORE, JSON.stringify([...watched]));

/** The key of the level last studied, or null. */
export function getStudying() {
  try { return localStorage.getItem(STUDYING); } catch { return null; }
}

/**
 * Remember the level being studied: called when a lesson is played or ticked from a level page, a map
 * station or the home page's Continue card (not from a topic track or search, even for a lesson that is
 * also on a level's path), and on import when this browser has none.
 * @param {string} key
 */
export function setStudying(key) {
  try { localStorage.setItem(STUDYING, key); } catch { /* storage full or blocked: fall back to the rule below */ }
}

/**
 * The level being studied, for the home page's Continue and the map's "Where am I?": the level last
 * studied while it is unfinished; else the first level started and not finished; else the first
 * unfinished one. Undefined when every level is complete.
 * @returns {Level | undefined}
 */
export function studyLevel() {
  const unfinished = DATA.levels.map((l) => ({ l, ids: l.units.flatMap((u) => u.videos) }))
    .filter(({ ids }) => countWatched(ids) < ids.length);
  const saved = getStudying();
  return (unfinished.find(({ l }) => l.key === saved) || unfinished.find(({ ids }) => countWatched(ids) > 0) || unfinished[0])?.l;
}

/** Keys of the unit cards the user has expanded. @type {Set<string>} */
export const openUnits = new Set();

/**
 * Where to scroll on the next render, arriving from the map: a unit card to open, or a topic category.
 * @type {{ unit: string | null, cat: string | null }}
 */
export const pending = { unit: null, cat: null };

/** @param {string[]} ids */
export const sumDur = (ids) => ids.reduce((t, id) => t + (DATA.videos[id]?.duration || 0), 0);
/** @param {string[]} ids */
export const countWatched = (ids) => ids.filter((id) => watched.has(id)).length;
/** Every lesson of the level's path is watched: its piece is shown filled in. @param {Level} l */
export const levelDone = (l) => l.units.every((u) => u.videos.every((id) => watched.has(id)));

let renderer = () => {};
/** @param {() => void} fn */
export function setRenderer(fn) { renderer = fn; }
/** Re-render the current view. main.js registers the renderer, so the views need not import it (no import cycles). */
export function rerender() { renderer(); }
