import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHistory, type HistoryEntry } from "../lib/history";
import { Icon } from "./Icon";

/** Your recent puzzles and positions (newest first); each row opens the review page. */
export function HistoryList({ uid }: { uid: string }) {
  const [items, setItems] = useState<HistoryEntry[] | null>(null);
  useEffect(() => {
    let alive = true;
    setItems(null);
    getHistory(uid, 40).then((h) => alive && setItems(h));
    return () => {
      alive = false;
    };
  }, [uid]);

  if (items === null)
    return (
      <div className="lb-skeleton short" aria-label="Loading">
        <span />
        <span />
        <span />
      </div>
    );
  if (items.length === 0) return <p className="muted small">Nothing yet. Every puzzle and position you play in a run or a match shows up here, so you can look at it again.</p>;
  return (
    <ul className="match-list hist-list">
      {items.map((h) => (
        <li key={h.id}>
          <Link to={`/history/${h.id}`} className="hist-row">
            <span className={`hist-mark ${h.correct ? "ok" : "bad"}`} aria-label={h.correct ? "Solved" : "Missed"}>
              <Icon name={h.correct ? "correct" : "wrong"} size={15} />
            </span>
            <span className="grow hist-what">
              <b>{h.kind === "puzzle" ? "Puzzle" : "Which is better"}</b>
              <span className="muted tiny">
                <Icon name={h.source === "match" ? "swords" : "target"} size={12} /> {h.source === "match" ? "Ranked match" : h.kind === "puzzle" ? "Puzzle Run" : "Position Run"}
                {` · ${when(h.at)}`}
              </span>
            </span>
            {h.rating > 0 && <span className="muted small num">{Math.round(h.rating)}</span>}
            <Icon name="next" size={16} className="muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function when(at: number): string {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(at).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
