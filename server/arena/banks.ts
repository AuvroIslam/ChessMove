/**
 * Ranked puzzle and position banks (server only).
 *
 * Loads server/data/puzzles.json and server/data/positions.json. While those are missing
 * (they are built by scripts/build-puzzles.ts and the quiz builder), it falls back to the
 * practice pools in public/data so the arena still works in development.
 * ARENA_PUZZLES_FILE / ARENA_POSITIONS_FILE override the paths (tests).
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export interface Puzzle {
  id: string;
  fen: string;
  setup: string;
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
  explanation: string;
  difficulty: 1 | 2 | 3;
  rating: number;
  gameUrl?: string;
}

export type ArenaMode = "puzzle" | "position";

export interface Bank<T extends { rating: number }> {
  /** Sorted by rating, ascending. */
  items: T[];
  source: string;
  minRating: number;
  maxRating: number;
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

let puzzles: Bank<Puzzle> | null = null;
let positions: Bank<PositionItem> | null = null;

function readItems(path: string): unknown[] | null {
  if (!existsSync(path)) return null;
  try {
    const raw = JSON.parse(readFileSync(path, "utf8")) as unknown;
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      const o = raw as Record<string, unknown>;
      for (const key of ["items", "puzzles", "positions"]) if (Array.isArray(o[key])) return o[key] as unknown[];
    }
    console.warn(`[arena] ${path} has no item list`);
  } catch (err) {
    console.warn(`[arena] could not read ${path}:`, (err as Error).message);
  }
  return null;
}

const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

function asPuzzle(x: unknown): Puzzle | null {
  const p = x as Partial<Puzzle> | null;
  if (!p || typeof p.id !== "string" || typeof p.fen !== "string" || typeof p.setup !== "string") return null;
  if (!UCI.test(p.setup) || !Array.isArray(p.solution) || !p.solution.length) return null;
  if (!p.solution.every((m) => typeof m === "string" && UCI.test(m))) return null;
  if (typeof p.rating !== "number" || !Number.isFinite(p.rating)) return null;
  return {
    id: p.id,
    fen: p.fen,
    setup: p.setup,
    solution: p.solution,
    rating: p.rating,
    themes: Array.isArray(p.themes) ? p.themes : [],
    gameUrl: typeof p.gameUrl === "string" ? p.gameUrl : "",
  };
}

/** Small deterministic hash, used for stable rating jitter. */
function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Rating from the eval gap (ARENA.md section 5), else from the difficulty. */
export function positionRating(item: { id: string; difficulty?: number; evals?: unknown }): number {
  const jitter = (hash(item.id) % 161) - 80;
  const ev = item.evals;
  if (Array.isArray(ev) && ev.length === 2 && ev.every((e) => typeof e === "number")) {
    const gap = Math.abs((ev[0] as number) - (ev[1] as number)) / 100;
    const base = gap >= 3 ? 900 : gap >= 2 ? 1200 : gap >= 1.5 ? 1500 : 1800;
    return base + jitter;
  }
  const base = item.difficulty === 3 ? 1750 : item.difficulty === 2 ? 1350 : 950;
  return base + jitter;
}

function asPosition(x: unknown): PositionItem | null {
  const p = x as (Partial<PositionItem> & { evals?: unknown }) | null;
  if (!p || typeof p.id !== "string" || typeof p.a !== "string" || typeof p.b !== "string") return null;
  if (p.answer !== "a" && p.answer !== "b") return null;
  if (p.forSide !== "white" && p.forSide !== "black") return null;
  const difficulty = p.difficulty === 2 || p.difficulty === 3 ? p.difficulty : 1;
  const rating =
    typeof p.rating === "number" && Number.isFinite(p.rating) ? p.rating : positionRating({ id: p.id, difficulty, evals: p.evals });
  return {
    id: p.id,
    title: String(p.title ?? ""),
    forSide: p.forSide,
    a: p.a,
    b: p.b,
    answer: p.answer,
    concept: String(p.concept ?? ""),
    explanation: String(p.explanation ?? ""),
    difficulty,
    rating,
    gameUrl: typeof p.gameUrl === "string" ? p.gameUrl : undefined,
  };
}

