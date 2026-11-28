// Builds public/data/better-quiz.json: "Which position is better?" questions taken from real,
// server-analysed Lichess games, checked again with a local Stockfish.
//
// Run: npx tsx scripts/build-quiz.ts            (download what's missing, then build)
//      npx tsx scripts/build-quiz.ts --offline  (only use the cached downloads)
//
// Raw downloads and engine results are cached in scripts/.cache/ so re-runs are quick.
// The Lichess token is read from .env and is never printed.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { analyzePosition, type PositionReport } from "../src/lib/positional";

const ROOT = join(import.meta.dirname, "..");
const CACHE = join(ROOT, "scripts", ".cache");
const GAMES_DIR = join(CACHE, "games");
const SF_CACHE = join(CACHE, "sf-evals.json");
const OUT = join(ROOT, "public", "data", "better-quiz.json");
const TARGET = 560; // a few more than we need, the verify step may still trim
const SF_DEPTH = 16;
const POOL_MAX = 4200; // positions checked with the local engine (many are dropped as not quiet)

// ---------------------------------------------------------------- small helpers
let seed = 20261128;
function rand() {
  // mulberry32, so the bank is the same on every run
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fenKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

function token(): string {
  const env = readFileSync(join(ROOT, ".env"), "utf8");
  const t = env.match(/^LICHESS_TOKEN=(.*)$/m)?.[1]?.trim();
  if (!t) throw new Error("LICHESS_TOKEN missing in .env");
  return t;
}

async function lichess(path: string, accept = "application/json"): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await fetch(`https://lichess.org${path}`, { headers: { Authorization: `Bearer ${token()}`, Accept: accept } });
    if (res.status === 429) {
      console.log("  rate limited, waiting 60s");
      await sleep(60_000);
      continue;
    }
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return await res.text();
  }
  throw new Error(`${path}: still rate limited`);
}

// ---------------------------------------------------------------- 1. download
interface Player {
  username: string;
  group: string;
}

async function pickPlayers(): Promise<Player[]> {
  const file = join(CACHE, "players.json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  const players: Player[] = [];
  const seen = new Set<string>();
  const add = (username: string, group: string) => {
    const k = username.toLowerCase();
    if (seen.has(k) || k.endsWith("bot") || k.includes("_bot")) return;
    seen.add(k);
    players.push({ username, group });
  };

  // Strong players: a spread from the rapid and blitz top 100
  for (const perf of ["rapid", "blitz"]) {
    const j = JSON.parse(await lichess(`/api/player/top/100/${perf}`)) as { users: { username: string }[] };
    j.users.filter((_, i) => i % 12 === 3).forEach((u) => add(u.username, `top100-${perf}`));
    await sleep(1500);
  }

  // Club players: the leaders of recent rating-capped arenas (1300 to 2000)
  const arenas = JSON.parse(await lichess("/api/tournament")) as { finished: { id: string; fullName: string; perf: { key: string }; nbPlayers: number }[] };
  await sleep(1500);
  const wanted = arenas.finished.filter((t) => /≤(1500|1700|2000)/.test(t.fullName) && ["rapid", "blitz"].includes(t.perf.key) && t.nbPlayers >= 40);
  for (const t of wanted.slice(0, 4)) {
    const rows = (await lichess(`/api/tournament/${t.id}/results?nb=30`, "application/x-ndjson"))
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { username: string; rating: number });
    rows.forEach((r) => add(r.username, `arena ${t.fullName} (${t.id})`));
    await sleep(1500);
  }
  writeFileSync(file, JSON.stringify(players, null, 1));
  return players;
}

async function download() {
  mkdirSync(GAMES_DIR, { recursive: true });
  const players = await pickPlayers();
  console.log(`${players.length} players`);
  for (const p of players) {
    const file = join(GAMES_DIR, `${p.username}.ndjson`);
    if (existsSync(file)) continue;
    const q = "max=40&rated=true&analysed=true&evals=true&moves=true&opening=true&clocks=false&perfType=rapid,classical,blitz";
    try {
      const text = await lichess(`/api/games/user/${encodeURIComponent(p.username)}?${q}`, "application/x-ndjson");
      writeFileSync(file, text);
      console.log(`  ${p.username.padEnd(22)} ${text.split("\n").filter(Boolean).length} analysed games  [${p.group}]`);
    } catch (e) {
      console.log(`  ${p.username}: ${(e as Error).message}`);
      writeFileSync(file, "");
    }
    await sleep(2000);
  }
}

