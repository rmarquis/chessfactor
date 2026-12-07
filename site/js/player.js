// The video player: a dialog with a YouTube embed that plays through a queue of lessons.
import { DATA, watched, save, rerender } from "./state.js";
import { ui, esc, splitTitle } from "./util.js";
import { icon } from "./icons.js";

/** @type {string[]} the lessons being played through, by id */
let queue = [];
let queuePos = -1;

/**
 * Play a lesson, then the next unwatched ones of `ids` with "Mark watched & next".
 * @param {string} id @param {string[]} [ids]
 */
export function play(id, ids) {
  queue = ids && ids.length ? ids : [id];
  queuePos = queue.indexOf(id);
  ui.playerTitle.textContent = splitTitle(DATA.videos[id]).main;
  ui.playerFrame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
  ui.playerYt.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  const last = queuePos === queue.length - 1;
  ui.playerDone.innerHTML = icon("check") + esc(last ? "Mark watched" : "Mark watched & next");
  if (!ui.player.open) ui.player.showModal();
}

function closePlayer() {
  ui.playerFrame.src = "about:blank";
  if (ui.player.open) ui.player.close();
  rerender();
}

/** Install the player's event handlers (once, at start-up). */
export function initPlayer() {
  ui.playerClose.addEventListener("click", closePlayer);
  ui.player.addEventListener("cancel", (e) => { e.preventDefault(); closePlayer(); });
  ui.playerDone.addEventListener("click", () => {
    watched.add(queue[queuePos]); save();
    const next = queue.slice(queuePos + 1).find((id) => !watched.has(id));
    next ? play(next, queue) : closePlayer();
  });
}
