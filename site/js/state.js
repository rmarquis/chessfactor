// Shared state: the loaded data, the watched lessons, which units are open, and a way to re-render.

const STORE = "chesspaths.watched.v1";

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

let renderer = () => {};
/** @param {() => void} fn */
export function setRenderer(fn) { renderer = fn; }
/** Re-render the current view. main.js registers the renderer, so the views need not import it (no import cycles). */
export function rerender() { renderer(); }
