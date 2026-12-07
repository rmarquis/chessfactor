// Marking many lessons at once: a whole unit or topic track (a checkbox above its lessons) or a whole
// level (the "⋯" menu of the level page). Progress is one set of watched lessons, so a bulk change can
// overwrite ticks made one by one; a notice offers to undo it for a few seconds.
import { watched, countWatched, save, rerender } from "./state.js";
import { closest, esc } from "./util.js";
import { icon } from "./icons.js";

const UNDO_MS = 8000;

/**
 * The "mark all" row above a list of lessons: checked when all are watched, half-checked when some are.
 * @param {string[]} ids
 */
export function bulkRow(ids) {
  const done = countWatched(ids), all = done === ids.length;
  return `<label class="bulk-row"><span class="idx"></span>
    <input type="checkbox" data-bulk="${ids.join(",")}" ${all ? "checked" : ""} ${done && !all ? "data-indeterminate" : ""}>
    <span>${all ? `All ${ids.length} watched` : `Mark all ${ids.length} as watched`}</span></label>`;
}

/**
 * The "⋯" menu of a level page: mark the whole level as watched, or clear its progress.
 * @param {string[]} ids
 * @param {string} name the level's name
 */
export function bulkMenu(ids, name) {
  const done = countWatched(ids);
  return `<details class="more">
    <summary aria-label="More actions for ${esc(name)}" title="More actions">${icon("dots")}</summary>
    <div class="more-menu">
      <button data-bulk-set="1" data-ids="${ids.join(",")}" ${done === ids.length ? "disabled" : ""}>${icon("check")}Mark all ${ids.length} lessons as watched</button>
      <button data-bulk-set="0" data-ids="${ids.join(",")}" ${done ? "" : "disabled"}>${icon("undo")}Clear progress in ${esc(name)}</button>
    </div></details>`;
}

/** Set the half-checked state, which HTML has no attribute for (call after each render). @param {ParentNode} root */
export function bulkAfterRender(root) {
  for (const el of root.querySelectorAll("input[data-indeterminate]")) if (el instanceof HTMLInputElement) el.indeterminate = true;
}

/** @type {HTMLElement | null} */
let toast = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer;
/** @type {(() => void) | null} */
let undo = null;

/** @param {string} msg @param {() => void} onUndo */
function showToast(msg, onUndo) {
  if (!toast) {
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.innerHTML = `<span></span><button class="ghost" data-undo>Undo</button>`;
    document.body.append(toast);
  }
  const text = toast.querySelector("span");
  if (text) text.textContent = msg;
  toast.hidden = false;
  undo = onUndo;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, UNDO_MS);
}
function hideToast() {
  if (toast) toast.hidden = true;
  undo = null;
}

/**
 * Mark lessons as watched (`on`) or not, and offer to undo exactly what changed.
 * @param {string[]} ids @param {boolean} on
 */
function setAll(ids, on) {
  const changed = ids.filter((id) => watched.has(id) !== on);
  if (!changed.length) return;
  /** @param {boolean} v */
  const apply = (v) => { for (const id of changed) v ? watched.add(id) : watched.delete(id); save(); rerender(); };
  apply(on);
  const n = `${changed.length} lesson${changed.length === 1 ? "" : "s"}`;
  showToast(on ? `${n} marked as watched` : `${n} unmarked`, () => apply(!on));
}

/** @param {string | undefined} s */
const idsOf = (s) => (s || "").split(",").filter(Boolean);

/** Install the event handlers (once, at start-up). */
export function initBulk() {
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.dataset.bulk) setAll(idsOf(t.dataset.bulk), t.checked);
  });
  document.addEventListener("click", (e) => {
    if (closest(e, "[data-undo]")) { const u = undo; hideToast(); u?.(); return; }
    const b = closest(e, "[data-bulk-set]");
    // close an open "⋯" menu on any click outside it, or after choosing in it
    for (const m of document.querySelectorAll("details.more[open]")) {
      if (m instanceof HTMLDetailsElement && (b || !(e.target instanceof Node && m.contains(e.target)))) m.open = false;
    }
    if (b) setAll(idsOf(b.dataset.ids), b.dataset.bulkSet === "1");
  });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    for (const m of document.querySelectorAll("details.more[open]")) if (m instanceof HTMLDetailsElement) m.open = false;
  });
}
