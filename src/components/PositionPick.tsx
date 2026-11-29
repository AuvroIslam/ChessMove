import "../styles/pages/runs.css";
import { useEffect, useState } from "react";
import { MiniBoard } from "./MiniBoard";
import { Icon } from "./Icon";
import { TurnChip } from "./TurnChip";
import { useArrowMode } from "../lib/arrowMode";
import type { PickLayout } from "./PlayPhone";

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
  layout = "row",
}: {
  left: string;
  right: string;
  forSide: "white" | "black";
  onPick: (side: PickSide) => void;
  verdict?: PickVerdict | null;
  disabled?: boolean;
  /** phones: side by side, or one board under the other (big, or both on screen) */
  layout?: PickLayout;
}) {
  const [pending, setPending] = useState<PickSide | null>(null);
  useEffect(() => setPending(null), [left, right]);
  const picked = verdict?.picked ?? pending;
  const sideName = forSide === "white" ? "White" : "Black";
  // arrow mode: a tap draws on the board instead of choosing it
  const [drawing] = useArrowMode();
  const locked = Boolean(picked) || disabled;

  function choose(s: PickSide) {
    if (locked || drawing) return;
    setPending(s);
    onPick(s);
  }

  return (
    <div className={`pp ${layout !== "row" ? "is-stacked" : ""} ${drawing ? "is-drawing" : ""}`} data-left={left} data-right={right}>
      <div className="pp-q">
        <span>
          Which is better for <TurnChip side={forSide} size="sm" text={sideName} />?
        </span>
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
              {/* a div, not a <button>: a disabled button swallows the taps that draw arrows */}
              <div
                className="pp-board-btn"
                role="button"
                tabIndex={locked || drawing ? -1 : 0}
                aria-disabled={locked || drawing}
                aria-label={`Choose ${label}`}
                onClick={() => choose(s)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    choose(s);
                  }
                }}
              >
                <MiniBoard fen={fen} orientation={forSide} className="pp-board" drawable />
              </div>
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
