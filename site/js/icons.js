// Small line icons, drawn on a 24x24 grid with the stroke in currentColor, so that they take the colour
// of the text around them (and follow the light and dark themes). The player dialog in index.html draws its
// two icons (close, open on YouTube) inline.

const PATHS = {
  play: `<path d="M9 7.5v9l7.5-4.5z" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="9.5"/>`,
  triangle: `<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>`,
  map: `<path d="M5 18V8l4-4h6"/><path d="M5 12h9l5 5"/><circle cx="5" cy="18" r="2.2" fill="var(--card)"/><circle cx="15" cy="4" r="2.2" fill="var(--card)"/><circle cx="19" cy="17" r="2.2" fill="var(--card)"/>`,
  list: `<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor"/>`,
  check: `<path d="M4.5 12.5l5 5L19.5 7"/>`,
  x: `<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>`,
  chevron: `<path d="M9 5.5l6.5 6.5L9 18.5"/>`,
  dots: `<circle cx="5.5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="18.5" cy="12" r="1.4" fill="currentColor"/>`,
  undo: `<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>`,
  search: `<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20.5 20.5"/>`,
  // topic categories
  book: `<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>`,
  bulb: `<path d="M9 17.5h6M10 21h4"/><path d="M8.5 14.5C7 13.3 6 11.6 6 9.5a6 6 0 0 1 12 0c0 2.1-1 3.8-2.5 5-.6.5-.9 1.2-.9 2v1h-5.2v-1c0-.8-.3-1.5-.9-2z"/>`,
  bolt: `<path d="M13.5 2.5L5 13.5h6.5L10.5 21.5 19 10.5h-6.5z"/>`,
  flag: `<path d="M5 21.5V3.5"/><path d="M5 4.5h12l-2.5 4 2.5 4H5"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>`,
  grid: `<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>`,
  live: `<circle cx="12" cy="12" r="2.2" fill="currentColor"/><path d="M8 8a5.6 5.6 0 0 0 0 8M16 8a5.6 5.6 0 0 1 0 8M5 5a9.9 9.9 0 0 0 0 14M19 5a9.9 9.9 0 0 1 0 14"/>`,
};

/** @typedef {keyof typeof PATHS} IconName */

/**
 * An inline SVG icon (decorative: hidden from screen readers, the text beside it says what it means).
 * @param {IconName} name
 * @param {string} [cls] extra class names
 */
export const icon = (name, cls = "") => `<svg class="ico${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true"
  fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${PATHS[name]}</svg>`;

// Chess pieces, filled silhouettes on the same 24x24 grid: the levels' markers, from the pawn (the first
// level) to the queen, on the home page, the level pages and the maps. Paths only: the maps' CSS styles
// their own circles and rects, and must not catch a piece's.
const BASE = `<path d="M6.7 17.8h10.6a1.2 1.2 0 0 1 1.2 1.2v.6a1.2 1.2 0 0 1-1.2 1.2H6.7a1.2 1.2 0 0 1-1.2-1.2V19a1.2 1.2 0 0 1 1.2-1.2z"/>`;
const PIECES = {
  pawn: `<path d="M8.7 6.8a3.3 3.3 0 1 0 6.6 0a3.3 3.3 0 1 0 -6.6 0z"/><path d="M9.2 10.6h5.6c-.3 2.3.3 4.5 1.9 6.4H7.3c1.6-1.9 2.2-4.1 1.9-6.4z"/>`,
  knight: `<path d="M7 17.2c.3-2.6 2.2-4 4.3-5.4l-.3-1.7c-1.2 1-2.3 1.3-3.6 1.7l-1.2-1.6C7.4 7.9 9.4 5.1 11.6 4l-.2-1.8 2 1.3c3.5.5 5.6 4.3 5.6 9.3v4.4z"/>`,
  bishop: `<path d="M10.5 3.6a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0z"/><path d="M12 5.3c2.6 1.6 4.3 4 4.3 6.6 0 1.6-.9 2.8-2.1 3.4l.5 1.9H9.3l.5-1.9c-1.2-.6-2.1-1.8-2.1-3.4 0-1.7.7-3.3 1.9-4.6l2.6 2.6 1-1-2.6-2.6c.4-.4.9-.7 1.4-1z"/>`,
  rook: `<path d="M6.5 3.5h2.6v2h1.6v-2h2.6v2h1.6v-2h2.6v4.8l-1.8 1.6.6 7.2H7.7l.6-7.2-1.8-1.6z"/>`,
  queen: `<path d="M2.2 6.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z"/><path d="M6.4 4.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z"/><path d="M10.4 3.4a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z"/><path d="M14.4 4.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z"/><path d="M18.6 6.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0z"/><path d="M4.3 7.8l2.9 9.4h9.6l2.9-9.4-3.9 4.4-.1-6.3-2.8 5.8L12 5l-.9 6.7-2.8-5.8-.1 6.3z"/>`,
};

/** @typedef {keyof typeof PIECES} PieceName */

/**
 * A chess piece (decorative, like the icons).
 * @param {PieceName} name
 * @param {string} [cls] extra class names
 */
export const piece = (name, cls = "") => `<svg class="piece${cls ? ` ${cls}` : ""}" viewBox="0 0 24 24" aria-hidden="true"
  fill="currentColor">${PIECES[name]}${BASE}</svg>`;

/** Each level's piece, by level key (a level without one shows its number instead). @type {Record<string, PieceName>} */
const LEVEL_PIECE = { elementary: "pawn", beginner: "knight", improver: "bishop", intermediate: "rook", advanced: "queen" };

/**
 * A level's piece, or its number when it has none.
 * @param {Level} level
 * @param {number} n the level's number, 1..n
 * @param {string} [cls] extra class names for the piece
 */
export const levelMark = (level, n, cls = "") => (LEVEL_PIECE[level.key] ? piece(LEVEL_PIECE[level.key], cls) : `${n}`);

/**
 * A level's marker inside an SVG drawing: a disc with the piece (or the number) in it, centred on (cx, cy);
 * filled in when the level is complete, as everywhere a level's piece is shown.
 * @param {Level} level @param {number} n @param {number} cx @param {number} cy @param {number} r @param {boolean} done
 */
export function levelMarkSvg(level, n, cx, cy, r, done) {
  const name = LEVEL_PIECE[level.key];
  return `<g class="level-mark${done ? " done" : ""}"><circle class="lm-disc" cx="${cx}" cy="${cy}" r="${r}"/>${name
    ? pieceAt(name, cx, cy, r * 1.3) : `<text x="${cx}" y="${cy + 4}">${n}</text>`}</g>`;
}

/**
 * A chess piece inside an SVG drawing, size x size, centred on (cx, cy); it takes the fill of its parent.
 * @param {PieceName} name @param {number} cx @param {number} cy @param {number} size
 */
export const pieceAt = (name, cx, cy, size) =>
  `<svg x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${PIECES[name]}${BASE}</svg>`;
