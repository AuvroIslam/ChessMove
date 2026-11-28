// Practice banks for the solo Runs (docs/ARENA.md section 5). Fetched once and kept in memory.
// The ranked pools live on the server only.

export interface Puzzle {
  /** Lichess PuzzleId */
  id: string;
  /** position before the setup move */
  fen: string;
  /** UCI of the opponent's setup move; the UI animates it first */
  setup: string;
  /** UCI moves after setup: solver, reply, solver, ... */
  solution: string[];
  rating: number;
  themes: string[];
  gameUrl: string;
}

export interface PositionItem {
  id: string;
  title: string;
  forSide: "white" | "black";
  a: string;
  b: string;
  answer: "a" | "b";
  concept: string;
  /** refers to "A" and "B" only */
  explanation: string;
  difficulty: 1 | 2 | 3;
  /** difficulty on the PLO scale */
  rating: number;
  gameUrl?: string;
}

const PUZZLES_URL = "/data/puzzles-practice.json";
const POSITIONS_URL = "/data/better-quiz.json";

let puzzlesP: Promise<Puzzle[]> | null = null;
let positionsP: Promise<PositionItem[]> | null = null;

/** The file may be a bare array or wrapped as { items } / { puzzles } / { positions }. */
function listOf(data: unknown): unknown[] {
  if (Array.isArray(data)) return data;
  if (data && typeof data === "object") {
    const o = data as Record<string, unknown>;
    for (const k of ["items", "puzzles", "positions"]) if (Array.isArray(o[k])) return o[k] as unknown[];
  }
  return [];
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url);
  // The dev server answers a missing file with index.html, so check the type too.
  if (!res.ok || !(res.headers.get("content-type") ?? "").includes("json")) throw new Error(`Couldn't load ${url} (${res.status})`);
  return res.json();
}

/** Small stable hash, used for rating jitter so the same item always gets the same rating. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

/** PLO-scale rating for a position item that has only a difficulty (1 easy .. 3 hard). */
export function ratingFromDifficulty(difficulty: number, id: string): number {
  const base = difficulty >= 3 ? 1800 : difficulty === 2 ? 1450 : 1050;
  return base + ((hash(id) % 161) - 80);
}

function toPuzzle(v: unknown): Puzzle | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.fen !== "string" || typeof o.setup !== "string" || !Array.isArray(o.solution)) return null;
  return {
    id: o.id,
    fen: o.fen,
    setup: o.setup,
    solution: o.solution.map(String),
    rating: typeof o.rating === "number" ? o.rating : 1500,
    themes: Array.isArray(o.themes) ? o.themes.map(String) : [],
    gameUrl: typeof o.gameUrl === "string" ? o.gameUrl : "",
  };
}

function toPosition(v: unknown): PositionItem | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.id !== "string" || typeof o.a !== "string" || typeof o.b !== "string" || (o.answer !== "a" && o.answer !== "b")) return null;
  const difficulty = (o.difficulty === 1 || o.difficulty === 2 || o.difficulty === 3 ? o.difficulty : 2) as 1 | 2 | 3;
  return {
    id: o.id,
    title: typeof o.title === "string" ? o.title : "",
    forSide: o.forSide === "black" ? "black" : "white",
    a: o.a,
    b: o.b,
    answer: o.answer,
    concept: typeof o.concept === "string" ? o.concept : "",
    explanation: typeof o.explanation === "string" ? o.explanation : "",
    difficulty,
    rating: typeof o.rating === "number" ? o.rating : ratingFromDifficulty(difficulty, o.id),
    gameUrl: typeof o.gameUrl === "string" ? o.gameUrl : undefined,
  };
}

function byRating<T extends { rating: number }>(list: T[]): T[] {
  return list.sort((x, y) => x.rating - y.rating);
}

/** Practice puzzles, sorted easiest first. A failed load can be retried by calling again. */
export function loadPracticePuzzles(): Promise<Puzzle[]> {
  if (!puzzlesP) {
    puzzlesP = fetchJson(PUZZLES_URL)
      .then((d) => byRating(listOf(d).map(toPuzzle).filter((p): p is Puzzle => p !== null)))
      .catch((e) => {
        puzzlesP = null;
        throw e;
      });
  }
  return puzzlesP;
}

/** Practice positions ("which position is better"), with a rating on every item, sorted easiest first. */
export function loadPracticePositions(): Promise<PositionItem[]> {
  if (!positionsP) {
    positionsP = fetchJson(POSITIONS_URL)
      .then((d) => byRating(listOf(d).map(toPosition).filter((p): p is PositionItem => p !== null)))
      .catch((e) => {
        positionsP = null;
        throw e;
      });
  }
  return positionsP;
}

/**
 * Picks the next item for a run: an unseen one near `target` rating (random among the closest few).
 * Returns null when everything has been seen.
 */
export function pickNear<T extends { id: string; rating: number }>(list: T[], target: number, seen: Set<string>, spread = 8): T | null {
  const pool = list.filter((x) => !seen.has(x.id));
  if (!pool.length) return null;
  pool.sort((x, y) => Math.abs(x.rating - target) - Math.abs(y.rating - target));
  const n = Math.min(spread, pool.length);
  return pool[Math.floor(Math.random() * n)];
}
