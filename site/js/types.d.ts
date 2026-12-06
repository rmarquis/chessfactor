// Types shared by the site's modules. Plain .js files use them through JSDoc and are checked by
// `npm run check` (tsc, strict, no emit): the browser loads the .js files as they are, with no build step.
//
// This file declares global types (it has no import or export), so every module sees them by name.

/* ---------- data/paths.json, written by scripts/build.py ---------- */

/** The whole data file. */
interface PathsData {
  source: string;
  themes: Theme[];
  levels: Level[];
  topics: Topic[];
  /** City map layout (curation/metro_layout.json); null when the layout file is missing. */
  metro: MetroLayoutData | null;
  videos: Record<string, Video>;
  unlisted_in_playlists: string[];
}

interface Theme {
  key: string;
  name: string;
}

/** A path category from ChessFactor's published composition, in percent. */
type OfficialCategory = "strategy" | "tactics" | "opening" | "positional" | "endgame";

interface Level {
  key: string;
  name: string;
  rating: string;
  /** The level playlist the units were rebuilt from. */
  source_playlist: string | null;
  /** The path's size as published on chessfactor.com, when known. */
  official: { units: number; hours: number; exercises: number; composition: Record<OfficialCategory, number> } | null;
  /** Hours of video in the path, Extra groups excluded. */
  path_hours: number;
  units: Unit[];
}

/** confirmed: an official unit playlist · inferred: rebuilt by us · unplaced: lessons that fit no unit (Extra). */
type UnitStatus = "confirmed" | "inferred" | "unplaced";

interface Unit {
  /** Official unit number (confirmed units). */
  number: number | null;
  /** Our guess for an inferred unit's number. */
  guessed_number: number | null;
  title: string;
  status: UnitStatus;
  /** Primary theme key; may be missing for Extra groups. */
  theme: string | null;
  /** Secondary theme keys: the unit is an interchange on the city map. */
  also: string[];
  source_playlist: string | null;
  note: string | null;
  /** Video ids, in lesson order. */
  videos: string[];
  /** Display number 1..n within the level, set on load (not in the file); absent for Extra groups. */
  seq?: number;
}

interface Topic {
  id: string;
  title: string;
  category: string;
  videos: string[];
  /** First move of an opening playlist, e.g. "1.e4"; absent or "" for none. */
  first_move?: string;
}

interface Video {
  id: string;
  title: string;
  /** Seconds; null when YouTube did not report it. */
  duration: number | null;
  views: number | null;
  coach: string | null;
}

/** Grid point [x, y] on the city map's octilinear grid. */
type GridPoint = [number, number];

interface MetroLayoutData {
  pinned: string[];
  /** Level key -> district box [x0, y0, x1, y1] in grid units. */
  districts: Record<string, [number, number, number, number]>;
  /** Station key "<level>:<unit index>" -> grid position. */
  stations: Record<string, GridPoint>;
  /** Edge key "<station>|<station>" (sorted) -> which of the two one-bend routes to draw. */
  bends: Record<string, 0 | 1>;
}

/* ---------- saved in the browser ---------- */

/** localStorage "chesspaths.lastExport.v1": what the last export contained. */
interface LastExport {
  at: string;
  ids: string[];
}

/** The exported progress file. Import also accepts a bare array of ids. */
interface ProgressFile {
  app: "chess-learning-paths";
  version: 1;
  exported: string;
  watched: string[];
}

/* ---------- map views ---------- */

/** Pixel point. */
type Point = [number, number];

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** A unit drawn on the line or city map. */
interface Station {
  /** "<level key>:<unit index>" */
  key: string;
  level: Level;
  u: Unit;
  theme: string;
  /** Row of the theme on the line map. */
  row: number;
  x: number;
  y: number;
  /** Position in study order. */
  idx: number;
  done: number;
  total: number;
  /** An Extra group, drawn as a branch. */
  extra: boolean;
  /** Theme keys whose lines run through the station. */
  lines: string[];
  /** City map: the station an Extra branch leaves from. */
  anchor?: Station;
}

interface LabelPlacement extends Box {
  side: string;
  cost: number;
  lines: string[];
}

interface CityStation extends Station {
  grid: GridPoint;
  /** Set by placeLabels. */
  label: LabelPlacement;
}

/** What the shared map frame, side panel and "next station" need from either layout. */
interface MapLayout {
  stations: Station[];
  byKey: Map<string, Station>;
  line: (theme: string) => Station[];
}

interface MetroLayout extends MapLayout {
  bands: { level: Level; x0: number; x1: number }[];
  W: number;
  H: number;
}

interface CityEdge {
  a: CityStation;
  b: CityStation;
  lines: string[];
  pts: Point[];
}

interface District extends Box {
  level: Level;
  /** 1-based level number shown on the zone name. */
  n: number;
  /** Where the zone name goes; set by placeLabels. */
  tag: Box & { cost: number };
}

interface CityLayout extends MapLayout {
  stations: CityStation[];
  edges: CityEdge[];
  districts: District[];
  W: number;
  H: number;
}

type MapMode = "city" | "metro" | "grid";
