import type { Analysis, Score } from "../lib/engine";
import { formatScore, uciLineToSan } from "../lib/chessUtils";
import { Icon } from "./Icon";
import { buildLine, useLinePreview } from "../lib/linePreview";

export interface MoveComparison {
  /** Position BEFORE the student's move. */
  fen: string;
  /** Engine analysis of `fen` with (up to) 3 lines; null while it's still thinking. */
  analysis: Analysis | null;
  /** The move the student played (SAN). */
  played: string;
  /** Evaluation after the played move — needed when it isn't one of the top lines. */
  playedScore?: Score | null;
}

function chip(score: Score) {
  return score.type === "mate" ? (score.value > 0 ? "w" : "b") : score.value >= 0 ? "w" : "b";
}

/**
 * "Your move vs the engine": the engine's top 3 moves with their evaluations,
 * with the one the student picked marked. If their move isn't in the top 3 it's
 * shown underneath with its own evaluation.
 */
export function TopMoves({ compare, title, collapsed = false }: { compare: MoveComparison; title?: string; collapsed?: boolean }) {
  const { fen, analysis, played, playedScore } = compare;
  const preview = useLinePreview();
  const rows = (analysis?.lines ?? []).slice(0, 3).map((l) => ({
    san: uciLineToSan(fen, l.moves, 1)[0],
    score: l.score,
    follow: uciLineToSan(fen, l.moves, 4).slice(1).join(" "),
    line: uciLineToSan(fen, l.moves, 8),
  }));
  /** Click a row to play the engine's line for that move on the board. */
  const showRow = (i: number) => {
    const r = rows[i];
    const line = preview && r ? buildLine(`Engine's #${i + 1}: ${r.san}`, fen, r.line, "engine") : null;
    if (line) preview!.show(line);
  };
  const pickedIndex = rows.findIndex((r) => r.san === played);

  const list = !analysis ? (
    <div className="muted small top-moves-wait">
      <Icon name="engine" size={14} /> Checking the best moves…
    </div>
  ) : (
    <ol className="top-moves-list">
      {rows.map((r, i) => (
        <li
          key={r.san ?? i}
          className={`top-move ${i === pickedIndex ? "picked" : ""}`}
          aria-label={`${r.san}${i === pickedIndex ? ", your move" : ""}. Show this line on the board`}
          title="Click to see this line on the board"
          role={preview ? "button" : undefined}
          tabIndex={preview ? 0 : undefined}
          onClick={preview ? () => showRow(i) : undefined}
          onKeyDown={preview ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), showRow(i)) : undefined}
          data-clickable={preview ? "true" : undefined}
        >
          <span className="tm-rank">{i + 1}</span>
          <span className="tm-san">
            {r.san}
            {i === pickedIndex && <span className="tm-you">You</span>}
          </span>
          <span className="tm-follow muted">{r.follow}</span>
          <span className={`score-chip ${chip(r.score)}`}>{formatScore(r.score)}</span>
        </li>
      ))}
      {pickedIndex === -1 && (
        <li className="top-move picked outside" aria-label={`${played}, your move, not in the top 3`}>
          <span className="tm-rank">-</span>
          <span className="tm-san">
            {played}
            <span className="tm-you">You</span>
          </span>
          <span className="tm-follow muted">not in the top 3</span>
          {playedScore ? <span className={`score-chip ${chip(playedScore)}`}>{formatScore(playedScore)}</span> : <span className="score-chip muted">…</span>}
        </li>
      )}
    </ol>
  );
  const legend = <div className="top-moves-legend">+ means White is better, − means Black is better (in pawns).</div>;

  // In practice modes the comparison is a look-back, so it starts folded and never pushes the
  // live feedback down. It is about the position BEFORE your move, and says so.
  if (collapsed) {
    return (
      <details className="top-moves disclosure">
        <summary>
          <Icon name="engine" size={16} /> Compare {played} with the engine
        </summary>
        {list}
        {legend}
      </details>
    );
  }
  return (
    <div className="top-moves">
      <div className="top-moves-head">
        <span className="section-label">
          <Icon name="engine" size={14} /> {title ?? `Your move ${played} vs the engine's top 3`}
        </span>
      </div>
      {list}
      {legend}
    </div>
  );
}
