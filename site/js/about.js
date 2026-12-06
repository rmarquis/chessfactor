// About: how the courses were rebuilt (the archive view). The only place that shows where each unit
// comes from (an official playlist, or our reconstruction) and its original number.
import { DATA, sumDur } from "./state.js";
import { esc, fmtHours } from "./util.js";

/** @type {Record<UnitStatus, string>} */
const STATUS = { confirmed: "Official unit", inferred: "Reconstructed", unplaced: "Extra" };

/** @param {string} id */
const plUrl = (id) => `https://www.youtube.com/playlist?list=${encodeURIComponent(id)}`;

export function renderAbout() {
  const sizes = DATA.levels.map((l) => {
    const off = l.official, n = l.units.filter((u) => u.status !== "unplaced").length;
    const share = off ? Math.round((100 * l.path_hours) / off.hours) : null;
    return `<tr><th scope="row">${esc(l.name)}</th><td>${esc(l.rating)}</td><td>${off ? off.units : "–"}</td><td>${off ? `${off.hours} h` : "–"}</td>
      <td>${off ? off.exercises : "–"}</td><td>${n}</td><td>${l.path_hours.toFixed(1)} h${share != null ? ` <small>(${Math.min(share, 100)}%)</small>` : ""}</td></tr>`;
  }).join("");
  const levels = DATA.levels.map((l) => `
    <h3 class="cat">${esc(l.name)}${l.source_playlist ? ` <a class="pl" href="${plUrl(l.source_playlist)}" target="_blank" rel="noopener">level playlist</a>` : ""}</h3>
    <div class="arch-scroll"><table class="arch"><thead><tr><th>Here</th><th>Original</th><th>Unit</th><th>Source</th><th>Lessons</th></tr></thead><tbody>
    ${l.units.map((u) => `<tr>
      <td>${u.status === "unplaced" ? "Extra" : u.seq}</td>
      <td>${u.number != null ? `Unit ${u.number}` : u.guessed_number != null ? `<span title="our guess">~${u.guessed_number}</span>` : "–"}</td>
      <td><strong>${esc(u.title)}</strong>${u.note ? `<small class="arch-note">${esc(u.note)}</small>` : ""}</td>
      <td><span class="badge ${u.status}">${STATUS[u.status]}</span>${u.source_playlist ? ` <a href="${plUrl(u.source_playlist)}" target="_blank" rel="noopener">playlist</a>` : ""}</td>
      <td>${u.videos.length} · ${fmtHours(sumDur(u.videos))}</td></tr>`).join("")}
    </tbody></table></div>`).join("");
  return `<div class="level-head"><h2>About</h2><span class="stats">How these courses were rebuilt</span></div>
    <div class="about">
      <p>ChessFactor organised its video lessons into learning paths by rating, each split into numbered units, with
        interactive exercises in between. The site is no longer online, but most lessons are still free on
        <a href="https://www.youtube.com/@Chessfactor" target="_blank" rel="noopener">its YouTube channel</a>.
        This site rebuilds the paths from those videos.</p>
      <p>Some units come straight from an official unit playlist, with ChessFactor's own content and order. The others
        we <strong>reconstructed</strong>: the level playlists list lessons in release order, not in course order, so we
        grouped them into units from their titles and series, and their order is our best guess. In the courses,
        units are simply numbered 1, 2, 3… in each level; the tables below give their original (or guessed) numbers.
        Not every lesson of the original paths was published on YouTube, and the exercises are lost.</p>
      <p>The order of reconstructed units is a guess. The public release on YouTube did not follow unit numbers
        (the Beginner path, whose numbers are all known, came out as units 2, 1, 4, 3, 6, 9, 8, 10, 5, 7). Some
        units were found as unlisted videos in a coach's playlist; those are placed after the unit that precedes
        them there. A few lessons sit in another level than their level playlist, to keep a series
        or a coach's lessons together; the unit notes below say why. The missing hours are video that never reached YouTube, not exercises: Beginner's 18.5 h of
        video are all here although it also had 600 exercises.</p>
      <p>The themes of the map, and which units count as interchanges between two themes, are our own tagging.
        Sources, curation and code: <a href="https://github.com/rmarquis/chessfactor" target="_blank" rel="noopener">github.com/rmarquis/chessfactor</a>.</p>
      <h3 class="cat">The original paths</h3>
      <p class="arch-cap">As published on chessfactor.com (Wayback Machine snapshots, 2019–2024), and what is on YouTube today.</p>
      <div class="arch-scroll"><table class="arch"><thead><tr><th>Path</th><th>Rating</th><th>Units</th><th>Video</th><th>Exercises</th>
        <th>Units here</th><th>Video here</th></tr></thead><tbody>${sizes}</tbody></table></div>
      <p class="arch-cap"><span class="item"><span class="badge confirmed">Official unit</span> taken as-is from a ChessFactor unit playlist</span> ·
        <span class="item"><span class="badge inferred">Reconstructed</span> grouped by us</span> ·
        <span class="item"><span class="badge unplaced">Extra</span> level lessons that fit no unit</span></p>
      ${levels}
    </div>`;
}
