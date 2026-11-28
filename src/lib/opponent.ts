// How a simulated opponent picks its move: the engine's best, or something a club player would play.
import { Chess } from "chess.js";
import type { Engine } from "./engine";
import { bookMoves, fetchExplorer, movesTotal, pickWeighted, type BandId } from "./explorer";
import { sanToUci, scoreToCp } from "./chessUtils";

export type OpponentStyle = "best" | "club";

export interface OpponentChoice {
  uci: string;
  /** Where the move came from — shown to the student. */
  source: "engine" | "book" | "lichess" | "club-engine";
  note?: string;
}

/**
 * best: Stockfish's top move.
 * club: our opening book, then real Lichess club games, then a "human-like" engine pick
 *       (one of the top candidates that doesn't lose much, weighted towards the best).
 */
export async function chooseOpponentMove(engine: Engine, fen: string, style: OpponentStyle, band: BandId = "club"): Promise<OpponentChoice | null> {
  const g = new Chess(fen);
  if (g.isGameOver()) return null;

  if (style === "club") {
    const book = bookMoves(fen).filter((b) => !b.bad);
    const fromBook = pickWeighted(book);
    if (fromBook) {
      const uci = sanToUci(fen, fromBook.san);
      if (uci) return { uci, source: "book", note: fromBook.note ?? `A standard move (${fromBook.lines[0]?.name ?? "opening book"}).` };
    }
    const ex = await fetchExplorer(fen, band);
    if (ex.available && ex.moves?.length) {
      const total = ex.total || 1;
      const pool = ex.moves.filter((m) => movesTotal(m) / total >= 0.04).map((m) => ({ ...m, weight: movesTotal(m) }));
      const pick = pickWeighted(pool);
      if (pick) return { uci: pick.uci, source: "lichess", note: `Club players choose this in ${Math.round((movesTotal(pick) / total) * 100)}% of games.` };
    }
    const a = await engine.analyze(fen, { depth: 12, multipv: 4 });
    const best = a.lines[0];
    if (!best) return a.bestMove ? { uci: a.bestMove, source: "club-engine" } : null;
    const bestCp = scoreToCp(best.score) * (g.turn() === "w" ? 1 : -1);
    // keep candidates that are at most ~0.8 pawns worse than the best
    const candidates = a.lines
      .filter((l) => l.moves[0] && bestCp - scoreToCp(l.score) * (g.turn() === "w" ? 1 : -1) <= 80)
      .map((l, i) => ({ uci: l.moves[0], weight: [6, 3, 2, 1][i] ?? 1 }));
    const pick = pickWeighted(candidates);
    return pick ? { uci: pick.uci, source: "club-engine" } : { uci: best.moves[0], source: "club-engine" };
  }

  const a = await engine.analyze(fen, { depth: 16 });
  return a.bestMove ? { uci: a.bestMove, source: "engine" } : null;
}