// ---------------------------------------------------------------- 2. candidates
interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  moves?: string;
  players: { white: { rating?: number; user?: { name: string } }; black: { rating?: number; user?: { name: string } } };
  opening?: { name: string; eco: string };
  analysis?: { eval?: number; mate?: number }[];
}

interface Candidate {
  game: string;
  ply: number;
  fen: string;
  lichess: number; // cp, White's view
  opening: string;
  rating: number;
  endgame: boolean;
  total: number; // all material, both sides
  balance: number; // White minus Black
  local?: number; // local Stockfish, cp, White's view
  quiet?: boolean; // no tactic in the air (see isQuiet)
}

const VAL: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function materialOf(game: Chess) {
  let w = 0;
  let b = 0;
  let nonPawn = 0;
  for (const row of game.board())
    for (const c of row) {
      if (!c) continue;
      if (c.color === "w") w += VAL[c.type];
      else b += VAL[c.type];
      if (c.type !== "p") nonPawn += VAL[c.type];
    }
  return { total: w + b, balance: w - b, endgame: nonPawn <= 26 };
}

function candidatesOf(g: LichessGame): Candidate[] {
  if (g.variant !== "standard" || !g.moves || !g.analysis) return [];
  const sans = g.moves.split(" ");
  const an = g.analysis;
  const chess = new Chess();
  const out: Candidate[] = [];
  const opening = (g.opening?.name ?? "Unknown opening").split(":")[0].replace(/[–—]/g, "-").trim();
  const rating = Math.round(((g.players.white.rating ?? 1500) + (g.players.black.rating ?? 1500)) / 2);
  for (let ply = 1; ply <= Math.min(sans.length, 80); ply++) {
    let mv;
    try {
      mv = chess.move(sans[ply - 1]);
    } catch {
      return out;
    }
    if (ply < 16) continue;
    if (mv.captured || chess.inCheck() || chess.isGameOver()) continue;
    // the game's next move is a capture: an exchange is still going on, so the count on the board is misleading
    if (!sans[ply] || sans[ply].includes("x")) continue;
    const e = [an[ply - 1], an[ply], an[ply + 1]];
    if (e.some((x) => !x || typeof x.eval !== "number")) continue;
    const evals = e.map((x) => x!.eval!);
    if (Math.max(...evals) - Math.min(...evals) > 40) continue;
    if (Math.abs(evals[0]) > 600) continue;
    const m = materialOf(chess);
    out.push({ game: g.id, ply, fen: chess.fen(), lichess: evals[0], opening, rating, ...m });
  }
  return out;
}

function loadGames(): LichessGame[] {
  const games = new Map<string, LichessGame>();
  for (const f of readdirSync(GAMES_DIR)) {
    for (const line of readFileSync(join(GAMES_DIR, f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const g = JSON.parse(line) as LichessGame;
        games.set(g.id, g);
      } catch {
        /* skip a broken line */
      }
    }
  }
  return [...games.values()];
}

// For each game keep at most one "clear edge" and one "about level" position, so the bank is spread out.
function pickPool(all: Candidate[][]): Candidate[] {
  const pool: Candidate[] = [];
  const seen = new Set<string>();
  for (const cands of all) {
    if (pool.length >= POOL_MAX) break;
    const strong = shuffle(cands.filter((c) => Math.abs(c.lichess) >= 140 && Math.abs(c.lichess) <= 450));
    const level = shuffle(cands.filter((c) => Math.abs(c.lichess) <= 25));
    const s = strong.find((c) => !seen.has(fenKey(c.fen)));
    if (s) {
      pool.push(s);
      seen.add(fenKey(s.fen));
    }
    const l = level.find((c) => !seen.has(fenKey(c.fen)) && (!s || Math.abs(c.ply - s.ply) >= 12));
    if (l) {
      pool.push(l);
      seen.add(fenKey(l.fen));
    }
  }
  return pool;
}

// ---------------------------------------------------------------- 3. local Stockfish
const require = createRequire(import.meta.url);
type Sf = { processCommand: (c: string) => void; terminate: () => void };
let listener: (line: string) => void = () => {};
let sf: Sf | null = null;

async function engine(): Promise<Sf> {
  if (sf) return sf;
  sf = require("stockfish")("lite-single", (line: string) => listener(line)) as Sf;
  await new Promise<void>((res) => {
    listener = (l) => l.startsWith("readyok") && res();
    sf!.processCommand("uci");
    sf!.processCommand("isready");
  });
  return sf;
}

interface Lines {
  cp: number; // best line, cp from White's view; mate counts as ±10000
  cp2: number | null; // second best line (only with multipv 2)
  pv: string[]; // best line, UCI moves
}

async function evaluateLines(fen: string, depth: number, multipv = 1): Promise<Lines> {
  const e = await engine();
  const black = fen.split(" ")[1] === "b";
  const lines = new Map<number, { cp: number; pv: string[] }>();
  await new Promise<void>((res) => {
    listener = (l) => {
      if (l.startsWith("info") && l.includes(" pv ") && !l.includes("bound")) {
        const n = Number(l.match(/multipv (\d+)/)?.[1] ?? 1);
        const cp = l.match(/score cp (-?\d+)/);
        const mate = l.match(/score mate (-?\d+)/);
        const score = cp ? Number(cp[1]) : Math.sign(Number(mate![1])) * 10000;
        lines.set(n, { cp: black ? -score : score, pv: l.split(" pv ")[1].trim().split(" ") });
      } else if (l.startsWith("bestmove")) res();
    };
    e.processCommand(`setoption name MultiPV value ${multipv}`);
    e.processCommand(`position fen ${fen}`);
    e.processCommand(`go depth ${depth}`);
  });
  return { cp: lines.get(1)?.cp ?? 0, cp2: lines.get(2)?.cp ?? null, pv: lines.get(1)?.pv ?? [] };
}

// Several engine processes at once: this same script started with --worker answers {fen} messages.
async function evaluateAll(fens: string[], depth: number, multipv: number, onResult: (fen: string, r: Lines) => void) {
  const n = Math.max(1, Math.min(8, availableParallelism() - 4));
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      const child = fork(fileURLToPath(import.meta.url), ["--worker"], { execArgv: process.execArgv });
      try {
        while (next < fens.length) {
          const fen = fens[next++];
          const r = await new Promise<Lines>((res) => {
            child.once("message", (m) => res(m as Lines));
            child.send({ fen, depth, multipv });
          });
          onResult(fen, r);
        }
      } finally {
        child.kill();
      }
    }),
  );
}

