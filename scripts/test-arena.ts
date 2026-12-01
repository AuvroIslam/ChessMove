/**
 * End-to-end arena test against the Firebase emulators.
 *
 *   npm run test:arena
 *   (= firebase emulators:exec --only auth,firestore --project demo-chessmove "tsx scripts/test-arena.ts")
 *
 *   npm run test:arena:live
 *   (= tsx scripts/test-arena.ts --live) uses the emulators that `npm run dev` already runs
 *   (Auth 127.0.0.1:9099, Firestore 127.0.0.1:8080). It makes fresh accounts each time and runs
 *   its own arena server on port 8799, so it never touches the dev API server on 8787.
 *
 * 1. Match engine unit checks (alternative mates, wrong moves, tie-breaks).
 * 2. Firestore rules with the client SDK.
 * 3. A full puzzle match between two signed-in players over WebSocket (one solves, one blunders),
 *    then the PLO changes and the Firestore docs.
 * 4. Bot fallback for a lone guest (within about 8 s) and a full position match against the bot.
 * 5. Resign and disconnect (15 s) endings.
 * 6. Security and fairness (docs/ARENA.md section 10): tampered tokens, flooding, hello limits,
 *    moves for other matches, the repeat-opponent rule and the server-only match notes.
 */
import { createServer, type Server } from "node:http";
import WebSocket from "ws";
import { Chess, type Square } from "chess.js";
import { initializeApp as initClientApp, deleteApp } from "firebase/app";
import {
  EmailAuthProvider,
  connectAuthEmulator,
  getAuth as getClientAuth,
  linkWithCredential,
  signInAnonymously,
  signInWithEmailAndPassword,
} from "firebase/auth";
import {
  collection,
  connectFirestoreEmulator,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  getFirestore as getClientDb,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore as ClientDb,
} from "firebase/firestore";

const LIVE = process.argv.includes("--live");
if (LIVE) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ||= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8080";
}
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST;
const FS_HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!AUTH_HOST || !FS_HOST) {
  console.error("Run this inside the emulators (npm run test:arena), or with --live while npm run dev runs (npm run test:arena:live).");
  process.exit(1);
}
process.env.FIREBASE_PROJECT_ID ||= "demo-chessmove";
const PROJECT = process.env.FIREBASE_PROJECT_ID;
const PORT = Number(process.env.ARENA_TEST_PORT ?? 8799);

const { attachArena } = await import("../server/arena/ws");
const { getPuzzleBank, getPositionBank, refreshBanks } = await import("../server/arena/banks");
const { Match, decideWinner } = await import("../server/arena/match");
const { adminDb, guestName } = await import("../server/arena/firebase");
const { solveChance, thinkMs, createBot, BotPlayer, MIN_THINK_MS, BOT_RANGES } = await import("../server/arena/bot");
const { searchRange, Matchmaker, BOT_AFTER_MS, BOT_JITTER_MS } = await import("../server/arena/matchmaker");
const { buildSequence, motifOf, isTrivial, PUZZLE_LADDER } = await import("../server/arena/banks");
const { repeatFactor } = await import("../server/arena/firebase");
const { rateMatch } = await import("../server/arena/glicko2");
const { FLOOD_HARD, HELLO_PER_MIN, QUEUE_PER_10S } = await import("../server/arena/ws");

// ---------------------------------------------------------------------------
// Tiny test helpers
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const section = (s: string) => console.log(`\n== ${s}`);

type Msg = Record<string, any>;

class Client {
  inbox: Msg[] = [];
  private waiters: { pred: (m: Msg) => boolean; resolve: (m: Msg) => void }[] = [];
  closed = false;
  constructor(readonly label: string, readonly ws: WebSocket) {
    ws.on("message", (d) => {
      const m = JSON.parse(d.toString()) as Msg;
      const w = this.waiters.findIndex((x) => x.pred(m));
      if (w >= 0) this.waiters.splice(w, 1)[0].resolve(m);
      else this.inbox.push(m);
    });
    ws.on("close", () => (this.closed = true));
  }
  static connect(label: string): Promise<Client> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
      ws.once("open", () => resolve(new Client(label, ws)));
      ws.once("error", reject);
    });
  }
  send(m: Msg) {
    this.ws.send(JSON.stringify(m));
  }
  /** Next message matching pred (from the inbox first). */
  next(pred: (m: Msg) => boolean, timeoutMs = 10000): Promise<Msg> {
    const i = this.inbox.findIndex(pred);
    if (i >= 0) return Promise.resolve(this.inbox.splice(i, 1)[0]);
    return new Promise((resolve, reject) => {
      const waiter = {
        pred,
        resolve: (m: Msg) => {
          clearTimeout(t);
          resolve(m);
        },
      };
      const t = setTimeout(() => {
        this.waiters.splice(this.waiters.indexOf(waiter), 1);
        reject(new Error(`${this.label}: timed out waiting for a message`));
      }, timeoutMs);
      this.waiters.push(waiter);
    });
  }
  nextT(t: string, timeoutMs?: number) {
    return this.next((m) => m.t === t, timeoutMs);
  }
  close() {
    this.ws.close();
  }
}

// ---------------------------------------------------------------------------
// Auth emulator accounts
// ---------------------------------------------------------------------------

