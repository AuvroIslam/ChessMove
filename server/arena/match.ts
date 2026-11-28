/**
 * One server-authoritative arena match (ARENA.md section 6, "Match flow").
 *
 * Both players get the same item sequence. The server holds the solutions, the clock and the
 * score; clients only send moves/picks and get verdicts back.
 */
import { randomBytes } from "node:crypto";
import { Chess, type Square } from "chess.js";
import type { ArenaMode, PositionItem, Puzzle } from "./banks";
import { BotPlayer, type BotProfile } from "./bot";
import { recordMatch, type MatchRecord, type MatchSettlement } from "./firebase";
import type { Rating } from "./glicko2";

export const COUNTDOWN_MS = 3000;
export const MATCH_MS = 180_000;
export const DISCONNECT_LOSS_MS = 15_000;
const RECORD_TIMEOUT_MS = 12_000;

/** Match length; ARENA_MATCH_MS shortens it for tests only. */
export function matchDurationMs(): number {
  const v = Number(process.env.ARENA_MATCH_MS);
  return Number.isFinite(v) && v >= 3000 ? v : MATCH_MS;
}

export interface Participant {
  uid: string;
  name: string;
  guest: boolean;
  rating: Rating;
  plo: number;
  provisional: boolean;
  lastMatchAt: number | null;
  /** Set for a bot opponent (never revealed to the other player). */
  bot?: BotProfile;
}

export type Send = (msg: Record<string, unknown>) => void;
export type Item = Puzzle | PositionItem;
type Side = 0 | 1;

interface SideState {
  p: Participant;
  send: Send | null;
  bot: BotPlayer | null;
  idx: number;
  /** Puzzle progress: index into solution of the next solver move, and the live board. */
  ply: number;
  board: Chess | null;
  solved: number;
  mistakes: number;
  /** ms from the start to the last solve. */
  lastSolveMs: number;
  finished: boolean;
  dropTimer: ReturnType<typeof setTimeout> | null;
  /** When the current item was sent, and how long each finished item took (cheat review). */
  shownAt: number;
  answerMs: number[];
}

export type EndReason = "time" | "complete" | "resign" | "disconnect";

export interface MatchSummary {
  matchId: string;
  mode: ArenaMode;
  reason: EndReason;
  winner: Side | null;
  score: [number, number];
  mistakes: [number, number];
  settlement: MatchSettlement;
  /** `end` messages that could not be delivered (the player was offline), by uid. */
  unsent: { uid: string; msg: Record<string, unknown> }[];
}

export interface MatchOptions {
  mode: ArenaMode;
  players: [Participant, Participant];
  items: Item[];
  id?: string;
  durationMs?: number;
  countdownMs?: number;
  /** Persists the result (defaults to the Firestore transaction). */
  record?: (rec: MatchRecord) => Promise<MatchSettlement>;
  /** false for a friendly match (invite link): saved, but no PLO or win/loss change. */
  rated?: boolean;
  onEnded?: (match: Match, summary: MatchSummary) => void;
  random?: () => number;
}

const UCI = /^([a-h][1-8])([a-h][1-8])([qrbnQRBN])?$/;

export function newMatchId(): string {
  return randomBytes(15).toString("base64url").replace(/[-_]/g, "x").slice(0, 20);
}

/** Winner by score, then fewer mistakes, then the earlier last solve. null = draw. */
export function decideWinner(
  a: { solved: number; mistakes: number; lastSolveMs: number },
  b: { solved: number; mistakes: number; lastSolveMs: number },
): Side | null {
  if (a.solved !== b.solved) return a.solved > b.solved ? 0 : 1;
  if (a.mistakes !== b.mistakes) return a.mistakes < b.mistakes ? 0 : 1;
  if (a.solved > 0 && a.lastSolveMs !== b.lastSolveMs) return a.lastSolveMs < b.lastSolveMs ? 0 : 1;
  return null;
}

const isPuzzle = (item: Item): item is Puzzle => "solution" in item;

/** Median and fastest answer time, for the server-only cheat review notes. */
function timingOf(ms: number[]): { answers: number; medianMs: number | null; fastestMs: number | null } {
  if (!ms.length) return { answers: 0, medianMs: null, fastestMs: null };
  const sorted = [...ms].sort((x, y) => x - y);
  return { answers: ms.length, medianMs: sorted[Math.floor(sorted.length / 2)], fastestMs: sorted[0] };
}

