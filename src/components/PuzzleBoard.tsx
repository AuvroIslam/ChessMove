import "../styles/pages/runs.css";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Chess, type Square } from "chess.js";
import { defaultPieces, type Arrow } from "react-chessboard";
import { ARROW, Board } from "./Board";
import { applyUci } from "../lib/chessUtils";
import { playMoveSound, sounds } from "../lib/sound";

/** What the judge (the server in a match, local code in a run) says about one solver move. */
export interface PuzzleVerdict {
  correct: boolean;
  /** the opponent's next move when the puzzle goes on */
  reply?: string;
  /** the puzzle is over (solved, or failed) */
  done: boolean;
  /** after a mistake: the moves that were right, from the position the mistake was made in */
  solution?: string[];
}

/**
 * setup: the opponent's setup move is being shown
 * solve: the solver's turn
 * checking: waiting for the verdict
 * reply: the opponent's answer is being played
 * solved: the puzzle is done and right
 * review: a mistake; the solution is being shown
 * failed: the solution has been shown
 */
export type PuzzlePhase = "setup" | "solve" | "checking" | "reply" | "solved" | "review" | "failed";

export interface PuzzleBoardProps {
  /** position before the setup move (the Lichess CSV FEN) */
  fen: string;
  /** the opponent's setup move (UCI); animated first */
  setup: string;
  onMove: (uci: string) => Promise<PuzzleVerdict>;
  onPhase?: (phase: PuzzlePhase) => void;
  /** called once the puzzle is over and its last animation has finished */
  onFinished?: (solved: boolean) => void;
  /** lock the board (time is up, match over) */
  disabled?: boolean;
  /** ms per move while the solution is shown after a mistake */
  reviewStepMs?: number;
  id?: string;
}

type Mark = { from: string; to: string; tone: "good" | "bad" } | null;
type Pos = { fen: string; last: [string, string] | null };

const GOOD = "rgba(129, 182, 76, 0.75)";
const BAD = "rgba(255, 90, 71, 0.75)";
const PROMO: { p: string; label: string }[] = [
  { p: "q", label: "Queen" },
  { p: "r", label: "Rook" },
  { p: "b", label: "Bishop" },
  { p: "n", label: "Knight" },
];

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const sq = (uci: string): [string, string] => [uci.slice(0, 2), uci.slice(2, 4)];

/** The side that solves: the one to move after the setup move. */
export function solverSide(fen: string, setup: string): "white" | "black" {
  const turn = fen.split(" ")[1] === "b" ? "black" : "white";
  if (!setup) return turn;
  return turn === "white" ? "black" : "white";
}

/**
 * Plays a Lichess-style puzzle: shows the setup move, lets the solver move (click or drag),
 * asks `onMove` for a verdict, plays the reply, and on a mistake flashes red and shows the solution.
 */
