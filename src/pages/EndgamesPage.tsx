import "../styles/pages/endgames.css";
import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ENDGAME_CATEGORIES, ENDGAME_DRILLS, type EndgameCategory, type EndgameDrill } from "../data/endgames";
import { isDone, useProgress } from "../lib/progress";
import { Icon, type IconName } from "../components/Icon";
import { MiniBoard } from "../components/MiniBoard";

const DIFFICULTY_LABEL = ["", "Easy", "Medium", "Hard"] as const;

/** Filter tabs: the URL keeps the short id (?cat=rook) so a filtered list can be linked and survives Back. */
const FILTERS: { id: string; label: string; icon: IconName; category?: EndgameCategory }[] = [
  { id: "all", label: "All", icon: "endgames" },
  { id: "mates", label: "Basic mates", icon: "king", category: "Basic mates" },
  { id: "pawn", label: "Pawns", icon: "pawn", category: "Pawn endgames" },
  { id: "rook", label: "Rooks", icon: "rook", category: "Rook endgames" },
  { id: "minor", label: "Minor pieces", icon: "bishop", category: "Minor-piece endgames" },
  { id: "queen", label: "Queens", icon: "queen", category: "Queen endgames" },
];

export function EndgamesPage() {
  useProgress(); // re-render when a drill is completed
  const [params, setParams] = useSearchParams();
  const filter = FILTERS.find((f) => f.id === params.get("cat")) ?? FILTERS[0];
  const categories = filter.category ? [filter.category] : ENDGAME_CATEGORIES.filter((c) => ENDGAME_DRILLS.some((d) => d.category === c));
  const doneCount = ENDGAME_DRILLS.filter((d) => isDone(`drill:${d.id}`)).length;

  // On phones the strip scrolls sideways: keep the chosen tab in view.
  const stripRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = stripRef.current;
    const tab = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (strip && tab) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
  }, [filter.id]);

  function pick(id: string) {
    setParams(id === "all" ? {} : { cat: id }, { replace: true });
  }

  return (
    <div className="page eg-page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Endgames</h1>
            <p>Pick a position and play it out against Stockfish. Win it, or hold the draw, to pass.</p>
          </div>
          <span className="hub-progress">
            <b>
              {doneCount}/{ENDGAME_DRILLS.length}
            </b>{" "}
            drills done
          </span>
        </div>

        <div ref={stripRef} className="tabs eg-filter" role="tablist" aria-label="Endgame type">
          {FILTERS.map((f) => {
            const count = f.category ? ENDGAME_DRILLS.filter((d) => d.category === f.category).length : ENDGAME_DRILLS.length;
            const active = f.id === filter.id;
            return (
              <button key={f.id} role="tab" aria-selected={active} className={`tab ${active ? "active" : ""}`} onClick={() => pick(f.id)}>
                <Icon name={f.icon} size={15} />
                {f.label}
                <span className="eg-filter-count">{count}</span>
              </button>
            );
          })}
        </div>

        {categories.map((cat) => (
          <section key={cat} className="eg-section">
            {!filter.category && <h2 className="eg-section-title">{cat}</h2>}
            <div className="eg-grid">
              {ENDGAME_DRILLS.filter((d) => d.category === cat).map((d) => (
                <DrillTile key={d.id} drill={d} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function DrillTile({ drill: d }: { drill: EndgameDrill }) {
  const done = isDone(`drill:${d.id}`);
  return (
    <Link
      to={`/endgames/${d.id}`}
      className={`tile eg-tile ${done ? "is-done" : ""}`}
      title={d.source ? `Source: ${d.source.name}` : undefined}
    >
      <MiniBoard fen={d.fen} orientation={d.userColor} className="eg-thumb" />
      <div className="eg-info">
        <h3 className="eg-title">
          <Icon name={d.icon} size={17} className="eg-title-icon" />
          <span className="grow">{d.title}</span>
          {done && (
            <span className="done-check" title="Completed" aria-label="Completed">
              <Icon name="check" size={13} strokeWidth={3} />
            </span>
          )}
        </h3>
        <p className="muted small eg-goal-text">{d.goalText}</p>
        <div className="meta-row">
          <span className="meta">{DIFFICULTY_LABEL[d.difficulty]}</span>
          <span className={`side-pill ${d.userColor}`}>{d.userColor === "white" ? "White" : "Black"}</span>
          <span className="meta">
            <Icon name={d.expect === "win" ? "trophy" : "shield"} size={12} />
            {d.expect === "win" ? "Win it" : "Hold the draw"}
          </span>
        </div>
      </div>
    </Link>
  );
}
