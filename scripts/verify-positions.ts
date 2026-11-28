// Checks server/data/positions.json, the RANKED "Which position is better?" bank (docs/ARENA.md, section 5):
// counts, unique ids and positions, no position shared with the practice bank, every field, clean wording,
// rating and difficulty spread, variety, and a local Stockfish check on a random sample.
// Also checks that every practice item (public/data/better-quiz.json) has a rating.
//
// Run: npx tsx scripts/verify-positions.ts [--sample 100] [--depth 14] [--workers 6] [--seed 1]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";

const ROOT = join(import.meta.dirname, "..");
const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const SAMPLE = arg("--sample", 100);
const DEPTH = arg("--depth", 14);
const WORKERS = arg("--workers", Math.max(1, Math.min(8, availableParallelism() - 4)));
const MIN_ITEMS = 2000;

interface PositionItem {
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
  evals?: number[];
  sources?: string[];
}

// ---------------------------------------------------------------- engine (one process per worker)
const require = createRequire(import.meta.url);
type Sf = { processCommand: (c: string) => void; terminate: () => void };

async function workerMain() {
  let listener: (l: string) => void = () => {};
  const sf: Sf = require("stockfish")("lite-single", (l: string) => listener(l));
  await new Promise<void>((res) => {
    listener = (l) => l.startsWith("readyok") && res();
    sf.processCommand("uci");
    sf.processCommand("isready");
  });
  process.on("message", async (m) => {
    const { fen, depth } = m as { fen: string; depth: number };
    const black = fen.split(" ")[1] === "b";
    let score = 0;
    await new Promise<void>((res) => {
      listener = (l) => {
        if (l.startsWith("info") && l.includes(" pv ") && !l.includes("bound")) {
          const cp = l.match(/score cp (-?\d+)/);
          const mate = l.match(/score mate (-?\d+)/);
          score = cp ? Number(cp[1]) : Math.sign(Number(mate![1])) * 10000;
        } else if (l.startsWith("bestmove")) res();
      };
      sf.processCommand("ucinewgame");
      sf.processCommand(`position fen ${fen}`);
      sf.processCommand(`go depth ${depth}`);
    });
    process.send!({ fen, cp: black ? -score : score });
  });
}

async function evaluateAll(fens: string[], depth: number): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  let next = 0;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      const child = fork(fileURLToPath(import.meta.url), ["--worker"], { execArgv: process.execArgv });
      try {
        while (next < fens.length) {
          const fen = fens[next++];
          const cp = await new Promise<number>((res) => {
            child.once("message", (m) => res((m as { cp: number }).cp));
            child.send({ fen, depth });
          });
          out.set(fen, cp);
        }
      } finally {
        child.kill();
      }
    }),
  );
  return out;
}

// ---------------------------------------------------------------- checks
const fenKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");
const problems: string[] = [];
const warn = (id: string, msg: string) => problems.push(`[${id}] ${msg}`);

