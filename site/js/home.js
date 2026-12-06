// Home: the landing page. A short pitch, three ways in (continue or start, the map, the topic tracks)
// and a level chooser. The header stays above it, as on every page.
import { DATA, watched, sumDur, countWatched } from "./state.js";
import { $, closest, esc, fmtHours, pct, splitTitle } from "./util.js";

/** What each level covers, for the level chooser (by level key; a level without one shows none). @type {Record<string, string>} */
const LEVEL_BLURB = {
  elementary: "New to chess: the rules and first playing skills.",
  beginner: "Board vision, basic tactics, opening principles and first plans.",
  improver: "Tactical patterns, open files, pawn structures, evaluation.",
  intermediate: "Attack and defense, strategic exchanges, master games.",
  advanced: "Pawn structures, minor pieces, endgame strategy.",
};

/** @param {Level} l the lessons of a level's path (Extra groups excluded) */
const pathIds = (l) => l.units.filter((u) => u.status !== "unplaced").flatMap((u) => u.videos);

/**
 * The lesson to watch next: in the level being studied (the last one started and not finished, else the
 * first unfinished), the first unwatched lesson. Same rule as the map's "Where am I?".
 */
function nextLesson() {
  const lv = DATA.levels.map((l) => ({ l, ids: pathIds(l) }));
  const started = lv.filter(({ ids }) => countWatched(ids) > 0 && countWatched(ids) < ids.length);
  const cur = started[started.length - 1] || lv.find(({ ids }) => countWatched(ids) < ids.length);
  if (!cur) return null;
  const unit = cur.l.units.find((u) => u.status !== "unplaced" && u.videos.some((id) => !watched.has(id)));
  const id = unit?.videos.find((id) => !watched.has(id));
  return unit && id ? { level: cur.l, unit, id, started: countWatched(cur.ids) > 0 } : null;
}

// Small line icons for the three cards (stroke = currentColor).
const ICON = {
  play: `<path d="M9 7.5v9l7.5-4.5z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9.5"/>`,
  map: `<path d="M5 18V8l4-4h6"/><path d="M5 12h9l5 5"/><circle cx="5" cy="18" r="2.2" fill="var(--card)"/><circle cx="15" cy="4" r="2.2" fill="var(--card)"/><circle cx="19" cy="17" r="2.2" fill="var(--card)"/>`,
  list: `<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor"/>`,
};
/** @param {keyof typeof ICON} name */
const icon = (name) => `<svg class="home-icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor"
  stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICON[name]}</svg>`;

export function renderHome() {
  const all = DATA.levels.flatMap(pathIds);
  const coaches = new Set(all.map((id) => DATA.videos[id]?.coach).filter(Boolean));
  const next = nextLesson();

  // 1. continue where you left off, or start
  const go = next?.started
    ? `<button class="home-card primary" data-play="${esc(next.id)}" data-queue="${esc(next.level.units.flatMap((u) => u.videos).join(","))}">
        ${icon("play")}<strong>Continue</strong>
        <span>${esc(next.level.name)} · Unit ${next.unit.seq}: ${esc(next.unit.title)}</span>
        <small>Next: ${esc(splitTitle(DATA.videos[next.id]).main)}</small></button>`
    : next
      ? `<button class="home-card primary" data-home-levels>
        ${icon("play")}<strong>Start learning</strong>
        <span>Pick your level below, or begin with ${esc(next.level.name)}.</span>
        <small>Your progress is saved in this browser.</small></button>`
      : `<a class="home-card primary" href="#map">${icon("play")}<strong>All levels complete 🎉</strong>
        <span>Every lesson of the paths is watched.</span><small>Revisit any unit from the map.</small></a>`;

  const levels = DATA.levels.map((l, i) => {
    const ids = pathIds(l), done = countWatched(ids);
    return `<a class="home-level" href="#${l.key}">
      <span class="home-level-n">${i + 1}</span>
      <strong>${esc(l.name)}</strong><span class="home-level-rating">${esc(l.rating)}</span>
      ${LEVEL_BLURB[l.key] ? `<span class="home-level-blurb">${esc(LEVEL_BLURB[l.key])}</span>` : ""}
      <small>${ids.length} lessons · ${fmtHours(sumDur(ids))}${done ? ` · ${pct(done, ids.length)}% watched` : ""}</small>
      <span class="bar"><span style="width:${pct(done, ids.length)}%"></span></span></a>`;
  }).join("");

  return `<div class="home">
    <p class="home-pitch">${DATA.levels.length} levels, from your first moves to 1600+: <strong>${all.length} video lessons</strong>
      (${fmtHours(sumDur(all))}) by ${coaches.size} titled coaches, in the order ChessFactor taught them. Free, with no account:
      watch on the page and tick off what you have seen.</p>
    <div class="home-cards">
      ${go}
      <a class="home-card" href="#map">${icon("map")}<strong>Explore the map</strong>
        <span>Every unit as a metro station: themes are lines, levels are districts.</span><small>See the whole curriculum at a glance.</small></a>
      <a class="home-card" href="#topics">${icon("list")}<strong>Topic tracks</strong>
        <span>${DATA.topics.length} more playlists: openings, strategy, tactics, endgames.</span><small>Outside the level paths.</small></a>
    </div>
    <h2 class="home-h" id="home-levels">Choose your level</h2>
    <div class="home-levels">${levels}</div>
  </div>`;
}

/** Install the home page's event handlers (once, at start-up). */
export function initHome() {
  document.addEventListener("click", (e) => {
    if (!closest(e, "[data-home-levels]")) return;
    const el = document.getElementById("home-levels"), top = $(".top");
    if (!el) return;
    const covered = top && getComputedStyle(top).position === "sticky" ? top.offsetHeight : 0;   // under the header
    window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - covered - 12, behavior: "smooth" });
  });
}
