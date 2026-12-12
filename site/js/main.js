// Entry point: routing (home, #map, #<level>, #topics, #about, or a search), page-wide events, and
// loading data/paths.json.
import { DATA, setData, watched, save, openUnits, pending, countWatched, setRenderer, rerender, setStudying } from "./state.js";
import { ui, $, closest, esc, pct } from "./util.js";
import { renderLevel, renderTopics, renderSearch } from "./courses.js";
import { renderMap, metroBeforeRender, metroAfterRender, initMap } from "./map.js";
import { renderAbout } from "./about.js";
import { renderHome, initHome } from "./home.js";
import { icon, levelMark } from "./icons.js";
import { play, initPlayer } from "./player.js";
import { renderProgress, initProgress } from "./progress.js";
import { bulkAfterRender, initBulk } from "./bulk.js";

function currentRoute() {
  const h = location.hash.slice(1);
  return DATA.levels.some((l) => l.key === h) || h === "topics" || h === "map" || h === "about" ? h : "home";   // home: "", #home, or unknown
}

/** @param {string} route */
function renderView(route) {
  const q = ui.search.value.trim();
  if (q) return renderSearch(q);
  const level = DATA.levels.find((l) => l.key === route);
  return level ? renderLevel(level) : route === "topics" ? renderTopics() : route === "about" ? renderAbout()
    : route === "map" ? renderMap() : renderHome();
}

function render() {
  const route = currentRoute();
  const q = ui.search.value.trim();
  /** @param {string} r */
  const current = (r) => (!q && route === r ? 'aria-current="page"' : "");
  /** Map and Topics: an icon and a name (the icon alone on phones) @param {string} r @param {Parameters<typeof icon>[0]} ic @param {string} name */
  const pageTab = (r, ic, name) =>
    `<a class="tab-page" href="#${r}" ${current(r)} aria-label="${name}">${icon(ic)}<span class="tab-name">${name}</span></a>`;
  // the levels as their pieces, each in a ring of its progress; the current level also shows its name
  ui.tabs.innerHTML = pageTab("map", "map", "Map") + `<span class="tab-levels">`
    + DATA.levels.map((l, i) => {
      const ids = l.units.flatMap((u) => u.videos), done = countWatched(ids), p = pct(done, ids.length);
      const label = `${l.name} · ${l.rating} · ${p}% watched`;
      // a complete level's piece is filled in, as on the home page
      return `<a class="tab-level${done === ids.length ? " complete" : ""}" href="#${l.key}" ${current(l.key)} title="${esc(label)}" aria-label="${esc(label)}">
        <span class="tab-piece" style="--p:${p}%">${levelMark(l, i + 1)}</span><span class="tab-name">${esc(l.name)}</span></a>`;
    }).join("")
    + `</span>` + pageTab("topics", "list", "Topics")
    + `<a href="#about" ${current("about")}>About</a>`;
  renderProgress();
  const scroll = window.scrollY;
  metroBeforeRender();
  ui.view.classList.toggle("wide", !q && route === "map");
  ui.view.innerHTML = renderView(route);
  bulkAfterRender(ui.view);
  window.scrollTo(0, scroll);
  metroAfterRender();
  if (pending.unit) {                      // arriving from the map: open and show the chosen unit
    const el = document.querySelector(`details.unit[data-key="${CSS.escape(pending.unit)}"]`);
    pending.unit = null;
    if (el instanceof HTMLDetailsElement) {
      el.open = true;
      scrollToEl(el);
    }
  }
  if (pending.cat) {                       // arriving from the map: show a topic category
    const el = document.querySelector(`h3.cat[data-cat="${CSS.escape(pending.cat)}"]`);
    pending.cat = null;
    if (el) scrollToEl(el);
  }
}

/** Scroll an element to the top of the window, below the header. @param {Element} el */
function scrollToEl(el) {
  el.scrollIntoView({ block: "start" });
  window.scrollBy(0, -($(".top")?.offsetHeight ?? 0) - 8);
}

function initEvents() {
  document.addEventListener("click", (e) => {
    const chip = closest(e, "a.chip[data-unit]")?.dataset.unit;
    if (chip) { pending.unit = chip; openUnits.add(chip); return; }   // the href switches level
    const cat = closest(e, "a[data-topic-cat]")?.dataset.topicCat;
    if (cat) { pending.cat = cat; return; }                            // the href switches to #topics
    const p = closest(e, "[data-play]");
    const id = p?.dataset.play;
    if (!p || !id) return;
    const lvl = p.closest("[data-level]")?.getAttribute("data-level");
    if (lvl) setStudying(lvl);
    const ids = p.hasAttribute("data-continue")
      ? DATA.levels.find((l) => l.key === currentRoute())?.units.flatMap((u) => u.videos) ?? []
      : (p.closest("[data-queue]")?.getAttribute("data-queue") || "").split(",").filter(Boolean);
    play(id, ids);
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t instanceof HTMLInputElement && t.matches('ol.videos input[type="checkbox"]')) {
      const id = t.closest("li")?.dataset.id;
      if (!id) return;
      const lvl = t.closest("[data-level]")?.getAttribute("data-level");
      if (lvl && t.checked) setStudying(lvl);
      t.checked ? watched.add(id) : watched.delete(id);
      save(); rerender();
    }
  });
  document.addEventListener("toggle", (e) => {
    const t = e.target;
    if (t instanceof HTMLDetailsElement && t.matches(".unit") && t.dataset.key) {
      t.open ? openUnits.add(t.dataset.key) : openUnits.delete(t.dataset.key);
    }
  }, true);
}

setRenderer(render);
initMap();
initHome();
initEvents();
initBulk();
initPlayer();
initProgress();
ui.search.addEventListener("input", render);
document.addEventListener("keydown", (e) => {     // "/" jumps to the search field, as on many sites
  const t = e.target;
  if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || ui.player.open) return;
  if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable)) return;
  e.preventDefault();
  ui.search.focus();
});
window.addEventListener("hashchange", () => { ui.search.value = ""; window.scrollTo(0, 0); render(); });

fetch("data/paths.json")
  .then((r) => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); })
  .then((/** @type {PathsData} */ d) => { setData(d); render(); })
  .catch((err) => {
    ui.view.innerHTML = `<p class="empty">Could not load data/paths.json (${esc(err instanceof Error ? err.message : err)}).
      Serve this folder over HTTP, e.g. <code>uv run python -m http.server -d site</code>.</p>`;
  });
