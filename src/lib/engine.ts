// Thin, promise-based wrapper around the Stockfish WASM web worker (UCI protocol).
import { Chess } from "chess.js";

export type Score = { type: "cp" | "mate"; value: number }; // always from White's point of view

export interface PvLine {
  multipv: number;
  depth: number;
  score: Score;
  moves: string[]; // UCI
}

export interface Analysis {
  fen: string;
  depth: number;
  bestMove: string | null; // UCI
  lines: PvLine[]; // sorted by multipv
}

export interface AnalyzeOptions {
  depth?: number;
  movetime?: number;
  multipv?: number;
  /** 0..20 — lower plays weaker moves (only meaningful for the move it returns). */
  skill?: number;
  /** Cancel anything queued or running and start this search immediately. */
  supersede?: boolean;
}

export class CancelledError extends Error {
  constructor() {
    super("cancelled");
  }
}

interface Job {
  fen: string;
  blackToMove: boolean;
  opts: AnalyzeOptions;
  onInfo?: (a: Analysis) => void;
  resolve: (a: Analysis) => void;
  reject: (e: Error) => void;
  lines: Map<number, PvLine>;
  depth: number;
  cancelled: boolean;
}

const ENGINE_URL = "/engine/stockfish-19-lite-single.js";
/** Tiny non-zero magnitude used for "checkmate already on the board". */
export const MATE_DONE = 1e-6;

export class Engine {
  private worker: Worker;
  private ready: Promise<void>;
  private queue: Job[] = [];
  private current: Job | null = null;
  private dead = false;

  constructor() {
    this.worker = new Worker(ENGINE_URL);
    this.ready = new Promise((resolve) => {
      const onBoot = (e: MessageEvent) => {
        if (typeof e.data === "string" && e.data.startsWith("readyok")) {
          this.worker.removeEventListener("message", onBoot);
          resolve();
        }
      };
      this.worker.addEventListener("message", onBoot);
    });
    this.worker.addEventListener("message", (e) => this.onLine(String(e.data)));
    this.post("uci");
    this.post("setoption name Hash value 32");
    this.post("isready");
  }

  private post(cmd: string) {
    if (!this.dead) this.worker.postMessage(cmd);
  }

  analyze(fen: string, opts: AnalyzeOptions = {}, onInfo?: (a: Analysis) => void): Promise<Analysis> {
    const terminal = terminalAnalysis(fen);
    if (terminal) return Promise.resolve(terminal);
    return new Promise((resolve, reject) => {
      const job: Job = {
        fen,
        blackToMove: fen.split(" ")[1] === "b",
        opts,
        onInfo,
        resolve,
        reject,
        lines: new Map(),
        depth: 0,
        cancelled: false,
      };
      if (opts.supersede) this.cancelAll();
      this.queue.push(job);
      void this.pump();
    });
  }

  /** Cancel queued and running searches. Their promises reject with CancelledError. */
  cancelAll() {
    for (const q of this.queue) q.reject(new CancelledError());
    this.queue = [];
    if (this.current && !this.current.cancelled) {
      this.current.cancelled = true;
      this.post("stop");
    }
  }

  terminate() {
    this.cancelAll();
    this.dead = true;
    this.worker.terminate();
  }

  private async pump() {
    await this.ready;
    if (this.current || !this.queue.length || this.dead) return;
    const job = this.queue.shift()!;
    this.current = job;
    const { opts } = job;
    this.post(`setoption name MultiPV value ${opts.multipv ?? 1}`);
    this.post(`setoption name Skill Level value ${opts.skill ?? 20}`);
    this.post(`position fen ${job.fen}`);
    if (opts.movetime) this.post(`go movetime ${opts.movetime}${opts.depth ? ` depth ${opts.depth}` : ""}`);
    else this.post(`go depth ${opts.depth ?? 14}`);
  }

  private snapshot(job: Job, bestMove: string | null): Analysis {
    const lines = [...job.lines.values()].sort((a, b) => a.multipv - b.multipv);
    return { fen: job.fen, depth: job.depth, bestMove: bestMove ?? lines[0]?.moves[0] ?? null, lines };
  }

  private onLine(line: string) {
    const job = this.current;
    if (!job) return;
    if (line.startsWith("info") && line.includes(" pv ") && !line.includes("bound")) {
      const depth = num(line, "depth");
      const multipv = num(line, "multipv") ?? 1;
      const cp = num(line, "score cp");
      const mate = num(line, "score mate");
      const pv = line.split(" pv ")[1]?.trim().split(/\s+/) ?? [];
      if (depth == null || (cp == null && mate == null)) return;
      const sign = job.blackToMove ? -1 : 1;
      const score: Score = mate != null ? { type: "mate", value: mate * sign } : { type: "cp", value: cp! * sign };
      job.lines.set(multipv, { multipv, depth, score, moves: pv });
      if (multipv === 1) job.depth = depth;
      if (!job.cancelled && job.onInfo && multipv === (job.opts.multipv ?? 1)) job.onInfo(this.snapshot(job, null));
    } else if (line.startsWith("bestmove")) {
      const best = line.split(/\s+/)[1];
      this.current = null;
      if (job.cancelled) job.reject(new CancelledError());
      else job.resolve(this.snapshot(job, best && best !== "(none)" ? best : null));
      void this.pump();
    }
  }
}

function num(line: string, key: string): number | null {
  const m = line.match(new RegExp(`\\b${key} (-?\\d+)`));
  return m ? Number(m[1]) : null;
}

/** Checkmate/stalemate positions: the engine has nothing to search, so answer directly. */
export function terminalAnalysis(fen: string): Analysis | null {
  let game: Chess;
  try {
    game = new Chess(fen);
  } catch {
    return null;
  }
  if (game.isCheckmate()) {
    // A delivered mate is encoded as "mate in ~0", signed towards the winner.
    const value = game.turn() === "w" ? -MATE_DONE : MATE_DONE;
    return { fen, depth: 0, bestMove: null, lines: [{ multipv: 1, depth: 0, score: { type: "mate", value }, moves: [] }] };
  }
  if (game.isDraw() || game.isStalemate()) {
    return { fen, depth: 0, bestMove: null, lines: [{ multipv: 1, depth: 0, score: { type: "cp", value: 0 }, moves: [] }] };
  }
  return null;
}
