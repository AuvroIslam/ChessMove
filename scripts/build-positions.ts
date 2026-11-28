// Builds server/data/positions.json: the RANKED "Which position is better?" bank (docs/ARENA.md, section 5).
// Same idea as scripts/build-quiz.ts (which made the practice bank public/data/better-quiz.json), at a
// bigger scale: real positions from server-analysed Lichess games, paired so one is clearly better for
// the side to judge, each pair re-checked with a local Stockfish, and rated on the PLO scale.
//
// Run (every step is cached, so a run can be stopped and started again at any time):
//   npx tsx scripts/build-positions.ts                      find players, download, then build
//   npx tsx scripts/build-positions.ts --download-only      only download (add --minutes 20 to stop early)
//   npx tsx scripts/build-positions.ts --offline            only use what is already downloaded
//   --games 9000   how many new analysed games to aim for (default 9000)
//   --workers 6    engine processes (default: cores - 4, at most 12)
//   --shared       also use scripts/.cache/games (see below)
//
// Caches (scripts/.cache/):
//   pos-players.json   players found per rating band
//   pos-games/         one NDJSON file of analysed games per player (separate from games/, which
//                      build-quiz.ts reads in full, so these downloads never change the practice bank)
//   pos-sf.json        local Stockfish evals by depth and FEN
// With --shared the games in games/ are read too (read only), minus every game and FEN used by better-quiz.json.
// By default they are not, so the ranked bank never shares a game with the practice bank, even after a rebuild.
// The Lichess token is read from .env and is never printed.
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { Chess } from "chess.js";
import { analyzePosition, type PositionReport } from "../src/lib/positional";

const ROOT = join(import.meta.dirname, "..");
const CACHE = join(ROOT, "scripts", ".cache");
const OWN_GAMES = join(CACHE, "pos-games");
const SHARED_GAMES = join(CACHE, "games");
const PLAYERS = join(CACHE, "pos-players.json");
const QUIZ_PLAYERS = join(CACHE, "players.json");
const SF_CACHE = join(CACHE, "pos-sf.json");
const QUIZ = join(ROOT, "public", "data", "better-quiz.json");
const OUT = join(ROOT, "server", "data", "positions.json");

const arg = (name: string, def: number) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? Number(process.argv[i + 1]) : def;
};
const GAME_TARGET = arg("--games", 9000);
const MINUTES = arg("--minutes", 600);
const SF_DEPTH = 14; // main local check
const QUICK_DEPTH = 10; // a fast look must agree too, so a quick engine check never flips an answer
const PAIR_TARGET = 2400; // more than the 2000 needed, the quick check trims some
const POOL_MAX = 15000;
const GAMES_PER_PLAYER = 60;