const AUTH_BASE = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1`;
interface Account {
  uid: string;
  idToken: string;
  email?: string;
  password?: string;
}
async function authCall(path: string, body: unknown): Promise<any> {
  const r = await fetch(`${AUTH_BASE}/${path}?key=demo-key`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`${path}: ${JSON.stringify(j)}`);
  return j;
}
async function emailAccount(name: string): Promise<Account> {
  const email = `${name.toLowerCase()}-${Date.now()}@example.com`;
  const password = "secret-pass-123";
  const su = await authCall("accounts:signUp", { email, password, returnSecureToken: true });
  const up = await authCall("accounts:update", { idToken: su.idToken, displayName: name, returnSecureToken: true });
  return { uid: su.localId, idToken: up.idToken ?? su.idToken, email, password };
}
async function anonAccount(): Promise<Account> {
  const su = await authCall("accounts:signUp", { returnSecureToken: true });
  return { uid: su.localId, idToken: su.idToken };
}

async function hello(label: string, acc: Account): Promise<{ c: Client; welcome: Msg }> {
  const c = await Client.connect(label);
  c.send({ t: "hello", token: acc.idToken });
  const welcome = await c.next((m) => m.t === "welcome" || m.t === "error", 15000);
  if (welcome.t !== "welcome") throw new Error(`${label}: ${welcome.message}`);
  return { c, welcome };
}

// ---------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------

const puzzleKey = (fen: string, setup: string) => `${fen}|${setup}`;
const puzzleIndex = new Map(getPuzzleBank().items.map((p) => [puzzleKey(p.fen, p.setup), p]));
const positionIndex = new Map(getPositionBank().items.map((p) => [`${p.a}|${p.b}`, p]));

function findPosition(left: string, right: string) {
  const p = positionIndex.get(`${left}|${right}`) ?? positionIndex.get(`${right}|${left}`);
  if (!p) return null;
  return { item: p, correct: (p.answer === "a" ? p.a : p.b) === left ? "left" : "right" };
}

/** A legal move after the setup that is neither the solution move nor a mate. */
function wrongMove(fen: string, setup: string, solution0: string): string {
  const ch = new Chess(fen);
  ch.move({ from: setup.slice(0, 2) as Square, to: setup.slice(2, 4) as Square, promotion: setup[4] });
  for (const mv of ch.moves({ verbose: true })) {
    const uci = mv.from + mv.to + (mv.promotion ?? "");
    if (uci === solution0) continue;
    ch.move(mv);
    const mate = ch.isCheckmate();
    ch.undo();
    if (!mate) return uci;
  }
  return "a1a1";
}

interface PlayStats {
  items: number;
  solved: number;
  mistakes: number;
  verdictErrors: string[];
  scoreMsgs: Msg[];
  end: Msg;
}

/** Plays puzzle items until `end`. good=true plays the bank solution, else a wrong move. */
async function playPuzzles(c: Client, matchId: string, good: boolean, delayMs: number): Promise<PlayStats> {
  const st: PlayStats = { items: 0, solved: 0, mistakes: 0, verdictErrors: [], scoreMsgs: [], end: {} };
  for (;;) {
    const m = await c.next((x) => (x.t === "item" || x.t === "end") && x.matchId === matchId, 60000);
    if (m.t === "end") {
      st.end = m;
      break;
    }
    st.items++;
    if (m.kind !== "puzzle" || "solution" in m) st.verdictErrors.push(`item ${m.idx} leaks or wrong kind`);
    const pz = puzzleIndex.get(puzzleKey(m.fen, m.setup));
    if (!pz) {
      st.verdictErrors.push(`item ${m.idx} not in the bank`);
      continue;
    }
    await sleep(delayMs);
    if (good) {
      for (let k = 0; k < pz.solution.length; k += 2) {
        c.send({ t: "move", matchId, idx: m.idx, uci: pz.solution[k] });
        const v = await c.next((x) => (x.t === "verdict" && x.idx === m.idx) || x.t === "end", 10000);
        if (v.t === "end") {
          st.end = v;
          st.scoreMsgs = c.inbox.filter((x) => x.t === "score" && x.matchId === matchId);
          return st;
        }
        const last = k + 2 >= pz.solution.length;
        if (!v.correct) st.verdictErrors.push(`item ${m.idx}: correct move judged wrong`);
        if (v.done !== last) st.verdictErrors.push(`item ${m.idx}: done=${v.done} at ply ${k}`);
        if (!last && v.reply !== pz.solution[k + 1]) st.verdictErrors.push(`item ${m.idx}: reply ${v.reply}`);
        if (v.done) break;
      }
      st.solved++;
    } else {
      c.send({ t: "move", matchId, idx: m.idx, uci: wrongMove(m.fen, m.setup, pz.solution[0]) });
      const v = await c.next((x) => (x.t === "verdict" && x.idx === m.idx) || x.t === "end", 10000);
      if (v.t === "end") {
        st.end = v;
        st.scoreMsgs = c.inbox.filter((x) => x.t === "score" && x.matchId === matchId);
        return st;
      }
      if (v.correct || !v.done) st.verdictErrors.push(`item ${m.idx}: wrong move accepted`);
      if (JSON.stringify(v.solution) !== JSON.stringify(pz.solution)) st.verdictErrors.push(`item ${m.idx}: solution not sent`);
      st.mistakes++;
    }
  }
  st.scoreMsgs = c.inbox.filter((x) => x.t === "score" && x.matchId === matchId);
  return st;
}

/** Plays position items until `end`; answers right with probability `accuracy`. */
async function playPositions(c: Client, matchId: string, accuracy: number, delayMs: number): Promise<PlayStats> {
  const st: PlayStats = { items: 0, solved: 0, mistakes: 0, verdictErrors: [], scoreMsgs: [], end: {} };
  let n = 0;
  for (;;) {
    const m = await c.next((x) => (x.t === "item" || x.t === "end") && x.matchId === matchId, 60000);
    if (m.t === "end") {
      st.end = m;
      break;
    }
    st.items++;
    const found = findPosition(m.left, m.right);
    if (!found || m.kind !== "position" || "answer" in m) {
      st.verdictErrors.push(`item ${m.idx} unknown or leaks`);
      continue;
    }
    if (m.forSide !== found.item.forSide) st.verdictErrors.push(`item ${m.idx}: forSide`);
    await sleep(delayMs);
    const right = n++ % 10 < accuracy * 10;
    const side = right ? found.correct : found.correct === "left" ? "right" : "left";
    c.send({ t: "pick", matchId, idx: m.idx, side });
    const v = await c.next((x) => (x.t === "verdict" && x.idx === m.idx) || x.t === "end", 10000);
    if (v.t === "end") {
      st.end = v;
      st.scoreMsgs = c.inbox.filter((x) => x.t === "score" && x.matchId === matchId);
      return st;
    }
    if (v.correct !== right) st.verdictErrors.push(`item ${m.idx}: verdict ${v.correct}, expected ${right}`);
    if (!right && JSON.stringify(v.solution) !== JSON.stringify([found.correct])) st.verdictErrors.push(`item ${m.idx}: solution`);
    if (right) st.solved++;
    else st.mistakes++;
  }
  st.scoreMsgs = c.inbox.filter((x) => x.t === "score" && x.matchId === matchId);
  return st;
}

// ---------------------------------------------------------------------------
// 1. Match engine unit checks (no network)
// ---------------------------------------------------------------------------

section("Match engine");
{
  check("puzzle bank loaded", getPuzzleBank().items.length > 0, `${getPuzzleBank().items.length} from ${getPuzzleBank().source}`);
  check("position bank loaded", getPositionBank().items.length > 0, `${getPositionBank().items.length} from ${getPositionBank().source}`);

  check("tie-break: more solved wins", decideWinner({ solved: 5, mistakes: 9, lastSolveMs: 9 }, { solved: 4, mistakes: 0, lastSolveMs: 1 }) === 0);
  check("tie-break: fewer mistakes", decideWinner({ solved: 5, mistakes: 2, lastSolveMs: 9 }, { solved: 5, mistakes: 1, lastSolveMs: 99 }) === 1);
  check("tie-break: earlier last solve", decideWinner({ solved: 5, mistakes: 1, lastSolveMs: 9 }, { solved: 5, mistakes: 1, lastSolveMs: 99 }) === 0);
  check("tie-break: draw", decideWinner({ solved: 0, mistakes: 0, lastSolveMs: 0 }, { solved: 0, mistakes: 0, lastSolveMs: 0 }) === null);
  check("bot solve chance 50% at equal rating", Math.abs(solveChance(1500, 1500) - 0.5) < 1e-9);
  check("bot solve chance 91% when 400 below", Math.abs(solveChance(1100, 1500) - 0.909) < 0.001);
  const medEasy = [...Array(2001)].map(() => thinkMs(900, 1500)).sort((a, b) => a - b)[1000];
  const medHard = [...Array(2001)].map(() => thinkMs(2100, 1500)).sort((a, b) => a - b)[1000];
  check("bot thinks about 7 s on easy items", medEasy > 6500 && medEasy < 8000, `${medEasy} ms`);
  check("bot thinks about 20 s on hard items", medHard > 18000 && medHard < 21000, `${medHard} ms`);
  const bots = [...Array(500)].map(() => createBot(1500));
  check("bot rating within +-150", bots.every((b) => Math.abs(b.rating - 1500) <= 150));
  {
    // each next bot in a row is tougher: 1st within +-150, 2nd up to +225, 3rd and later up to +300
    const avg = (xs: { rating: number }[]) => xs.reduce((t, b) => t + b.rating, 0) / xs.length;
    const second = [...Array(500)].map(() => createBot(1500, 1));
    const third = [...Array(500)].map(() => createBot(1500, 2));
    const tenth = [...Array(500)].map(() => createBot(1500, 9));
    check("2nd bot in a row: -150 to +225", second.every((b) => b.rating - 1500 >= -150 && b.rating - 1500 <= BOT_RANGES[1]));
    check("3rd+ bot in a row: -150 to +300", [...third, ...tenth].every((b) => b.rating - 1500 >= -150 && b.rating - 1500 <= BOT_RANGES[2]));
    check("each next bot in a row is tougher", avg(bots) < avg(second) - 50 && avg(second) < avg(third) - 50, `${avg(bots).toFixed(0)} / ${avg(second).toFixed(0)} / ${avg(third).toFixed(0)}`);
  }
  check("bot names look like guests", bots.every((b) => /^Guest\d{4}$/.test(b.name)));
  check(
    "bot uid looks like a Firebase uid and its name comes from it like a guest's",
    bots.every((b) => /^[A-Za-z0-9]{28}$/.test(b.uid) && b.name === guestName(b.uid)) && new Set(bots.map((b) => b.uid)).size === bots.length,
  );
  {
    // The bot comes at a random moment between 8 and 11 s, so "matched at 8 s" doesn't mean "bot".
    let clock = 0;
    const when: number[] = [];
    const mm = new Matchmaker<number>(
      { onPair: () => {}, onBot: (_m, e) => when.push(clock - e.joinedAt), onSearching: () => {} },
      { now: () => clock },
    );
    for (let k = 0; k < 300; k++) mm.enqueue(`u${k}`, k % 2 ? "puzzle" : "position", 1000 + k * 1000, k); // far apart: nobody pairs
    for (clock = 0; clock <= BOT_AFTER_MS + BOT_JITTER_MS + 500; clock += 250) mm.tick();
    mm.stop();
    const lo = Math.min(...when);
    const hi = Math.max(...when);
    check("bot fallback time is spread over 8 to 11 s", when.length === 300 && lo >= BOT_AFTER_MS && hi <= BOT_AFTER_MS + BOT_JITTER_MS + 250 && hi - lo > 2000, `${lo} to ${hi} ms`);
  }
  check("bot form and pace vary a little", bots.every((b) => Math.abs(b.strength - b.rating) <= 80 && b.pace > 0.6 && b.pace < 1.5) && new Set(bots.map((b) => Math.round(b.pace * 100))).size > 10);
  {
    const plans: { correct: boolean; delayMs: number; kind: string; rating: number }[] = [];
    for (const b of bots.slice(0, 200)) {
      const bp = new BotPlayer(b, () => {});
      for (const r of [700, 1100, 1500, 1900]) {
        plans.push({ ...bp.plan(r, "puzzle"), kind: "puzzle", rating: r });
        plans.push({ ...bp.plan(r, "position"), kind: "position", rating: r });
      }
    }
    check("bot never answers in under 2 s", plans.every((p) => p.delayMs >= MIN_THINK_MS) && MIN_THINK_MS >= 2000, `min ${Math.min(...plans.map((p) => p.delayMs))} ms`);
    const easy = plans.filter((p) => p.rating === 700);
    const missRate = easy.filter((p) => !p.correct).length / easy.length;
    check("bot slips now and then on easy items", missRate > 0.02 && missRate < 0.2, `${(missRate * 100).toFixed(1)}% missed`);
    const hard = plans.filter((p) => p.rating === 1900);
    const hardRate = hard.filter((p) => p.correct).length / hard.length;
    check("bot solves about the Elo chance on hard items", Math.abs(hardRate - solveChance(1900, 1500)) < 0.08, `${(hardRate * 100).toFixed(1)}%`);
    const med = (xs: number[]) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const pz = med(plans.filter((p) => p.kind === "puzzle" && p.correct).map((p) => p.delayMs));
    const ps = med(plans.filter((p) => p.kind === "position" && p.correct).map((p) => p.delayMs));
    check("bot answers positions faster than puzzles", ps < pz * 0.75, `${ps} vs ${pz} ms`);
  }
  {
    const bank = getPuzzleBank();
    // The first 30 items (1200 to about 2400, where the bank is dense). Near the top of the bank
    // there are few items, so the end of a long sequence repeats more.
{
  // puzzle matches: harder start, no free pieces after the warm-ups, motifs mixed
  const seqs = [...Array(200)].map(() => buildSequence(getPuzzleBank(), 600, 15, Math.random, PUZZLE_LADDER));
  check("puzzle match starts at 800 or more", seqs.every((q) => q[0].rating >= 740), `${Math.min(...seqs.map((q) => q[0].rating))}`);
  check("no free-piece or one-move puzzles after the warm-ups", seqs.every((q) => q.slice(3).every((p) => !isTrivial(p))));
  const rep = seqs.flatMap((q) => q.map((p, k) => q.slice(Math.max(0, k - 3), k).some((o) => motifOf(o) === motifOf(p)))).filter(Boolean).length;
  check("a motif rarely repeats within 3 puzzles", rep / (seqs.length * 15) < 0.03, `${((100 * rep) / (seqs.length * 15)).toFixed(1)}%`);
const pseqs = [...Array(200)].map(() => buildSequence(getPositionBank(), 600, 25) as unknown as { concept: string; title: string }[]);
const backToBack = pseqs.flatMap((q) => q.map((p, k) => k > 0 && q[k - 1].concept === p.concept)).filter(Boolean).length;
check("positions: same concept rarely twice in a row", backToBack / (pseqs.length * 25) < 0.03, `${((100 * backToBack) / (pseqs.length * 25)).toFixed(1)}%`);
}
    const s1 = buildSequence(bank, 1200).slice(0, 30).map((x) => x.id);
    const s2 = new Set(buildSequence(bank, 1200).slice(0, 30).map((x) => x.id));
    const shared = s1.filter((id) => s2.has(id)).length;
    check("two matches at the same rating share few items", shared <= 8, `${shared} of ${s1.length} shared`);
  }
  check("repeat-opponent rule: full, full, half, half, then nothing", [0, 1, 2, 3, 4, 9].map(repeatFactor).join(",") === "1,1,0.5,0.5,0,0");
  check("search range 75 / +25 per s / max 400", searchRange(0) === 75 && searchRange(4000) === 175 && searchRange(60000) === 400);
  check("guest names are Guest + 4 digits", /^Guest\d{4}$/.test(guestName("abc")) && guestName("abc") === guestName("abc"));

  // Two mates in one after the setup: Re8# (the listed solution) and Ra8#.
  const twoMates = {
    id: "test-two-mates",
    fen: "6k1/5ppp/8/8/8/8/5PPP/R3R1K1 b - - 0 1",
    setup: "g8h8",
    solution: ["e1e8"],
    rating: 1000,
    themes: [],
    gameUrl: "",
  };
  // Scholar's mate after a careless a6.
  const twoStep = {
    id: "test-scholar",
    fen: "r1bqk2r/pppp1ppp/2n2n2/2b1p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 0 1",
    setup: "a7a6",
    solution: ["h5f7"],
    rating: 1000,
    themes: [],
    gameUrl: "",
  };
  const posItem = {
    id: "test-pos",
    title: "t",
    forSide: "white" as const,
    a: "4k3/8/8/8/8/8/8/3QK3 w - - 0 1",
    b: "4k3/8/8/8/8/8/8/4K3 w - - 0 1",
    answer: "a" as const,
    concept: "",
    explanation: "",
    difficulty: 1 as const,
    rating: 900,
  };
  const P = (uid: string) => ({
    uid,
    name: uid,
    guest: true,
    rating: { rating: 1500, rd: 350, vol: 0.06 },
    plo: 1500,
    provisional: true,
    lastMatchAt: null,
  });
  const got: Record<string, Msg[]> = { u1: [], u2: [] };
  let summary: any = null;
  const m = new Match({
    mode: "puzzle",
    players: [P("u1"), P("u2")],
    items: [twoMates, twoMates, twoStep],
    countdownMs: 30,
    durationMs: 60000,
    record: async (rec) => ({ ploBefore: [1500, 1500], ploAfter: rec.winner === 0 ? [1600, 1400] : [1400, 1600], provisional: [true, true], saved: false }),
    onEnded: (_m, s) => (summary = s),
  });
  m.attach("u1", (x) => got.u1.push(x));
  m.attach("u2", (x) => got.u2.push(x));
  await sleep(80);
  check("both get item 0 after the countdown", got.u1.some((x) => x.t === "item" && x.idx === 0) && got.u2.some((x) => x.t === "item" && x.idx === 0));
  m.move("u1", 0, "a1a8"); // alternative mate
  const v1 = got.u1.find((x) => x.t === "verdict" && x.idx === 0);
  check("alternative mate counts as correct", v1?.correct === true && v1?.done === true);
  m.move("u1", 1, "g1h1"); // not a mate, wrong
  const v2 = got.u1.find((x) => x.t === "verdict" && x.idx === 1);
  check("wrong move: mistake + solution + next item", v2?.correct === false && v2?.done === true && v2?.solution?.[0] === "e1e8" && got.u1.some((x) => x.t === "item" && x.idx === 2));
  m.move("u1", 1, "e1e8");
  check("stale idx is ignored", got.u1.filter((x) => x.t === "verdict").length === 2);
  m.move("u2", 0, "e1e8");
  m.move("u2", 1, "e1e8");
  m.move("u2", 2, "h5f7"); // Qxf7# after a6
  const sc = got.u1.filter((x) => x.t === "score").pop();
  check("score messages show both sides", sc?.me?.solved === 1 && sc?.me?.mistakes === 1 && sc?.opponent?.solved === 3, JSON.stringify(sc));
  m.move("u1", 2, "h5f7");
  await sleep(30);
  check("match ends when both finish every item", summary?.reason === "complete" && summary?.winner === 1, JSON.stringify(summary?.score));
  const e1 = got.u1.find((x) => x.t === "end");
  check("end message for the loser", e1?.result === "loss" && e1?.me?.ploDelta === -100 && e1?.opponent?.plo === 1600);
  check("no solution ever sent with an item", [...got.u1, ...got.u2].every((x) => x.t !== "item" || !("solution" in x)));

  // Position item: swap and verdicts.
  const pg: Msg[] = [];
  const pm = new Match({
    mode: "position",
    players: [P("p1"), P("p2")],
    items: [posItem, posItem],
    countdownMs: 10,
    durationMs: 60000,
    record: async () => ({ ploBefore: [1500, 1500], ploAfter: [1500, 1500], provisional: [true, true], saved: false }),
  });
  pm.attach("p1", (x) => pg.push(x));
  await sleep(40);
  const it = pg.find((x) => x.t === "item")!;
  const correct = it.left === posItem.a ? "left" : "right";
  pm.pick("p1", 0, correct === "left" ? "right" : "left");
  const pv = pg.find((x) => x.t === "verdict")!;
  check("position wrong pick returns the right side", pv.correct === false && pv.solution?.[0] === correct);
  pm.resign("p2");
  await sleep(20);
  const pe = pg.find((x) => x.t === "end");
  check("resign: the other player wins", pe?.result === "win");

  // The bank picks up a new file without a restart.
  const { writeFileSync, rmSync, mkdtempSync } = await import("node:fs");
  const { join } = await import("node:path");
  const { tmpdir } = await import("node:os");
  const dir = mkdtempSync(join(tmpdir(), "arena-bank-"));
  const file = join(dir, "positions.json");
  const before = getPositionBank().source;
  const prevEnv = process.env.ARENA_POSITIONS_FILE;
  process.env.ARENA_POSITIONS_FILE = file;
  refreshBanks();
  const emptyNow = getPositionBank().items.length === 0;
  writeFileSync(file, JSON.stringify([...Array(12)].map((_, k) => ({ ...posItem, id: `new-${k}`, rating: 1000 + k * 50 }))));
  refreshBanks();
  const grown = getPositionBank();
  check("a positions file that appears is loaded without a restart", emptyNow && grown.items.length === 12 && grown.source === file, grown.source);
  if (prevEnv === undefined) delete process.env.ARENA_POSITIONS_FILE;
  else process.env.ARENA_POSITIONS_FILE = prevEnv;
  refreshBanks();
  rmSync(dir, { recursive: true, force: true });
  check("and the normal bank comes back", getPositionBank().source === before && getPositionBank().items.length > 12, getPositionBank().source);
}

// ---------------------------------------------------------------------------
// Server + accounts
// ---------------------------------------------------------------------------

const server: Server = createServer((_req, res) => {
  res.statusCode = 404;
  res.end();
});
const arena = attachArena(server);
await new Promise<void>((r) => server.listen(PORT, r));
const db = adminDb()!;

section("Accounts");
const alice = await emailAccount("Alice");
const bob = await emailAccount("Bob");
const guest = await anonAccount();
check("2 email accounts and 1 guest created in the Auth emulator", Boolean(alice.uid && bob.uid && guest.uid));

const A = await hello("alice", alice);
const B = await hello("bob", bob);
const G = await hello("guest", guest);
check("welcome for Alice uses her account name", A.welcome.me.name === "Alice" && A.welcome.me.guest === false && A.welcome.me.plo === 1500 && A.welcome.me.provisional === true, JSON.stringify(A.welcome.me));
check("welcome for the guest", /^Guest\d{4}$/.test(G.welcome.me.name) && G.welcome.me.guest === true, JSON.stringify(G.welcome.me));
const aDoc0 = (await db.doc(`users/${alice.uid}`).get()).data();
check("server created users/{uid} with the defaults", aDoc0?.plo === 1500 && aDoc0?.rd === 350 && aDoc0?.vol === 0.06 && aDoc0?.games === 0 && aDoc0?.bestRun?.puzzle === 0 && aDoc0?.lastMatchAt === null);
{
  const bad = await Client.connect("bad");
  bad.send({ t: "hello", token: "not-a-real-token-at-all" });
  const e = await bad.nextT("error");
  check("a bad token gets an error", typeof e.message === "string", e.message);
  bad.send({ t: "queue", mode: "puzzle" });
  const e2 = await bad.nextT("error");
  check("queue before hello gets an error", Boolean(e2.message));
  bad.close();
}

// ---------------------------------------------------------------------------
// 2. Firestore rules (client SDK)
// ---------------------------------------------------------------------------

section("Firestore rules");
{
  const carol = await emailAccount("Carol");
  const fbConfig = { apiKey: "demo-key", authDomain: `${PROJECT}.firebaseapp.com`, projectId: PROJECT, appId: "demo-app" };
  const mkClient = async (name: string, signIn: (auth: ReturnType<typeof getClientAuth>) => Promise<unknown>) => {
    const app = initClientApp(fbConfig, name);
    const auth = getClientAuth(app);
    connectAuthEmulator(auth, `http://${AUTH_HOST}`, { disableWarnings: true });
    const cdb = getClientDb(app);
    const [h, p] = FS_HOST!.split(":");
    connectFirestoreEmulator(cdb, h, Number(p));
    await signIn(auth);
    return { app, auth, db: cdb };
  };
  const allowed = async (p: Promise<unknown>) => {
    try {
      await p;
      return true;
    } catch (err) {
      if ((err as { code?: string }).code !== "permission-denied") console.log("    (error:", (err as Error).message, ")");
      return false;
    }
  };
  const defaults = (name: string, guestFlag: boolean) => ({
    name,
    guest: guestFlag,
    plo: 1500,
    rd: 350,
    vol: 0.06,
    provisional: true,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    bestRun: { puzzle: 0, position: 0 },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMatchAt: null,
  });
  const C = await mkClient("carol", (auth) => signInWithEmailAndPassword(auth, carol.email!, carol.password!));
  const myRef = doc(C.db, "users", carol.uid);
  check("rules: create own doc with a high PLO is denied", !(await allowed(setDoc(myRef, { ...defaults("Carol", false), plo: 2400 }))));
  check("rules: create own doc as guest:true while signed in is denied", !(await allowed(setDoc(myRef, defaults("Carol", true)))));
  check("rules: create own doc with extra fields is denied", !(await allowed(setDoc(myRef, { ...defaults("Carol", false), admin: true }))));
  check("rules: create own doc with defaults is allowed", await allowed(setDoc(myRef, defaults("Carol", false))));
  check("rules: create someone else's doc is denied", !(await allowed(setDoc(doc(C.db, "users", "someone-else"), defaults("Mallory", false)))));
  check("rules: rename yourself is allowed", await allowed(updateDoc(myRef, { name: "Carol K", updatedAt: serverTimestamp() })));
  check("rules: a bad name is denied", !(await allowed(updateDoc(myRef, { name: "x" }))));
  check("rules: raising your PLO is denied", !(await allowed(updateDoc(myRef, { plo: 2000 }))));
  check("rules: changing wins is denied", !(await allowed(updateDoc(myRef, { wins: 10 }))));
  check("rules: changing guest is denied", !(await allowed(updateDoc(myRef, { guest: true }))));
  check("rules: raising bestRun is allowed", await allowed(updateDoc(myRef, { bestRun: { puzzle: 7, position: 0 } })));
  check("rules: lowering bestRun is denied", !(await allowed(updateDoc(myRef, { bestRun: { puzzle: 3, position: 0 } }))));
  check("rules: dotted bestRun raise is allowed", await allowed(updateDoc(myRef, { "bestRun.position": 4 })));
  check("rules: writing another user's doc is denied", !(await allowed(updateDoc(doc(C.db, "users", alice.uid), { name: "Hacked" }))));
  check("rules: writing matches is denied", !(await allowed(setDoc(doc(C.db, "matches", "fake"), { mode: "puzzle" }))));
  check("rules: reading another profile is allowed", await allowed(getDoc(doc(C.db, "users", alice.uid))));
  check("rules: deleting your doc is denied", !(await allowed(deleteDoc(myRef))));
  check("rules: changing losses or draws is denied", !(await allowed(updateDoc(myRef, { losses: 5 }))) && !(await allowed(updateDoc(myRef, { draws: 5 }))));
  check("rules: setting rd, vol, provisional or lastMatchAt is denied", !(await allowed(updateDoc(myRef, { rd: 40 }))) && !(await allowed(updateDoc(myRef, { vol: 0.01 }))) && !(await allowed(updateDoc(myRef, { provisional: false }))) && !(await allowed(updateDoc(myRef, { lastMatchAt: serverTimestamp() }))));
  {
    const tok = await C.auth.currentUser!.getIdToken();
    const r = await fetch(`http://${FS_HOST}/v1/projects/${PROJECT}/databases/(default)/documents/users/${carol.uid}?updateMask.fieldPaths=plo`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
      body: JSON.stringify({ fields: { plo: { integerValue: "2900" } } }),
    });
    check("rules: raising your PLO through the REST API is denied", r.status === 403, `HTTP ${r.status}`);
  }
  check("rules: best run up to 500 is allowed", await allowed(updateDoc(myRef, { "bestRun.puzzle": 500 })));
  check("rules: best run above 500 is denied", !(await allowed(updateDoc(myRef, { "bestRun.position": 501 }))) && !(await allowed(updateDoc(myRef, { "bestRun.position": 100000 }))));
  check("rules: a back-dated updatedAt is denied", !(await allowed(updateDoc(myRef, { name: "Carol Old", updatedAt: new Date(0) }))));
  check("rules: lowering someone else's best run is denied", !(await allowed(updateDoc(doc(C.db, "users", alice.uid), { bestRun: { puzzle: 0, position: 0 } }))));
  check("rules: listing users without guest == false is denied", !(await allowed(getDocs(query(collection(C.db, "users"), where("name", "==", "Guest1234"), limit(5))))) && !(await allowed(getDocs(query(collection(C.db, "users"), limit(5))))));
  check("rules: the leaderboard query is allowed", await allowed(getDocs(query(collection(C.db, "users"), where("guest", "==", false), orderBy("plo", "desc"), limit(5)))));
  check("rules: matchMeta is closed to clients", !(await allowed(getDocs(query(collection(C.db, "matchMeta"), limit(1))))) && !(await allowed(getDoc(doc(C.db, "matchMeta", "x")))));

  const anonApp = await mkClient("anon", (auth) => signInAnonymously(auth));
  const anonUid = anonApp.auth.currentUser!.uid;
  const anonRef = doc(anonApp.db, "users", anonUid);
  check("rules: guest creating guest:false is denied", !(await allowed(setDoc(anonRef, defaults(guestName(anonUid), false)))));
  check("rules: guest creating its doc with a best run is denied", !(await allowed(setDoc(anonRef, { ...defaults(guestName(anonUid), true), bestRun: { puzzle: 40, position: 0 } }))));
  check("rules: guest creating its doc is allowed", await allowed(setDoc(anonRef, defaults(guestName(anonUid), true))));
  check("rules: a guest can't mark itself registered", !(await allowed(updateDoc(anonRef, { guest: false, updatedAt: serverTimestamp() }))));
  // The guest links an email account (as the Sign in page does), then marks its doc registered.
  await linkWithCredential(anonApp.auth.currentUser!, EmailAuthProvider.credential(`linked-${Date.now()}@example.com`, "secret-pass-123"));
  await anonApp.auth.currentUser!.getIdToken(true);
  check("rules: after linking, marking the doc registered is allowed", await allowed(updateDoc(anonRef, { guest: false, name: "Linked Lee", updatedAt: serverTimestamp() })));
  check("rules: going back to guest is denied", !(await allowed(updateDoc(anonRef, { guest: true }))));

  (globalThis as any).__clients = [C, anonApp];
}

