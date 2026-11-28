import { Fragment, type ReactNode } from "react";
import type { Analysis } from "../lib/engine";
import { describeScore, formatLine, formatScore, uciLineToSan } from "../lib/chessUtils";
import { analyzePosition } from "../lib/positional";
import { movesTotal, type BandId, type BookMove, type ExplorerResult } from "../lib/explorer";
import { Icon, type IconName } from "./Icon";

// ---------------------------------------------------------------------------
// Tiny markdown: **bold**, _italic_, "- " bullets, numbered lists, paragraphs.
// ---------------------------------------------------------------------------

function inline(text: string): ReactNode[] {
  // _italic_ only when the underscores sit at word boundaries (so ANTHROPIC_API_KEY stays intact)
  // *italic* too, but only when the asterisks hug a word (so "2 * 3" stays as it is)
  const parts = text.split(/(\*\*[^*]+\*\*|(?<![\w])_[^_\n]+_(?![\w])|(?<![\w*])\*(?=\S)[^*\n]+?(?<=\S)\*(?![\w*]))/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    if (p.length > 2 && p.startsWith("_") && p.endsWith("_")) return <em key={i}>{p.slice(1, -1)}</em>;
    if (p.length > 2 && p.startsWith("*") && p.endsWith("*")) return <em key={i}>{p.slice(1, -1)}</em>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

export function Markdown({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="md">
      {blocks.map((b, i) => {
        const lines = b.split("\n").filter((l) => l.trim());
        if (lines.length && lines.every((l) => /^\s*[-•*] /.test(l))) {
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-•*] /, ""))}</li>
              ))}
            </ul>
          );
        }
        if (lines.length && lines.every((l) => /^\s*\d+\. /.test(l))) {
          return (
            <ol key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*\d+\. /, ""))}</li>
              ))}
            </ol>
          );
        }
        return (
          <p key={i}>
            {lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tabs — use sparingly; prefer one clear panel per mode.
// ---------------------------------------------------------------------------

export function Tabs<T extends string>({ tabs, active, onChange }: { tabs: { id: T; label: string; icon?: IconName }[]; active: T; onChange: (t: T) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={active === t.id} className={`tab ${active === t.id ? "active" : ""}`} onClick={() => onChange(t.id)}>
          {t.icon && <Icon name={t.icon} size={16} />}
          {t.label}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------

function chipClass(a: Analysis["lines"][number]) {
  return a.score.type === "mate" ? (a.score.value > 0 ? "w" : "b") : a.score.value >= 0 ? "w" : "b";
}

/** One line: "+0.43  White is slightly better. Best move: Nf3". */
export function EngineMini({ analysis, fen }: { analysis: Analysis | null; fen: string }) {
  const top = analysis?.lines[0];
  if (!top) {
    return (
      <div className="engine-mini muted">
        <Icon name="engine" size={16} /> Engine is thinking…
      </div>
    );
  }
  const best = uciLineToSan(fen, top.moves, 1)[0];
  return (
    <div className="engine-mini">
      <span className={`score-chip ${chipClass(top)}`}>{formatScore(top.score)}</span>
      <span className="grow">
        {describeScore(top.score)}
        {best ? (
          <>
            .{" "}
            <span className="engine-best">
              Best move: <b>{best}</b>
            </span>
          </>
        ) : null}
      </span>
    </div>
  );
}

/** Top engine lines (click a line to play its first move). */
export function EnginePanel({ analysis, thinking, fen, onPlay }: { analysis: Analysis | null; thinking: boolean; fen: string; onPlay?: (uci: string) => void }) {
  return (
    <div className="engine-panel">
      <div className="row between small muted">
        <span className="row" style={{ gap: 6 }}>
          <Icon name="engine" size={16} /> Stockfish 19
        </span>
        <span>
          {thinking ? "Thinking… " : ""}
          {analysis ? `(depth ${analysis.depth})` : ""}
        </span>
      </div>
      {!analysis && <div className="muted small">Analyzing…</div>}
      {analysis?.lines.map((l) => {
        const text = formatLine(fen, uciLineToSan(fen, l.moves, 10));
        return (
          <div className="engine-line" key={l.multipv}>
            <span className={`score-chip ${chipClass(l)}`}>{formatScore(l.score)}</span>
            {onPlay && l.moves[0] ? (
              <button className="link-move" onClick={() => onPlay(l.moves[0])} title="Play this move">
                {text}
              </button>
            ) : (
              <span className="line-text">{text}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// "What players play here": our book + live Lichess club stats, in ONE list.
// ---------------------------------------------------------------------------

export function MovesPanel({
  book,
  explorer,
  loading,
  onPlay,
  emptyText = "Club players rarely reach this position. Play any move to keep going.",
}: {
  book: BookMove[];
  explorer: ExplorerResult | null;
  loading?: boolean;
  onPlay?: (san: string) => void;
  emptyText?: string;
  /** accepted for compatibility; the rating band is fixed to club level */
  band?: BandId;
  setBand?: (b: BandId) => void;
}) {
  const live = explorer?.available ? (explorer.moves ?? []) : [];
  const total = explorer?.total || 1;
  const sans = [...new Set([...book.map((b) => b.san), ...live.slice(0, 6).map((m) => m.san)])];
  // order: by popularity when we have it, book main lines first otherwise
  const rows = sans
    .map((san) => {
      const b = book.find((x) => x.san === san);
      const m = live.find((x) => x.san === san);
      return { san, b, m, share: m ? movesTotal(m) / total : 0 };
    })
    .sort((x, y) => y.share - x.share || (y.b?.weight ?? 0) - (x.b?.weight ?? 0))
    .slice(0, 7);

  if (loading && !rows.length) return <div className="muted small">Loading…</div>;
  if (!rows.length) return <div className="muted small">{emptyText}</div>;
  return (
    <div className="moves-table">
      {rows.map(({ san, b, m, share }) => {
        const n = m ? movesTotal(m) : 0;
        const pct = (x: number) => (n ? Math.round((x / n) * 100) : 0);
        // Just popularity: a results bar under "% of games" read as a popularity bar.
        // The White / draw / Black split stays available as a tooltip.
        return (
          <button key={san} className={`move-row ${b?.bad ? "bad" : ""}`} onClick={() => onPlay?.(san)} title={onPlay ? `Play ${san}` : undefined}>
            <span className="san">{san}</span>
            <span className="why">
              {b && <span className={`tag ${b.bad ? "trap" : b.kind === "main" ? "main" : ""}`}>{b.bad ? "Mistake" : b.kind === "main" ? "Main line" : b.kind === "trap" ? "Trap line" : "Book"}</span>}
              {b?.note ?? (m ? `Avg. rating ${m.averageRating}` : "")}
            </span>
            <span>
              {m ? (
                <div className="pct" title={`White wins ${pct(m.white)}%, draws ${pct(m.draws)}%, Black wins ${pct(m.black)}%`}>
                  {share > 0 && share < 0.01 ? "<1" : Math.round(share * 100)}% of games
                </div>
              ) : (
                <div className="pct">Book move</div>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** @deprecated use MovesPanel */
export const ExplorerPanel = MovesPanel;

// ---------------------------------------------------------------------------
// Positional breakdown
// ---------------------------------------------------------------------------

export function BreakdownPanel({ fen, analysis, compact = false }: { fen: string; analysis?: Analysis | null; compact?: boolean }) {
  let report;
  try {
    report = analyzePosition(fen);
  } catch {
    return null;
  }
  return (
    <div className="breakdown">
      {analysis?.lines[0] && (
        <div className="engine-mini" style={{ marginBottom: 6 }}>
          <span className={`score-chip ${chipClass(analysis.lines[0])}`}>{formatScore(analysis.lines[0].score)}</span>
          <b>{describeScore(analysis.lines[0].score)}</b>
        </div>
      )}
      {report.factors.map((f) => {
        const total = Math.max(0.01, Math.abs(f.white) + Math.abs(f.black));
        const w = Math.round((Math.abs(f.white) / total) * 100);
        return (
          <div className="factor" key={f.key}>
            <div className="factor-head">
              <span>
                <Icon name={f.icon} size={16} /> {f.label}
              </span>
              <span className={`edge ${f.edge}`}>{f.edge === "equal" ? "Equal" : f.edge === "white" ? "White better" : "Black better"}</span>
            </div>
            <div className="factor-bar">
              <span className="fw" style={{ width: `${w}%` }} />
              <span className="fb" style={{ width: `${100 - w}%` }} />
            </div>
            {!compact && (
              <ul className="factor-notes">
                {f.notes.slice(0, 2).map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}