function makeBank<T extends { rating: number }>(items: T[], source: string): Bank<T> {
  items.sort((a, b) => a.rating - b.rating);
  return {
    items,
    source,
    minRating: items.length ? items[0].rating : 0,
    maxRating: items.length ? items[items.length - 1].rating : 0,
  };
}

function loadOne<T extends { rating: number }>(
  label: string,
  candidates: string[],
  parse: (x: unknown) => T | null,
): Bank<T> {
  for (let i = 0; i < candidates.length; i++) {
    const path = candidates[i];
    const raw = readItems(path);
    if (!raw) continue;
    const items = raw.map(parse).filter((x): x is T => x !== null);
    if (!items.length) continue;
    const rel = path.startsWith(ROOT) ? path.slice(ROOT.length + 1).replace(/\\/g, "/") : path;
    if (i > 0) console.warn(`[arena] ranked ${label} bank missing, using the practice file ${rel} for now`);
    if (items.length < raw.length) console.warn(`[arena] ${rel}: skipped ${raw.length - items.length} broken ${label} items`);
    return makeBank(items, rel);
  }
  console.warn(`[arena] no ${label} bank found (looked at ${candidates.join(", ")})`);
  return makeBank<T>([], "none");
}

function candidates(kind: ArenaMode): string[] {
  const override = process.env[kind === "puzzle" ? "ARENA_PUZZLES_FILE" : "ARENA_POSITIONS_FILE"]?.trim();
  if (override) return [override];
  return kind === "puzzle"
    ? [join(ROOT, "server", "data", "puzzles.json"), join(ROOT, "public", "data", "puzzles-practice.json")]
    : [join(ROOT, "server", "data", "positions.json"), join(ROOT, "public", "data", "better-quiz.json")];
}

/** Existence, size and mtime of every candidate file: a change means the bank should reload. */
function signature(kind: ArenaMode): string {
  return candidates(kind)
    .map((p) => {
      try {
        const st = statSync(p);
        return `${st.size}:${st.mtimeMs}`;
      } catch {
        return "-";
      }
    })
    .join("|");
}

let puzzleSig = "";
let positionSig = "";

function loadPuzzles() {
  puzzleSig = signature("puzzle");
  puzzles = loadOne("puzzle", candidates("puzzle"), asPuzzle);
}

function loadPositions() {
  positionSig = signature("position");
  positions = loadOne("position", candidates("position"), asPosition);
}

function logBanks() {
  console.log(
    `[arena] banks: ${puzzles!.items.length} puzzles (${puzzles!.source}), ${positions!.items.length} positions (${positions!.source})`,
  );
}

/** (Re)load both banks from disk. */
export function loadBanks(): { puzzles: Bank<Puzzle>; positions: Bank<PositionItem> } {
  checkedAt = Date.now();
  loadPuzzles();
  loadPositions();
  logBanks();
  return { puzzles: puzzles!, positions: positions! };
}

/**
 * Loads on first use. After that, at most every 10 s, it checks the files and reloads a bank
 * whose file appeared or changed (e.g. server/data/positions.json built while the server runs).
 * Matches that already started keep their own item list.
 */
let checkedAt = 0;
function ensureLoaded() {
  if (!puzzles || !positions) {
    loadBanks();
    return;
  }
  if (Date.now() - checkedAt >= 10_000) refreshBanks();
}

/** Reloads any bank whose file appeared, changed or went away. Returns true if one did. */
export function refreshBanks(): boolean {
  if (!puzzles || !positions) {
    loadBanks();
    return true;
  }
  checkedAt = Date.now();
  let changed = false;
  if (signature("puzzle") !== puzzleSig) {
    loadPuzzles();
    changed = true;
  }
  if (signature("position") !== positionSig) {
    loadPositions();
    changed = true;
  }
  if (changed) logBanks();
  return changed;
}

export function getPuzzleBank(): Bank<Puzzle> {
  ensureLoaded();
  return puzzles!;
}

export function getPositionBank(): Bank<PositionItem> {
  ensureLoaded();
  return positions!;
}