export class Match {
  readonly id: string;
  readonly mode: ArenaMode;
  readonly items: Item[];
  readonly startsAt: number;
  readonly durationMs: number;
  readonly endsAt: number;
  state: "countdown" | "playing" | "ending" | "ended" = "countdown";
  private sides: [SideState, SideState];
  /** Per position item: true when A is shown on the right. */
  private swaps: boolean[];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private opts: MatchOptions;

  constructor(opts: MatchOptions) {
    this.opts = opts;
    this.id = opts.id ?? newMatchId();
    this.mode = opts.mode;
    this.items = opts.items;
    const random = opts.random ?? Math.random;
    this.swaps = this.items.map(() => random() < 0.5);
    this.durationMs = opts.durationMs ?? matchDurationMs();
    const countdown = opts.countdownMs ?? COUNTDOWN_MS;
    this.startsAt = Date.now() + countdown;
    this.endsAt = this.startsAt + this.durationMs;
    this.sides = opts.players.map((p, i) => {
      const s: SideState = {
        p,
        send: null,
        bot: null,
        idx: 0,
        ply: 0,
        board: null,
        solved: 0,
        mistakes: 0,
        lastSolveMs: 0,
        finished: false,
        dropTimer: null,
        shownAt: 0,
        answerMs: [],
      };
      if (p.bot) s.bot = new BotPlayer(p.bot, (idx, correct) => this.botAnswer(i as Side, idx, correct), random);
      return s;
    }) as [SideState, SideState];
    this.timers.push(setTimeout(() => this.begin(), countdown));
    this.timers.push(setTimeout(() => void this.finish("time"), countdown + this.durationMs));
  }

  sideOf(uid: string): Side | null {
    if (this.sides[0].p.uid === uid) return 0;
    if (this.sides[1].p.uid === uid) return 1;
    return null;
  }

  get participants(): [Participant, Participant] {
    return [this.sides[0].p, this.sides[1].p];
  }

  get isOver(): boolean {
    return this.state === "ending" || this.state === "ended";
  }

  /** Connects (or reconnects) a human's socket and brings it up to date. */
  attach(uid: string, send: Send) {
    const i = this.sideOf(uid);
    if (i === null || this.isOver) return;
    const s = this.sides[i];
    s.send = send;
    if (s.dropTimer) clearTimeout(s.dropTimer);
    s.dropTimer = null;
    const o = this.sides[1 - i].p;
    send({
      t: "matched",
      matchId: this.id,
      mode: this.mode,
      startsAt: this.startsAt,
      durationMs: this.durationMs,
      me: { name: s.p.name, plo: s.p.plo, provisional: s.p.provisional },
      opponent: { name: o.name, plo: o.plo, provisional: o.provisional, guest: o.guest },
      rated: this.opts.rated !== false,
    });
    if (this.state === "playing") {
      // A reconnect restarts the current puzzle from its first move.
      if (!s.finished) this.sendItem(i);
      this.sendScore(i);
    }
  }

  /** The socket went away: the player loses if not back within 15 s. */
  detach(uid: string, send?: Send) {
    const i = this.sideOf(uid);
    if (i === null || this.isOver) return;
    const s = this.sides[i];
    if (send && s.send !== send) return; // an older socket closing after a reconnect
    s.send = null;
    if (s.dropTimer) clearTimeout(s.dropTimer);
    s.dropTimer = setTimeout(() => void this.finish("disconnect", i), DISCONNECT_LOSS_MS);
  }

  resign(uid: string) {
    const i = this.sideOf(uid);
    if (i === null || this.isOver) return;
    void this.finish("resign", i);
  }

