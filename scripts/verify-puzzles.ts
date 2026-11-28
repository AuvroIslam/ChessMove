// Checks the two puzzle banks made by scripts/build-puzzles.ts:
//   server/data/puzzles.json (ranked) and public/data/puzzles-practice.json (practice).
// Legality of every move (chess.js), required fields, disjoint pools, minimum sizes, rating spread.
// Prints a rating histogram and the theme mix. Exits with code 1 on any error.
//
// Run: npx tsx scripts/verify-puzzles.ts
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Chess } from "chess.js";

interface Puzzle {
  id: string;
  fen: string;
  setup: string;
  solution: string[];
  rating: number;
  themes: string[];
  gameUrl: string;
}
interface Bank {
  version: number;
  generated: string;
  source: string;
  items: Puzzle[];
}

const ROOT = join(import.meta.dirname, "..");
const FILES = {
  ranked: { path: join(ROOT, "server", "data", "puzzles.json"), min: 2400 },
  practice: { path: join(ROOT, "public", "data", "puzzles-practice.json"), min: 1200 },
};
const RATING_MIN = 600;
const RATING_MAX = 2800;
const BUCKET = 100;
const N_BUCKETS = (RATING_MAX - RATING_MIN) / BUCKET;
const UCI = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

const errors: string[] = [];
const err = (m: string) => {
  if (errors.length < 50) console.log("  ERROR " + m);
  errors.push(m);
};

function checkPuzzle(pool: string, p: Puzzle) {
  const tag = `${pool}/${p?.id}`;
  if (typeof p.id !== "string" || !p.id) return err(`${tag}: missing id`);
  if (typeof p.fen !== "string") return err(`${tag}: missing fen`);
  if (typeof p.setup !== "string" || !UCI.test(p.setup)) return err(`${tag}: bad setup ${p.setup}`);
  if (!Array.isArray(p.solution) || p.solution.length < 1 || p.solution.length > 7 || p.solution.length % 2 !== 1)
    return err(`${tag}: solution must be 1, 3, 5 or 7 plies, got ${p.solution?.length}`);
  if (!p.solution.every((m) => typeof m === "string" && UCI.test(m))) return err(`${tag}: bad UCI in solution`);
  if (!Number.isInteger(p.rating) || p.rating < RATING_MIN || p.rating > RATING_MAX) return err(`${tag}: rating ${p.rating}`);
  if (!Array.isArray(p.themes) || !p.themes.length || !p.themes.every((t) => typeof t === "string"))
    return err(`${tag}: themes`);
  if (typeof p.gameUrl !== "string" || !p.gameUrl.startsWith("https://lichess.org/")) return err(`${tag}: gameUrl ${p.gameUrl}`);
  try {
    const chess = new Chess(p.fen);
    const play = (uci: string) =>
      chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });
    play(p.setup);
    const solver = chess.turn();
    p.solution.forEach((m, i) => {
      if (chess.turn() !== (i % 2 === 0 ? solver : solver === "w" ? "b" : "w")) throw new Error("turn order");
      play(m);
    });
    if (p.themes.some((t) => /^mateIn\d$/.test(t)) && !chess.isCheckmate()) err(`${tag}: mate theme but no mate at the end`);
  } catch (e) {
    err(`${tag}: illegal line (${(e as Error).message})`);
  }
}

const banks: Record<string, Bank> = {};
for (const [name, f] of Object.entries(FILES)) {
  let bank: Bank;
  try {
    bank = JSON.parse(readFileSync(f.path, "utf8"));
  } catch (e) {
    err(`${name}: cannot read ${f.path} (${(e as Error).message})`);
    continue;
  }
  banks[name] = bank;
  if (bank.version !== 1) err(`${name}: version ${bank.version}`);
  if (!bank.generated || Number.isNaN(Date.parse(bank.generated))) err(`${name}: generated`);
  if (bank.source !== "Lichess puzzle database (CC0)") err(`${name}: source "${bank.source}"`);
  if (!Array.isArray(bank.items)) {
    err(`${name}: items is not an array`);
    continue;
  }
  if (bank.items.length < f.min) err(`${name}: ${bank.items.length} puzzles, need at least ${f.min}`);
  const ids = new Set<string>();
  for (let i = 0; i < bank.items.length; i++) {
    const p = bank.items[i];
    if (ids.has(p.id)) err(`${name}: duplicate id ${p.id}`);
    ids.add(p.id);
    if (i && bank.items[i - 1].rating > p.rating) err(`${name}: not sorted by rating at ${p.id}`);
    checkPuzzle(name, p);
  }
}

// disjoint pools
if (banks.ranked && banks.practice) {
  const r = new Set(banks.ranked.items.map((p) => p.id));
  const overlap = banks.practice.items.filter((p) => r.has(p.id)).map((p) => p.id);
  if (overlap.length) err(`pools share ${overlap.length} puzzles, e.g. ${overlap.slice(0, 5).join(" ")}`);
}

// histogram
console.log("\nRating        ranked  practice");
const counts = Object.fromEntries(Object.keys(banks).map((k) => [k, new Array(N_BUCKETS).fill(0)]));
for (const [name, bank] of Object.entries(banks))
  for (const p of bank.items) counts[name][Math.min(N_BUCKETS - 1, Math.floor((p.rating - RATING_MIN) / BUCKET))]++;
const maxCount = Math.max(1, ...(counts.ranked ?? [1]));
for (let b = 0; b < N_BUCKETS; b++) {
  const lo = RATING_MIN + b * BUCKET;
  const r = counts.ranked?.[b] ?? 0;
  const pr = counts.practice?.[b] ?? 0;
  console.log(
    `${String(lo).padStart(4)}-${String(lo + BUCKET - (b === N_BUCKETS - 1 ? 0 : 1)).padEnd(4)}  ${String(r).padStart(6)}  ${String(pr).padStart(8)}  ${"#".repeat(Math.round((r / maxCount) * 30))}`,
  );
  if (r === 0) err(`ranked: no puzzles in ${lo}-${lo + BUCKET - 1}`);
  if (pr === 0) err(`practice: no puzzles in ${lo}-${lo + BUCKET - 1}`);
}
for (const [name, bank] of Object.entries(banks)) console.log(`${name}: ${bank.items.length} puzzles`);

// theme mix
const all = Object.values(banks).flatMap((b) => b.items);
const tally = new Map<string, number>();
for (const p of all) for (const t of p.themes) tally.set(t, (tally.get(t) ?? 0) + 1);
const top = [...tally.entries()].sort((a, b) => b[1] - a[1]);
console.log(`\nThemes over ${all.length} puzzles (share of puzzles carrying the tag):`);
console.log(top.map(([t, n]) => `${t} ${((n / all.length) * 100).toFixed(0)}%`).join(", "));
const lens = [1, 3, 5, 7].map((n) => `${(n + 1) / 2} move${n > 1 ? "s" : ""}: ${all.filter((p) => p.solution.length === n).length}`);
console.log(`Solution length: ${lens.join(", ")}`);

if (errors.length) {
  console.log(`\nFAILED with ${errors.length} error(s)`);
  process.exit(1);
}
console.log("\nAll puzzle checks passed");
