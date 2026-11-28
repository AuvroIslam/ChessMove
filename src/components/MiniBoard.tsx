import { useId } from "react";
import { Chessboard } from "react-chessboard";

/** Small, non-interactive board for thumbnails and previews (same colours as the main board). */
export function MiniBoard({ fen, orientation = "white", size, className }: { fen: string; orientation?: "white" | "black"; size?: number | string; className?: string }) {
  // react-chessboard uses the id inside CSS selectors, so keep it to [a-z0-9-]
  const id = `mini-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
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
          lightSquareStyle: { backgroundColor: "#ebecd0" },
          darkSquareStyle: { backgroundColor: "#739552" },
          // the 1px frame is drawn by .thumb-board (so tiles can recolour it on hover)
          boardStyle: { borderRadius: 4, overflow: "hidden" },
        }}
      />
    </div>
  );
}