if (process.argv.includes("--worker")) {
  process.on("message", async (m) => {
    const { fen, depth, multipv } = m as { fen: string; depth: number; multipv: number };
    process.send!(await evaluateLines(fen, depth, multipv));
  });
}

/**
 * A quiz position must be calm: no piece hanging and no forcing line in the air, so the answer comes
 * from judging the position and not from spotting a tactic. Checked on the engine's top two lines:
 * - playing out the main line until the captures stop must not win or lose 2+ points of material,
 * - the second best move must not be much worse than the best one (no "only move" positions).
 */
function isQuiet(fen: string, r: Lines): boolean {
  if (Math.abs(r.cp) >= 5000) return false;
  const stm = fen.split(" ")[1] === "w" ? 1 : -1;
  if (r.cp2 !== null && (Math.abs(r.cp2) >= 5000 || (r.cp - r.cp2) * stm >= 200)) return false;
  const g = new Chess(fen);
  const start = materialOf(g).balance;
  for (let i = 0; i < Math.min(10, r.pv.length); i++) {
    try {
      g.move({ from: r.pv[i].slice(0, 2), to: r.pv[i].slice(2, 4), promotion: r.pv[i][4] });
    } catch {
      break;
    }
    // stop once things calm down: at least one reply played, no check, the next move is not a capture
    const nx = r.pv[i + 1];
    if (i >= 1 && !g.inCheck() && (!nx || !g.get(nx.slice(2, 4) as never))) break;
  }
  return Math.abs(materialOf(g).balance - start) < 2;
}

// ---------------------------------------------------------------- 4. pairs
type SideName = "white" | "black";
interface Pair {
  forSide: SideName;
  better: Candidate;
  worse: Candidate;
}

const sv = (c: Candidate, s: SideName, key: "lichess" | "local") => (s === "white" ? c[key]! : -c[key]!);
const bal = (c: Candidate, s: SideName) => (s === "white" ? c.balance : -c.balance);