export function bankFor(mode: ArenaMode): Bank<Puzzle> | Bank<PositionItem> {
  return mode === "puzzle" ? getPuzzleBank() : getPositionBank();
}

/** Index of the first item with rating >= target. */
function lowerBound(items: { rating: number }[], target: number): number {
  let lo = 0;
  let hi = items.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].rating < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * How a ranked match climbs (docs/ARENA.md section 6). `floor` null starts the warm-ups at the bank's
 * easiest item. After the warm-ups it jumps to `below` points under the weaker player's level and
 * climbs exponentially, never slower than `step` per item.
 */
export interface Ladder {
  floor: number | null;
  warmStep: number;
  step: number;
  below: number;
}
/** Positions: the original gentle ladder. */
export const POSITION_LADDER: Ladder = { floor: null, warmStep: 40, step: 10, below: 250 };
/**
 * Puzzles: Lichess puzzles under about 800 are mostly "take the free piece" or a one-move fork, so
 * puzzle matches start at 800 and climb at least +25 per puzzle (a new player reaches about 1200 by
 * the 15th puzzle).
 */
export const PUZZLE_LADDER: Ladder = { floor: 800, warmStep: 50, step: 25, below: 120 };

/**
 * Ranked difficulty: the first RANKED_WARMUP items are warm-ups from the ladder's floor; then it jumps
 * to a little below the weaker player's level (`skill`, on the item rating scale) and climbs
 * exponentially: slowly at first, faster later. It never climbs slower than `ladder.step` per item,
 * so new players still climb.
 */
export const RANKED_WARMUP = 3;
export function rankedTarget(min: number, skill: number, i: number, ladder: Ladder = POSITION_LADDER): number {
  const floor = Math.max(min, ladder.floor ?? min);
  if (i < RANKED_WARMUP) return floor + i * ladder.warmStep;
  const gentle = floor + (RANKED_WARMUP - 1) * ladder.warmStep + (i - RANKED_WARMUP + 1) * ladder.step;
  const fromRank = skill - ladder.below + 60 * (Math.exp(0.12 * (i - RANKED_WARMUP)) - 1);
  return Math.max(gentle, fromRank);
}

/* ---------------------------------------------------------------- puzzle variety */

/** Lichess themes grouped into one main motif per puzzle (all mates count as one motif). */
const MOTIFS: [string, string[]][] = [
  ["mate", ["mateIn1", "mateIn2", "mateIn3", "mateIn4", "mateIn5", "backRankMate", "smotheredMate", "anastasiaMate", "arabianMate", "bodenMate", "doubleBishopMate", "dovetailMate", "hookMate", "mate"]],
  ["fork", ["fork"]],
  ["pin", ["pin"]],
  ["skewer", ["skewer", "xRayAttack"]],
  ["discovered", ["discoveredAttack", "doubleCheck"]],
  ["deflection", ["deflection", "attraction", "capturingDefender", "interference", "clearance"]],
  ["sacrifice", ["sacrifice"]],
  ["trapped", ["trappedPiece"]],
  ["pawn", ["promotion", "advancedPawn", "underPromotion"]],
  ["quiet", ["quietMove", "zugzwang", "defensiveMove", "intermezzo"]],
  ["attack", ["exposedKing", "kingsideAttack", "queensideAttack", "attackingF2F7"]],
  ["hanging", ["hangingPiece"]],
];
const themesOf = (item: object): string[] => (item as { themes?: string[] }).themes ?? [];
export function motifOf(item: object): string {
  const t = themesOf(item);
  for (const [m, names] of MOTIFS) if (names.some((n) => t.includes(n))) return m;
  return "other";
}
/** A free piece or a one-move puzzle: fine as a warm-up, too easy after it. */
export function isTrivial(item: object): boolean {
  const t = themesOf(item);
  return t.includes("hangingPiece") || t.includes("oneMove");
}
/** A motif is not repeated within this many puzzles when the pool allows it. */
export const MOTIF_GAP = 3;
/** Positions: the same concept (material, king safety, ...) not twice within this many items... */
export const CONCEPT_GAP = 2;
/** ...and the same opening (or "Endgame") not within this many. */
export const TITLE_GAP = 3;

