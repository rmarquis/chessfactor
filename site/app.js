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

const BADGE = { confirmed: "Official unit", inferred: "Reconstructed", unplaced: "Extra" };

function renderLevel(level) {
  const all = level.units.flatMap((u) => u.videos);
  const nextId = all.find((id) => !watched.has(id));
  const done = countWatched(all);
  let n = 0;
  const units = level.units.map((u, i) => {
    const num = u.status === "unplaced" ? "Extra" : `Unit ${u.number ?? u.guessed_number ?? "?"}`;
    if (u.status !== "unplaced") n++;
    const badge = `<span class="badge ${u.status}">${BADGE[u.status]}</span>`;
    return unitBlock(`${level.key}:${i}`, { num, title: u.title }, badge, u.note, u.videos, nextId);
  }).join("");
  return `<div class="level-head">
      <h2>${esc(level.name)} <small class="stats">· rating ${esc(level.rating)}</small></h2>
      <span class="stats">${n} units · ${all.length} lessons · ${fmtHours(sumDur(all))} · ${done} watched</span>
      <span class="spacer"></span>
      ${nextId ? `<button data-play="${esc(nextId)}" data-continue>${done ? "Continue" : "Start"}</button>` : "<strong>Level complete 🎉</strong>"}
    </div>
    <div class="bar level-bar"><span style="width:${pct(done, all.length)}%"></span></div>
    ${officialNote(level, n)}
    ${units}`;
}

function officialNote(level, n) {
  const off = level.official;
  if (!off) return "";
  const share = Math.round((100 * level.path_hours) / off.hours);
  const complete = share >= 95 && n >= off.units;
  return `<p class="official">The original path had <strong>${off.units} units</strong> and <strong>${off.hours} h</strong> of video
    (plus ${off.exercises} interactive exercises, now lost).
    ${complete ? "All of it is available on YouTube." : `About <strong>${share}%</strong> of that video is available on YouTube; the rest was never published there.`}</p>`;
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
        const title = t.title.split("|").map((s) => s.trim()).filter(Boolean)[0];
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

function currentRoute() {
  const h = location.hash.slice(1);
  return DATA.levels.some((l) => l.key === h) || h === "topics" ? h : DATA.levels[0].key;
}

function render() {
  const route = currentRoute();
  const q = $("#search").value.trim();
  $("#tabs").innerHTML = DATA.levels.map((l) => {
    const ids = l.units.flatMap((u) => u.videos);
    return `<a href="#${l.key}" ${!q && route === l.key ? 'aria-current="page"' : ""}>${esc(l.name)}<small>${pct(countWatched(ids), ids.length)}%</small></a>`;
  }).join("") + `<a href="#topics" ${!q && route === "topics" ? 'aria-current="page"' : ""}>Topics</a>`;
  $("#progress-count").textContent = `${watched.size} lessons watched`;
  const scroll = window.scrollY;
  $("#view").innerHTML = q ? renderSearch(q) : route === "topics" ? renderTopics() : renderLevel(DATA.levels.find((l) => l.key === route));
  window.scrollTo(0, scroll);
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
  const p = e.target.closest("[data-play]");
  if (!p) return;
  const id = p.dataset.play;
  let ids;
  if (p.hasAttribute("data-continue")) {
    const level = DATA.levels.find((l) => l.key === currentRoute());
    ids = level.units.flatMap((u) => u.videos);
  } else {
    ids = (p.closest("ol.videos")?.dataset.queue || "").split(",").filter(Boolean);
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
/* ---------- export / import ---------- */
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
  .then((d) => { DATA = d; render(); })
  .catch((err) => {
    $("#view").innerHTML = `<p class="empty">Could not load data/paths.json (${esc(err.message)}).
      Serve this folder over HTTP, e.g. <code>uv run python -m http.server -d site</code>.</p>`;
  });