function makePairs(pool: Candidate[]): Pair[] {
  // A position is trusted when the local engine roughly agrees with Lichess
  const ok = pool.filter((c) => c.quiet && c.local !== undefined && Math.abs(c.local) < 5000 && Math.abs(c.local - c.lichess) <= 100);
  const used = new Set<string>();
  const pairs: Pair[] = [];
  const sides: SideName[] = [];
  for (let i = 0; i < 2000; i++) sides.push(i % 2 ? "black" : "white");

  const betterFor = (s: SideName) => shuffle(ok.filter((c) => sv(c, s, "lichess") >= 120 && sv(c, s, "local") >= 100));
  const queues: Record<SideName, Candidate[]> = { white: betterFor("white"), black: betterFor("black") };
  let looseMaterial = 0;

  for (const s of sides) {
    if (pairs.length >= TARGET) break;
    const q = queues[s];
    while (q.length) {
      const b = q.shift()!;
      if (used.has(b.fen)) continue;
      let best: Candidate | null = null;
      let bestCost = Infinity;
      for (const w of ok) {
        if (used.has(w.fen) || w.game === b.game || w.endgame !== b.endgame) continue;
        if (sv(w, s, "lichess") > 30) continue;
        const gap = sv(b, s, "local") - sv(w, s, "local");
        if (gap < 100) continue;
        const matEdge = bal(b, s) - bal(w, s); // > 0: the better one also has more stuff
        if (matEdge > 2 || matEdge < -3) continue;
        if (Math.abs(b.total - w.total) > 8) continue;
        if (matEdge > 0 && looseMaterial > TARGET * 0.25) continue;
        const cost = Math.abs(matEdge) * 4 + Math.abs(b.total - w.total) * 0.5 + Math.abs(b.ply - w.ply) * 0.05 + (w.opening === b.opening ? 1 : 0) + rand();
        if (cost < bestCost) {
          bestCost = cost;
          best = w;
        }
      }
      if (!best) continue;
      used.add(b.fen);
      used.add(best.fen);
      if (bal(b, s) - bal(best, s) > 0) looseMaterial++;
      pairs.push({ forSide: s, better: b, worse: best });
      break;
    }
  }
  return pairs;
}

