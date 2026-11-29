import "../styles/pages/home.css";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Chessboard } from "react-chessboard";
import { useAuth } from "../lib/auth";
import { useArena } from "../lib/arena";
import type { RunType } from "../lib/profiles";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import { MiniBoard } from "../components/MiniBoard";
import { LeaderLine, LeaderSkeleton, useLeaderboard } from "./LeaderboardPage";
import { HERO_PAIR, HERO_PUZZLE, RUN_INFO, useRunBests } from "./RunsPage";

type ArenaMode = "puzzle" | "position";

const MODES: Record<ArenaMode, { label: string; icon: IconName; lead: string }> = {
  puzzle: {
    label: "Puzzles",
    icon: "target",
    lead: "Three minutes, the same puzzles for you and a player near your level. Solve more to win PLO.",
  },
  position: {
    label: "Positions",
    icon: "scale",
    lead: "Three minutes, the same pairs of positions for you and a player near your level. Pick the better one more often to win PLO.",
  },
};

// same key as the Arena lobby, so both remember one choice
const MODE_KEY = "chessmove.arena.mode";
function loadMode(): ArenaMode {
  try {
    return localStorage.getItem(MODE_KEY) === "position" ? "position" : "puzzle";
  } catch {
    return "puzzle";
  }
}
function saveMode(m: ArenaMode) {
  try {
    localStorage.setItem(MODE_KEY, m);
  } catch {
    /* storage blocked */
  }
}


export function HomePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const arena = useArena();
  const [mode, setMode] = useState<ArenaMode>(loadMode);
  const bests = useRunBests();
  const { load, retry } = useLeaderboard(5);

  /** Straight into the queue; the Arena lobby shows the search (and cancel). */
  function playRanked() {
    const s = arena.status;
    if (s === "countdown" || s === "playing") return navigate("/arena/match");
    if (s !== "queued") arena.queue(mode);
    navigate(`/arena?mode=${mode}`);
  }

  function pick(m: ArenaMode) {
    setMode(m);
    saveMode(m);
  }

  return (
    <div className="page home">
      <div className="page-inner home-inner">
        {/* Arena first: one centred group of words and a board, like a puzzle book page */}
        <section className="home-hero" aria-label="Ranked arena">
          <div className="home-hero-text">
            <h1 className="home-title">{mode === "puzzle" ? "Puzzle battles" : "Position battles"}, one on one.</h1>
            <p className="home-lead">{MODES[mode].lead}</p>
            <div className="home-mode">
              <div className="segmented home-modes" role="radiogroup" aria-label="Match type">
                {(Object.keys(MODES) as ArenaMode[]).map((m) => (
                  <button key={m} role="radio" aria-checked={mode === m} onClick={() => pick(m)}>
                    <Icon name={MODES[m].icon} size={17} />
                    {MODES[m].label}
                  </button>
                ))}
              </div>
            </div>
            <div className="home-actions">
              <button className="btn primary big" onClick={playRanked}>
                <Icon name="swords" size={20} />
                Play ranked
              </button>
              <Link to={`/arena?invite=1&mode=${mode}`} className="btn big" title="Make an invite link for a friend (not rated)">
                <Icon name="people" size={20} />
                Play a friend
              </Link>
            </div>
          </div>

          <figure className="home-board" aria-hidden="true">
            {mode === "puzzle" ? (
              <div className="home-board-frame">
                <Chessboard
                  options={{
                    id: "home-hero",
                    position: HERO_PUZZLE,
                    allowDragging: false,
                    allowDrawingArrows: false,
                    showAnimations: false,
                    showNotation: true,
                    lightSquareStyle: { backgroundColor: "#ebecd0" },
                    darkSquareStyle: { backgroundColor: "#739552" },
                    lightSquareNotationStyle: { color: "#739552", fontWeight: 700 },
                    darkSquareNotationStyle: { color: "#ebecd0", fontWeight: 700 },
                    boardStyle: { borderRadius: 6, boxShadow: "0 0 0 1px #403d38", overflow: "hidden" },
                  }}
                />
              </div>
            ) : (
              <div className="home-board-frame home-pair">
                <div className="home-pair-board">
                  <MiniBoard fen={HERO_PAIR.a} />
                  <span>A</span>
                </div>
                <div className="home-pair-board">
                  <MiniBoard fen={HERO_PAIR.b} />
                  <span>B</span>
                </div>
              </div>
            )}
            <figcaption className="home-caption">
              {mode === "puzzle" ? (
                <>
                  <b>White to play and mate in two.</b>
                </>
              ) : (
                <>
                  <b>Which is better for White?</b>
                </>
              )}
            </figcaption>
          </figure>
        </section>

        {/* solo practice */}
        <section className="home-runs" aria-label="Runs">
          {(Object.keys(RUN_INFO) as RunType[]).map((t) => (
            <RunCard key={t} type={t} best={bests[t]} />
          ))}
        </section>

        {/* top 5 */}
        <section className="card home-ranks" aria-label="Top players">
          <div className="home-ranks-head">
            <h2>Top players</h2>
            <Link to="/leaderboard" className="home-more">
              See all <Icon name="next" size={15} />
            </Link>
          </div>
          {load.state === "loading" && <LeaderSkeleton rows={5} />}
          {load.state === "offline" && (
            <div className="home-ranks-empty">
              <Icon name="offline" size={22} />
              <span>Can't load the leaderboard right now.</span>
              <button className="btn small" onClick={retry}>
                Try again
              </button>
            </div>
          )}
          {load.state === "ready" && load.data.length === 0 && (
            <div className="home-ranks-empty">
              <Icon name="trophy" size={24} />
              <span>No one is ranked yet. Win a match and take first place.</span>
            </div>
          )}
          {load.state === "ready" && load.data.length > 0 && (
            <ol className="lb-list home-ranks-list">
              {load.data.map((r, i) => (
                <LeaderLine key={r.uid || i} row={r} rank={i + 1} me={r.uid === user?.uid} compact />
              ))}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

/** A run card on Home: its name and your best. The whole card is the link. */
function RunCard({ type, best }: { type: RunType; best: number }) {
  const r = RUN_INFO[type];
  return (
    <Link to={r.to} className="tile home-run">
      <IconBadge name={r.icon} size={42} />
      <div className="home-run-text">
        <h3>{r.title}</h3>
      </div>
      <span className="home-run-best">
        <span className="home-kicker">Best</span>
        <b className="num">{best}</b>
      </span>
    </Link>
  );
}
