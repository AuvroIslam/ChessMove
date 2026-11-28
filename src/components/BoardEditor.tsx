// Board editor: place pieces to build any position.
//
// It is split into pieces so a page can put them into the Workspace slots:
//   const ed = useBoardEditor(fen);
//   <Workspace board={<EditorBoard ed={ed}/>} controls={<EditorPalette ed={ed}/>} panel={... <EditorOptions ed={ed}/> ...}/>
// ed.result holds the finished FEN (or an error explaining what is wrong).
//
// checkFen() runs the same legality checks on a typed / pasted FEN.
import "../styles/pages/practice.css";
import { useMemo, useState } from "react";
import { Chessboard, defaultPieces, type PositionDataType } from "react-chessboard";
import { Chess, validateFen } from "chess.js";
import { START_FEN } from "../lib/chessUtils";
import { Icon } from "./Icon";

type Tool = string; // "wK", "bP", ... or "erase"
type Castle = Record<"K" | "Q" | "k" | "q", boolean>;

const PIECES = ["K", "Q", "R", "B", "N", "P"];
const PIECE_WORD: Record<string, string> = { K: "king", Q: "queen", R: "rook", B: "bishop", N: "knight", P: "pawn" };
const FILES = "abcdefgh";
const PLACEMENT_RE = /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}$/;

export function placementFromFen(fen: string): PositionDataType {
  const pos: PositionDataType = {};
  fen
    .split(" ")[0]
    .split("/")
    .forEach((row, r) => {
      let f = 0;
      for (const ch of row) {
        if (/\d/.test(ch)) f += Number(ch);
        else {
          const color = ch === ch.toUpperCase() ? "w" : "b";
          if (f < 8) pos[`${FILES[f]}${8 - r}`] = { pieceType: color + ch.toUpperCase() };
          f++;
        }
      }
    });
  return pos;
}

