import { useId } from "react";
import { Chessboard } from "react-chessboard";
import { ARROW_START, useTapArrows } from "../lib/arrowMode";
import { BOARD_THEMES, useSettings } from "../lib/settings";

/** Small, non-interactive board for thumbnails and previews (same colours as the main board).
 *  `drawable`: the player can tap arrows on it while arrow mode is on (the "which is better" boards).
 *  `art`: a decorative board (ArtBoard) that keeps the brand green whatever the player picked. */
export function MiniBoard({
  fen,
  orientation = "white",
  size,
  className,
  drawable = false,
  art = false,
}: {
  fen: string;
  orientation?: "white" | "black";
  size?: number | string;
  className?: string;
  drawable?: boolean;
  art?: boolean;
}) {
  const settings = useSettings();
  const colors = BOARD_THEMES[art ? "green" : settings.board];
  // react-chessboard uses the id inside CSS selectors, so keep it to [a-z0-9-]
  const id = `mini-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const tap = useTapArrows(fen, drawable);
  return (
    <div className={`thumb-board ${className ?? ""}`} style={size ? { width: size, height: size } : undefined}>
      <Chessboard
        options={{
          id,
          position: fen,
          boardOrientation: orientation,
          allowDragging: false,
          showNotation: false,
          showAnimations: false,
          allowDrawingArrows: false,
          arrows: tap.drawn,
          squareStyles: tap.start ? { [tap.start]: ARROW_START } : {},
          onSquareClick: tap.active ? ({ square }) => tap.tap(square) : undefined,
          lightSquareStyle: { backgroundColor: colors.light },
          darkSquareStyle: { backgroundColor: colors.dark },
          // the 1px frame is drawn by .thumb-board (so tiles can recolour it on hover)
          boardStyle: { borderRadius: 4, overflow: "hidden" },
        }}
      />
    </div>
  );
}