  /** A solver move in a puzzle item. */
  move(uid: string, idx: number, uci: string) {
    const i = this.sideOf(uid);
    if (i === null || this.state !== "playing") return;
    const s = this.sides[i];
    const item = this.items[s.idx];
    if (s.finished || idx !== s.idx || !item || !isPuzzle(item) || !s.board) return;

    const m = UCI.exec(String(uci ?? ""));
    let correct = false;
    let mate = false;
    if (m) {
      const expected = item.solution[s.ply];
      try {
        const mv = s.board.move({ from: m[1] as Square, to: m[2] as Square, promotion: (m[3] ?? "q").toLowerCase() });
        const played = mv.from + mv.to + (mv.promotion ?? "");
        mate = s.board.isCheckmate();
        correct = played === expected.toLowerCase() || mate;
      } catch {
        correct = false; // illegal move
      }
    }

    if (!correct) {
      const solution = item.solution.slice(s.ply);
      s.mistakes++;
      this.sendTo(i, { t: "verdict", matchId: this.id, idx, correct: false, done: true, solution });
      this.afterItem(i);
      return;
    }

    if (mate || s.ply + 1 >= item.solution.length) {
      this.solve(i);
      this.sendTo(i, { t: "verdict", matchId: this.id, idx, correct: true, done: true });
      this.afterItem(i);
      return;
    }

    const reply = item.solution[s.ply + 1];
    try {
      s.board.move({ from: reply.slice(0, 2) as Square, to: reply.slice(2, 4) as Square, promotion: reply[4] });
    } catch {
      // Broken bank item: count it as solved rather than punish the player.
      this.solve(i);
      this.sendTo(i, { t: "verdict", matchId: this.id, idx, correct: true, done: true });
      this.afterItem(i);
      return;
    }
    s.ply += 2;
    if (s.ply >= item.solution.length) {
      // The reply was the last move of the line.
      this.solve(i);
      this.sendTo(i, { t: "verdict", matchId: this.id, idx, correct: true, reply, done: true });
      this.afterItem(i);
      return;
    }
    this.sendTo(i, { t: "verdict", matchId: this.id, idx, correct: true, reply, done: false });
  }

  /** A choice in a position item. */
  pick(uid: string, idx: number, side: string) {
    const i = this.sideOf(uid);
    if (i === null || this.state !== "playing") return;
    const s = this.sides[i];
    const item = this.items[s.idx];
    if (s.finished || idx !== s.idx || !item || isPuzzle(item)) return;
    if (side !== "left" && side !== "right") return;
    const answer = this.correctSide(s.idx);
    const correct = side === answer;
    if (correct) this.solve(i);
    else s.mistakes++;
    this.sendTo(i, {
      t: "verdict",
      matchId: this.id,
      idx,
      correct,
      done: true,
      ...(correct ? {} : { solution: [answer] }),
    });
    this.afterItem(i);
  }

  private correctSide(idx: number): "left" | "right" {
    const item = this.items[idx] as PositionItem;
    return (item.answer === "a") === !this.swaps[idx] ? "left" : "right";
  }

  private botAnswer(i: Side, idx: number, correct: boolean) {
    const s = this.sides[i];
    if (this.state !== "playing" || s.finished || idx !== s.idx) return;
    if (correct) this.solve(i);
    else s.mistakes++;
    this.afterItem(i);
  }

  private solve(i: Side) {
    const s = this.sides[i];
    s.solved++;
    s.lastSolveMs = Math.max(0, Date.now() - this.startsAt);
  }

  private afterItem(i: Side) {
    const s = this.sides[i];
    if (s.shownAt) s.answerMs.push(Date.now() - s.shownAt);
    s.shownAt = 0;
    this.sendScore(0);
    this.sendScore(1);
    s.idx++;
    s.ply = 0;
    s.board = null;
    if (s.idx >= this.items.length) {
      s.finished = true;
      if (this.sides.every((x) => x.finished)) void this.finish("complete");
      return;
    }
    this.sendItem(i);
  }

  private begin() {
    if (this.state !== "countdown") return;
    this.state = "playing";
    if (!this.items.length) {
      void this.finish("complete");
      return;
    }
    this.sendItem(0);
    this.sendItem(1);
  }

  private sendItem(i: Side) {
    const s = this.sides[i];
    const idx = s.idx;
    const item = this.items[idx];
    if (!item) return;
    s.shownAt = Date.now();
    const rating = Math.round(item.rating);
    if (isPuzzle(item)) {
      s.ply = 0;
      s.board = new Chess(item.fen);
      try {
        s.board.move({ from: item.setup.slice(0, 2) as Square, to: item.setup.slice(2, 4) as Square, promotion: item.setup[4] });
      } catch {
        s.board = null;
      }
      if (!s.board) {
        // Unplayable item: skip it silently.
        s.idx++;
        if (s.idx >= this.items.length) s.finished = true;
        else this.sendItem(i);
        return;
      }
      this.sendTo(i, { t: "item", matchId: this.id, idx, kind: "puzzle", fen: item.fen, setup: item.setup, rating });
    } else {
      const sw = this.swaps[idx];
      this.sendTo(i, {
        t: "item",
        matchId: this.id,
        idx,
        kind: "position",
        left: sw ? item.b : item.a,
        right: sw ? item.a : item.b,
        forSide: item.forSide,
        rating,
      });
    }
    s.bot?.onItem(idx, item.rating, isPuzzle(item) ? "puzzle" : "position");
  }

