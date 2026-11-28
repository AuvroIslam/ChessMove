import { Chess, type Move, type Square } from "chess.js";
import type { Score } from "./engine";
import type { IconName } from "../components/Icon";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Position identity ignoring move counters — used for book lookups. */
export function fenKey(fen: string): string {
  return fen.split(" ").slice(0, 4).join(" ");
}

/** Win probability (0–100) for White, using Lichess's published curve. */
export function winPercent(score: Score): number {
  if (score.type === "mate") return score.value > 0 ? 100 : 0;
  const cp = Math.max(-1500, Math.min(1500, score.value));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/** A comparable number of centipawns (mates become huge). */
export function scoreToCp(score: Score): number {
  if (score.type === "cp") return score.value;
  const sign = score.value > 0 ? 1 : -1;
  return sign * (100000 - Math.abs(score.value) * 100);
}

export function formatScore(score: Score | null | undefined): string {
  if (!score) return "…";
  if (score.type === "mate") {
    if (Math.abs(score.value) < 1) return score.value > 0 ? "1-0" : "0-1";
    return `${score.value > 0 ? "" : "-"}M${Math.abs(score.value)}`;
  }
  const v = score.value / 100;
  return `${v > 0 ? "+" : ""}${v.toFixed(2)}`;
}

/** Human description of an evaluation. */
export function describeScore(score: Score): string {
  if (score.type === "mate") {
    if (Math.abs(score.value) < 1) return score.value > 0 ? "White has delivered checkmate" : "Black has delivered checkmate";
    return `${score.value > 0 ? "White" : "Black"} has a forced mate in ${Math.abs(score.value)}`;
  }
  const v = score.value / 100;
  const side = v > 0 ? "White" : "Black";
  const a = Math.abs(v);
  if (a < 0.3) return "The position is equal";
  if (a < 0.8) return `${side} is slightly better`;
  if (a < 1.8) return `${side} is clearly better`;
  if (a < 4) return `${side} is winning`;
  return `${side} is completely winning`;
}

export function uciToMove(uci: string): { from: Square; to: Square; promotion?: string } {
  return {
    from: uci.slice(0, 2) as Square,
    to: uci.slice(2, 4) as Square,
    promotion: uci.length > 4 ? uci[4] : undefined,
  };
}

export function moveToUci(m: Pick<Move, "from" | "to" | "promotion">): string {
  return `${m.from}${m.to}${m.promotion ?? ""}`;
}

/** Convert a UCI line to SAN moves (stops at the first illegal move). */
export function uciLineToSan(fen: string, uciMoves: string[], max = 99): string[] {
  const game = new Chess(fen);
  const out: string[] = [];
  for (const u of uciMoves.slice(0, max)) {
    try {
      out.push(game.move(uciToMove(u)).san);
    } catch {
      break;
    }
  }
  return out;
}

/** "12. Nf3 Nc6 13. Bb5" style text for SAN moves starting at the given FEN. */
export function formatLine(fen: string, sans: string[]): string {
  const parts = fen.split(" ");
  let moveNo = Number(parts[5] ?? 1);
  let white = parts[1] === "w";
  const out: string[] = [];
  sans.forEach((san, i) => {
    if (white) out.push(`${moveNo}. ${san}`);
    else out.push(i === 0 ? `${moveNo}... ${san}` : san);
    if (!white) moveNo++;
    white = !white;
  });
  return out.join(" ");
}

export function sanToUci(fen: string, san: string): string | null {
  try {
    const m = new Chess(fen).move(san);
    return moveToUci(m);
  } catch {
    return null;
  }
}

export function applyUci(fen: string, uci: string): { fen: string; san: string } | null {
  try {
    const g = new Chess(fen);
    const m = g.move(uciToMove(uci));
    return { fen: g.fen(), san: m.san };
  } catch {
    return null;
  }
}

/** Text diagram of the board for the AI coach (White at the bottom). */
export function boardAscii(fen: string): string {
  return new Chess(fen).ascii();
}

const SAN_RE = /\b(O-O(?:-O)?|[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|[a-h]x[a-h][1-8](?:=?[QRBN])?|[a-h][1-8](?:=?[QRBN])?)[+#]?/g;

/** Find moves written in a message (e.g. "what if Nf6?") that are legal in this position. */
export function findLegalSanMentions(text: string, fen: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(SAN_RE)) {
    let token = m[1];
    if (/^[a-h][1-8][QRBN]$/.test(token)) token = token.slice(0, 2) + "=" + token[2];
    try {
      const mv = new Chess(fen).move(token);
      found.add(mv.san);
    } catch {
      /* not legal here */
    }
  }
  return [...found].slice(0, 4);
}

// ---------------------------------------------------------------------------
// Move classification (game review)
// ---------------------------------------------------------------------------

export type MoveClass = "best" | "excellent" | "good" | "book" | "inaccuracy" | "mistake" | "blunder";

export const CLASS_META: Record<MoveClass, { label: string; color: string; symbol: string; icon?: IconName }> = {
  book: { label: "Book", color: "#a88865", symbol: "B", icon: "openings" },
  best: { label: "Best", color: "#81b64c", symbol: "*", icon: "star" },
  excellent: { label: "Excellent", color: "#96bc4b", symbol: "!" },
  good: { label: "Good", color: "#95b776", symbol: "+", icon: "check" },
  inaccuracy: { label: "Inaccuracy", color: "#f7c631", symbol: "?!" },
  mistake: { label: "Mistake", color: "#ffa459", symbol: "?" },
  blunder: { label: "Blunder", color: "#fa412d", symbol: "??" },
};

/** Win-chance lost by the mover, 0..100. */
export function winLoss(before: Score, after: Score, mover: "w" | "b"): number {
  const b = winPercent(before);
  const a = winPercent(after);
  return Math.max(0, mover === "w" ? b - a : a - b);
}

export function classify(loss: number, playedBest: boolean): MoveClass {
  if (playedBest || loss < 1) return "best";
  if (loss < 3) return "excellent";
  if (loss < 6) return "good";
  if (loss < 12) return "inaccuracy";
  if (loss < 22) return "mistake";
  return "blunder";
}

/** Per-move accuracy from win% lost (Lichess formula), 0..100. */
export function moveAccuracy(loss: number): number {
  return Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
}

/** Which piece names to use in prose. */
export const PIECE_NAME: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