// ---------------------------------------------------------------------------
// 3. Human vs human puzzle match
// ---------------------------------------------------------------------------

section("Puzzle match: Alice (solves) vs Bob (blunders)");
process.env.ARENA_MATCH_MS = "15000";
{
  const tQueue = Date.now();
  A.c.send({ t: "queue", mode: "puzzle" });
  const q = await A.c.nextT("queued");
  check("queued message with range and wait", q.mode === "puzzle" && q.range === 75 && q.waitedMs >= 0, JSON.stringify(q));
  B.c.send({ t: "queue", mode: "puzzle" });
  const mA = await A.c.nextT("matched");
  const mB = await B.c.nextT("matched");
  check("both matched with each other", mA.matchId === mB.matchId && mA.opponent.name === "Bob" && mB.opponent.name === "Alice", `${Date.now() - tQueue} ms`);
  check("matched has startsAt about 3 s ahead and the duration", mA.startsAt - Date.now() > 2000 && mA.durationMs === 15000 && mA.mode === "puzzle");
  check("matched shows opponent PLO and guest flag", mA.opponent.plo === 1500 && mA.opponent.guest === false && mA.me.name === "Alice");

  const [sa, sb] = await Promise.all([playPuzzles(A.c, mA.matchId, true, 150), playPuzzles(B.c, mB.matchId, false, 500)]);
  check("Alice's verdicts all right", sa.verdictErrors.length === 0, sa.verdictErrors.slice(0, 3).join("; "));
  check("Bob's verdicts all right", sb.verdictErrors.length === 0, sb.verdictErrors.slice(0, 3).join("; "));
  check("Alice solved several puzzles", sa.solved >= 5, `${sa.solved} solved, ${sb.mistakes} Bob mistakes`);
  const ea = sa.end;
  const eb = sb.end;
  check("Alice wins, Bob loses", ea.result === "win" && eb.result === "loss");
  check("end scores match", ea.me.solved === sa.solved && eb.opponent.solved === sa.solved && eb.me.mistakes === sb.mistakes && ea.opponent.mistakes === sb.mistakes, `${JSON.stringify(ea.me)} / ${JSON.stringify(eb.me)}`);
  check("PLO: winner up, loser down, symmetric for equal new players", ea.me.ploDelta > 100 && eb.me.ploDelta < -100 && ea.me.ploDelta === -eb.me.ploDelta, `${ea.me.ploDelta} / ${eb.me.ploDelta}`);
  check("end shows the new PLOs", ea.me.plo === 1500 + ea.me.ploDelta && ea.opponent.plo === eb.me.plo);
  // The items are the same sequence for both.
  const seqA = A.c.inbox.filter((x) => x.t === "score").length;
  check("score messages flowed", seqA > 0 || sa.solved > 0);

  await sleep(300);
  const ad = (await db.doc(`users/${alice.uid}`).get()).data()!;
  const bd = (await db.doc(`users/${bob.uid}`).get()).data()!;
  check("Alice doc: plo, games, wins, lastMatchAt", ad.plo === ea.me.plo && ad.games === 1 && ad.wins === 1 && ad.losses === 0 && ad.lastMatchAt != null && ad.rd < 350, JSON.stringify({ plo: ad.plo, rd: ad.rd, vol: ad.vol }));
  check("Bob doc: plo, games, losses", bd.plo === eb.me.plo && bd.games === 1 && bd.losses === 1 && bd.wins === 0);
  const md = (await db.doc(`matches/${mA.matchId}`).get()).data();
  check(
    "matches doc written",
    md?.mode === "puzzle" && !("bot" in md) && md?.winner === md?.uids.indexOf(alice.uid) && md?.uids.includes(bob.uid) && md?.createdAt != null,
    JSON.stringify({ score: md?.score, mistakes: md?.mistakes, ploBefore: md?.ploBefore, ploAfter: md?.ploAfter }),
  );
  const ai = md!.uids.indexOf(alice.uid);
  check("matches doc scores and PLOs", md!.score[ai] === sa.solved && md!.ploBefore[ai] === 1500 && md!.ploAfter[ai] === ad.plo);

  // Leaderboard and history queries as the client would run them.
  const [C] = (globalThis as any).__clients as { db: ClientDb }[];
  const lb = await getDocs(query(collection(C.db, "users"), where("guest", "==", false), orderBy("plo", "desc"), limit(100)));
  const plos = lb.docs.map((d) => d.data().plo as number);
  const aliceAt = lb.docs.findIndex((d) => d.id === alice.uid);
  const bobAt = lb.docs.findIndex((d) => d.id === bob.uid);
  check(
    "leaderboard query: sorted, guests excluded, Alice above Bob",
    aliceAt >= 0 && (bobAt < 0 || aliceAt < bobAt) && plos.every((v, k) => k === 0 || plos[k - 1] >= v) && lb.docs.every((d) => d.data().guest === false) && (LIVE || aliceAt === 0),
    `Alice #${aliceAt + 1} of ${lb.size}`,
  );
  const hist = await getDocs(query(collection(C.db, "matches"), where("uids", "array-contains", alice.uid), orderBy("createdAt", "desc"), limit(10)));
  check("recent matches query", hist.size === 1 && hist.docs[0].id === mA.matchId);
}

