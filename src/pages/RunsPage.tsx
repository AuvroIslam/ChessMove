// /runs: the two solo runs side by side (docs/ARENA.md section 7). Home shows the same two runs as
// compact cards, so the run descriptions, lives and bests live here and Home imports them.
// Styles: src/styles/pages/home.css ("the /runs page"), next to Home's run cards.
import "../styles/pages/home.css";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { getLocalRunBest, type RunType } from "../lib/profiles";
import { Icon, type IconName } from "../components/Icon";
import { CountUp, Mascot } from "../components/Fluid";
import { PuzzleArt, ScaleArt } from "../components/TileArt";
import { AuthButtons } from "../components/AuthButtons";

export const RUN_INFO: Record<RunType, { to: string; title: string; icon: IconName; short: string; long: string }> = {
  puzzle: {
    to: "/runs/puzzle",
    title: "Puzzle Run",
    icon: "target",
    short: "Solve puzzles that get harder each time.",
    long: "Starts easy. Each puzzle you solve makes the next one harder. A wrong move costs a life.",
  },
  position: {
    to: "/runs/position",
    title: "Position Run",
    icon: "scale",
    short: "Pick the better position, again and again.",
    long: "Two positions, pick the better one. The gaps get smaller as you go. A wrong pick costs a life.",
  },
};

// Pictures for the run cards and Home's hero: a real puzzle (Morphy, Paris 1858: 16.Qb8+ Nxb8 17.Rd8#)
// and a real "which is better" pair from the practice bank (A is better for White).
export const HERO_PUZZLE = "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16";
export const HERO_PAIR = {
  a: "r2rnbk1/p2q1p1p/Bpb1p1p1/1N1p4/3P1B2/1Q2P2P/PPR2PP1/2R3K1 b - - 5 21",
  b: "3r1rk1/1b2npb1/ppq1p1p1/2p1P3/5PPp/2N1B2P/PPP1QK1N/3R1R2 b - - 2 21",
};

/** Best result of each run type: the account's, or this browser's while accounts are offline. */
export function useRunBests(): Record<RunType, number> {
  const { profile } = useAuth();
  if (profile) return { puzzle: profile.bestRun?.puzzle ?? 0, position: profile.bestRun?.position ?? 0 };
  return { puzzle: getLocalRunBest("puzzle"), position: getLocalRunBest("position") };
}

export function RunsPage() {
  const bests = useRunBests();
  return (
    <div className="page runs-page">
      <div className="runs-inner rise">
        <div className="hub-head">
          <Mascot size={52} />
          <div>
            <h1>Runs</h1>
            <p>Practice on your own. It gets harder as you go, and runs don't change your PLO.</p>
          </div>
          <AuthButtons />
        </div>
        <div className="runs-grid">
          <Link to={RUN_INFO.puzzle.to} className="runhub-card brand puzzle press">
            <h2>{RUN_INFO.puzzle.title}</h2>
            <p>{RUN_INFO.puzzle.long}</p>
            <span className="run-best">
              <b>
                <CountUp value={bests.puzzle} />
              </b>
              <span>Best</span>
            </span>
            <div className="run-stage">
              <PuzzleArt className="run-pic" />
            </div>
            <span className="btn primary big run-go">
              <Icon name="start" size={18} />
              Start run
            </span>
          </Link>
          <Link to={RUN_INFO.position.to} className="runhub-card position press">
            <h2>{RUN_INFO.position.title}</h2>
            <p>{RUN_INFO.position.long}</p>
            <span className="run-best">
              <b>
                <CountUp value={bests.position} />
              </b>
              <span>Best</span>
            </span>
            <div className="run-stage">
              <ScaleArt className="run-pic" />
            </div>
            <span className="btn big run-go">
              <Icon name="start" size={18} />
              Start run
            </span>
          </Link>
        </div>
        <p className="run-note">
          <Icon name="info" size={16} /> Your best score shows on your profile and on Home.
        </p>
      </div>
    </div>
  );
}
