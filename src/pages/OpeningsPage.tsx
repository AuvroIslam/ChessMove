import "../styles/pages/openings.css";
import { Link } from "react-router-dom";
import { Chess } from "chess.js";
import { OPENINGS, parseLine, type Opening } from "../data/openings";
import { MiniBoard } from "../components/MiniBoard";
import { Icon } from "../components/Icon";
import { isDone, useProgress } from "../lib/progress";

/** Plies of the main line shown in each thumbnail. */
const PREVIEW_PLIES = 6;

/** The position after the first few moves of each opening's main line, and those moves as the diagram's caption (computed once). */
const PREVIEW: Record<string, { fen: string; moves: string }> = Object.fromEntries(
  OPENINGS.map((o) => {
    const g = new Chess();
    const parts: string[] = [];
    for (const m of parseLine(o.lines[0].pgn).slice(0, PREVIEW_PLIES)) {
      try {
        g.move(m.san);
      } catch {
        break;
      }
      const ply = parts.length;
      parts.push(ply % 2 === 0 ? `${ply / 2 + 1}.${m.san}` : m.san);
    }
    return [o.id, { fen: g.fen(), moves: parts.join(" ") }];
  }),
);

const SECTIONS = [
  { side: "white", title: "For White", sub: "You make the first move." },
  { side: "black", title: "For Black", sub: "Your answer to your opponent's first move." },
] as const;

const countLabel = (side: "white" | "black") => {
  const n = OPENINGS.filter((o) => o.side === side).length;
  return n === 1 ? "1 opening" : `${n} openings`;
};

export function OpeningsPage() {
  useProgress();
  const doneCount = OPENINGS.filter((o) => isDone(`opening:${o.id}`)).length;
  return (
    <div className="page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Openings</h1>
            <p>Pick an opening. Learn its moves, then practise them against a club-level opponent.</p>
          </div>
          <span className="hub-progress">
            <b>
              {doneCount}/{OPENINGS.length}
            </b>{" "}
            openings practised
          </span>
        </div>
        {SECTIONS.map((s) => (
          <section key={s.side} className="op-section">
            <div className="op-section-head">
              <span className={`op-side-dot ${s.side}`} aria-hidden />
              <h2>{s.title}</h2>
              <span className="op-count">{countLabel(s.side)}</span>
              <span className="muted small op-sub">{s.sub}</span>
            </div>
            <div className="op-grid">
              {OPENINGS.filter((o) => o.side === s.side).map((o) => (
                <OpeningTile key={o.id} opening={o} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function OpeningTile({ opening: o }: { opening: Opening }) {
  const done = isDone(`opening:${o.id}`);
  const traps = o.lines.filter((l) => l.kind === "trap").length;
  return (
    <Link to={`/openings/${o.id}`} className="tile op-tile">
      <MiniBoard fen={PREVIEW[o.id].fen} orientation={o.side} className="op-thumb" />
      <div className="op-tile-text">
        <h3 className="op-tile-name">
          <span className="grow">{o.name}</span>
          {done && (
            <span className="done-check" title="Completed">
              <Icon name="check" size={13} strokeWidth={3} />
            </span>
          )}
        </h3>
        <p className="muted small op-tagline">{o.tagline}</p>
        <p className="op-moves" title={PREVIEW[o.id].moves}>
          {PREVIEW[o.id].moves}
        </p>
        <div className="meta-row">
          <span className="meta">{o.level}</span>
          <span className="meta">{o.lines.length} lines</span>
          {traps > 0 && (
            <span className="meta trap">
              <Icon name="warning" size={12} /> {traps === 1 ? "1 trap" : `${traps} traps`}
            </span>
          )}
        </div>
      </div>
    </Link>
  );
}