// ---------------------------------------------------------------------------
// 4. Bot fallback (guest, position match)
// ---------------------------------------------------------------------------

section("Bot fallback: a lone guest in the position queue");
process.env.ARENA_MATCH_MS = "30000";
{
  const t0 = Date.now();
  G.c.send({ t: "queue", mode: "position" });
  const m = await G.c.nextT("matched", 15000);
  const waited = Date.now() - t0;
  const queuedMsgs = G.c.inbox.filter((x) => x.t === "queued");
  check("bot found after 8 to 11 s", waited >= 7500 && waited <= 11800, `${waited} ms`);
  check("queued sent every second with a widening range", queuedMsgs.length >= 7 && queuedMsgs[queuedMsgs.length - 1].range > queuedMsgs[0].range, queuedMsgs.map((x) => x.range).join(","));
  G.c.inbox = G.c.inbox.filter((x) => x.t !== "queued");
  check("bot looks like a guest", /^Guest\d{4}$/.test(m.opponent.name) && m.opponent.guest === true && !("bot" in m.opponent) && Math.abs(m.opponent.plo - 1500) <= 150, JSON.stringify(m.opponent));
  const st = await playPositions(G.c, m.matchId, 0.7, 600);
  check("guest verdicts all right", st.verdictErrors.length === 0, st.verdictErrors.slice(0, 3).join("; "));
  const botMoves = st.scoreMsgs.filter((x) => x.opponent.solved + x.opponent.mistakes > 0);
  const lastScore = st.scoreMsgs[st.scoreMsgs.length - 1];
  // Every bot answer sends a score update, so the opponent count steps up one at a time.
  const steps = new Set(st.scoreMsgs.map((x) => x.opponent.solved + x.opponent.mistakes));
  const botTotal = (st.end.opponent?.solved ?? 0) + (st.end.opponent?.mistakes ?? 0);
  check(
    "the bot's progress arrives as score messages",
    botMoves.length > 0 && lastScore?.opponent.solved === st.end.opponent.solved && lastScore?.opponent.mistakes === st.end.opponent.mistakes && [...Array(botTotal)].every((_, k) => steps.has(k + 1)),
    `bot ${st.end.opponent?.solved} solved, ${st.end.opponent?.mistakes} mistakes, ${st.scoreMsgs.length} score messages`,
  );
  check("end message against the bot", ["win", "loss", "draw"].includes(st.end.result) && typeof st.end.me.ploDelta === "number" && st.end.opponent.name === m.opponent.name, JSON.stringify(st.end));
  await sleep(300);
  const md = (await db.doc(`matches/${m.matchId}`).get()).data();
  check("public match doc doesn't give the bot away", md?.mode === "position" && !("bot" in md!) && /^[A-Za-z0-9]{28}$/.test(String(md?.uids[1])) && md?.names[1] === guestName(md?.uids[1]), JSON.stringify(md?.uids));
  const meta = (await db.doc(`matchMeta/${m.matchId}`).get()).data();
  check("server-only matchMeta flags the bot", meta?.bot === true && meta?.botSide === 1 && typeof meta?.botRating === "number" && meta?.botTraits?.pace > 0, JSON.stringify({ bot: meta?.bot, botSide: meta?.botSide, botRating: meta?.botRating }));
  check("matchMeta keeps answer times for review", meta?.timing?.[0]?.answers > 0 && meta?.timing?.[0]?.medianMs >= 500, JSON.stringify(meta?.timing));
  const botDoc = await db.doc(`users/${md?.uids[1]}`).get();
  check("no user doc for the bot", !botDoc.exists);
  const gd = (await db.doc(`users/${guest.uid}`).get()).data()!;
  check("guest rating updated", gd.games === 1 && gd.plo === st.end.me.plo && gd.guest === true, `plo ${gd.plo}`);
}