function checkText(id: string, field: string, text: string) {
  if (typeof text !== "string" || !text.trim()) return warn(id, `${field} is empty`);
  if (/[–—]/.test(text)) warn(id, `${field} has an em/en dash`);
  if (/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(text)) warn(id, `${field} has an emoji`);
  if (/!!|!\s*!/.test(text)) warn(id, `${field} has stacked exclamation marks`);
  if (/\b(crucial|delve|navigate|robust)\b|the beauty of|not just .* but/i.test(text)) warn(id, `${field} has filler words`);
  if (/undefined|NaN|\?\?|\$\{/.test(text)) warn(id, `${field} has a template leftover`);
}

function checkItem(q: PositionItem, ranked: boolean) {
  const id = q.id ?? "(no id)";
  if (typeof q.id !== "string" || !q.id) warn(id, "missing id");
  for (const fen of [q.a, q.b]) {
    try {
      const g = new Chess(fen);
      if (g.isGameOver()) warn(id, `game over in ${fen}`);
    } catch (e) {
      warn(id, `bad FEN ${fen}: ${(e as Error).message}`);
    }
  }
  if (q.a === q.b) warn(id, "A and B are the same position");
  if (q.answer !== "a" && q.answer !== "b") warn(id, "answer must be a or b");
  if (q.forSide !== "white" && q.forSide !== "black") warn(id, "bad forSide");
  if (![1, 2, 3].includes(q.difficulty)) warn(id, `bad difficulty ${q.difficulty}`);
  if (typeof q.rating !== "number" || !Number.isInteger(q.rating) || q.rating < 400 || q.rating > 2800) warn(id, `bad rating ${q.rating}`);
  else if (q.difficulty !== (q.rating < 1200 ? 1 : q.rating < 1600 ? 2 : 3)) warn(id, `difficulty ${q.difficulty} does not match rating ${q.rating}`);
  checkText(id, "title", q.title);
  checkText(id, "concept", q.concept);
  checkText(id, "explanation", q.explanation);
  // The UI may swap a standalone "A" for "Position 1/2", so a sentence must never start with "A " or "B ".
  if (/(^|[.!?:]\s+)[AB]\s/.test(q.explanation)) warn(id, `a sentence starts with "A " or "B "`);
  if (!/\bA\b/.test(q.explanation) || !/\bB\b/.test(q.explanation)) warn(id, "explanation should mention both A and B");
  if (/\bposition [12]\b|\bfirst position\b|\bsecond position\b/i.test(q.explanation)) warn(id, "explanation names the positions by something other than A and B");
  // The explanation must point at the same answer as the field
  const better = q.answer === "a" ? "A" : "B";
  if (q.evals?.length === 2) {
    const s = q.forSide === "white" ? 1 : -1;
    const engineBetter = (q.evals[0] - q.evals[1]) * s > 0 ? "A" : "B";
    if (engineBetter !== better) warn(id, `stored evals favour ${engineBetter} but the answer is ${better}`);
  }
  if (ranked) {
    if (!q.gameUrl || !/^https:\/\/lichess\.org\/[A-Za-z0-9]{8}#\d+$/.test(q.gameUrl)) warn(id, `bad gameUrl ${q.gameUrl}`);
    if (!q.sources || q.sources.length !== 2 || !q.sources.every((s) => /^https:\/\/lichess\.org\/[A-Za-z0-9]{8}#\d+$/.test(s))) warn(id, "bad sources");
    if (!q.evals || q.evals.length !== 2 || q.evals.some((x) => typeof x !== "number")) warn(id, "bad evals");
  }
}

function histogram(values: number[], width: number) {
  const h: Record<string, number> = {};
  for (const v of values) {
    const k = String(Math.floor(v / width) * width);
    h[k] = (h[k] ?? 0) + 1;
  }
  return Object.entries(h)
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([k, n]) => `${k.padStart(4)}: ${String(n).padStart(4)} ${"#".repeat(Math.round(n / 10))}`)
    .join("\n");
}

async function main() {
  const ranked = JSON.parse(readFileSync(join(ROOT, "server", "data", "positions.json"), "utf8")) as { items: PositionItem[] };
  const practice = JSON.parse(readFileSync(join(ROOT, "public", "data", "better-quiz.json"), "utf8")) as { items: PositionItem[] };
  const items = ranked.items;

  // counts and uniqueness
  if (items.length < MIN_ITEMS) problems.push(`only ${items.length} ranked items (want ${MIN_ITEMS}+)`);
  const ids = new Set<string>();
  const fens = new Map<string, string>();
  for (const q of items) {
    if (ids.has(q.id)) warn(q.id, "duplicate id");
    ids.add(q.id);
    for (const fen of [q.a, q.b]) {
      const k = fenKey(fen);
      if (fens.has(k)) warn(q.id, `position also used in ${fens.get(k)}`);
      fens.set(k, q.id);
    }
    checkItem(q, true);
  }

  // no position shared with the practice bank (both ways round, the practice file is public)
  const practiceFens = new Set(practice.items.flatMap((q) => [fenKey(q.a), fenKey(q.b)]));
  const shared = [...fens.keys()].filter((k) => practiceFens.has(k));
  for (const k of shared) warn(fens.get(k)!, `position is also in the practice bank: ${k}`);
  const practiceGames = new Set(practice.items.flatMap((q) => (q.sources ?? []).map((s) => s.split("/").pop()!.split("#")[0])));
  const sharedGames = new Set(items.flatMap((q) => (q.sources ?? []).map((s) => s.split("/").pop()!.split("#")[0])).filter((g) => practiceGames.has(g)));

  // practice items: a rating on every one, same rules
  let practiceProblems = 0;
  const before = problems.length;
  for (const q of practice.items) checkItem(q, false);
  practiceProblems = problems.length - before;
  if (practice.items.length < 500) problems.push(`practice bank has only ${practice.items.length} items (want 500+)`);

  // spread and variety
  const count = (f: (x: PositionItem) => boolean) => items.filter(f).length;
  const white = count((x) => x.forSide === "white");
  const ansA = count((x) => x.answer === "a");
  const games = new Set(items.flatMap((x) => (x.sources ?? []).map((s) => s.split("#")[0])));
  const titles: Record<string, number> = {};
  for (const x of items) titles[x.title] = (titles[x.title] ?? 0) + 1;
  const concepts: Record<string, number> = {};
  for (const x of items) concepts[x.concept] = (concepts[x.concept] ?? 0) + 1;
  const endgames = count((x) => /endgame/i.test(x.title));
  if (Math.abs(white / items.length - 0.5) > 0.1) problems.push(`forSide is lopsided: ${white} white of ${items.length}`);
  if (Math.abs(ansA / items.length - 0.5) > 0.1) problems.push(`answer is lopsided: ${ansA} "a" of ${items.length}`);
  if (games.size < items.length) problems.push(`only ${games.size} games for ${items.length} items`);
  const topTitle = Object.entries(titles).sort((a, b) => b[1] - a[1])[0];
  if (topTitle[1] > items.length * 0.2) problems.push(`one title covers too much: ${topTitle[0]} ${topTitle[1]}`);
  const ratings = items.map((x) => x.rating);
  const diff = [1, 2, 3].map((d) => count((x) => x.difficulty === d));
  if (diff.some((n) => n < items.length * 0.15)) problems.push(`difficulty is lopsided: ${diff.join("/")}`);

  console.log(`ranked: ${items.length} items, ${fens.size} unique positions, ${ids.size} unique ids`);
  console.log(`practice: ${practice.items.length} items, ${practice.items.filter((q) => typeof q.rating === "number").length} with a rating, ${practiceProblems} problem(s)`);
  console.log(`shared with practice: ${shared.length} positions, ${sharedGames.size} games`);
  console.log(`forSide white ${white} / black ${items.length - white}; answer a ${ansA} / b ${items.length - ansA}`);
  console.log(`difficulty 1=${diff[0]} 2=${diff[1]} 3=${diff[2]}; endgames ${endgames}; ${games.size} different games; ${Object.keys(titles).length} titles`);
  console.log(`rating min ${Math.min(...ratings)} max ${Math.max(...ratings)} median ${[...ratings].sort((a, b) => a - b)[Math.floor(ratings.length / 2)]}`);
  console.log(`ranked rating histogram (100-point buckets):\n${histogram(ratings, 100)}`);
  const pr = practice.items.map((q) => q.rating).filter((r) => typeof r === "number");
  if (pr.length) console.log(`practice rating histogram:\n${histogram(pr, 100)}`);
  console.log("top titles:", Object.entries(titles).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t, n]) => `${t} ${n}`).join(", "));
  console.log("concepts:", Object.entries(concepts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} ${n}`).join(", "));

  // engine agreement on a random sample
  if (SAMPLE > 0) {
    let seed = arg("--seed", Date.now() % 100000);
    const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const sample = [...items].map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, SAMPLE).map((x) => x[1]);
    const evals = await evaluateAll(sample.flatMap((q) => [q.a, q.b]), DEPTH);
    let agree = 0;
    let small = 0;
    const gaps: number[] = [];
    for (const q of sample) {
      const s = q.forSide === "white" ? 1 : -1;
      const a = evals.get(q.a)!;
      const b = evals.get(q.b)!;
      const gap = (q.answer === "a" ? a - b : b - a) * s;
      gaps.push(gap);
      if (gap > 0) agree++;
      else warn(q.id, `depth ${DEPTH} disagrees (A ${a}, B ${b} cp, for ${q.forSide}, answer ${q.answer})`);
      if (gap > 0 && gap < 60) small++;
    }
    gaps.sort((x, y) => x - y);
    console.log(
      `engine check (depth ${DEPTH}, ${sample.length} random items): ${agree}/${sample.length} agree` +
        `${small ? `, ${small} with a gap under 0.6` : ""}; gap 10th/50th percentile ${gaps[Math.floor(gaps.length * 0.1)]}/${gaps[Math.floor(gaps.length / 2)]} cp`,
    );
  }

  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.slice(0, 50).join("\n- ")}` : "\nAll position bank checks passed.");
  process.exit(problems.length ? 1 : 0);
}

if (process.argv.includes("--worker")) void workerMain();
else void main();