function placementToFen(pos: PositionDataType): string {
  const rows: string[] = [];
  for (let rank = 8; rank >= 1; rank--) {
    let row = "";
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const p = pos[`${FILES[f]}${rank}`];
      if (!p) {
        empty++;
        continue;
      }
      if (empty) row += empty;
      empty = 0;
      const t = p.pieceType[1];
      row += p.pieceType[0] === "w" ? t : t.toLowerCase();
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return rows.join("/");
}

/** Castling rights written in a FEN ("-" or missing = none). */
export function castleFromFen(fen: string): Castle {
  const r = fen.trim().split(/\s+/)[2] ?? "-";
  return { K: r.includes("K"), Q: r.includes("Q"), k: r.includes("k"), q: r.includes("q") };
}

export interface EditorResult {
  fen: string | null;
  error: string | null;
}

/**
 * Builds a full FEN from the editor state and checks it is a legal, playable position.
 * A position that is already over comes back with both `fen` and `error` set.
 */
export function buildFen(pos: PositionDataType, turn: "w" | "b", castle: Castle, extra: { ep?: string; halfmove?: number; fullmove?: number } = {}): EditorResult {
  const has = (sq: string, piece: string) => pos[sq]?.pieceType === piece;
  let rights = "";
  if (castle.K && has("e1", "wK") && has("h1", "wR")) rights += "K";
  if (castle.Q && has("e1", "wK") && has("a1", "wR")) rights += "Q";
  if (castle.k && has("e8", "bK") && has("h8", "bR")) rights += "k";
  if (castle.q && has("e8", "bK") && has("a8", "bR")) rights += "q";
  const fullmove = extra.fullmove && extra.fullmove > 0 ? Math.floor(extra.fullmove) : 1;
  const halfmove = extra.halfmove && extra.halfmove > 0 ? Math.floor(extra.halfmove) : 0;
  const fen = `${placementToFen(pos)} ${turn} ${rights || "-"} ${extra.ep || "-"} ${halfmove} ${fullmove}`;

  const kings = Object.entries(pos).filter(([, p]) => p.pieceType[1] === "K");
  const wk = kings.filter(([, p]) => p.pieceType === "wK");
  const bk = kings.filter(([, p]) => p.pieceType === "bK");
  if (wk.length !== 1 || bk.length !== 1) return { fen: null, error: "Each side needs exactly one king." };
  if (Object.entries(pos).some(([sq, p]) => p.pieceType[1] === "P" && (sq[1] === "1" || sq[1] === "8"))) {
    return { fen: null, error: "Pawns can't stand on the first or last rank." };
  }
  const [ws, bs] = [wk[0][0], bk[0][0]];
  if (Math.max(Math.abs(ws.charCodeAt(0) - bs.charCodeAt(0)), Math.abs(Number(ws[1]) - Number(bs[1]))) <= 1) {
    return { fen: null, error: "The kings can't stand next to each other." };
  }
  const v = validateFen(fen);
  if (!v.ok) return { fen: null, error: v.error ?? "That position isn't valid." };
  try {
    // The side NOT to move must not be in check (otherwise it could capture the king).
    const parts = fen.split(" ");
    parts[1] = turn === "w" ? "b" : "w";
    parts[3] = "-";
    if (new Chess(parts.join(" ")).inCheck()) {
      return { fen: null, error: `${turn === "w" ? "Black" : "White"} is in check, so it can't be ${turn === "w" ? "White" : "Black"}'s turn. Change who moves next.` };
    }
    const g = new Chess(fen);
    if (g.isGameOver()) return { fen, error: g.isCheckmate() ? "This position is already checkmate." : "This position is already a draw (stalemate or not enough material)." };
  } catch (e) {
    return { fen: null, error: (e as Error).message };
  }
  return { fen, error: null };
}

/** True when the text starts with a FEN piece placement ("rnbqkbnr/pppppppp/..."). */
export function looksLikeFen(text: string): boolean {
  return /^[pnbrqkPNBRQK1-8]+(\/[pnbrqkPNBRQK1-8]+){7}(\s|$)/.test(text.trim());
}

/**
 * Checks a typed or pasted FEN with the same rules as the editor.
 * Short FENs are accepted: "placement", "placement side", or missing castling / counters.
 */
export function checkFen(text: string): EditorResult {
  const f = text.trim().split(/\s+/);
  const [placement, side = "w", castling = "-", ep = "-", half = "0", full = "1"] = f;
  if (!placement || !PLACEMENT_RE.test(placement)) return { fen: null, error: "That doesn't look like a FEN (the piece part needs 8 rows separated by /)." };
  if (side !== "w" && side !== "b") return { fen: null, error: `The side to move must be "w" or "b", not "${side}".` };
  const padded = `${placement} ${side} ${castling} ${ep} ${half} ${full}`;
  const v = validateFen(padded);
  if (!v.ok) return { fen: null, error: `That FEN isn't valid (${v.error ?? "unknown problem"}). Check that you copied all of it.` };
  return buildFen(placementFromFen(padded), side, castleFromFen(padded), { ep, halfmove: Number(half), fullmove: Number(full) });
}

// ---------------------------------------------------------------------------
// Editor state + UI pieces
// ---------------------------------------------------------------------------

export function useBoardEditor(initialFen = START_FEN) {
  const [pos, setPos] = useState<PositionDataType>(() => placementFromFen(initialFen));
  const [turn, setTurn] = useState<"w" | "b">(() => (initialFen.split(" ")[1] === "b" ? "b" : "w"));
  const [castle, setCastle] = useState<Castle>(() => castleFromFen(initialFen));
  const [tool, setTool] = useState<Tool>("wP");
  const [orientation, setOrientation] = useState<"white" | "black">(() => (initialFen.split(" ")[1] === "b" ? "black" : "white"));
  const [fullmove, setFullmove] = useState(() => Number(initialFen.split(" ")[5]) || 1);
  const result = useMemo(() => buildFen(pos, turn, castle, { fullmove }), [pos, turn, castle, fullmove]);

  /** Start editing from another position (keeps its side to move, castling rights and move number). */
  function loadFen(fen: string) {
    const black = fen.split(" ")[1] === "b";
    setPos(placementFromFen(fen));
    setTurn(black ? "b" : "w");
    setCastle(castleFromFen(fen));
    setFullmove(Number(fen.split(" ")[5]) || 1);
    setOrientation(black ? "black" : "white");
  }

  function place(square: string) {
    setPos((p) => {
      const next = { ...p };
      if (tool === "erase" || next[square]?.pieceType === tool) delete next[square];
      else {
        // only one king per colour: placing a king moves it
        if (tool[1] === "K") for (const [sq, v] of Object.entries(next)) if (v.pieceType === tool) delete next[sq];
        next[square] = { pieceType: tool };
      }
      return next;
    });
  }

  return {
    pos,
    setPos,
    turn,
    setTurn,
    castle,
    setCastle,
    tool,
    setTool,
    orientation,
    flip: () => setOrientation((o) => (o === "white" ? "black" : "white")),
    place,
    loadFen,
    result,
    startPosition: () => {
      setPos(placementFromFen(START_FEN));
      setTurn("w");
      setCastle({ K: true, Q: true, k: true, q: true });
      setFullmove(1);
    },
    clear: () => setPos({ e1: { pieceType: "wK" }, e8: { pieceType: "bK" } }),
  };
}

export type BoardEditorState = ReturnType<typeof useBoardEditor>;

/** The editable board — same size as the normal board. */
export function EditorBoard({ ed }: { ed: BoardEditorState }) {
  return (
    <div className="board-wrap">
      <Chessboard
        options={{
          id: "editor",
          position: ed.pos,
          boardOrientation: ed.orientation,
          lightSquareStyle: { backgroundColor: "#ebecd0" },
          darkSquareStyle: { backgroundColor: "#739552" },
          boardStyle: { borderRadius: 6, boxShadow: "0 0 0 1px #403d38", overflow: "hidden" },
          allowDragging: true,
          allowDragOffBoard: true,
          showAnimations: false,
          allowDrawingArrows: false,
          onSquareClick: ({ square }) => ed.place(square),
          onPieceDrop: ({ piece, sourceSquare, targetSquare }) => {
            ed.setPos((p) => {
              const next = { ...p };
              delete next[sourceSquare];
              if (targetSquare) next[targetSquare] = { pieceType: piece.pieceType };
              return next;
            });
            return true;
          },
        }}
      />
    </div>
  );
}

/**
 * Piece buttons (and an eraser).
 * variant "row": one row, sized to the board — for the controls row under the board (desktop).
 * variant "grid": two rows of big buttons — for the top of the side panel on phones.
 */
export function EditorPalette({ ed, variant = "row", className }: { ed: BoardEditorState; variant?: "row" | "grid"; className?: string }) {
  return (
    <div className={`fp-palette fp-pal-${variant} ${className ?? ""}`} role="toolbar" aria-label="Pieces">
      {(["w", "b"] as const).flatMap((c) =>
        PIECES.map((t) => {
          const id = c + t;
          const Svg = defaultPieces[id];
          const label = `Place ${c === "w" ? "white" : "black"} ${PIECE_WORD[t]}`;
          return (
            <button key={id} className={`fp-piece-btn ${c} ${ed.tool === id ? "active" : ""}`} onClick={() => ed.setTool(id)} title={label} aria-label={label} aria-pressed={ed.tool === id}>
              <Svg />
            </button>
          );
        }),
      )}
      <button className={`fp-piece-btn erase ${ed.tool === "erase" ? "active" : ""}`} onClick={() => ed.setTool("erase")} title="Remove pieces" aria-label="Remove pieces" aria-pressed={ed.tool === "erase"}>
        <Icon name="eraser" size={20} />
      </button>
    </div>
  );
}

/** Side to move, castling and quick presets — goes in the side panel. */
export function EditorOptions({ ed }: { ed: BoardEditorState }) {
  return (
    <div className="fp-editor-options">
      <p className="small muted">Pick a piece, then tap squares to place it (tap again to remove). Drag pieces to move them, or off the board to delete.</p>
      <div className="fp-field">
        <span className="fp-label">Who moves next?</span>
        <div className="segmented">
          <button className={ed.turn === "w" ? "active" : ""} onClick={() => ed.setTurn("w")}>
            White
          </button>
          <button className={ed.turn === "b" ? "active" : ""} onClick={() => ed.setTurn("b")}>
            Black
          </button>
        </div>
      </div>
      <div className="fp-field">
        <span className="fp-label">Castling still allowed</span>
        <div className="fp-castle">
          {(["K", "Q", "k", "q"] as const).map((k) => (
            <label key={k} className="toggle small">
              <input type="checkbox" checked={ed.castle[k]} onChange={(e) => ed.setCastle((c) => ({ ...c, [k]: e.target.checked }))} />
              {k === "K" ? "White short" : k === "Q" ? "White long" : k === "k" ? "Black short" : "Black long"}
            </label>
          ))}
        </div>
      </div>
      <div className="row wrap">
        <button className="btn small" onClick={ed.startPosition}>
          <Icon name="restart" size={16} /> Start position
        </button>
        <button className="btn small" onClick={ed.clear}>
          <Icon name="trash" size={16} /> Clear board
        </button>
        <button className="btn small ghost icon-only" onClick={ed.flip} title="Flip board" aria-label="Flip board">
          <Icon name="flip" size={16} />
        </button>
      </div>
    </div>
  );
}

/** All-in-one editor (board, palette, options and a "Use this position" button) for simple layouts. */
export function BoardEditor({ initialFen = START_FEN, onUse }: { initialFen?: string; onUse: (fen: string) => void }) {
  const ed = useBoardEditor(initialFen);
  return (
    <div className="fp-editor-stack">
      <EditorBoard ed={ed} />
      <EditorPalette ed={ed} />
      <EditorOptions ed={ed} />
      {ed.result.error && <div className="note bad small">{ed.result.error}</div>}
      <button className="btn primary" disabled={!ed.result.fen || Boolean(ed.result.error)} onClick={() => ed.result.fen && onUse(ed.result.fen)}>
        <Icon name="check" /> Use this position
      </button>
    </div>
  );
}
