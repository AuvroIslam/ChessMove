// Builds the two puzzle banks from the Lichess puzzle database (CC0, https://database.lichess.org/#puzzles):
//   server/data/puzzles.json            ranked pool (server only, never sent to the browser in full)
//   public/data/puzzles-practice.json   practice pool for Puzzle Runs
// The pools are disjoint. See docs/ARENA.md section 5.
//
// Run: npx tsx scripts/build-puzzles.ts            (download the CSV if missing, then build)
//      npx tsx scripts/build-puzzles.ts --offline  (only use the cached download)
//
// The compressed CSV (about 300 MB) is cached in scripts/.cache/. The download resumes from a
// .part file if it was cut off. The CSV is decompressed and parsed as a stream, never loaded whole.
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { Decompress } from "fzstd";
import { Chess } from "chess.js";

const ROOT = join(import.meta.dirname, "..");
const CACHE = join(ROOT, "scripts", ".cache");
const URL_DB = "https://database.lichess.org/lichess_db_puzzle.csv.zst";
const ZST = join(CACHE, "lichess_db_puzzle.csv.zst");
const OUT_RANKED = join(ROOT, "server", "data", "puzzles.json");
const OUT_PRACTICE = join(ROOT, "public", "data", "puzzles-practice.json");

// Selection rules (ARENA.md section 5)
const MIN_POPULARITY = 85;
const MIN_PLAYS = 300;
const MAX_RD = 90;
const MIN_SOLVER_MOVES = 1;
const MAX_SOLVER_MOVES = 4;
const RATING_MIN = 600;
const RATING_MAX = 2800; // inclusive, the last bucket is 2700-2800
const BUCKET = 100;
const N_BUCKETS = (RATING_MAX - RATING_MIN) / BUCKET; // 22
const PER_BUCKET = 175; // 3850 total if every bucket fills: about 2/3 ranked, 1/3 practice
const RESERVOIR = 2500; // random candidates kept per bucket before the theme balancing
const MOTIF_CAP = 0.2; // no single main motif above 20% of a bucket (relaxed only if a bucket runs dry)

interface Puzzle {
  id: string;
  fen: string;
  setup: string;
  solution: string[];
  rating: number;
  themes: string[];
  gameUrl: string;
}

