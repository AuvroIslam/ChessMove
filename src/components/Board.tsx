import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Chessboard, type Arrow } from "react-chessboard";
import { Chess, type Square } from "chess.js";
import { usePreviewBoard } from "../lib/linePreview";
import { ARROW_START, useTapArrows } from "../lib/arrowMode";
import { ANIMATION_MS, boardColors, useSettings } from "../lib/settings";

export type Movable = "white" | "black" | "both" | "none";

export interface BoardProps {
  fen: string;
  orientation?: "white" | "black";
  /** Return true if the move was accepted. */
  onMove?: (from: Square, to: Square, promotion?: string) => boolean;
  movable?: Movable;
  arrows?: Arrow[];
  highlights?: Record<string, CSSProperties>;
  lastMove?: [string, string] | null;
  id?: string;
}

// the square colours come from /settings (green by default)
const LAST_MOVE = "rgba(255, 255, 51, 0.45)";
const SELECTED = "rgba(255, 255, 51, 0.6)";

export const ARROW = {
  best: "rgba(150, 190, 70, 0.85)",
  idea: "rgba(255, 170, 0, 0.85)",
  threat: "rgba(230, 70, 60, 0.85)",
  info: "rgba(241, 239, 232, 0.75)", // neutral: the coach's line preview only
};

export function Board(props: BoardProps) {
  // While a line preview is open (e.g. "show this line" from the coach) the board shows the
  // preview position instead of the game, locked, with the next move as an arrow.
  const preview = usePreviewBoard();
  const { orientation = "white", id = "board" } = props;
  const settings = useSettings();
  const { light: LIGHT, dark: DARK } = boardColors(settings);
  const fen = preview ? preview.fen : props.fen;
  const onMove = preview ? undefined : props.onMove;
  const movable: Movable = preview ? "none" : (props.movable ?? "none");
  const highlights = preview ? undefined : props.highlights;
  const lastMove = preview ? preview.lastMove : props.lastMove;
  const arrows: Arrow[] = preview
    ? preview.nextMove
      ? [{ startSquare: preview.nextMove[0], endSquare: preview.nextMove[1], color: ARROW.info }]
      : []
    : (props.arrows ?? []);
  // phones: arrows drawn by tapping two squares while arrow mode is on (see lib/arrowMode)
  const tapArrows = useTapArrows(fen, !preview);
  const allArrows = tapArrows.drawn.length ? [...arrows, ...tapArrows.drawn] : arrows;
  const [selected, setSelected] = useState<Square | null>(null);
  const game = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return null;
    }
  }, [fen]);

  useEffect(() => setSelected(null), [fen, tapArrows.active]);

  const turnColor = game?.turn() === "w" ? "white" : "black";
  const canMoveColor = (c: "white" | "black") => movable === "both" || movable === c;
  const canMoveNow = Boolean(game && onMove && canMoveColor(turnColor) && !game.isGameOver());

  const targets = useMemo(() => {
    if (!game || !selected) return [];
    return game.moves({ square: selected, verbose: true });
  }, [game, selected]);

  function tryMove(from: Square, to: Square): boolean {
    if (!game || !onMove) return false;
    const piece = game.get(from);
    const isPromotion = piece?.type === "p" && (to[1] === "8" || to[1] === "1");
    const legal = game.moves({ square: from, verbose: true }).some((m) => m.to === to);
    if (!legal) return false;
    return onMove(from, to, isPromotion ? "q" : undefined);
  }

  const squareStyles = useMemo(() => {
    const s: Record<string, CSSProperties> = {};
    if (lastMove && settings.lastMove) {
      s[lastMove[0]] = { background: LAST_MOVE };
      s[lastMove[1]] = { background: LAST_MOVE };
    }
    if (game?.inCheck()) {
      const kingSq = game
        .board()
        .flat()
        .find((p) => p && p.type === "k" && p.color === game.turn())?.square;
      if (kingSq) s[kingSq] = { background: "radial-gradient(circle, rgba(255,0,0,0.85) 0%, rgba(231,0,0,0.5) 40%, rgba(169,0,0,0) 75%)" };
    }
    if (selected) s[selected] = { ...s[selected], background: SELECTED };
    for (const m of settings.moveDots ? targets : []) {
      const capture = Boolean(game?.get(m.to));
      s[m.to] = {
        ...s[m.to],
        backgroundImage: capture
          ? "radial-gradient(circle, transparent 58%, rgba(0,0,0,0.18) 60%)"
          : "radial-gradient(circle, rgba(0,0,0,0.18) 22%, transparent 24%)",
        cursor: "pointer",
      };
    }
    if (highlights) for (const [k, v] of Object.entries(highlights)) s[k] = { ...s[k], ...v };
    if (tapArrows.start) s[tapArrows.start] = { ...s[tapArrows.start], ...ARROW_START };
    // React warns when `background` and `backgroundImage` meet on one square (a highlight under a
    // move dot), so split the shorthand into a colour and an image layer.
    for (const [k, v] of Object.entries(s)) {
      if (typeof v.background !== "string") continue;
      const { background, ...rest } = v;
      const isImage = /gradient\(|url\(/.test(background);
      s[k] = isImage
        ? { ...rest, backgroundImage: rest.backgroundImage ? `${rest.backgroundImage}, ${background}` : background }
        : { ...rest, backgroundColor: background };
    }
    return s;
  }, [lastMove, game, selected, targets, highlights, tapArrows.start, settings.lastMove, settings.moveDots]);

  return (
    <div className="board-wrap">
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          lightSquareStyle: { backgroundColor: LIGHT },
          darkSquareStyle: { backgroundColor: DARK },
          lightSquareNotationStyle: { color: DARK, fontWeight: 700 },
          darkSquareNotationStyle: { color: LIGHT, fontWeight: 700 },
          boardStyle: { borderRadius: 6, boxShadow: "0 8px 30px rgba(0,0,0,0.45)", overflow: "hidden" },
          squareStyles,
          arrows: allArrows,
          animationDurationInMs: ANIMATION_MS[settings.animation],
          showAnimations: settings.animation !== "off",
          showNotation: settings.coordinates,
          allowDrawingArrows: true,
          allowDragging: canMoveNow && !tapArrows.active,
          canDragPiece: ({ piece }) => canMoveNow && !tapArrows.active && piece.pieceType[0] === (turnColor === "white" ? "w" : "b"),
          onPieceDrop: ({ sourceSquare, targetSquare }) => {
            setSelected(null);
            if (!targetSquare || !canMoveNow) return false;
            return tryMove(sourceSquare as Square, targetSquare as Square);
          },
          onSquareClick: ({ square }) => {
            if (tapArrows.active) return tapArrows.tap(square);
            if (!game || !canMoveNow) return;
            const sq = square as Square;
            if (selected && targets.some((m) => m.to === sq)) {
              tryMove(selected, sq);
              setSelected(null);
              return;
            }
            const p = game.get(sq);
            if (p && p.color === game.turn()) setSelected(sq === selected ? null : sq);
            else setSelected(null);
          },
        }}
      />
    </div>
  );
}
