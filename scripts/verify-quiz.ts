// Checks public/data/better-quiz.json: valid FENs, unique ids and positions, clean wording,
// and a fast Stockfish check (depth 10) that the answer is right on a random 60 questions.
// Run: npx tsx scripts/verify-quiz.ts [--all]
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Chess } from "chess.js";
import { BETTER_POSITION_QUIZ, type QuizItem } from "../src/data/middlegame";

const ROOT = join(import.meta.dirname, "..");
const data = JSON.parse(readFileSync(join(ROOT, "public", "data", "better-quiz.json"), "utf8")) as { version: number; generated: string; source: string; items: QuizItem[] };
const items = data.items;
const problems: string[] = [];
const fenKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

// ---------------------------------------------------------------- static checks
if (items.length < 520) problems.push(`only ${items.length} items (want 520+)`);
const ids = new Set<string>();
const fens = new Map<string, string>();
for (const q of [...BETTER_POSITION_QUIZ, ...items]) {
  if (ids.has(q.id)) problems.push(`duplicate id ${q.id}`);
  ids.add(q.id);
  for (const fen of [q.a, q.b]) {
    try {
      new Chess(fen);
    } catch (e) {
      problems.push(`[${q.id}] bad FEN ${fen}: ${(e as Error).message}`);
    }
    const k = fenKey(fen);
    if (fens.has(k)) problems.push(`[${q.id}] position also used in ${fens.get(k)}`);
    fens.set(k, q.id);
  }
  if (q.answer !== "a" && q.answer !== "b") problems.push(`[${q.id}] answer must be a or b`);
  if (q.forSide !== "white" && q.forSide !== "black") problems.push(`[${q.id}] bad forSide`);
  for (const [field, text] of Object.entries({ title: q.title, concept: q.concept, explanation: q.explanation })) {
    if (/[–—]/.test(text)) problems.push(`[${q.id}] ${field} has an em/en dash`);
    if (/!!|!\s*!/.test(text)) problems.push(`[${q.id}] ${field} has stacked exclamation marks`);
    if (/\b(crucial|delve|navigate|robust)\b|the beauty of|not just .* but/i.test(text)) problems.push(`[${q.id}] ${field} has filler words`);
  }
  // QuizPage swaps a standalone "A" for "Position 1/2", so a sentence must never start with "A " or "B ".
  if (/(^|[.!?:]\s+)[AB]\s/.test(q.explanation)) problems.push(`[${q.id}] a sentence starts with "A " or "B "`);
  if (!/\bA\b/.test(q.explanation) || !/\bB\b/.test(q.explanation)) {
    if (!BETTER_POSITION_QUIZ.includes(q)) problems.push(`[${q.id}] explanation should mention both A and B`);
  }
  if (q.sources && !q.sources.every((s) => /^https:\/\/lichess\.org\/[A-Za-z0-9]{8}#\d+$/.test(s))) problems.push(`[${q.id}] bad source URL`);
  if (!BETTER_POSITION_QUIZ.includes(q) && !q.sources) problems.push(`[${q.id}] missing source`);
}

// ---------------------------------------------------------------- engine spot check
const require = createRequire(import.meta.url);
type Sf = { processCommand: (c: string) => void; terminate: () => void };
let listener: (line: string) => void = () => {};
const sf: Sf = require("stockfish")("lite-single", (line: string) => listener(line));

async function evaluate(fen: string, depth: number): Promise<number> {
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
    sf.processCommand(`position fen ${fen}`);
    sf.processCommand(`go depth ${depth}`);
  });
  return black ? -score : score;
}

async function main() {
  await new Promise<void>((res) => {
    listener = (l) => l.startsWith("readyok") && res();
    sf.processCommand("uci");
    sf.processCommand("isready");
  });
  const all = process.argv.includes("--all");
  const sample = all ? items : [...items].sort(() => Math.random() - 0.5).slice(0, 60);
  let agree = 0;
  let smallGap = 0;
  for (const q of sample) {
    sf.processCommand("ucinewgame");
    const a = await evaluate(q.a, 10);
    const b = await evaluate(q.b, 10);
    const sign = q.forSide === "white" ? 1 : -1;
    const engine = a * sign > b * sign ? "a" : "b";
    const gap = Math.abs(a - b) / 100;
    if (engine === q.answer) agree++;
    else problems.push(`[${q.id}] depth 10 says ${engine} (A ${a}, B ${b} cp, for ${q.forSide})`);
    if (engine === q.answer && gap < 0.5) smallGap++;
  }
  console.log(`${items.length} items (+${BETTER_POSITION_QUIZ.length} built in), ${fens.size} unique positions`);
  console.log(`engine spot check (depth 10): ${agree}/${sample.length} agree with the answer${smallGap ? `, ${smallGap} with a gap under 0.5` : ""}`);
  sf.terminate();
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.slice(0, 40).join("\n- ")}` : "All quiz checks passed.");
  process.exit(problems.length ? 1 : 0);
}

void main();
