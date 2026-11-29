import "../styles/pages/runs.css";
import { useEffect, useState, type ReactNode } from "react";
import { MiniBoard } from "./MiniBoard";
import { Icon } from "./Icon";
import { TurnChip } from "./TurnChip";

export type PickSide = "left" | "right";

/** `picked` is the board the player chose, `answer` the better one. */
export interface PickVerdict {
  picked: PickSide;
  answer: PickSide;
}

/**
 * "Which position is better?": two boards side by side, tap one to answer.
 * Until `verdict` arrives the picked board is marked as chosen; then the better one turns green
 * and a wrong pick turns red.
 */
export function PositionPick({
  left,
  right,
  forSide,
  onPick,
  verdict,
  disabled = false,
  stacked = false,
  tool,
}: {
  left: string;
  right: string;
  forSide: "white" | "black";
  onPick: (side: PickSide) => void;
  verdict?: PickVerdict | null;
  disabled?: boolean;
  /** phones: one board under the other instead of side by side */
  stacked?: boolean;
  /** a small control at the end of the question line (the layout switch on phones) */
  tool?: ReactNode;
}) {
  const [pending, setPending] = useState<PickSide | null>(null);
  useEffect(() => setPending(null), [left, right]);
  const picked = verdict?.picked ?? pending;
  const sideName = forSide === "white" ? "White" : "Black";

  function choose(s: PickSide) {
    if (picked || disabled) return;
    setPending(s);
    onPick(s);
  }

  return (
    <div className={`pp ${stacked ? "is-stacked" : ""}`} data-left={left} data-right={right}>
      <div className="pp-q">
        <span>
          Which is better for <TurnChip side={forSide} size="sm" text={sideName} />?
        </span>
        {tool}
      </div>
      <div className="pp-boards">
        {(["left", "right"] as const).map((s) => {
          const label = s === "left" ? "Position 1" : "Position 2";
          const state = verdict ? (verdict.answer === s ? "is-right" : verdict.picked === s ? "is-wrong" : "is-dim") : picked === s ? "is-picked" : "";
          const fen = s === "left" ? left : right;
          const toMove = fen.split(" ")[1] === "b" ? "Black" : "White";
          return (
            <div key={s} className={`pp-pos ${state}`}>
              <div className="pp-label">
                <span className="grow">{label}</span>
                {verdict?.answer === s && (
                  <span className="pp-better">
                    <Icon name="correct" size={15} /> Better
                  </span>
                )}
                {verdict && verdict.picked === s && verdict.answer !== s && (
                  <span className="pp-worse">
                    <Icon name="wrong" size={15} /> Your pick
                  </span>
                )}
              </div>
              <button className="pp-board-btn" onClick={() => choose(s)} disabled={Boolean(picked) || disabled} aria-label={`Choose ${label}`}>
                <MiniBoard fen={fen} orientation={forSide} className="pp-board" />
              </button>
              <div className="pp-foot">
                <span className={`side-dot ${toMove === "White" ? "white" : "black"}`} aria-hidden />
                {toMove} to move
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
