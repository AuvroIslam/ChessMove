// Home: a greeting from the coach, the arena as the one deep-green card, your numbers as widgets, and
// picture tiles for everything else (docs/DESIGN.md, "Fluid"). Styles: src/styles/pages/home.css.
import "../styles/pages/home.css";
import { useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { useArena } from "../lib/arena";
import { levelFor, titleFor, useProgress } from "../lib/progress";
import { Icon, type IconName } from "../components/Icon";
import { ArtBoard, CountUp, Mascot, Ring, greeting } from "../components/Fluid";
import { BookArt, PuzzleArt, ScaleArt } from "../components/TileArt";
import { LeaderLine, LeaderSkeleton, useLeaderboard } from "./LeaderboardPage";
import { HERO_PAIR, HERO_PUZZLE, useRunBests } from "./RunsPage";
import { AuthButtons } from "../components/AuthButtons";
import { PrizePill } from "../components/Prize";

type ArenaMode = "puzzle" | "position";

// the newest Android build: every GitHub release of the app carries a copy named PeakChess.apk
const APP_DOWNLOAD = "https://github.com/AuvroIslam/PeakChessMobile/releases/latest/download/PeakChess.apk";
// no Android app on iPhone and iPad (iPadOS reports itself as a Mac with touch)
const IS_IOS =
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

const MODES: Record<ArenaMode, { label: string; icon: IconName; title: string; lead: string }> = {
  puzzle: {
    label: "Puzzles",
    icon: "target",
    title: "Puzzle battles, one on one.",
    lead: "Three minutes, the same puzzles for you and a player near your level. Solve more to win PLO.",
  },
  position: {
    label: "Positions",
    icon: "scale",
    title: "Position battles, one on one.",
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
  const { user, profile, isGuest } = useAuth();
  const navigate = useNavigate();
  const arena = useArena();
  const [mode, setMode] = useState<ArenaMode>(loadMode);
  const bests = useRunBests();
  const progress = useProgress();
  const lvl = levelFor(progress.xp);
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

  const name = !profile || isGuest ? null : profile.name.split(/\s+/)[0];
  const games = profile?.games ?? 0;
  const wins = profile?.wins ?? 0;
  const coachLine = !profile
    ? "Solve faster than your opponent and the rating is yours."
    : games === 0
      ? "Win your first match and you're on the leaderboard."
      : `Your PLO is ${Math.round(profile.plo)}. Let's push it higher.`;

  return (
    <div className="page home">
      <div className="home-grid">
        <div className="home-main rise">
          {/* the coach says hello */}
          <div className="greet">
            <Mascot size={46} />
            <div className="greet-text">
              <h1>
                {greeting()}
                {name ? (
                  <>
                    , <span className="greet-name">{name}</span>
                  </>
                ) : (
                  ""
                )}
              </h1>
              <p>{coachLine}</p>
            </div>
            {progress.streak > 0 && (
              <span className="greet-streak" title={`${progress.streak}-day streak`}>
                <Icon name="flame" size={17} />
                <b className="num">{progress.streak}</b>
              </span>
            )}
            <AuthButtons />
          </div>

          {/* the arena: the one deep-green card */}
          <section className="fcard brand home-hero art-host" aria-label="Ranked arena">
            <div className="home-hero-text">
              <h2 className="home-hero-title" key={mode}>
                {MODES[mode].title}
              </h2>
              <p className="home-hero-lead">{MODES[mode].lead}</p>
              <ModeSeg mode={mode} onPick={pick} />
              <div className="home-hero-actions">
                <button className="btn primary big home-play" onClick={playRanked}>
                  <Icon name="swords" size={21} />
                  Play ranked
                </button>
                <span className="home-hero-meta">
                  <Icon name="timer" size={15} /> 3 min
                </span>
              </div>
            </div>
            <div className={`home-hero-art ${mode}`} aria-hidden="true">
              {mode === "puzzle" ? (
                <ArtBoard key="p" fen={HERO_PUZZLE} size={300} tilt={8} marks={["e8"]} className="hero-board" />
              ) : (
                <>
                  <ArtBoard key="b" fen={HERO_PAIR.b} size={230} tilt={14} className="hero-pair back">
                    <span className="pair-tag">B</span>
                  </ArtBoard>
                  <ArtBoard key="a" fen={HERO_PAIR.a} size={230} tilt={-6} className="hero-pair front">
                    <span className="pair-tag">A</span>
                  </ArtBoard>
                </>
              )}
            </div>
          </section>

          {/* your numbers */}
          <section className="widgets" aria-label="Your numbers">
            <Link to="/profile" className="widget press" title="Your rating">
              <span className="widget-art">
                {profile ? <CountUp value={Math.round(profile.plo)} className="widget-big" /> : <span className="widget-big dim">----</span>}
              </span>
              <span className="widget-name">PLO rating</span>
              <span className="widget-cap">{games ? `${games} ${games === 1 ? "match" : "matches"}` : "Play to get rated"}</span>
            </Link>
            <Link to="/profile" className="widget press" title="Matches won">
              <span className="widget-art">
                <Ring value={games ? wins / games : 0} size={58}>
                  {games ? `${Math.round((wins / games) * 100)}%` : "0"}
                </Ring>
              </span>
              <span className="widget-name">Wins</span>
              <span className="widget-cap">{games ? `${wins} of ${games}` : "None yet"}</span>
            </Link>
            <Link to="/runs/puzzle" className="widget press" title="Your best Puzzle Run">
              <span className="widget-art">
                <CountUp value={bests.puzzle} className={`widget-big ${bests.puzzle ? "" : "dim"}`} />
              </span>
              <span className="widget-name">Puzzle Run</span>
              <span className="widget-cap">Best score</span>
            </Link>
            <Link to="/runs/position" className="widget press" title="Your best Position Run">
              <span className="widget-art">
                <CountUp value={bests.position} className={`widget-big ${bests.position ? "" : "dim"}`} />
              </span>
              <span className="widget-name">Position Run</span>
              <span className="widget-cap">Best score</span>
            </Link>
            <Link to="/learn" className="widget press" title={`${progress.xp} XP`}>
              <span className="widget-art">
                <Ring value={lvl.into / lvl.need} size={58} tone="gold">
                  {lvl.level}
                </Ring>
              </span>
              <span className="widget-name">Level {lvl.level}</span>
              <span className="widget-cap">{titleFor(lvl.level)}</span>
            </Link>
          </section>

          {/* top 5 */}
          <section className="fcard home-ranks" aria-label="Top players">
            <div className="fhead">
              <h2>Top players</h2>
              <PrizePill />
              <Link to="/leaderboard" className="fmore">
                See all <Icon name="next" size={16} />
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

        {/* everything else, as pictures */}
        <aside className="home-side rise" aria-label="More to play">
          <div className="home-tiles">
            <Link to="/runs/puzzle" className="art-tile press tile-puzzle">
              <h3>Puzzle Run</h3>
              <span className="art-sub">
                Best <b className="num">{bests.puzzle}</b>
              </span>
              <div className="art-stage">
                <PuzzleArt className="tile-pic" />
              </div>
            </Link>
            <Link to="/runs/position" className="art-tile press tile-pair">
              <h3>Position Run</h3>
              <span className="art-sub">
                Best <b className="num">{bests.position}</b>
              </span>
              <div className="art-stage">
                <ScaleArt className="tile-pic" />
              </div>
            </Link>
            <Link to="/learn" className="art-tile press tile-learn">
              <h3>Learn</h3>
              <span className="art-sub">Openings, plans, endgames</span>
              <div className="art-stage">
                <BookArt className="tile-pic" />
              </div>
            </Link>
            <Link to="/analysis" className="art-tile press tile-coach">
              <h3>Coach</h3>
              <span className="art-sub">Ask about any position</span>
              <div className="art-stage">
                <Mascot size={118} className="tile-mascot" />
              </div>
            </Link>
          </div>

          <div className="fcard cream home-friend">
            <div className="home-friend-text">
              <h2 className="fcard-title">Play a friend</h2>
              <p className="fcard-sub">Send a link. Same puzzles and clock, no rating.</p>
            </div>
            <Link to={`/arena?invite=1&mode=${mode}`} className="btn home-friend-btn">
              <Icon name="people" size={19} />
              Make a link
            </Link>
          </div>

          {!IS_IOS && (
            <div className="fcard home-app">
              <div className="home-friend-text">
                <h2 className="fcard-title">Android app</h2>
                <p className="fcard-sub">Same account and rating, on your phone.</p>
              </div>
              <a href={APP_DOWNLOAD} className="btn home-app-btn" download>
                <Icon name="download" size={19} />
                Get the app
              </a>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

/** Puzzles | Positions, with a thumb that slides to the picked one. */
function ModeSeg({ mode, onPick }: { mode: ArenaMode; onPick: (m: ArenaMode) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const keys = Object.keys(MODES) as ArenaMode[];
  useLayoutEffect(() => {
    const el = ref.current?.querySelectorAll<HTMLElement>("button")[keys.indexOf(mode)];
    if (!el) return;
    const place = () => setThumb({ x: el.offsetLeft - 4, w: el.offsetWidth });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(ref.current!);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);
  return (
    <div className="seg home-modes" role="radiogroup" aria-label="Match type" ref={ref}>
      {thumb && <span className="seg-thumb" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} aria-hidden />}
      {keys.map((m) => (
        <button key={m} role="radio" aria-checked={mode === m} onClick={() => onPick(m)}>
          <Icon name={MODES[m].icon} size={17} />
          {MODES[m].label}
        </button>
      ))}
    </div>
  );
}
