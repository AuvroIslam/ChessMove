// Human-readable positional breakdown. Stockfish tells us *how much* better a side is;
// this module explains *why* in the categories club players learn to look at.
import { Chess, type Color, type PieceSymbol, type Square } from "chess.js";
import type { IconName } from "../components/Icon";

export type Side = "white" | "black" | "equal";

export interface Factor {
  key: "material" | "king" | "activity" | "pawns" | "center";
  label: string;
  icon: IconName;
  white: number;
  black: number;
  /** Who is better in this category. */
  edge: Side;
  notes: string[];
}

export interface PositionReport {
  factors: Factor[];
  phase: "opening" | "middlegame" | "endgame";
  highlights: string[];
}

const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const FILES = "abcdefgh";
const NAME: Record<PieceSymbol, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const sideName = (c: Color) => (c === "w" ? "White" : "Black");

type Cell = { type: PieceSymbol; color: Color; square: Square } | null;

function sq(file: number, rank: number): Square {
  return `${FILES[file]}${rank + 1}` as Square;
}

function mobility(fen: string, color: Color): number {
  const parts = fen.split(" ");
  parts[1] = color;
  parts[3] = "-";
  try {
    return new Chess(parts.join(" ")).moves().length;
  } catch {
    return 0;
  }
}

function edgeOf(white: number, black: number, threshold: number): Side {
  if (white - black > threshold) return "white";
  if (black - white > threshold) return "black";
  return "equal";
}