// ---------------------------------------------------------------- 5. explanations
const sideCap = (s: SideName) => (s === "white" ? "White" : "Black");
const other = (s: SideName): SideName => (s === "white" ? "black" : "white");
const fmtCp = (cp: number) => {
  const v = Math.round(cp / 10) / 10;
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(1)}`;
};

function verdict(cp: number): string {
  const side = cp > 0 ? "White" : "Black";
  const a = Math.abs(cp) / 100;
  if (a < 0.3) return "it's about equal";
  if (a < 0.8) return `${side} is only slightly better`;
  if (a < 1.8) return `${side} is clearly better`;
  if (a < 4) return `${side} is winning`;
  return `${side} is completely winning`;
}

function factor(r: PositionReport, key: string) {
  return r.factors.find((f) => f.key === key)!;
}
function adv(r: PositionReport, key: string, s: SideName) {
  const f = factor(r, key);
  return s === "white" ? f.white - f.black : f.black - f.white;
}
const SCALE: Record<string, number> = { material: 1, king: 1.4, activity: 2.5, pawns: 0.9, center: 2.5 };

function firstSentence(note: string) {
  const i = note.indexOf(". ");
  const first = i > 0 ? note.slice(0, i + 1) : note;
  // "an isolated pawn on d4, f4" reads better as "isolated pawns on d4 and f4"
  return first.replace("doubled pawns on 1 file", "doubled pawns").replace(/\b(an|a) (isolated|passed) pawn on ([a-h][1-8](?:, [a-h][1-8])+)/, (_m, _a, kind: string, list: string) => {
    const sq = list.split(", ");
    if (sq.length > 3) return `${sq.length} ${kind} pawns`;
    return `${kind} pawns on ${sq.slice(0, -1).join(", ")} and ${sq[sq.length - 1]}`;
  });
}
function kingSquare(fen: string, s: SideName) {
  const g = new Chess(fen);
  for (const row of g.board()) for (const c of row) if (c && c.type === "k" && c.color === s[0]) return c.square;
  return "?";
}
function mobilityOf(fen: string, s: SideName) {
  const parts = fen.split(" ");
  parts[1] = s[0];
  parts[3] = "-";
  try {
    return new Chess(parts.join(" ")).moves().length;
  } catch {
    return 0;
  }
}
function pts(n: number) {
  const a = Math.abs(n);
  return a === 1 ? "a pawn" : `${a} points`;
}
function materialText(c: Candidate, s: SideName) {
  const b = bal(c, s);
  if (b === 0) return "material is level";
  return b > 0 ? `${sideCap(s)} is up ${pts(b)}` : `${sideCap(s)} is down ${pts(b)}`;
}

interface Built {
  concept: string;
  explanation: string;
}

// How far a square is from the middle of the board (0.5 on d4/e5, 3.5 in a corner)
function centerDist(square: string) {
  const f = square.charCodeAt(0) - 97;
  const r = Number(square[1]) - 1;
  return Math.max(Math.abs(f - 3.5), Math.abs(r - 3.5));
}
/** Files next to (and at) the king with no own pawn on the king's rank or the two ranks in front of it. */
function shieldGaps(fen: string, s: SideName): number | null {
  const g = new Chess(fen);
  const k = kingSquare(fen, s);
  const kf = k.charCodeAt(0) - 97;
  const kr = Number(k[1]) - 1;
  const rel = s === "white" ? kr : 7 - kr;
  if (rel > 1) return null; // only for a king that is still at home
  const dir = s === "white" ? 1 : -1;
  let gaps = 0;
  for (let f = kf - 1; f <= kf + 1; f++) {
    if (f < 0 || f > 7) continue;
    let cover = false;
    for (let d = f === kf ? 1 : 0; d <= 2; d++) {
      const r = kr + d * dir;
      if (r < 0 || r > 7) continue;
      const p = g.get(`${String.fromCharCode(97 + f)}${r + 1}` as never) as { type: string; color: string } | undefined;
      if (p && p.type === "p" && p.color === s[0]) cover = true;
    }
    if (!cover) gaps++;
  }
  return gaps;
}
/** "Black has an isolated pawn on c5, e6." -> 2; "Black has doubled pawns on 2 files." -> 2 */
function noteCount(notes: string[], prefix: string): number {
  const n = notes.find((x) => x.startsWith(prefix));
  if (!n) return 0;
  const files = n.match(/on (\d+) files?/);
  if (files) return Number(files[1]);
  return (n.match(/[a-h][1-8]/g) ?? []).length;
}
const sameIdea = (a: string, b: string) => a.replace(/\(.*?\)/g, "").replace(/\d+/g, "") === b.replace(/\(.*?\)/g, "").replace(/\d+/g, "");

function explain(p: Pair, betterLabel: "A" | "B"): Built {
  const s = p.forSide;
  const o = other(s);
  const S = sideCap(s);
  const O = sideCap(o);
  const X = betterLabel;
  const Y = betterLabel === "A" ? "B" : "A";
  const rb = analyzePosition(p.better.fen);
  const rw = analyzePosition(p.worse.fen);
  const endgame = rb.phase === "endgame";

  const lines: string[] = [];
  lines.push(`In ${X}, ${verdict(p.better.local!)} (about ${fmtCp(p.better.local!)}). In ${Y}, ${verdict(p.worse.local!)} (about ${fmtCp(p.worse.local!)}).`);

  const matEdge = bal(p.better, s) - bal(p.worse, s);
  const deltas = (["king", "activity", "pawns", "center"] as const)
    .map((k) => ({ k, d: (adv(rb, k, s) - adv(rw, k, s)) / SCALE[k] }))
    .filter((x) => x.d > 0.6)
    .sort((a, b) => b.d - a.d);

  let concept = "";
  const reasons: string[] = [];

  if (matEdge >= 1) {
    concept = "Count the material";
    reasons.push(`Start with the count. In ${X}, ${materialText(p.better, s)}. In ${Y}, ${materialText(p.worse, s)}.`);
  } else if (matEdge < 0) {
    reasons.push(`Material doesn't decide it. In ${X}, ${materialText(p.better, s)}. In ${Y}, ${materialText(p.worse, s)}. Still, ${X} is the better one.`);
  } else if (bal(p.better, s) === 0) {
    reasons.push(`Material is level in both, so the difference is in the position.`);
  } else {
    reasons.push(`The material count is the same in both (${materialText(p.better, s)}), so look deeper.`);
  }

  // Every reason below is checked against both boards, so it never claims something the other position also has.
  const reasonFor: Record<string, () => { text: string; concept: string } | null> = {
    king: () => {
      if (endgame) {
        const kb = kingSquare(p.better.fen, s);
        const ko = kingSquare(p.better.fen, o);
        if (centerDist(kb) + 1 > centerDist(ko)) return null;
        return { text: `Look at the kings. In ${X}, ${S}'s king on ${kb} is more active than ${O}'s king on ${ko}. In the endgame the king is a fighting piece.`, concept: "Active king" };
      }
      // the other king's pawn cover, counted on the board
      const gx = shieldGaps(p.better.fen, o);
      const gy = shieldGaps(p.worse.fen, o);
      if (gx !== null && gx >= 2 && gx > (gy ?? 0)) return { text: `King safety: in ${X}, ${O}'s king has lost its pawn cover on ${gx} files.`, concept: "King safety" };
      const hx = shieldGaps(p.worse.fen, s);
      const hy = shieldGaps(p.better.fen, s);
      if (hx !== null && hx >= 2 && hx > (hy ?? 0)) return { text: `King safety: in ${Y}, ${S}'s king has lost its pawn cover on ${hx} files.`, concept: "King safety" };
      const kingNote = (r: PositionReport, side: string) =>
        factor(r, "king").notes.find((n) => (n.startsWith(`${side}'s king is still`) || n.startsWith(`${side}'s king has been`) || n.includes(`around ${side}'s king`)));
      const opp = kingNote(rb, O);
      if (opp && !factor(rw, "king").notes.some((n) => sameIdea(n, opp))) return { text: `King safety: in ${X}, ${lower(firstSentence(opp))}`, concept: "King safety" };
      const own = kingNote(rw, S);
      if (own && !factor(rb, "king").notes.some((n) => sameIdea(n, own))) return { text: `King safety: in ${Y}, ${lower(firstSentence(own))}`, concept: "King safety" };
      return null;
    },
    activity: () => {
      const mb = [mobilityOf(p.better.fen, s), mobilityOf(p.better.fen, o)];
      const mw = [mobilityOf(p.worse.fen, s), mobilityOf(p.worse.fen, o)];
      const notesX = factor(rb, "activity").notes;
      const notesY = factor(rw, "activity").notes;
      const extra = notesX.find((n) => (n.startsWith(`${S}'s rook`) || n.startsWith(`${S}'s knight`)) && !notesY.includes(n));
      const lag = notesX.find((n) => n.startsWith(`${O} still has`) && !notesY.some((m) => m.startsWith(`${O} still has`)));
      const parts: string[] = [];
      if (mb[0] >= mb[1] + 4 && mb[0] - mb[1] >= mw[0] - mw[1] + 6) parts.push(`in ${X}, ${S}'s pieces have ${mb[0]} possible moves to ${O}'s ${mb[1]}. In ${Y} it's ${mw[0]} to ${mw[1]}.`);
      if (extra) parts.push(parts.length ? firstSentence(extra) : `in ${X}, ${firstSentence(extra)}`);
      if (lag) parts.push(parts.length ? firstSentence(lag) : `in ${X}, ${firstSentence(lag)}`);
      if (!parts.length) return null;
      return { text: `Piece activity: ${parts.slice(0, 2).join(" ")}`, concept: "Active pieces" };
    },
    pawns: () => {
      const nx = factor(rb, "pawns").notes;
      const ny = factor(rw, "pawns").notes;
      // a weakness or a passed pawn that this position has more of than the other one
      const checks: [string[], string[], string, string][] = [
        [nx, ny, `${S} has a passed`, X],
        [nx, ny, `${O} has an isolated`, X],
        [nx, ny, `${O} has doubled`, X],
        [ny, nx, `${O} has a passed`, Y],
        [ny, nx, `${S} has an isolated`, Y],
        [ny, nx, `${S} has doubled`, Y],
      ];
      for (const [here, there, prefix, label] of checks) {
        if (noteCount(here, prefix) > noteCount(there, prefix)) {
          const note = here.find((n) => n.startsWith(prefix))!;
          return { text: `Pawn structure: in ${label}, ${lower(firstSentence(note))}`, concept: prefix.includes("passed") ? "Passed pawn" : "Pawn structure" };
        }
      }
      return null;
    },
    center: () => {
      const n = factor(rb, "center").notes.find((x) => x.startsWith(S));
      if (!n || factor(rw, "center").notes.some((m) => sameIdea(m, n))) return null;
      return { text: `The center: in ${X}, ${lower(firstSentence(n))}`, concept: "Center and space" };
    },
  };

  let added = 0;
  for (const { k } of deltas) {
    if (added >= (matEdge >= 1 ? 1 : 2)) break;
    const r = reasonFor[k]();
    if (!r) continue;
    reasons.push(r.text);
    concept ||= r.concept;
    added++;
  }

  if (!added && matEdge < 1) {
    reasons.push(`The usual checklist looks close here, so it comes down to the details: which pieces have targets and what each side can do in the next few moves.`);
    concept ||= "Concrete play";
  }
  concept ||= endgame ? "Endgame judgement" : "Overall judgement";
  return { concept, explanation: [...lines, ...reasons].join(" ") };
}

