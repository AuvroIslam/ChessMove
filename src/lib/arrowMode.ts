import { useEffect, useState, useSyncExternalStore, type CSSProperties } from "react";
import type { Arrow } from "react-chessboard";

/* Arrow mode for touch screens. A mouse draws arrows with a right-click drag; a finger can't, so
   phones get one on/off switch under the board. While it is on, a tap on one square and then on
   another draws an arrow (the same pair again removes it) instead of moving a piece. The switch is
   shared by every board on the site, and the arrows clear when the position changes. */

let on = false;
const subs = new Set<() => void>();
function subscribe(cb: () => void) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}
export function setArrowMode(v: boolean) {
  if (on === v) return;
  on = v;
  subs.forEach((cb) => cb());
}
export function useArrowMode(): [boolean, () => void] {
  const v = useSyncExternalStore(
    subscribe,
    () => on,
    () => false,
  );
  return [v, () => setArrowMode(!on)];
}

/** chess.com's orange: the colour people expect for their own arrows */
export const USER_ARROW = "rgba(255, 170, 0, 0.85)";
/** the first tapped square, waiting for the second */
export const ARROW_START: CSSProperties = { boxShadow: "inset 0 0 0 4px rgba(255, 170, 0, 0.95)" };

/** The arrows a player draws by tapping, for one board. `enabled: false` ignores arrow mode. */
export function useTapArrows(fen: string, enabled = true) {
  const [mode] = useArrowMode();
  const active = mode && enabled;
  const [start, setStart] = useState<string | null>(null);
  const [drawn, setDrawn] = useState<Arrow[]>([]);
  useEffect(() => {
    setStart(null);
    setDrawn([]);
  }, [fen]);
  useEffect(() => {
    if (!active) setStart(null);
  }, [active]);

  function tap(square: string) {
    if (!start) return setStart(square);
    if (start === square) return setStart(null);
    const from = start;
    setDrawn((d) => {
      const i = d.findIndex((a) => a.startSquare === from && a.endSquare === square);
      return i >= 0 ? d.filter((_, j) => j !== i) : [...d, { startSquare: from, endSquare: square, color: USER_ARROW }];
    });
    setStart(null);
  }
  return { active, start, drawn, tap };
}