// ---------------------------------------------------------------- seeded random
let seed = 20261128;
function rand() {
  // mulberry32, so the banks are the same on every run
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------------------------------------------------------------- download (resume-safe)
async function download() {
  if (existsSync(ZST)) {
    console.log(`Using cached ${ZST} (${(statSync(ZST).size / 1e6).toFixed(0)} MB)`);
    return;
  }
  if (process.argv.includes("--offline")) throw new Error(`--offline but ${ZST} is missing`);
  mkdirSync(CACHE, { recursive: true });
  const part = ZST + ".part";
  for (let attempt = 1; attempt <= 20; attempt++) {
    const have = existsSync(part) ? statSync(part).size : 0;
    const res = await fetch(URL_DB, { headers: have ? { Range: `bytes=${have}-` } : {} });
    if (res.status === 416) break; // already complete
    if (!res.ok || !res.body) throw new Error(`Download failed: HTTP ${res.status}`);
    const resumed = res.status === 206;
    const total = resumed
      ? Number(res.headers.get("content-range")?.split("/")[1] ?? 0)
      : Number(res.headers.get("content-length") ?? 0);
    console.log(`${resumed ? `Resuming at ${(have / 1e6).toFixed(0)} MB` : "Downloading"} of ${(total / 1e6).toFixed(0)} MB`);
    let got = resumed ? have : 0;
    let lastLog = Date.now();
    const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
    body.on("data", (c: Buffer) => {
      got += c.length;
      if (Date.now() - lastLog > 5000) {
        lastLog = Date.now();
        console.log(`  ${(got / 1e6).toFixed(0)} / ${(total / 1e6).toFixed(0)} MB`);
      }
    });
    try {
      await pipeline(body, createWriteStream(part, { flags: resumed ? "a" : "w" }));
    } catch (e) {
      console.log(`  connection dropped (${(e as Error).message}), retrying`);
      continue;
    }
    if (total && statSync(part).size >= total) break;
  }
  renameSync(part, ZST);
  console.log(`Saved ${ZST}`);
}

// ---------------------------------------------------------------- streaming CSV
async function streamLines(onLine: (line: string) => void) {
  const decoder = new TextDecoder();
  let rest = "";
  const zs = new Decompress((chunk, final) => {
    const text = rest + decoder.decode(chunk, { stream: !final });
    const lines = text.split("\n");
    rest = lines.pop() ?? "";
    for (const l of lines) onLine(l);
    if (final && rest) {
      onLine(rest);
      rest = "";
    }
  });
  const file = createReadStream(ZST, { highWaterMark: 1 << 20 });
  for await (const chunk of file) zs.push(chunk as Uint8Array);
  zs.push(new Uint8Array(0), true);
  if (rest) onLine(rest);
}

// ---------------------------------------------------------------- themes
// The main motif decides the theme mix. Order matters: the first match wins.
const MOTIFS = [
  "mateIn1", "mateIn2", "mateIn3", "mateIn4",
  "fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "deflection", "attraction",
  "clearance", "interference", "intermezzo", "xRayAttack", "capturingDefender", "trappedPiece",
  "sacrifice", "quietMove", "defensiveMove", "promotion", "advancedPawn", "zugzwang",
  "hangingPiece", "exposedKing", "kingsideAttack", "queensideAttack", "attackingF2F7",
];
// Core motifs get two picks per round-robin lap, the rest one, so the classics (mates, forks, pins,
// loose pieces) lead the mix while the rarer ideas still show up.
const CORE = new Set([
  "mateIn1", "mateIn2", "mateIn3", "fork", "pin", "skewer", "discoveredAttack", "hangingPiece",
  "sacrifice", "deflection", "endgame",
]);
function mainMotif(themes: string[]): string {
  for (const m of MOTIFS) if (themes.includes(m)) return m;
  if (themes.includes("endgame")) return "endgame";
  if (themes.includes("crushing")) return "crushing";
  if (themes.includes("advantage")) return "advantage";
  return "other";
}

// ---------------------------------------------------------------- validation
function uciMove(chess: Chess, uci: string) {
  return chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
}
function validatePuzzle(p: Puzzle): string | null {
  try {
    const chess = new Chess(p.fen);
    uciMove(chess, p.setup);
    for (const m of p.solution) uciMove(chess, m);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

// ---------------------------------------------------------------- main
async function main() {
  await download();

  const reservoirs: Puzzle[][] = Array.from({ length: N_BUCKETS }, () => []);
  const seen = new Array(N_BUCKETS).fill(0);
  let rows = 0;
  let passed = 0;
  let header = true;
  const t0 = Date.now();

  await streamLines((line) => {
    if (header) {
      header = false;
      if (line.startsWith("PuzzleId")) return;
    }
    if (!line) return;
    rows++;
    if (rows % 1_000_000 === 0) console.log(`  ${rows / 1e6}M rows, ${passed} pass the filters (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
    const c = line.split(",");
    if (c.length < 9) return;
    const rating = Number(c[3]);
    const rd = Number(c[4]);
    const pop = Number(c[5]);
    const plays = Number(c[6]);
    if (!(rating >= RATING_MIN && rating <= RATING_MAX)) return;
    if (!(pop >= MIN_POPULARITY && plays >= MIN_PLAYS && rd <= MAX_RD)) return;
    const moves = c[2].trim().split(" ");
    const solverMoves = moves.length / 2;
    if (moves.length % 2 !== 0 || solverMoves < MIN_SOLVER_MOVES || solverMoves > MAX_SOLVER_MOVES) return;
    passed++;
    const b = Math.min(N_BUCKETS - 1, Math.floor((rating - RATING_MIN) / BUCKET));
    const p: Puzzle = {
      id: c[0],
      fen: c[1],
      setup: moves[0],
      solution: moves.slice(1),
      rating,
      themes: c[7].trim().split(" ").filter(Boolean),
      gameUrl: c[8],
    };
    // reservoir sampling (algorithm R) per bucket, so the sample is spread over the whole file
    const n = ++seen[b];
    if (reservoirs[b].length < RESERVOIR) reservoirs[b].push(p);
    else {
      const j = Math.floor(rand() * n);
      if (j < RESERVOIR) reservoirs[b][j] = p;
    }
  });
  console.log(`Read ${rows} rows in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${passed} pass the filters`);

  const ranked: Puzzle[] = [];
  const practice: Puzzle[] = [];
  let dropped = 0;
  const motifMix = new Map<string, number>();
  for (let b = 0; b < N_BUCKETS; b++) {
    // validate, then group by main motif
    const groups = new Map<string, Puzzle[]>();
    for (const p of shuffle(reservoirs[b])) {
      if (validatePuzzle(p)) {
        dropped++;
        continue;
      }
      const m = mainMotif(p.themes);
      if (!groups.has(m)) groups.set(m, []);
      groups.get(m)!.push(p);
    }
    const target = Math.min(PER_BUCKET, [...groups.values()].reduce((s, g) => s + g.length, 0));
    const cap = Math.max(1, Math.floor(target * MOTIF_CAP));
    const picked: Puzzle[] = [];
    const used = new Map<string, number>();
    // round robin over the motifs (random order each lap) with a cap per motif
    const pass = (withCap: boolean) => {
      let progress = true;
      while (picked.length < target && progress) {
        progress = false;
        for (const m of shuffle([...groups.keys()])) {
          if (picked.length >= target) break;
          const g = groups.get(m)!;
          for (let k = CORE.has(m) ? 2 : 1; k > 0 && g.length && picked.length < target; k--) {
            if (withCap && (used.get(m) ?? 0) >= cap) break;
            picked.push(g.pop()!);
            used.set(m, (used.get(m) ?? 0) + 1);
            progress = true;
          }
        }
      }
    };
    pass(true);
    pass(false);
    for (const [m, n] of used) motifMix.set(m, (motifMix.get(m) ?? 0) + n);
    // split 2:1 in pick order so both pools keep the same theme mix
    picked.forEach((p, i) => (i % 3 === 2 ? practice : ranked).push(p));
    const lo = RATING_MIN + b * BUCKET;
    console.log(`  ${lo}-${lo + BUCKET - 1 + (b === N_BUCKETS - 1 ? 1 : 0)}: ${seen[b]} candidates, picked ${picked.length}`);
  }
  const total = [...motifMix.values()].reduce((a, b) => a + b, 0);
  console.log(
    "Main motif mix: " +
      [...motifMix.entries()].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${m} ${((n / total) * 100).toFixed(1)}%`).join(", "),
  );
  if (dropped) console.log(`Dropped ${dropped} candidates that failed the chess.js check`);

  const ids = new Set(ranked.map((p) => p.id));
  if (practice.some((p) => ids.has(p.id))) throw new Error("pools overlap");
  writeBank(OUT_RANKED, ranked);
  writeBank(OUT_PRACTICE, practice);
  console.log(`Ranked: ${ranked.length} -> ${OUT_RANKED}`);
  console.log(`Practice: ${practice.length} -> ${OUT_PRACTICE}`);
}

function writeBank(path: string, items: Puzzle[]) {
  items.sort((a, b) => a.rating - b.rating || a.id.localeCompare(b.id));
  mkdirSync(dirname(path), { recursive: true });
  const head = {
    version: 1,
    generated: new Date().toISOString(),
    source: "Lichess puzzle database (CC0)",
  };
  const body = items
    .map((p) =>
      JSON.stringify({ id: p.id, fen: p.fen, setup: p.setup, solution: p.solution, rating: p.rating, themes: p.themes, gameUrl: p.gameUrl }),
    )
    .join(",\n");
  const json = JSON.stringify(head).slice(0, -1) + `,"items":[\n${body}\n]}\n`;
  JSON.parse(json); // sanity
  writeFileSync(path, json);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