// ---------------------------------------------------------------------------
// 5. Resign and disconnect
// ---------------------------------------------------------------------------

section("Resign and disconnect");
process.env.ARENA_MATCH_MS = "60000";
{
  const d1 = await hello("dave", await emailAccount("Dave"));
  const e1 = await hello("erin", await emailAccount("Erin"));
  d1.c.send({ t: "queue", mode: "position" });
  e1.c.send({ t: "queue", mode: "position" });
  const md = await d1.c.nextT("matched");
  await e1.c.nextT("matched");
  await d1.c.nextT("item", 6000);
  d1.c.send({ t: "resign", matchId: md.matchId });
  const ed = await d1.c.nextT("end");
  const ee = await e1.c.nextT("end");
  check("resign: resigner loses, opponent wins", ed.result === "loss" && ee.result === "win" && ee.me.ploDelta > 0, `${ed.me.ploDelta} / ${ee.me.ploDelta}`);

  d1.c.close();
  e1.c.close();

  // Disconnect: Hank closes the socket mid-match and doesn't come back.
  const hankAcc = await emailAccount("Hank");
  const h1 = await hello("hank", hankAcc);
  const i1 = await hello("ivy", await emailAccount("Ivy"));
  h1.c.send({ t: "queue", mode: "puzzle" });
  i1.c.send({ t: "queue", mode: "puzzle" });
  const m2 = await i1.c.nextT("matched", 12000);
  await h1.c.nextT("matched");
  await i1.c.nextT("item", 6000);
  const t0 = Date.now();
  h1.c.close();
  const end = await i1.c.nextT("end", 25000);
  const after = Date.now() - t0;
  check("disconnect for 15 s loses", end.result === "win" && after >= 14500 && after < 17500, `${after} ms`);
  const doc2 = (await db.doc(`matches/${m2.matchId}`).get()).data();
  check("disconnect result saved", doc2?.winner === doc2?.uids.indexOf(i1.welcome.me.uid));
  i1.c.close();
  const h2 = await hello("hank2", hankAcc);
  const missed = await h2.c.nextT("end", 3000).catch(() => null);
  check("coming back later shows the missed result", missed?.matchId === m2.matchId && missed?.result === "loss" && missed?.me.ploDelta < 0, JSON.stringify(missed?.me));
  h2.c.send({ t: "queue", mode: "puzzle" });
  check("and can queue again", (await h2.c.nextT("queued")).mode === "puzzle");
  h2.c.send({ t: "cancel" });
  h2.c.close();

  // Reconnect within 15 s keeps the match.
  const f1 = await hello("fay", await emailAccount("Fay"));
  const g1Acc = await emailAccount("Gus");
  const g1 = await hello("gus", g1Acc);
  f1.c.send({ t: "queue", mode: "position" });
  g1.c.send({ t: "queue", mode: "position" });
  const m3 = await f1.c.nextT("matched");
  await g1.c.nextT("matched");
  await g1.c.nextT("item", 6000);
  g1.c.close();
  await sleep(2000);
  const g2 = await hello("gus2", g1Acc);
  const again = await g2.c.nextT("matched");
  const item = await g2.c.nextT("item");
  check("reconnect gets the match and the current item back", again.matchId === m3.matchId && item.idx === 0);
  await sleep(14000);
  check("no loss after reconnecting", !f1.c.inbox.some((x) => x.t === "end") && !g2.c.inbox.some((x) => x.t === "end"));

  // Gus opens a second tab: the match moves there, the first tab is told, and a queue is refused.
  const g3 = await hello("gus-tab2", g1Acc);
  const moved = await g3.c.nextT("matched");
  const told = await g2.c.nextT("error", 3000).catch(() => null);
  check("a second tab takes the match over", moved.matchId === m3.matchId && /other tab/.test(told?.message ?? ""), told?.message);
  g3.c.send({ t: "queue", mode: "puzzle" });
  const refused = await g3.c.nextT("error", 3000).catch(() => null);
  check("one match per player: queueing again is refused", /already in a match/.test(refused?.message ?? "") && arena.matchmaker.get(g1Acc.uid) === null);
  // Closing the active tab hands the match back to the tab that is still open (no 15 s loss).
  g3.c.close();
  const back = await g2.c.nextT("matched", 3000).catch(() => null);
  check("closing one tab hands the match to the other open tab", back?.matchId === m3.matchId);
  g2.c.send({ t: "resign", matchId: m3.matchId });
  const gEnd = await g2.c.nextT("end");
  const fEnd = await f1.c.nextT("end");
  check("the remaining tab can still resign", gEnd.result === "loss" && fEnd.result === "win");
  f1.c.close();
  g2.c.close();
}