function lower(sentence: string) {
  // "White's king..." stays as is, a few generic openers get a lower-case first letter
  return /^(White|Black)\b/.test(sentence) ? sentence : sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

// The title must not give the answer away, so it describes both positions (or position A, which is
// the better one only half the time).
function titleOf(a: Candidate, b: Candidate): string {
  if (!a.endgame) return a.opening.length > 34 ? "Middlegame" : a.opening;
  const kinds = new Set<string>();
  for (const fen of [a.fen, b.fen])
    for (const row of new Chess(fen).board()) for (const c of row) if (c && c.type !== "k" && c.type !== "p") kinds.add(c.type);
  if (kinds.size === 0) return "Pawn endgame";
  if (kinds.size === 1 && kinds.has("r")) return "Rook endgame";
  if (kinds.size === 1 && kinds.has("q")) return "Queen endgame";
  if ([...kinds].every((k) => k === "n" || k === "b")) return "Minor piece endgame";
  return "Endgame";
}

// Positions a full depth-16 review (top two lines) still flagged after the quiet filter: a side to move
// that wins material at once, or an "only move" position. Engine lines vary a little from run to run,
// so these few slipped through; their pairs are left out.
const REVIEW_DROPS = new Set<string>([
  "r2qk1nr/pp1n1b1p/6p1/1B1pB3/8/b3PN2/P1R2PPP/3Q1RK1 b kq -", // only move
  "r2qk2r/pp2pp2/2np1np1/2p5/2PP2bN/2P1PPP1/P5BP/R1BQ1RK1 b kq -", // wins material
  "7k/6R1/p3pB2/1p4Pp/1P2b2r/8/8/6K1 w - -", // wins material
  "rnbq1b1r/p1pp1Qpp/1pk2p2/8/2N1n3/5B2/PPPP1PPP/RNB1K2R b KQ -", // only move
  "r3k2r/ppp3pp/2n1pq2/3n4/2Bb4/8/PP3PPP/RNBQ1RK1 b kq -", // wins material
  "r1b1r1k1/1p2qppp/1np2n2/p1b5/3NP3/P1NQB1PP/1P3PB1/R4RK1 w - -", // wins material
  "2rb2k1/R5p1/3p3p/1b1Ppp2/4n3/4BN1P/P3NPP1/6K1 w - -", // only move
]);

// ---------------------------------------------------------------- rating
// Same mapping as the ranked bank (scripts/build-positions.ts, docs/ARENA.md section 5): piecewise linear in
// the eval gap (pawns, both evals capped at 8): 5+ -> 750, 3 -> 1050, 2 -> 1350, 1.5 -> 1650, 1 -> 1950,
// a material nudge (a count that gives it away is easier, a better position with less stuff is harder)
// and +-50 jitter. The jitter comes from the position itself, so it never moves the rest of the build.
const CAP = 800;
const capped = (cp: number) => Math.max(-CAP, Math.min(CAP, cp));
function jitter(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) / 4294967296 - 0.5) * 100;
}
function ratingOf(p: Pair): number {
  const g = (capped(sv(p.better, p.forSide, "local")) - capped(sv(p.worse, p.forSide, "local"))) / 100;
  const pts: [number, number][] = [
    [1, 1950],
    [1.5, 1650],
    [2, 1350],
    [3, 1050],
    [5, 750],
  ];
  let r = 750;
  if (g <= 1) r = 1950;
  else
    for (let i = 0; i < pts.length - 1; i++) {
      const [g0, r0] = pts[i];
      const [g1, r1] = pts[i + 1];
      if (g >= g0 && g <= g1) {
        r = r0 + ((g - g0) / (g1 - g0)) * (r1 - r0);
        break;
      }
    }
  const matEdge = bal(p.better, p.forSide) - bal(p.worse, p.forSide);
  if (matEdge >= 1) r -= 60;
  if (matEdge < 0) r += 60;
  r += jitter(p.better.fen + p.worse.fen);
  return Math.round(Math.max(650, Math.min(2100, r)));
}
const difficultyOf = (rating: number): 1 | 2 | 3 => (rating < 1200 ? 1 : rating < 1600 ? 2 : 3);