export function PuzzleBoard({ fen, setup, onMove, onPhase, onFinished, disabled = false, reviewStepMs = 650, id = "puzzle-board" }: PuzzleBoardProps) {
  const [pos, setPosState] = useState<Pos>({ fen, last: null });
  const posRef = useRef<Pos>(pos);
  const [phase, setPhase] = useState<PuzzlePhase>("setup");
  const [mark, setMark] = useState<Mark>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [promo, setPromo] = useState<{ from: Square; to: Square } | null>(null);
  const [flash, setFlash] = useState<"good" | "bad" | null>(null);
  // bumps on every new puzzle and on unmount, so stale timers and verdicts do nothing
  const live = useRef(0);
  const afterSetup = useRef(fen);
  const cbs = useRef({ onMove, onPhase, onFinished });
  cbs.current = { onMove, onPhase, onFinished };

  const orientation = useMemo(() => solverSide(fen, setup), [fen, setup]);

  function setPos(p: Pos) {
    posRef.current = p;
    setPosState(p);
  }

  useEffect(() => {
    cbs.current.onPhase?.(phase);
  }, [phase]);

  // new puzzle: show the start, then animate the setup move
  useEffect(() => {
    const token = ++live.current;
    setPos({ fen, last: null });
    setPhase("setup");
    setMark(null);
    setArrows([]);
    setPromo(null);
    setFlash(null);
    const r = setup ? applyUci(fen, setup) : null;
    afterSetup.current = r ? r.fen : fen;
    (async () => {
      if (r) {
        await sleep(420);
        if (live.current !== token) return;
        setPos({ fen: r.fen, last: sq(setup) });
        playMoveSound(r.san);
        await sleep(220);
        if (live.current !== token) return;
      }
      setPhase("solve");
    })();
    return () => {
      live.current++;
    };
  }, [fen, setup]);

  async function play(uci: string) {
    const token = live.current;
    const before = posRef.current.fen;
    const r = applyUci(before, uci);
    if (!r) return;
    setPos({ fen: r.fen, last: sq(uci) });
    playMoveSound(r.san);
    setPhase("checking");
    setMark(null);
    setArrows([]);

    let v: PuzzleVerdict;
    try {
      v = await cbs.current.onMove(uci);
    } catch {
      // no answer (connection lost): put the piece back so the move can be tried again
      if (live.current !== token) return;
      setPos({ fen: before, last: posRef.current.last });
      setPhase("solve");
      return;
    }
    if (live.current !== token) return;

    if (v.correct) {
      const [f, t] = sq(uci);
      setMark({ from: f, to: t, tone: "good" });
      if (v.reply) {
        setPhase("reply");
        await sleep(380);
        if (live.current !== token) return;
        const rr = applyUci(r.fen, v.reply);
        if (rr) {
          setMark(null);
          setPos({ fen: rr.fen, last: sq(v.reply) });
          playMoveSound(rr.san);
        }
        await sleep(200);
        if (live.current !== token) return;
      }
      if (v.done) {
        setFlash("good");
        setPhase("solved");
        sounds.success();
        await sleep(750);
        if (live.current !== token) return;
        cbs.current.onFinished?.(true);
      } else {
        setPhase("solve");
      }
      return;
    }

    // a mistake: red flash on the move, then take it back and show what was right
    const [f, t] = sq(uci);
    setMark({ from: f, to: t, tone: "bad" });
    setFlash("bad");
    setPhase("review");
    sounds.wrong();
    await sleep(650);
    if (live.current !== token) return;
    setMark(null);
    setFlash(null);
    const sol = v.solution ?? [];
    let start = before;
    if (sol.length && !applyUci(before, sol[0]) && applyUci(afterSetup.current, sol[0])) start = afterSetup.current;
    setPos({ fen: start, last: start === before ? posRef.current.last : setup ? sq(setup) : null });
    let cur = start;
    for (let i = 0; i < sol.length; i++) {
      const solverMove = i % 2 === 0;
      if (solverMove) {
        const [a, b] = sq(sol[i]);
        setArrows([{ startSquare: a, endSquare: b, color: ARROW.best }]);
        await sleep(Math.round(reviewStepMs * 0.7));
        if (live.current !== token) return;
      }
      const step = applyUci(cur, sol[i]);
      if (!step) break;
      cur = step.fen;
      setArrows([]);
      setPos({ fen: cur, last: sq(sol[i]) });
      if (solverMove) {
        const [a, b] = sq(sol[i]);
        setMark({ from: a, to: b, tone: "good" });
      } else setMark(null);
      playMoveSound(step.san);
      await sleep(reviewStepMs);
      if (live.current !== token) return;
    }
    setPhase("failed");
    await sleep(350);
    if (live.current !== token) return;
    cbs.current.onFinished?.(false);
  }

  function onBoardMove(from: Square, to: Square): boolean {
    if (phase !== "solve" || disabled) return false;
    const g = new Chess(posRef.current.fen);
    const piece = g.get(from);
    if (piece?.type === "p" && (to[1] === "8" || to[1] === "1")) {
      setPromo({ from, to });
      return false;
    }
    void play(from + to);
    return true;
  }

  const highlights = useMemo(() => {
    if (!mark) return undefined;
    const bg = mark.tone === "good" ? GOOD : BAD;
    const s: Record<string, CSSProperties> = { [mark.from]: { background: bg }, [mark.to]: { background: bg } };
    return s;
  }, [mark]);

  const canMove = phase === "solve" && !disabled;
  return (
    <div className={`pz-board ${flash ? `flash-${flash}` : ""}`} data-phase={phase} data-fen={pos.fen}>
      <Board fen={pos.fen} orientation={orientation} movable={canMove ? orientation : "none"} onMove={onBoardMove} lastMove={pos.last} highlights={highlights} arrows={arrows} id={id} />
      {promo && (
        <div className="pz-promo" role="dialog" aria-label="Choose a piece" onClick={() => setPromo(null)}>
          <div className="pz-promo-box" onClick={(e) => e.stopPropagation()}>
            <span className="pz-promo-title">Promote to</span>
            <div className="pz-promo-row">
              {PROMO.map((p) => {
                const Piece = defaultPieces[(orientation === "white" ? "w" : "b") + p.p.toUpperCase()];
                return (
                <button
                  key={p.p}
                  className="btn pz-promo-btn"
                  aria-label={p.label}
                  title={p.label}
                  onClick={() => {
                    const m = promo;
                    setPromo(null);
                    void play(m.from + m.to + p.p);
                  }}
                >
                  {Piece && <Piece />}
                </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Checks moves against a known solution, for solo runs (the arena checks on the server).
 * Any move that gives checkmate also counts, since some puzzles have more than one mate.
 */
export function makeLocalJudge(p: { fen: string; setup: string; solution: string[] }): (uci: string) => Promise<PuzzleVerdict> {
  let ply = 0;
  let cur = (p.setup && applyUci(p.fen, p.setup)?.fen) || p.fen;
  return async (uci: string) => {
    const expected = p.solution[ply];
    const r = applyUci(cur, uci);
    const mate = r ? new Chess(r.fen).isCheckmate() : false;
    if (!r || !expected || (uci !== expected && !mate)) {
      return { correct: false, done: true, solution: p.solution.slice(ply) };
    }
    cur = r.fen;
    ply++;
    if (mate || ply >= p.solution.length) return { correct: true, done: true };
    const reply = p.solution[ply];
    const rr = applyUci(cur, reply);
    if (!rr) return { correct: true, done: true };
    cur = rr.fen;
    ply++;
    return { correct: true, reply, done: ply >= p.solution.length };
  };
}
