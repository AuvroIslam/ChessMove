import { useCallback, useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import { START_FEN, uciToMove } from "./chessUtils";
import { playMoveSound } from "./sound";

export interface PlayedMove {
  san: string;
  from: string;
  to: string;
  fen: string; // position after the move
}

interface State {
  startFen: string;
  moves: PlayedMove[];
  ply: number;
}

const fenOf = (s: State) => (s.ply === 0 ? s.startFen : s.moves[s.ply - 1].fen);

/**
 * A linear game with a cursor: playing a move from an earlier position truncates the future.
 * All actions read the latest state from a ref, so they're safe to call from async callbacks.
 */
export function useGame(initialFen = START_FEN) {
  const [state, setState] = useState<State>({ startFen: initialFen, moves: [], ply: 0 });
  const ref = useRef(state);
  const commit = useCallback((s: State) => {
    ref.current = s;
    setState(s);
  }, []);

  const apply = useCallback(
    (move: string | { from: Square; to: Square; promotion?: string }, sound = true): PlayedMove | null => {
      const s = ref.current;
      const g = new Chess(fenOf(s));
      let m;
      try {
        m = g.move(move);
      } catch {
        return null;
      }
      const played: PlayedMove = { san: m.san, from: m.from, to: m.to, fen: g.fen() };
      commit({ ...s, moves: [...s.moves.slice(0, s.ply), played], ply: s.ply + 1 });
      if (sound) playMoveSound(m.san);
      return played;
    },
    [commit],
  );

  const playUci = useCallback((uci: string) => apply(uciToMove(uci) as { from: Square; to: Square; promotion?: string }), [apply]);

  const reset = useCallback((newFen?: string) => commit({ startFen: newFen ?? ref.current.startFen, moves: [], ply: 0 }), [commit]);

  /** Replace the whole move list (e.g. loading a PGN). */
  const load = useCallback((startFen: string, moves: PlayedMove[], at = moves.length) => commit({ startFen, moves, ply: at }), [commit]);

  const undo = useCallback(
    (n = 1) => {
      const s = ref.current;
      const to = Math.max(0, s.ply - n);
      commit({ ...s, moves: s.moves.slice(0, to), ply: to });
    },
    [commit],
  );

  const setPly = useCallback(
    (n: number) => {
      const s = ref.current;
      commit({ ...s, ply: Math.max(0, Math.min(s.moves.length, n)) });
    },
    [commit],
  );

  const sans = useMemo(() => state.moves.map((m) => m.san), [state.moves]);
  const { ply, moves, startFen } = state;

  return {
    startFen,
    moves,
    sans,
    ply,
    setPly,
    fen: fenOf(state),
    lastMove: (ply > 0 ? [moves[ply - 1].from, moves[ply - 1].to] : null) as [string, string] | null,
    apply,
    playUci,
    reset,
    load,
    undo,
    atEnd: ply === moves.length,
  };
}

export function sansToMoves(startFen: string, sans: string[]): PlayedMove[] {
  const g = new Chess(startFen);
  const out: PlayedMove[] = [];
  for (const s of sans) {
    const m = g.move(s);
    out.push({ san: m.san, from: m.from, to: m.to, fen: g.fen() });
  }
  return out;
}