/**
 * The patterns an item shows, each with how many items it should stay away for: a puzzle's motif,
 * a position's concept and opening. The first one matters most (kept when the pool is thin).
 */
export function patternsOf(item: object): [string, number][] {
  if ("themes" in item) return [[`m:${motifOf(item)}`, MOTIF_GAP]];
  const o = item as { concept?: string; title?: string };
  return [
    [`c:${o.concept ?? ""}`, CONCEPT_GAP],
    [`t:${o.title ?? ""}`, TITLE_GAP],
  ];
}

export const SEQUENCE_LENGTH = 100; // fast players reached 52 of 60 in a 3-minute position match
export const SEQUENCE_STEP = 40;
/** Items are drawn at random from those within this many points of the target... */
export const SEQUENCE_WINDOW = 60;
/** ...up to this many of them. */
export const SEQUENCE_POOL = 40;

/**
 * The shared item sequence of a match: starts at `startRating` (clamped to the bank range)
 * and rises about SEQUENCE_STEP per item. Each item is picked at random among the unused
 * items closest to the target rating, so no item repeats inside a match.
 */
export function buildSequence<T extends { rating: number; id: string }>(
  bank: Bank<T>,
  startRating: number,
  count = SEQUENCE_LENGTH,
  random: () => number = Math.random,
  ladder: Ladder = POSITION_LADDER,
): T[] {
  const { items } = bank;
  if (!items.length) return [];
  const used = new Set<number>();
  const out: T[] = [];
  const start = Math.min(bank.maxRating, Math.max(bank.minRating, startRating));
  const n = Math.min(count, items.length);
  for (let i = 0; i < n; i++) {
    // a few easy warm-ups, then from the players' level, climbing exponentially
    const target = Math.min(bank.maxRating, rankedTarget(bank.minRating, startRating, i, ladder));
    void start;
    // Walk outwards from the target and collect the unused items within SEQUENCE_WINDOW (up to
    // SEQUENCE_POOL of them), so the same rating rarely gives the same item twice across
    // matches and a list of answers from earlier matches is of little use.
    const at = lowerBound(items, target);
    const cands: number[] = [];
    let lo = at - 1;
    let hi = at;
    while (cands.length < SEQUENCE_POOL && (lo >= 0 || hi < items.length)) {
      const dLo = lo >= 0 ? target - items[lo].rating : Infinity;
      const dHi = hi < items.length ? items[hi].rating - target : Infinity;
      if (Math.min(dLo, dHi) > SEQUENCE_WINDOW && cands.length > 0) break;
      const pick = dLo <= dHi ? lo-- : hi++;
      if (!used.has(pick)) cands.push(pick);
    }
    // Prefer candidates within the window; otherwise the nearest one.
    const close = cands.filter((k) => Math.abs(items[k].rating - target) <= SEQUENCE_WINDOW);
    let pool = close.length ? close : cands.slice(0, 1);
    // Puzzles: after the warm-ups no free pieces or one-movers.
    if ("themes" in items[pool[0]] && i >= RANKED_WARMUP) {
      const hard = cands.filter((c) => !isTrivial(items[c]) && Math.abs(items[c].rating - target) <= SEQUENCE_WINDOW * 2);
      if (hard.length) pool = hard;
    }
    // Every mode: keep patterns apart (puzzle motif; position concept and opening), as far as the
    // nearby items allow. If no item avoids all of them, at least avoid the main one.
    const seen = (key: string, gap: number) => out.slice(-gap).some((x) => patternsOf(x).some(([k]) => k === key));
    const fresh = pool.filter((c) => patternsOf(items[c]).every(([k, gap]) => !seen(k, gap)));
    const freshMain = pool.filter((c) => {
      const [k, gap] = patternsOf(items[c])[0];
      return !seen(k, gap);
    });
    if (fresh.length) pool = fresh;
    else if (freshMain.length) pool = freshMain;
    const k = pool[Math.floor(random() * pool.length)];
    used.add(k);
    out.push(items[k]);
  }
  return out;
}
