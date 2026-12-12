// The progress menu (header, upper right): the watched count, a backup hint, export and import.
import { DATA, watched, save, rerender, getStudying, setStudying } from "./state.js";
import { ui } from "./util.js";
import { icon } from "./icons.js";

// The last export ({ at: ISO date, ids: [...] }) decides the hint: a dot on the button once enough
// lessons are not in any export and the last one (if any) is old.
const EXPORT_STORE = "chesspaths.lastExport.v1";
const HINT_MIN_UNSAVED = 5, HINT_MIN_DAYS = 7;
const VIDEO_ID = /^[\w-]{11}$/;

/** @returns {LastExport | null} */
function lastExport() {
  try {
    const v = JSON.parse(localStorage.getItem(EXPORT_STORE) || "null");
    return v && typeof v.at === "string" && Array.isArray(v.ids) ? v : null;
  } catch {
    return null;
  }
}

export function renderProgress() {
  const last = lastExport();
  const inExport = new Set(last?.ids || []);
  const unsaved = [...watched].filter((id) => !inExport.has(id)).length;
  const days = last ? (Date.now() - Date.parse(last.at)) / 864e5 : Infinity;
  const hint = unsaved >= HINT_MIN_UNSAVED && days >= HINT_MIN_DAYS;
  ui.progressCount.innerHTML = `${icon("check")}${watched.size} watched`;
  ui.hintDot.hidden = !hint;
  ui.progressBtn.setAttribute("aria-label", `Your progress: ${watched.size} lessons watched${hint ? ", not backed up recently" : ""}`);
  const when = days < 1 ? "today" : days < 2 ? "yesterday" : `${Math.floor(days)} days ago`;
  const status = ui.backupStatus;
  status.textContent = !last ? (watched.size ? "Never exported." : "Nothing to back up yet.")
    : `Last export: ${when}` + (unsaved ? ` · ${unsaved} lesson${unsaved === 1 ? "" : "s"} watched since` : " · up to date");
  status.classList.toggle("stale", hint);
}

function toggleProgress(open = ui.progressPanel.hidden) {
  ui.progressPanel.hidden = !open;
  ui.progressBtn.setAttribute("aria-expanded", String(open));
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let flashTimer;
/** A message under the export / import buttons, for a few seconds. @param {string} msg */
function flash(msg, isError = false) {
  const el = ui.progressMsg;
  el.textContent = msg;
  el.classList.toggle("error", isError);
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => (el.textContent = ""), 6000);
}

function exportProgress() {
  /** @type {ProgressFile} */
  const data = { app: "chess-learning-paths", version: 1, exported: new Date().toISOString(), watched: [...watched].sort() };
  const studying = getStudying();
  if (studying) data.studying = studying;
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: `chess-paths-progress-${data.exported.slice(0, 10)}.json` });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  /** @type {LastExport} */
  const record = { at: data.exported, ids: data.watched };
  localStorage.setItem(EXPORT_STORE, JSON.stringify(record));
  renderProgress();
  flash(`Exported ${watched.size} watched lessons.`);
}

/** Add the lessons of an exported file (or a bare list of ids) to the watched ones. @param {File} file */
async function importProgress(file) {
  try {
    const data = JSON.parse(await file.text());
    const ids = Array.isArray(data) ? data : data?.watched;
    if (!Array.isArray(ids)) throw new Error("no 'watched' list found");
    /** @type {string[]} */
    const valid = ids.filter((id) => typeof id === "string" && VIDEO_ID.test(id));
    const added = valid.filter((id) => !watched.has(id));
    added.forEach((id) => watched.add(id));
    // the level being studied: taken from the file only when this browser has none (existing progress is kept)
    const st = data?.studying;
    if (!getStudying() && typeof st === "string" && DATA.levels.some((l) => l.key === st)) setStudying(st);
    save(); rerender();
    flash(`Imported ${valid.length} lessons (${added.length} new). Existing progress was kept.`);
  } catch (err) {
    flash(`Import failed: ${err instanceof Error ? err.message : String(err)}`, true);
  }
}

/** Install the progress menu's event handlers (once, at start-up). */
export function initProgress() {
  ui.progressBtn.addEventListener("click", () => toggleProgress());
  document.addEventListener("click", (e) => {
    if (!(e.target instanceof Element && e.target.closest(".progress-menu"))) toggleProgress(false);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !ui.progressPanel.hidden) { toggleProgress(false); ui.progressBtn.focus(); }
  });
  ui.exportBtn.addEventListener("click", exportProgress);
  ui.importBtn.addEventListener("click", () => ui.importFile.click());
  ui.importFile.addEventListener("change", () => {
    const file = ui.importFile.files?.[0];
    ui.importFile.value = "";
    if (file) importProgress(file);
  });
}