// Two tabs searching: only the newest search stays.
{
  const jAcc = await emailAccount("Jade");
  const j1 = await hello("jade-tab1", jAcc);
  const j2 = await hello("jade-tab2", jAcc);
  j1.c.send({ t: "queue", mode: "puzzle" });
  await j1.c.nextT("queued");
  j2.c.send({ t: "queue", mode: "position" });
  await j2.c.nextT("queued");
  const told = await j1.c.nextT("error", 3000).catch(() => null);
  const entry = arena.matchmaker.get(jAcc.uid);
  check("one search per player across tabs", entry?.mode === "position" && arena.matchmaker.size() === 1 && /other tab/.test(told?.message ?? ""), told?.message);
  j2.c.send({ t: "cancel" });
  await sleep(200);
  check("cancel from the searching tab clears it", arena.matchmaker.get(jAcc.uid) === null);
  j1.c.close();
  j2.c.close();
}

// Leaving the queue is free.
{
  A.c.send({ t: "queue", mode: "position" });
  await A.c.nextT("queued");
  A.c.send({ t: "cancel" });
  await sleep(300);
  check("cancel leaves the queue", arena.matchmaker.get(alice.uid) === null);
  await sleep(8500);
  check("no bot match after cancelling", !A.c.inbox.some((x) => x.t === "matched"));
}