// ---------------------------------------------------------------- main
async function main() {
  if (!process.argv.includes("--offline")) await download();
  const games = loadGames();
  console.log(`${games.length} analysed games loaded`);
  const perGame = games.map(candidatesOf).filter((c) => c.length);
  const candidates = perGame.reduce((n, c) => n + c.length, 0);
  console.log(`${candidates} quiet candidate positions in ${perGame.length} games`);

  const pool = pickPool(shuffle(perGame));
  console.log(`${pool.length} positions in the pool (one clear and one level per game at most)`);

  // Top two engine lines for every pool position: the score, and whether the position is quiet
  const sfCache: Record<string, unknown> = existsSync(SF_CACHE) ? JSON.parse(readFileSync(SF_CACHE, "utf8")) : {};
  const key = (fen: string) => `L${SF_DEPTH}|${fen}`;
  const todo = [...new Set(pool.map((c) => c.fen).filter((fen) => sfCache[key(fen)] === undefined))];
  let done = 0;
  await evaluateAll(todo, SF_DEPTH, 2, (fen, r) => {
    sfCache[key(fen)] = r;
    if (++done % 100 === 0) {
      writeFileSync(SF_CACHE, JSON.stringify(sfCache));
      console.log(`  engine: ${done} of ${todo.length} new positions`);
    }
  });
  for (const c of pool) {
    const r = sfCache[key(c.fen)] as Lines;
    c.local = r.cp;
    c.quiet = isQuiet(c.fen, r);
  }
  writeFileSync(SF_CACHE, JSON.stringify(sfCache));
  const agree = pool.filter((c) => Math.abs(c.local! - c.lichess) <= 100).length;
  console.log(`local engine agrees with Lichess (within 1.0) on ${agree} of ${pool.length}`);
  console.log(`quiet (no tactic in the engine's top two lines): ${pool.filter((c) => c.quiet).length} of ${pool.length}`);

  // A quick depth-10 look must agree too (with some room), so a fast engine check never flips an answer.
  const paired = makePairs(pool);
  const quick = [...new Set(paired.flatMap((p) => [p.better.fen, p.worse.fen]))].filter((fen) => sfCache[`10|${fen}`] === undefined);
  await evaluateAll(quick, 10, 1, (fen, r) => (sfCache[`10|${fen}`] = r.cp));
  writeFileSync(SF_CACHE, JSON.stringify(sfCache));
  const pairs = paired.filter((p) => {
    const sign = p.forSide === "white" ? 1 : -1;
    return ((sfCache[`10|${p.better.fen}`] as number) - (sfCache[`10|${p.worse.fen}`] as number)) * sign >= 60;
  });
  const reviewed = pairs.filter((p) => !REVIEW_DROPS.has(fenKey(p.better.fen)) && !REVIEW_DROPS.has(fenKey(p.worse.fen)));
  console.log(`${pairs.length - reviewed.length} pairs left out after the depth-16 review`);
  pairs.splice(0, pairs.length, ...reviewed);
  console.log(`${paired.length} pairs, ${paired.length - pairs.length} dropped by the quick depth-10 check`);
  const items = pairs.map((p, i) => {
    const betterIsA = rand() < 0.5;
    const label = betterIsA ? "A" : "B";
    const { concept, explanation } = explain(p, label);
    const a = betterIsA ? p.better : p.worse;
    const b = betterIsA ? p.worse : p.better;
    const rating = ratingOf(p);
    const difficulty = difficultyOf(rating);
    return {
      id: `lc-${String(i + 1).padStart(3, "0")}-${p.better.game}`,
      title: titleOf(a, b),
      forSide: p.forSide,
      a: a.fen,
      b: b.fen,
      answer: betterIsA ? "a" : "b",
      concept,
      explanation,
      difficulty,
      rating,
      evals: [a.local, b.local],
      sameMaterial: bal(a, p.forSide) === bal(b, p.forSide),
      sources: [`https://lichess.org/${a.game}#${a.ply}`, `https://lichess.org/${b.game}#${b.ply}`],
      ratings: [a.rating, b.rating],
    };
  });

  mkdirSync(join(ROOT, "public", "data"), { recursive: true });
  writeFileSync(
    OUT,
    JSON.stringify({
      version: 1,
      generated: new Date().toISOString().slice(0, 10),
      source:
        "Positions from rated Lichess games with server analysis (lichess.org API), players from the rapid/blitz top 100 and from rating-capped arenas. Every position re-checked with Stockfish at depth " +
        SF_DEPTH +
        ".",
      items,
    }),
  );

  const count = (f: (x: (typeof items)[number]) => boolean) => items.filter(f).length;
  console.log(`\n${items.length} questions written to public/data/better-quiz.json`);
  console.log(`forSide: white ${count((x) => x.forSide === "white")}, black ${count((x) => x.forSide === "black")}`);
  console.log(`difficulty: 1=${count((x) => x.difficulty === 1)} 2=${count((x) => x.difficulty === 2)} 3=${count((x) => x.difficulty === 3)}`);
  console.log(`same material balance: ${count((x) => x.sameMaterial)}; endgames: ${count((x) => /endgame/i.test(x.title))}`);
  console.log(`games used: ${new Set(items.flatMap((x) => x.sources.map((s) => s.split("#")[0]))).size}`);
  const concepts: Record<string, number> = {};
  for (const x of items) concepts[x.concept] = (concepts[x.concept] ?? 0) + 1;
  console.log("concepts:", concepts);
  sf?.terminate();
  process.exit(0);
}

if (!process.argv.includes("--worker")) void main();
