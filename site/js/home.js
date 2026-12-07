// Home: the landing page. A dark band with the headline over faint metro lines, three ways in (continue or
// start, the map, the topic tracks) and a level chooser. Kept short on purpose; the header stays above it.
import { DATA, watched, countWatched } from "./state.js";
import { $, closest, esc, pct, splitTitle } from "./util.js";
import { icon as ico, levelMark } from "./icons.js";

/** @param {import("./icons.js").IconName} name */
const icon = (name) => ico(name, "home-icon");

/** A few words on each level, for the level chooser (by level key; a level without one shows none). @type {Record<string, string>} */
const LEVEL_BLURB = {
  elementary: "Rules and first skills",
  beginner: "Tactics and first plans",
  improver: "Patterns and structures",
  intermediate: "Attack, defense, strategy",
  advanced: "Structures and endgames",
};

/** @param {Level} l the lessons of a level's path */
const pathIds = (l) => l.units.flatMap((u) => u.videos);

/**
 * The lesson to watch next: in the level being studied (the last one started and not finished, else the
 * first unfinished), the first unwatched lesson. Same rule as the map's "Where am I?".
 */
function nextLesson() {
  const lv = DATA.levels.map((l) => ({ l, ids: pathIds(l) }));
  const started = lv.filter(({ ids }) => countWatched(ids) > 0 && countWatched(ids) < ids.length);
  const cur = started[started.length - 1] || lv.find(({ ids }) => countWatched(ids) < ids.length);
  if (!cur) return null;
  const unit = cur.l.units.find((u) => u.videos.some((id) => !watched.has(id)));
  const id = unit?.videos.find((id) => !watched.has(id));
  return unit && id ? { level: cur.l, unit, id, started: countWatched(cur.ids) > 0 } : null;
}

// Behind the headline: metro lines in the map's theme colours (the drawing of the link preview image,
// scripts/og_image.html), with a light running along each line now and then.
const METRO = `<svg class="home-metro" viewBox="550 80 705 470" preserveAspectRatio="xMaxYMid meet" aria-hidden="true">
  <g class="home-metro-lines">
    <path style="--c:var(--t1)" d="M760 -20 V140 L860 240 H1300"/>
    <path style="--c:var(--t2)" d="M700 650 V470 L800 370 H960 L1060 270 V-20"/>
    <path style="--c:var(--t3)" d="M1300 520 H1000 L900 420 V280 L860 240"/>
    <path style="--c:var(--t7)" d="M860 650 V560 L960 470 H1300"/>
    <path style="--c:var(--t8)" d="M1160 -20 V160 L1060 270"/>
    <path style="--c:var(--t4)" d="M700 470 H620 L560 530 V650"/>
  </g>
  <g class="home-metro-trains">
    <path style="--delay:0.0s" pathLength="1000" d="M760 -20 V140 L860 240 H1300"/>
    <path style="--delay:-2.3s" pathLength="1000" d="M700 650 V470 L800 370 H960 L1060 270 V-20"/>
    <path style="--delay:-4.6s" pathLength="1000" d="M1300 520 H1000 L900 420 V280 L860 240"/>
    <path style="--delay:-6.9s" pathLength="1000" d="M860 650 V560 L960 470 H1300"/>
    <path style="--delay:-9.2s" pathLength="1000" d="M1160 -20 V160 L1060 270"/>
    <path style="--delay:-11.5s" pathLength="1000" d="M700 470 H620 L560 530 V650"/>
  </g>
  <g class="home-metro-st">
    <circle cx="760" cy="140" r="11"/><circle class="ix" cx="860" cy="240" r="15"/><circle cx="1000" cy="240" r="11"/>
    <circle cx="700" cy="470" r="11"/><circle cx="800" cy="370" r="11"/><circle cx="960" cy="370" r="11"/>
    <circle class="ix" cx="1060" cy="270" r="15"/><circle cx="1060" cy="120" r="11"/>
    <circle class="ix" cx="900" cy="420" r="15"/><circle cx="1000" cy="520" r="11"/><circle cx="1140" cy="520" r="11"/>
    <circle cx="960" cy="470" r="11"/><circle cx="1120" cy="470" r="11"/><circle cx="1160" cy="160" r="11"/>
  </g>
</svg>`;

export function renderHome() {
  // every lesson on the site, once: the level paths and the topic tracks
  const all = [...new Set([...DATA.levels.flatMap(pathIds), ...DATA.topics.flatMap((t) => t.videos)])]
    .filter((id) => DATA.videos[id]);
  const coaches = new Set(all.map((id) => DATA.videos[id].coach).filter(Boolean));
  const top = DATA.levels[DATA.levels.length - 1]?.rating ?? "";
  const next = nextLesson();

  // 1. continue where you left off, or start
  const go = next?.started
    ? `<button class="home-card primary" data-play="${esc(next.id)}" data-queue="${esc(next.level.units.flatMap((u) => u.videos).join(","))}">
        ${icon("play")}<strong>Continue</strong>
        <span>${esc(next.level.name)} · ${esc(next.unit.title)}</span>
        <small>Next: ${esc(splitTitle(DATA.videos[next.id]).main)}</small></button>`
    : next
      ? `<button class="home-card primary" data-home-levels>${icon("play")}<strong>Start learning</strong><span>Pick your level below</span></button>`
      : `<a class="home-card primary" href="#map">${icon("play")}<strong>All levels complete 🎉</strong><span>Revisit any unit from the map</span></a>`;

  const levels = DATA.levels.map((l, i) => {
    const ids = pathIds(l), done = countWatched(ids);
    return `<a class="home-level" href="#${l.key}">
      <span class="home-level-n">${levelMark(l, i + 1)}</span>
      <span class="home-level-k">${String(i + 1).padStart(2, "0")}</span><strong>${esc(l.name)}</strong><span class="home-level-rating">${esc(l.rating)}</span>
      ${LEVEL_BLURB[l.key] ? `<span class="home-level-blurb">${esc(LEVEL_BLURB[l.key])}</span>` : ""}
      ${done ? `<span class="bar" title="${pct(done, ids.length)}% watched"><span style="width:${pct(done, ids.length)}%"></span></span>` : ""}</a>`;
  }).join("");

  return `<div class="home">
    <div class="home-hero">${METRO}
      <div class="home-hero-text">
        <p class="label home-eyebrow">ChessFactor's YouTube curriculum, rebuilt</p>
        <h2 class="home-title">From pawn to queen.</h2>
        <p class="home-sub">Stop playing random moves. Follow a plan.</p>
        <p class="home-facts"><span>${DATA.levels.length} levels</span>${top ? `<span>up to ${esc(top)}</span>` : ""}<span>${all.length} lessons</span><span>${coaches.size} titled coaches</span></p>
      </div>
    </div>
    <div class="home-cards">
      ${go}
      <a class="home-card" href="#map">${icon("map")}<strong>Explore the map</strong><span>Every unit at a glance</span></a>
      <a class="home-card" href="#topics">${icon("list")}<strong>Topic tracks</strong><span>Openings, endgames and more</span></a>
    </div>
    <h2 class="home-h" id="home-levels"><span class="label">${DATA.levels.length} levels, ${DATA.levels.reduce((n, l) => n + l.units.length, 0)} units</span>Choose your level</h2>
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