export function analyzePosition(fen: string): PositionReport {
  const game = new Chess(fen);
  const board = game.board(); // board[0] is rank 8
  const pieces: NonNullable<Cell>[] = [];
  const at = (file: number, rank: number): Cell =>
    file < 0 || file > 7 || rank < 0 || rank > 7 ? null : board[7 - rank][file];
  for (const row of board) for (const c of row) if (c) pieces.push(c);

  const count = (color: Color, type: PieceSymbol) => pieces.filter((p) => p.color === color && p.type === type).length;
  const nonPawnMaterial = pieces.filter((p) => p.type !== "p" && p.type !== "k").reduce((s, p) => s + VALUE[p.type], 0);
  const fullmove = Number(fen.split(" ")[5] ?? 1);
  const phase: PositionReport["phase"] = nonPawnMaterial <= 26 ? "endgame" : fullmove <= 12 ? "opening" : "middlegame";
  const queensOn = count("w", "q") + count("b", "q") > 0;

  // ---------------- Material ----------------
  const mat = { w: 0, b: 0 };
  for (const p of pieces) mat[p.color] += VALUE[p.type];
  const materialNotes: string[] = [];
  const diff = mat.w - mat.b;
  if (diff !== 0) materialNotes.push(`${sideName(diff > 0 ? "w" : "b")} is up ${Math.abs(diff)} point${Math.abs(diff) === 1 ? "" : "s"} of material.`);
  else materialNotes.push("Material is level.");
  for (const c of ["w", "b"] as Color[]) {
    if (count(c, "b") >= 2 && count(c === "w" ? "b" : "w", "b") < 2) materialNotes.push(`${sideName(c)} has the bishop pair, which is strong in open positions.`);
  }
  const bishopPair = (c: Color) => (count(c, "b") >= 2 ? 0.5 : 0);
  const material: Factor = {
    key: "material",
    label: "Material",
    icon: "scale",
    white: mat.w + bishopPair("w"),
    black: mat.b + bishopPair("b"),
    edge: edgeOf(mat.w + bishopPair("w"), mat.b + bishopPair("b"), 0.4),
    notes: materialNotes,
  };

  // ---------------- King safety ----------------
  const kingScore = { w: 10, b: 10 };
  const kingNotes: string[] = [];
  for (const c of ["w", "b"] as Color[]) {
    const king = pieces.find((p) => p.color === c && p.type === "k");
    if (!king) continue;
    const enemy: Color = c === "w" ? "b" : "w";
    const kf = FILES.indexOf(king.square[0]);
    const kr = Number(king.square[1]) - 1;
    const dir = c === "w" ? 1 : -1;
    if (phase !== "endgame") {
      let missing = 0;
      for (let f = kf - 1; f <= kf + 1; f++) {
        if (f < 0 || f > 7) continue;
        const p1 = at(f, kr + dir);
        const p2 = at(f, kr + 2 * dir);
        const shield = (p: Cell) => p && p.type === "p" && p.color === c;
        if (!shield(p1) && !shield(p2)) missing++;
      }
      if (missing >= 2) {
        kingScore[c] -= missing * 1.2;
        kingNotes.push(`${sideName(c)}'s king has a weak pawn shield (${missing} file${missing > 1 ? "s" : ""} open in front of it).`);
      }
      const homeRank = c === "w" ? 0 : 7;
      if (queensOn && (kf === 3 || kf === 4) && kr === homeRank && fullmove > 8) {
        kingScore[c] -= 2;
        kingNotes.push(`${sideName(c)}'s king is still in the center. Castling would make it safer.`);
      } else if (queensOn && (kf === 3 || kf === 4) && kr !== homeRank) {
        kingScore[c] -= 3;
        kingNotes.push(`${sideName(c)}'s king has been dragged into the open.`);
      }
      // open files next to the king with enemy heavy pieces around
      for (let f = kf - 1; f <= kf + 1; f++) {
        if (f < 0 || f > 7) continue;
        let ownPawn = false;
        for (let r = 0; r < 8; r++) {
          const p = at(f, r);
          if (p && p.type === "p" && p.color === c) ownPawn = true;
        }
        if (!ownPawn && pieces.some((p) => p.color === enemy && (p.type === "r" || p.type === "q"))) {
          kingScore[c] -= 1;
        }
      }
    }
    // Attackers on the squares around the king
    let pressure = 0;
    for (let df = -1; df <= 1; df++) {
      for (let dr = -1; dr <= 1; dr++) {
        const f = kf + df;
        const r = kr + dr;
        if (f < 0 || f > 7 || r < 0 || r > 7) continue;
        pressure += game.attackers(sq(f, r), enemy).length;
      }
    }
    if (pressure >= 4 && phase !== "endgame") {
      kingScore[c] -= Math.min(4, pressure * 0.5);
      kingNotes.push(`${sideName(enemy)}'s pieces are swarming around ${sideName(c)}'s king (${pressure} attacks near it).`);
    }
    if (game.inCheck() && game.turn() === c) kingNotes.push(`${sideName(c)} is in check.`);
    if (phase === "endgame") {
      const centrality = 3.5 - Math.max(Math.abs(kf - 3.5), Math.abs(kr - 3.5));
      kingScore[c] += centrality;
    }
  }
  if (phase === "endgame") kingNotes.push("In the endgame the king is a fighting piece, so an active, central king is a big plus.");
  if (!kingNotes.length) kingNotes.push("Both kings look reasonably safe.");
  const king: Factor = {
    key: "king",
    label: phase === "endgame" ? "King activity" : "King safety",
    icon: "crown",
    white: Math.max(0, kingScore.w),
    black: Math.max(0, kingScore.b),
    edge: edgeOf(kingScore.w, kingScore.b, 1.4),
    notes: kingNotes,
  };

  // ---------------- Piece activity ----------------
  const mob = { w: mobility(fen, "w"), b: mobility(fen, "b") };
  const activityNotes: string[] = [];
  const undeveloped = { w: 0, b: 0 };
  const starting: Record<Color, Square[]> = { w: ["b1", "g1", "c1", "f1"], b: ["b8", "g8", "c8", "f8"] };
  for (const c of ["w", "b"] as Color[]) {
    for (const s of starting[c]) {
      const p = game.get(s);
      if (p && p.color === c && (p.type === "n" || p.type === "b")) undeveloped[c]++;
    }
  }
  if (phase !== "endgame") {
    for (const c of ["w", "b"] as Color[]) {
      if (undeveloped[c] >= 2 && fullmove >= 8) activityNotes.push(`${sideName(c)} still has ${undeveloped[c]} minor pieces at home, so it's behind in development.`);
    }
  }
  // Rooks on open / semi-open files
  const rookFile = { w: 0, b: 0 };
  for (const p of pieces.filter((x) => x.type === "r")) {
    const f = FILES.indexOf(p.square[0]);
    let own = false;
    let opp = false;
    for (let r = 0; r < 8; r++) {
      const q = at(f, r);
      if (q && q.type === "p") q.color === p.color ? (own = true) : (opp = true);
    }
    if (!own && !opp) {
      rookFile[p.color] += 2;
      activityNotes.push(`${sideName(p.color)}'s rook on ${p.square} controls the open ${p.square[0]}-file.`);
    } else if (!own) rookFile[p.color] += 1;
  }
  // Knight outposts: rank 4–6 from own side, defended by a pawn, no enemy pawn can chase it
  const outposts = { w: 0, b: 0 };
  for (const p of pieces.filter((x) => x.type === "n")) {
    const f = FILES.indexOf(p.square[0]);
    const r = Number(p.square[1]) - 1;
    const rel = p.color === "w" ? r : 7 - r;
    if (rel < 3 || rel > 5) continue;
    const enemy: Color = p.color === "w" ? "b" : "w";
    const defendedByPawn = game.attackers(p.square, p.color).some((s) => game.get(s)?.type === "p");
    let chasable = false;
    for (const ff of [f - 1, f + 1]) {
      if (ff < 0 || ff > 7) continue;
      for (let rr = 0; rr < 8; rr++) {
        const q = at(ff, rr);
        if (q && q.type === "p" && q.color === enemy && (p.color === "w" ? rr > r : rr < r)) chasable = true;
      }
    }
    if (defendedByPawn && !chasable) {
      outposts[p.color] += 2;
      activityNotes.push(`${sideName(p.color)}'s knight on ${p.square} sits on a strong outpost where no pawn can kick it.`);
    }
  }
  const actW = mob.w / 3 + rookFile.w + outposts.w - undeveloped.w * (phase === "opening" || fullmove < 15 ? 1.5 : 0.5);
  const actB = mob.b / 3 + rookFile.b + outposts.b - undeveloped.b * (phase === "opening" || fullmove < 15 ? 1.5 : 0.5);
  if (Math.abs(mob.w - mob.b) >= 8) {
    const more = mob.w > mob.b ? "w" : "b";
    activityNotes.unshift(`${sideName(more)}'s pieces are more active (${Math.max(mob.w, mob.b)} vs ${Math.min(mob.w, mob.b)} possible moves).`);
  }
  if (!activityNotes.length) activityNotes.push(`Piece activity is similar (${mob.w} vs ${mob.b} possible moves).`);
  const activity: Factor = {
    key: "activity",
    label: "Piece activity",
    icon: "zap",
    white: Math.max(0, actW),
    black: Math.max(0, actB),
    edge: edgeOf(actW, actB, 2.5),
    notes: activityNotes,
  };

  // ---------------- Pawn structure ----------------
  const pawnScore = { w: 0, b: 0 };
  const pawnNotes: string[] = [];
  for (const c of ["w", "b"] as Color[]) {
    const enemy: Color = c === "w" ? "b" : "w";
    const filesWith: number[] = Array(8).fill(0);
    const pawns = pieces.filter((p) => p.color === c && p.type === "p");
    for (const p of pawns) filesWith[FILES.indexOf(p.square[0])]++;
    const doubled = filesWith.filter((n) => n > 1).length;
    let isolated = 0;
    const isolatedSquares: string[] = [];
    const passed: string[] = [];
    for (const p of pawns) {
      const f = FILES.indexOf(p.square[0]);
      const r = Number(p.square[1]) - 1;
      if ((f === 0 || !filesWith[f - 1]) && (f === 7 || !filesWith[f + 1])) {
        isolated++;
        isolatedSquares.push(p.square);
      }
      let blocked = false;
      for (let ff = f - 1; ff <= f + 1; ff++) {
        if (ff < 0 || ff > 7) continue;
        for (let rr = 0; rr < 8; rr++) {
          const q = at(ff, rr);
          if (q && q.type === "p" && q.color === enemy && (c === "w" ? rr > r : rr < r)) blocked = true;
        }
      }
      if (!blocked) {
        passed.push(p.square);
        const adv = c === "w" ? r : 7 - r;
        pawnScore[c] += 1 + adv * (phase === "endgame" ? 0.6 : 0.3);
      }
    }
    let islands = 0;
    for (let f = 0; f < 8; f++) if (filesWith[f] && (f === 0 || !filesWith[f - 1])) islands++;
    pawnScore[c] -= doubled * 0.6 + isolated * 0.7 + Math.max(0, islands - 2) * 0.4;
    if (passed.length) pawnNotes.push(`${sideName(c)} has a passed pawn on ${passed.join(", ")}. Passed pawns must be pushed!`);
    if (isolated) pawnNotes.push(`${sideName(c)} has an isolated pawn on ${isolatedSquares.join(", ")}. No other pawn can defend it.`);
    if (doubled) pawnNotes.push(`${sideName(c)} has doubled pawns on ${doubled} file${doubled > 1 ? "s" : ""}.`);
  }
  if (!pawnNotes.length) pawnNotes.push("Both pawn structures are healthy.");
  const pawns: Factor = {
    key: "pawns",
    label: "Pawn structure",
    icon: "pawn",
    white: 5 + pawnScore.w,
    black: 5 + pawnScore.b,
    edge: edgeOf(pawnScore.w, pawnScore.b, 0.9),
    notes: pawnNotes,
  };

  // ---------------- Center & space ----------------
  const center: Square[] = ["d4", "e4", "d5", "e5"];
  const ctl = { w: 0, b: 0 };
  for (const s of center) {
    ctl.w += game.attackers(s, "w").length;
    ctl.b += game.attackers(s, "b").length;
    const p = game.get(s);
    if (p) ctl[p.color] += p.type === "p" ? 2 : 1;
  }
  const space = { w: 0, b: 0 };
  for (const p of pieces.filter((x) => x.type === "p")) {
    const r = Number(p.square[1]);
    if (p.color === "w" && r >= 5) space.w++;
    if (p.color === "b" && r <= 4) space.b++;
  }
  const centerNotes: string[] = [];
  if (Math.abs(ctl.w - ctl.b) >= 3) centerNotes.push(`${sideName(ctl.w > ctl.b ? "w" : "b")} controls the center better (${Math.max(ctl.w, ctl.b)} vs ${Math.min(ctl.w, ctl.b)}).`);
  if (Math.abs(space.w - space.b) >= 2) centerNotes.push(`${sideName(space.w > space.b ? "w" : "b")} has more space thanks to advanced pawns.`);
  for (const s of center) {
    const p = game.get(s);
    if (p && p.type === "p") {
      // a pawn in the center that is attacked more than defended is a target
      const enemy: Color = p.color === "w" ? "b" : "w";
      if (game.attackers(s, enemy).length > game.attackers(s, p.color).length) {
        centerNotes.push(`The ${NAME[p.type]} on ${s} is under pressure.`);
      }
    }
  }
  if (!centerNotes.length) centerNotes.push("The fight for the center is balanced.");
  const centerFactor: Factor = {
    key: "center",
    label: "Center & space",
    icon: "target",
    white: ctl.w + space.w,
    black: ctl.b + space.b,
    edge: edgeOf(ctl.w + space.w, ctl.b + space.b, 2.5),
    notes: centerNotes,
  };

  const factors = [material, king, activity, pawns, centerFactor];
  const highlights = factors
    .filter((f) => f.edge !== "equal")
    .map((f) => `${f.label}: ${f.notes[0]}`)
    .slice(0, 4);
  if (!highlights.length) highlights.push("Neither side has a clear positional edge. The position is balanced.");

  return { factors, phase, highlights };
}

/** Compact text of the report for the AI coach. */
export function reportToText(r: PositionReport): string {
  return r.factors
    .map((f) => `- ${f.label}: ${f.edge === "equal" ? "equal" : `${f.edge} better`}. ${f.notes.join(" ")}`)
    .join("\n");
}