  private sendScore(i: Side) {
    const me = this.sides[i];
    const op = this.sides[1 - i];
    this.sendTo(i, {
      t: "score",
      matchId: this.id,
      me: { solved: me.solved, mistakes: me.mistakes },
      opponent: { solved: op.solved, mistakes: op.mistakes },
    });
  }

  private sendTo(i: Side, msg: Record<string, unknown>) {
    const s = this.sides[i].send;
    if (!s) return;
    try {
      s(msg);
    } catch (err) {
      console.warn("[arena] send failed:", (err as Error).message);
    }
  }

  /** Ends the match once: decides the winner, rates and saves it, sends `end`. */
  async finish(reason: EndReason, loser?: Side): Promise<void> {
    if (this.isOver) return;
    this.state = "ending";
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const s of this.sides) {
      s.bot?.stop();
      if (s.dropTimer) clearTimeout(s.dropTimer);
      s.dropTimer = null;
    }
    const [a, b] = this.sides;
    const winner: Side | null = loser !== undefined ? ((1 - loser) as Side) : decideWinner(a, b);
    const rec: MatchRecord = {
      matchId: this.id,
      mode: this.mode,
      sides: [this.sideRecord(a), this.sideRecord(b)],
      score: [a.solved, b.solved],
      mistakes: [a.mistakes, b.mistakes],
      winner,
      at: Date.now(),
      reason,
      timing: [timingOf(a.answerMs), timingOf(b.answerMs)],
      rated: this.opts.rated !== false,
    };
    let settlement: MatchSettlement;
    try {
      // A hung Firestore must not keep the players waiting for their result.
      settlement = await new Promise<MatchSettlement>((resolve, reject) => {
        const t = setTimeout(() => reject(new Error("timed out")), RECORD_TIMEOUT_MS);
        (this.opts.record ?? recordMatch)(rec).then(
          (v) => {
            clearTimeout(t);
            resolve(v);
          },
          (e) => {
            clearTimeout(t);
            reject(e);
          },
        );
      });
    } catch (err) {
      console.error("[arena] recording failed:", err);
      const before: [number, number] = [a.p.plo, b.p.plo];
      settlement = { ploBefore: before, ploAfter: before, provisional: [a.p.provisional, b.p.provisional], saved: false };
    }
    this.state = "ended";
    const unsent: MatchSummary["unsent"] = [];
    for (const i of [0, 1] as Side[]) {
      const me = this.sides[i];
      const op = this.sides[1 - i];
      const msg = {
        t: "end",
        matchId: this.id,
        result: winner === null ? "draw" : winner === i ? "win" : "loss",
        me: {
          solved: me.solved,
          mistakes: me.mistakes,
          plo: settlement.ploAfter[i],
          ploDelta: settlement.ploAfter[i] - settlement.ploBefore[i],
        },
        opponent: { name: op.p.name, solved: op.solved, mistakes: op.mistakes, plo: settlement.ploAfter[1 - i] },
      };
      if (me.p.bot) continue;
      if (me.send) this.sendTo(i, msg);
      else unsent.push({ uid: me.p.uid, msg });
    }
    const summary: MatchSummary = {
      matchId: this.id,
      mode: this.mode,
      reason,
      winner,
      score: rec.score,
      mistakes: rec.mistakes,
      settlement,
      unsent,
    };
    try {
      this.opts.onEnded?.(this, summary);
    } catch (err) {
      console.error("[arena] onEnded failed:", err);
    }
  }

  private sideRecord(s: SideState): MatchRecord["sides"][number] {
    if (s.p.bot) {
      const b = s.p.bot;
      return {
        uid: b.uid,
        name: b.name,
        bot: true,
        rating: { rating: b.rating, rd: b.rd, vol: b.vol },
        lastMatchAt: null,
        botTraits: { strength: Math.round(b.strength), pace: Math.round(b.pace * 100) / 100 },
      };
    }
    return { uid: s.p.uid, name: s.p.name, bot: false, rating: s.p.rating, lastMatchAt: s.p.lastMatchAt };
  }

  /** Stops all timers without rating (server shutdown, tests). */
  dispose() {
    for (const t of this.timers) clearTimeout(t);
    this.timers = [];
    for (const s of this.sides) {
      s.bot?.stop();
      if (s.dropTimer) clearTimeout(s.dropTimer);
    }
    this.state = "ended";
  }
}
