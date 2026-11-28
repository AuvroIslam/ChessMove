import { useEffect, useRef } from "react";
import { useLinePreview } from "../lib/linePreview";
import { Icon } from "./Icon";
import "../styles/preview.css";

/**
 * One compact row that replaces the board's control row while a line preview is open:
 * [close] [title / the moves] [back] [next] [replay]. It is exactly as tall as the normal
 * control row, so the fit-to-screen layout doesn't move.
 */
export function LinePreviewBar() {
  const p = useLinePreview();
  const movesRef = useRef<HTMLDivElement>(null);
  const index = p?.index ?? 0;
  useEffect(() => {
    const el = movesRef.current?.querySelector(".lp-move.active") as HTMLElement | null;
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [index]);
  if (!p || !p.line) return null;
  const { line, setIndex, setPlaying, close } = p;
  const startMoveNo = Number(line.startFen.split(" ")[5] ?? 1);
  const blackFirst = line.startFen.split(" ")[1] === "b";
  const atEnd = index >= line.sans.length;

  return (
    <div className="line-preview" role="region" aria-label={`Showing line: ${line.title}`}>
      <button className="btn icon-only lp-close" onClick={close} title="Close and go back to your game (Esc)" aria-label="Close the line and go back to your game">
        <Icon name="close" />
      </button>
      <div className="lp-text">
        <div className="lp-title">
          {line.source === "engine" ? "Engine line" : "Coach's line"}: <b>{line.title}</b>
        </div>
        <div className="lp-moves" ref={movesRef}>
          {line.sans.map((san, i) => {
            const slot = i + (blackFirst ? 1 : 0);
            const no = startMoveNo + Math.floor(slot / 2);
            const label = slot % 2 === 0 ? `${no}.` : i === 0 ? `${no}...` : "";
            return (
              <button
                key={i}
                className={`lp-move ${index === i + 1 ? "active" : ""} ${index <= i ? "upcoming" : ""}`}
                onClick={() => {
                  setPlaying(false);
                  setIndex(i + 1);
                }}
              >
                {label && <span className="lp-no">{label}</span>}
                {san}
              </button>
            );
          })}
        </div>
      </div>
      <button className="btn icon-only small" onClick={() => (setPlaying(false), setIndex(index - 1))} disabled={index === 0} aria-label="Previous move" title="Previous move">
        <Icon name="prev" />
      </button>
      <button className="btn icon-only small" onClick={() => (setPlaying(false), setIndex(index + 1))} disabled={atEnd} aria-label="Next move" title="Next move">
        <Icon name="next" />
      </button>
      <button
        className="btn icon-only small"
        onClick={() => {
          setIndex(0);
          setPlaying(true);
        }}
        aria-label="Replay the line"
        title="Replay the line"
      >
        <Icon name="restart" />
      </button>
    </div>
  );
}
