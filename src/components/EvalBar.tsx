import type { Score } from "../lib/engine";
import { formatScore, winPercent } from "../lib/chessUtils";

export function EvalBar({ score, orientation = "white" }: { score: Score | null | undefined; orientation?: "white" | "black" }) {
  const white = score ? winPercent(score) : 50;
  const whiteAhead = white >= 50;
  // one decimal, like chess.com: "0.3", "-1.2", "M3" (two decimals do not fit the bar)
  const label = score && score.type === "cp" ? Math.abs(score.value / 100).toFixed(1) : formatScore(score).replace(/^[+-]/, "");
  return (
    <div className={`eval-bar ${orientation === "black" ? "flipped" : ""}`} title="Evaluation (White's point of view)">
      <div className="eval-white" style={{ height: `${white}%` }} />
      <span className={`eval-label ${whiteAhead ? "bottom" : "top"}`}>{score ? label : ""}</span>
    </div>
  );
}