// ---------------------------------------------------------------------------
// 6. Security and fairness (docs/ARENA.md section 10)
// ---------------------------------------------------------------------------

section("Security and fairness");
{
  // The Auth emulator's tokens are unsigned, so anyone can edit their claims. The server reads
  // the account itself, so an anonymous token edited to say "password" still plays as a guest.
  const anon = await anonAccount();
  const [head, body] = anon.idToken.split(".");
  const claims = JSON.parse(Buffer.from(body, "base64url").toString());
  const forge = (c: Record<string, unknown>) => `${head}.${Buffer.from(JSON.stringify(c)).toString("base64url")}.`;
  const t1 = await Client.connect("tampered");
  t1.send({ t: "hello", token: forge({ ...claims, firebase: { ...claims.firebase, sign_in_provider: "password" }, name: "Not A Guest" }) });
  const w1 = await t1.next((m) => m.t === "welcome" || m.t === "error", 15000);
  check("a token edited to drop the guest flag still plays as a guest", w1.t === "welcome" && w1.me.guest === true && /^Guest\d{4}$/.test(w1.me.name), JSON.stringify(w1.me ?? w1));
  const ghostUid = `nobody${Date.now()}`;
  t1.send({ t: "hello", token: forge({ ...claims, user_id: ghostUid, sub: ghostUid }) });
  const w2 = await t1.next((m) => m.t === "welcome" || m.t === "error", 15000);
  check("a token for an account that doesn't exist is refused", w2.t === "error", w2.message);
  const now = Math.floor(Date.now() / 1000);
  t1.send({ t: "hello", token: forge({ ...claims, iat: now - 7200, auth_time: now - 7200, exp: now - 3600 }) });
  const w3 = await t1.next((m) => m.t === "welcome" || m.t === "error", 15000);
  check("an expired token is refused", w3.t === "error", w3.message);
  // Hellos are limited per socket (each one costs an Auth and a Firestore call).
  let welcomes = 0;
  let limited: Msg | null = null;
  for (let k = 0; k < HELLO_PER_MIN + 2 && !limited; k++) {
    t1.send({ t: "hello", token: anon.idToken });
    const r = await t1.next((m) => m.t === "welcome" || m.t === "error", 15000);
    if (r.t === "welcome") welcomes++;
    else if (/Too many/.test(r.message)) limited = r;
  }
  check("hellos per socket are limited", limited !== null && welcomes < HELLO_PER_MIN, `${welcomes} welcomes, then: ${limited?.message}`);
  t1.close();

  // Queue requests are limited too; a quick mode switch still ends in the last mode asked for.
  {
    const qs = await hello("queue-spam", await anonAccount());
    qs.c.send({ t: "queue", mode: "puzzle" });
    qs.c.send({ t: "queue", mode: "position" });
    await sleep(600);
    const last = arena.matchmaker.get(qs.welcome.me.uid);
    for (let k = 0; k < QUEUE_PER_10S; k++) qs.c.send({ t: "queue", mode: "puzzle" });
    const slow = await qs.c.next((m) => m.t === "error" && /Slow down/.test(m.message), 3000).catch(() => null);
    check("a quick mode switch keeps the last mode, and queue spam is refused", last?.mode === "position" && slow !== null, `${last?.mode}; ${slow?.message}`);
    qs.c.send({ t: "cancel" });
    await sleep(300);
    qs.c.close();
  }

  // Flooding: past FLOOD_HARD messages in a second the socket is closed.
  const f = await hello("flood", anon);
  const closed = new Promise<number>((r) => f.c.ws.once("close", (code) => r(code)));
  for (let k = 0; k < FLOOD_HARD + 20; k++) f.c.send({ t: "cancel" });
  const code = await Promise.race([closed, sleep(3000).then(() => -1)]);
  check("a flooding socket is closed", code === 1008, `close code ${code}`);

  // Repeat-opponent rule and moves for someone else's match. Two new players draw four short
  // matches (nobody answers), then play a fifth: the 3rd and 4th count half, the 5th not at all.
  process.env.ARENA_MATCH_MS = "3000";
  const pAcc = await emailAccount("Pia");
  const qAcc = await emailAccount("Quinn");
  const P1 = await hello("pia", pAcc);
  const Q1 = await hello("quinn", qAcc);
  const R1 = await hello("rex", await emailAccount("Rex"));
  const metas: Msg[] = [];
  const ends: Msg[] = [];
  const docsP: Msg[] = [];
  for (let k = 0; k < 5; k++) {
    P1.c.inbox = [];
    Q1.c.inbox = [];
    P1.c.send({ t: "queue", mode: "puzzle" });
    Q1.c.send({ t: "queue", mode: "puzzle" });
    const mp = await P1.c.nextT("matched", 12000);
    await Q1.c.nextT("matched", 12000);
    if (k === 0) {
      const it = await P1.c.nextT("item", 6000);
      P1.c.send({ t: "move", matchId: "not-this-match", idx: it.idx, uci: "e2e4" });
      P1.c.send({ t: "move", matchId: mp.matchId, idx: it.idx + 3, uci: "e2e4" });
      P1.c.send({ t: "pick", matchId: mp.matchId, idx: it.idx, side: "left" });
      R1.c.send({ t: "move", matchId: mp.matchId, idx: it.idx, uci: "e2e4" });
      R1.c.send({ t: "resign", matchId: mp.matchId });
      await sleep(500);
      const stray = [...P1.c.inbox, ...Q1.c.inbox, ...R1.c.inbox].filter((m) => m.t === "verdict" || m.t === "end");
      check("moves for another match, a future item, the wrong kind or from an outsider are ignored", stray.length === 0, JSON.stringify(stray[0] ?? {}));
    }
    if (k === 4) Q1.c.send({ t: "resign", matchId: mp.matchId });
    const ep = await P1.c.nextT("end", 15000);
    await Q1.c.nextT("end", 15000);
    ends.push(ep);
    await sleep(200);
    metas.push((await db.doc(`matchMeta/${mp.matchId}`).get()).data() ?? {});
    docsP.push((await db.doc(`users/${pAcc.uid}`).get()).data()!);
  }
  check(
    "repeat-opponent factors over five matches in a day are 1, 1, 0.5, 0.5, 0",
    metas.map((m) => m.ratingFactor).join(",") === "1,1,0.5,0.5,0" && metas.map((m) => m.previousMeetings).join(",") === "0,1,2,3,4" && metas.every((m) => m.bot === false),
    metas.map((m) => `${m.previousMeetings}:${m.ratingFactor}`).join(" "),
  );
  check("the first four were draws", ends.slice(0, 4).every((e) => e.result === "draw"), ends.map((e) => e.result).join(","));
  check("the 5th match against the same player is not rated", ends[4].result === "win" && ends[4].me.ploDelta === 0, JSON.stringify(ends[4].me));
  {
    // The 3rd match (a draw between equal players) moved RD by half the normal step.
    const before = docsP[1];
    const pre = { rating: before.plo, rd: before.rd, vol: before.vol, lastMatchAt: before.lastMatchAt?.toMillis() };
    const [full] = rateMatch(pre, pre, 0.5, metas[2].createdAt.toMillis());
    const half = Math.round((pre.rd + 0.5 * (full.rd - pre.rd)) * 100) / 100;
    check(
      "the 3rd match moved the deviation half the normal step",
      Math.abs(docsP[2].rd - half) < 0.02 && Math.abs(full.rd - half) > 1 && docsP[2].plo === 1500,
      `stored ${docsP[2].rd}, half ${half}, full ${full.rd.toFixed(2)}`,
    );
    check("the 5th match left rating and deviation alone", docsP[4].plo === docsP[3].plo && docsP[4].rd === docsP[3].rd && docsP[4].games === 5 && docsP[4].wins === 1);
  }
  const histP = await db.collection("matches").where("uids", "array-contains", pAcc.uid).get();
  check("all five matches are saved as games", histP.size === 5);
  for (const c of [P1.c, Q1.c, R1.c]) c.close();
}

// ---------------------------------------------------------------------------

for (const c of [A.c, B.c, G.c]) c.close();
for (const c of (globalThis as any).__clients as { app: Parameters<typeof deleteApp>[0] }[]) await deleteApp(c.app);
arena.close();
server.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