// ---------------------------------------------------------------- small helpers
let seed = 20261129;
function rand() {
  // mulberry32, so the bank is the same on every run
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
/** A random stream seeded by a text (a game id), so one game's picks never depend on the other games. */
function hashOf(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
function rngFrom(text: string) {
  let st = hashOf(text) | 0;
  return () => {
    st = (st + 0x6d2b79f5) | 0;
    let t = Math.imul(st ^ (st >>> 15), 1 | st);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(arr: T[], rng = rand): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const fenKey = (fen: string) => fen.split(" ").slice(0, 4).join(" ");

function writeJsonAtomic(file: string, data: unknown) {
  writeFileSync(file + ".tmp", typeof data === "string" ? data : JSON.stringify(data));
  renameSync(file + ".tmp", file);
}

function token(): string {
  const env = readFileSync(join(ROOT, ".env"), "utf8");
  const t = env.match(/^LICHESS_TOKEN=(.*)$/m)?.[1]?.trim();
  if (!t) throw new Error("LICHESS_TOKEN missing in .env");
  return t;
}

async function lichess(path: string, accept = "application/json", timeoutMs = 120_000): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(`https://lichess.org${path}`, { headers: { Authorization: `Bearer ${token()}`, Accept: accept }, signal: ctrl.signal });
      if (res.status === 429) {
        console.log("  rate limited, waiting 60s");
        await sleep(60_000);
        continue;
      }
      if (!res.ok) throw new Error(`${path.split("?")[0]}: HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(`${path.split("?")[0]}: still rate limited`);
}

// ---------------------------------------------------------------- 1. players across 1000-2800
interface Player {
  username: string;
  rating: number;
  band: number; // rating band start, 200 wide
  from: string;
}
const bandOf = (r: number) => Math.max(1000, Math.min(2600, Math.floor(r / 200) * 200));

async function findPlayers(): Promise<Player[]> {
  if (existsSync(PLAYERS)) return JSON.parse(readFileSync(PLAYERS, "utf8"));
  const skip = new Set<string>();
  if (existsSync(QUIZ_PLAYERS)) for (const p of JSON.parse(readFileSync(QUIZ_PLAYERS, "utf8")) as { username: string }[]) skip.add(p.username.toLowerCase());
  const found = new Map<string, Player>();
  const add = (username: string, rating: number, from: string, title?: string) => {
    const k = username.toLowerCase();
    if (title === "BOT" || skip.has(k) || found.has(k) || k.endsWith("bot") || k.includes("_bot")) return;
    if (!(rating >= 1000)) return;
    found.set(k, { username, rating, band: bandOf(rating), from });
  };

  // Strong players: the top 200 lists
  for (const perf of ["rapid", "blitz", "classical"]) {
    const j = JSON.parse(await lichess(`/api/player/top/200/${perf}`)) as { users: { username: string; title?: string; perfs: Record<string, { rating: number }> }[] };
    for (const u of j.users) add(u.username, u.perfs[perf]?.rating ?? 2500, `top200-${perf}`, u.title);
    await sleep(1500);
  }

  // Everyone else: the players of current and recent arenas (hourly ones cover all ratings,
  // the rating-capped ones add more club players)
  const list = JSON.parse(await lichess("/api/tournament")) as Record<string, { id: string; fullName: string; perf: { key: string }; nbPlayers: number; variant?: { key: string } }[]>;
  await sleep(1500);
  const arenas = [...(list.started ?? []), ...(list.finished ?? [])].filter(
    (t) => ["rapid", "blitz", "classical"].includes(t.perf.key) && t.nbPlayers >= 20 && (t.variant?.key ?? "standard") === "standard",
  );
  console.log(`${arenas.length} arenas to look at`);
  for (const t of arenas) {
    try {
      const rows = (await lichess(`/api/tournament/${t.id}/results?nb=300`, "application/x-ndjson"))
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { username: string; rating: number; title?: string });
      rows.forEach((r) => add(r.username, r.rating, `arena ${t.fullName} (${t.id})`, r.title));
      console.log(`  ${t.fullName.padEnd(28)} ${rows.length} players, ${found.size} so far`);
    } catch (e) {
      console.log(`  ${t.id}: ${(e as Error).message}`);
    }
    await sleep(1500);
  }

  // Download order: one player from each rating band in turn, so the games span the whole range
  const byBand = new Map<number, Player[]>();
  for (const p of found.values()) byBand.set(p.band, [...(byBand.get(p.band) ?? []), p]);
  for (const ps of byBand.values()) shuffle(ps);
  const order: Player[] = [];
  const bands = [...byBand.keys()].sort((a, b) => a - b);
  for (let i = 0; order.length < found.size; i++) for (const b of bands) if (byBand.get(b)![i]) order.push(byBand.get(b)![i]);
  writeJsonAtomic(PLAYERS, JSON.stringify(order, null, 1));
  console.log(`${order.length} players: ` + bands.map((b) => `${b}s ${byBand.get(b)!.length}`).join(", "));
  return order;
}

function countLines(file: string) {
  return readFileSync(file, "utf8").split("\n").filter((l) => l.trim()).length;
}

async function download() {
  mkdirSync(OWN_GAMES, { recursive: true });
  const players = await findPlayers();
  const stopAt = Date.now() + MINUTES * 60_000;
  let have = 0;
  for (const f of readdirSync(OWN_GAMES)) if (f.endsWith(".ndjson")) have += countLines(join(OWN_GAMES, f));
  console.log(`${have} games downloaded so far, aiming for ${GAME_TARGET}`);
  const perBand: Record<number, number> = {};
  for (const p of players) {
    if (have >= GAME_TARGET || Date.now() > stopAt) break;
    const file = join(OWN_GAMES, `${p.username}.ndjson`);
    if (existsSync(file)) continue;
    const q = `max=${GAMES_PER_PLAYER}&rated=true&analysed=true&evals=true&moves=true&opening=true&clocks=false&perfType=rapid,classical,blitz`;
    try {
      const text = await lichess(`/api/games/user/${encodeURIComponent(p.username)}?${q}`, "application/x-ndjson", 90_000);
      writeFileSync(file, text);
      const n = text.split("\n").filter((l) => l.trim()).length;
      have += n;
      perBand[p.band] = (perBand[p.band] ?? 0) + n;
      console.log(`  ${p.username.padEnd(22)} ${String(p.rating).padStart(4)}  ${String(n).padStart(3)} games  total ${have}`);
    } catch (e) {
      console.log(`  ${p.username}: ${(e as Error).message}`);
      writeFileSync(file, "");
    }
    await sleep(1200);
  }
  console.log(`downloaded ${have} games; this run by band:`, perBand);
}

// ---------------------------------------------------------------- 2. candidates
interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  moves?: string;
  players: { white: { rating?: number }; black: { rating?: number } };
  opening?: { name: string; eco: string };
  analysis?: { eval?: number; mate?: number }[];
}

interface Candidate {
  game: string;
  own: boolean; // from this script's own downloads
  ply: number;
  fen: string;
  lichess: number; // cp, White's view
  opening: string;
  rating: number;
  endgame: boolean;
  total: number; // all material, both sides
  balance: number; // White minus Black
  local?: number; // local Stockfish, cp, White's view
  quiet?: boolean; // no tactic in the engine's top two lines
  quick?: number;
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

// Quiet positions only: no capture just made, no check, and the Lichess eval steady over three plies.
function candidatesOf(g: LichessGame, own: boolean): Candidate[] {
  if (g.variant !== "standard" || !g.moves || !g.analysis) return [];
  const sans = g.moves.split(" ");
  const an = g.analysis;
  const chess = new Chess();
  const out: Candidate[] = [];
  const opening = (g.opening?.name ?? "Unknown opening").split(":")[0].replace(/[–—]/g, "-").trim();
  const rating = Math.round(((g.players.white.rating ?? 1500) + (g.players.black.rating ?? 1500)) / 2);
  for (let ply = 1; ply <= Math.min(sans.length, 90); ply++) {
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
    if (Math.abs(evals[0]) > 700) continue;
    const m = materialOf(chess);
    out.push({ game: g.id, own, ply, fen: chess.fen(), lichess: evals[0], opening, rating, ...m });
  }
  return out;
}

function loadDir(dir: string, own: boolean, into: Map<string, { g: LichessGame; own: boolean }>) {
  if (!existsSync(dir)) return;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".ndjson")) continue;
    for (const line of readFileSync(join(dir, f), "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const g = JSON.parse(line) as LichessGame;
        if (!into.has(g.id)) into.set(g.id, { g, own });
      } catch {
        /* skip a broken line */
      }
    }
  }
}

// Up to three positions per game, at least 10 plies apart: a clear edge, a small edge and a level one.
// That gives the pairing step every kind of gap to work with.
function pickPool(all: Candidate[][], banned: Set<string>): Candidate[] {
  const pool: Candidate[] = [];
  const seen = new Set<string>(banned);
  const kinds: ((c: Candidate) => boolean)[] = [
    (c) => Math.abs(c.lichess) >= 150 && Math.abs(c.lichess) <= 650,
    (c) => Math.abs(c.lichess) >= 70 && Math.abs(c.lichess) < 150,
    (c) => Math.abs(c.lichess) <= 30,
  ];
  for (const cands of all) {
    if (pool.length >= POOL_MAX) break;
    const picked: Candidate[] = [];
    const rng = rngFrom(cands[0].game);
    for (const kind of kinds) {
      const c = shuffle(cands.filter(kind), rng).find((x) => !seen.has(fenKey(x.fen)) && picked.every((p) => Math.abs(p.ply - x.ply) >= 10));
      if (!c) continue;
      picked.push(c);
      seen.add(fenKey(c.fen));
    }
    pool.push(...picked);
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
const WORKERS = arg("--workers", Math.max(1, Math.min(12, availableParallelism() - 4)));
async function evaluateAll(fens: string[], depth: number, multipv: number, onResult: (fen: string, r: Lines) => void) {
  let next = 0;
  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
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
 * A bank position must be calm: no piece hanging and no forcing line in the air, so the answer comes
 * from judging the position and not from spotting a tactic (same test as scripts/build-quiz.ts):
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
    const nx = r.pv[i + 1];
    if (i >= 1 && !g.inCheck() && (!nx || !g.get(nx.slice(2, 4) as never))) break;
  }
  return Math.abs(materialOf(g).balance - start) < 2;
}

type SfCache = Record<string, Lines | number>;
/** Main check: top two lines at `depth` (key "L<depth>|fen"); quick check: one line (key "<depth>|fen"). */
async function evalCached(cands: Candidate[], depth: number, multipv: number, cache: SfCache, label: string) {
  const key = (fen: string) => (multipv > 1 ? `L${depth}|${fen}` : `${depth}|${fen}`);
  const todo = [...new Set(cands.map((c) => c.fen).filter((fen) => cache[key(fen)] === undefined))];
  console.log(`${label}: ${todo.length} new positions at depth ${depth} (${cands.length - todo.length} cached), ${WORKERS} engines`);
  let done = 0;
  const t0 = Date.now();
  await evaluateAll(todo, depth, multipv, (fen, r) => {
    cache[key(fen)] = multipv > 1 ? r : r.cp;
    if (++done % 250 === 0) {
      writeJsonAtomic(SF_CACHE, cache);
      const rate = done / ((Date.now() - t0) / 1000);
      console.log(`  engine: ${done} of ${todo.length}, about ${Math.round((todo.length - done) / rate / 60)} min left`);
    }
  });
  writeJsonAtomic(SF_CACHE, cache);
  return key;
}

// ---------------------------------------------------------------- 4. pairs
type SideName = "white" | "black";
interface Pair {
  forSide: SideName;
  better: Candidate;
  worse: Candidate;
}

const CAP = 800; // beyond 8 pawns everything is "winning", so evals are capped before taking the gap
const capped = (cp: number) => Math.max(-CAP, Math.min(CAP, cp));
const sv = (c: Candidate, s: SideName, key: "lichess" | "local" | "quick") => capped(s === "white" ? c[key]! : -c[key]!);
const bal = (c: Candidate, s: SideName) => (s === "white" ? c.balance : -c.balance);
const gapOf = (p: Pair, key: "lichess" | "local" | "quick" = "local") => sv(p.better, p.forSide, key) - sv(p.worse, p.forSide, key);

// Gap bands in centipawns, matching the rating scale in ARENA.md (gap >= 3 ~900 ... 1-1.5 ~1800).
const BANDS: [number, number][] = [
  [300, 1601],
  [200, 300],
  [150, 200],
  [100, 150],
];

function makePairs(pool: Candidate[]): Pair[] {
  // A position is trusted when the local engine roughly agrees with Lichess and nobody is crushing
  const ok = pool.filter((c) => c.quiet && c.local !== undefined && Math.abs(c.local) <= 900 && Math.abs(c.local - c.lichess) <= 100);
  const used = new Set<string>();
  const pairs: Pair[] = [];
  const byPhase = { true: ok.filter((c) => c.endgame), false: ok.filter((c) => !c.endgame) };
  const betterFor = (s: SideName) => shuffle(ok.filter((c) => sv(c, s, "lichess") >= 100 && sv(c, s, "local") >= 100));
  const queues: Record<SideName, Candidate[]> = { white: betterFor("white"), black: betterFor("black") };
  let looseMaterial = 0;
  const failed: Record<string, number> = {};

  const slots: { s: SideName; band: [number, number] }[] = [];
  for (let i = 0; i < PAIR_TARGET * 3; i++) slots.push({ s: i % 2 ? "black" : "white", band: BANDS[Math.floor(i / 2) % BANDS.length] });

  for (const { s, band } of slots) {
    if (pairs.length >= PAIR_TARGET) break;
    const key = `${s} ${band[0]}`;
    if ((failed[key] ?? 0) > 3) continue; // this band has run dry for this side
    const q = queues[s];
    let tries = 0;
    let made = false;
    for (let qi = 0; qi < q.length && tries < 400; qi++) {
      const b = q[qi];
      if (used.has(b.fen)) continue;
      const bv = sv(b, s, "local");
      if (bv - 80 >= band[1]) continue; // the worse one is at most +0.8, so the gap would be too big for this band
      tries++;
      let best: Candidate | null = null;
      let bestCost = Infinity;
      for (const w of byPhase[String(b.endgame) as "true" | "false"]) {
        if (used.has(w.fen) || w.game === b.game) continue;
        const wv = sv(w, s, "local");
        if (wv > 80 || sv(w, s, "lichess") > 80) continue;
        const gap = bv - wv;
        const lgap = sv(b, s, "lichess") - sv(w, s, "lichess");
        if (gap < band[0] || gap >= band[1] || lgap < 80) continue;
        const matEdge = bal(b, s) - bal(w, s); // > 0: the better one also has more stuff
        if (matEdge > 2 || matEdge < -3) continue;
        if (Math.abs(b.total - w.total) > 8) continue;
        if (matEdge > 0 && looseMaterial > pairs.length * 0.25 + 5) continue;
        const cost =
          Math.abs(matEdge) * 4 + Math.abs(b.total - w.total) * 0.5 + Math.abs(b.ply - w.ply) * 0.05 + (w.opening === b.opening ? 1 : 0) + (w.own ? 0 : 1.5) + rand();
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
      made = true;
      break;
    }
    if (!made) failed[key] = (failed[key] ?? 0) + 1;
  }
  return pairs;
}

// ---------------------------------------------------------------- 5. rating
// Piecewise linear in the gap (pawns): 5+ -> 750, 3 -> 1050, 2 -> 1350, 1.5 -> 1650, 1 -> 1950,
// so each ARENA.md band is centred where the contract puts it (>=3 ~900, 2-3 ~1200, 1.5-2 ~1500,
// 1-1.5 ~1800). Then a small nudge for material (a count that gives it away is easier, a better
// position with less material is harder) and +-50 jitter.
function ratingOf(p: Pair): number {
  const g = gapOf(p) / 100;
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
  r += (rand() - 0.5) * 100;
  return Math.round(Math.max(650, Math.min(2100, r)));
}
const difficultyOf = (rating: number): 1 | 2 | 3 => (rating < 1200 ? 1 : rating < 1600 ? 2 : 3);

// ---------------------------------------------------------------- 6. explanations (as in build-quiz.ts)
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
  return { concept, explanation: [...lines, ...reasons].join(" ").replace(/\s*[–—]\s*/g, ", ") };
}

function lower(sentence: string) {
  // "White's king..." stays as is, a few generic openers get a lower-case first letter
  return /^(White|Black)\b/.test(sentence) ? sentence : sentence.charAt(0).toLowerCase() + sentence.slice(1);
}

// The title must not give the answer away, so it describes both positions (or position A, which is
// the better one only half the time).
function titleOf(a: Candidate, b: Candidate): string {
  if (!a.endgame) return a.opening.length > 34 || a.opening === "Unknown opening" ? "Middlegame" : a.opening;
  const kinds = new Set<string>();
  for (const fen of [a.fen, b.fen])
    for (const row of new Chess(fen).board()) for (const c of row) if (c && c.type !== "k" && c.type !== "p") kinds.add(c.type);
  if (kinds.size === 0) return "Pawn endgame";
  if (kinds.size === 1 && kinds.has("r")) return "Rook endgame";
  if (kinds.size === 1 && kinds.has("q")) return "Queen endgame";
  if ([...kinds].every((k) => k === "n" || k === "b")) return "Minor piece endgame";
  return "Endgame";
}

// ---------------------------------------------------------------- main
async function build() {
  // Keep clear of the practice bank: none of its games, none of its FENs.
  const quiz = existsSync(QUIZ) ? (JSON.parse(readFileSync(QUIZ, "utf8")) as { items: { a: string; b: string; sources?: string[] }[] }) : { items: [] };
  const quizGames = new Set(quiz.items.flatMap((x) => (x.sources ?? []).map((s) => s.split("/").pop()!.split("#")[0])));
  const quizFens = new Set(quiz.items.flatMap((x) => [fenKey(x.a), fenKey(x.b)]));
  console.log(`practice bank: ${quiz.items.length} items from ${quizGames.size} games, all kept out`);

  const games = new Map<string, { g: LichessGame; own: boolean }>();
  loadDir(OWN_GAMES, true, games);
  // The shared games/ folder also feeds the practice bank, so it is only read when asked (--shared):
  // by default every ranked position comes from this script's own downloads and can never meet a practice one.
  if (process.argv.includes("--shared")) loadDir(SHARED_GAMES, false, games);
  for (const id of quizGames) games.delete(id);
  const own = [...games.values()].filter((x) => x.own).length;
  console.log(`${games.size} analysed games loaded (${own} downloaded by this script, ${games.size - own} from the shared cache)`);

  const perGame = [...games.values()].map(({ g, own }) => candidatesOf(g, own)).filter((c) => c.length);
  console.log(`${perGame.reduce((n, c) => n + c.length, 0)} quiet candidate positions in ${perGame.length} games`);
  // Own downloads first (they can never overlap the practice bank, even if it is rebuilt later)
  // (the order comes from each game's id, so adding or removing a game never reshuffles the others)
  const byHash = (x: Candidate[], y: Candidate[]) => hashOf(x[0].game) - hashOf(y[0].game);
  const ordered = [...perGame.filter((c) => c[0].own).sort(byHash), ...perGame.filter((c) => !c[0].own).sort(byHash)];
  const pool = pickPool(ordered, quizFens);
  console.log(`${pool.length} positions in the pool (${pool.filter((c) => c.own).length} from new games)`);

  const cache: SfCache = existsSync(SF_CACHE) ? JSON.parse(readFileSync(SF_CACHE, "utf8")) : {};
  const mainKey = await evalCached(pool, SF_DEPTH, 2, cache, "main check");
  for (const c of pool) {
    const r = cache[mainKey(c.fen)] as Lines;
    c.local = r.cp;
    c.quiet = isQuiet(c.fen, r);
  }
  const agree = pool.filter((c) => Math.abs(c.local! - c.lichess) <= 100).length;
  console.log(`local engine agrees with Lichess (within 1.0) on ${agree} of ${pool.length}`);
  console.log(`quiet (no tactic in the engine's top two lines): ${pool.filter((c) => c.quiet).length} of ${pool.length}`);

  const paired = makePairs(pool);
  console.log(`${paired.length} pairs made`);
  const pairFens = paired.flatMap((p) => [p.better, p.worse]);
  const quickKey = await evalCached(pairFens, QUICK_DEPTH, 1, cache, "quick check");
  for (const c of pairFens) c.quick = cache[quickKey(c.fen)] as number;
  const pairs = paired.filter((p) => gapOf(p, "quick") >= 60);
  console.log(`${paired.length - pairs.length} pairs dropped by the depth-${QUICK_DEPTH} check, ${pairs.length} left`);

  const items = pairs.map((p) => {
    const betterIsA = rand() < 0.5;
    const { concept, explanation } = explain(p, betterIsA ? "A" : "B");
    const a = betterIsA ? p.better : p.worse;
    const b = betterIsA ? p.worse : p.better;
    const rating = ratingOf(p);
    return {
      id: "",
      title: titleOf(a, b),
      forSide: p.forSide,
      a: a.fen,
      b: b.fen,
      answer: (betterIsA ? "a" : "b") as "a" | "b",
      concept,
      explanation,
      difficulty: difficultyOf(rating),
      rating,
      gameUrl: `https://lichess.org/${p.better.game}#${p.better.ply}`,
      evals: [a.local!, b.local!],
      sources: [`https://lichess.org/${a.game}#${a.ply}`, `https://lichess.org/${b.game}#${b.ply}`],
    };
  });
  items.sort((x, y) => x.rating - y.rating || x.a.localeCompare(y.a));
  items.forEach((x, i) => (x.id = `pos-${String(i + 1).padStart(4, "0")}-${x.gameUrl.split("/").pop()!.split("#")[0]}`));

  mkdirSync(join(ROOT, "server", "data"), { recursive: true });
  const head = {
    version: 1,
    generated: new Date().toISOString().slice(0, 10),
    source: `Positions from rated Lichess games with server analysis (lichess.org API), players from 1000 to 2800. Every pair re-checked with Stockfish at depth ${SF_DEPTH} and ${QUICK_DEPTH}.`,
  };
  writeJsonAtomic(OUT, JSON.stringify(head).slice(0, -1) + `,"items":[\n${items.map((x) => JSON.stringify(x)).join(",\n")}\n]}\n`);

  const count = (f: (x: (typeof items)[number]) => boolean) => items.filter(f).length;
  console.log(`\n${items.length} items written to server/data/positions.json`);
  console.log(`forSide: white ${count((x) => x.forSide === "white")}, black ${count((x) => x.forSide === "black")}; answer a ${count((x) => x.answer === "a")}`);
  console.log(`difficulty: 1=${count((x) => x.difficulty === 1)} 2=${count((x) => x.difficulty === 2)} 3=${count((x) => x.difficulty === 3)}`);
  const buckets: Record<string, number> = {};
  for (const x of items) {
    const k = String(Math.floor(x.rating / 100) * 100);
    buckets[k] = (buckets[k] ?? 0) + 1;
  }
  console.log("rating buckets:", buckets);
  console.log(`endgames: ${count((x) => /endgame/i.test(x.title))}; games used: ${new Set(items.flatMap((x) => x.sources.map((s) => s.split("#")[0]))).size}`);
  const concepts: Record<string, number> = {};
  for (const x of items) concepts[x.concept] = (concepts[x.concept] ?? 0) + 1;
  console.log("concepts:", concepts);
}

async function main() {
  if (!process.argv.includes("--offline")) await download();
  if (!process.argv.includes("--download-only")) await build();
  sf?.terminate();
  process.exit(0);
}

if (!process.argv.includes("--worker")) void main();
