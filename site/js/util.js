// DOM access, escaping and formatting helpers shared by every view.

/**
 * An element of the page, checked at start-up: a missing or mistyped element fails here, by name.
 * @template {HTMLElement} T
 * @param {string} id
 * @param {{ new (): T; readonly name?: string }} type
 * @returns {T}
 */
function byId(id, type) {
  const el = document.getElementById(id);
  if (!(el instanceof type)) throw new Error(`index.html: #${id} is missing or not a ${type.name}`);
  return el;
}

/** The fixed elements of index.html. Modules load after the page is parsed, so they all exist. */
export const ui = {
  view: byId("view", HTMLElement),
  tabs: byId("tabs", HTMLElement),
  search: byId("search", HTMLInputElement),
  player: byId("player", HTMLDialogElement),
  playerTitle: byId("player-title", HTMLElement),
  playerFrame: byId("player-frame", HTMLIFrameElement),
  playerYt: byId("player-yt", HTMLAnchorElement),
  playerDone: byId("player-done", HTMLButtonElement),
  playerClose: byId("player-close", HTMLButtonElement),
  progressBtn: byId("progress-btn", HTMLButtonElement),
  progressCount: byId("progress-count", HTMLElement),
  progressPanel: byId("progress-panel", HTMLElement),
  progressMsg: byId("progress-msg", HTMLElement),
  hintDot: byId("hint-dot", HTMLElement),
  backupStatus: byId("backup-status", HTMLElement),
  exportBtn: byId("export", HTMLButtonElement),
  importBtn: byId("import", HTMLButtonElement),
  importFile: byId("import-file", HTMLInputElement),
};

/**
 * An HTML element that may or may not be on the page (views come and go).
 * @param {string} sel
 * @returns {HTMLElement | null}
 */
export function $(sel) {
  const el = document.querySelector(sel);
  return el instanceof HTMLElement ? el : null;
}

/**
 * The nearest element, from the event's target up, that matches `sel`. HTML and SVG elements both
 * have `dataset`, which is what the event handlers read.
 * @param {Event} e
 * @param {string} sel
 * @returns {HTMLElement | SVGElement | null}
 */
export function closest(e, sel) {
  const el = e.target instanceof Element ? e.target.closest(sel) : null;
  return el instanceof HTMLElement || el instanceof SVGElement ? el : null;
}

/** @type {Record<string, string>} */
const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/**
 * Escape text for HTML (content and attribute values).
 * @param {unknown} s
 */
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

/** @param {number | null | undefined} s seconds */
export function fmtDur(s) {
  if (!s) return "";
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
}
/** @param {number} s seconds */
export function fmtHours(s) { const h = s / 3600; return h >= 1 ? `${h.toFixed(1)} h` : `${Math.round(s / 60)} min`; }
/** @param {number} a @param {number} b */
export const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);

// Title parts that repeat what the page already shows (level, video format, the coach's name).
const DROP = /^(beginner|improver|intermediate|advanced)( level)?$|^[23]d( reupload)?$|^(gm|im|fm|wgm|wim) /i;
/**
 * A YouTube title as a main line and a subtitle (coach and up to two tags).
 * @param {Video} v
 */
export function splitTitle(v) {
  const parts = v.title.split("|").map((s) => s.trim()).filter(Boolean);
  const main = parts.shift() || v.title;
  const tags = parts.filter((p) => !DROP.test(p)).slice(0, 2);
  return { main, sub: [v.coach, ...tags].filter(Boolean).join(" · ") };
}
