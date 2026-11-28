import "../styles/pages/runs.css";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { loadPracticePuzzles, type Puzzle } from "../lib/banks";
import { useAuth } from "../lib/auth";
import { getLocalRunBest, saveRunBest } from "../lib/profiles";
import { Note, Panel, PanelHead } from "../components/Workspace";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import { PuzzleBoard, makeLocalJudge, solverSide, type PuzzlePhase } from "../components/PuzzleBoard";
import { TurnChip } from "../components/TurnChip";
import { recordHistory } from "../lib/history";

/* ======================================================================
   Shared by both solo runs: 3 lives, start near 800, a little harder after every solve.
   ====================================================================== */

export type RunType = "puzzle" | "position";
export const RUN_START = 800;
const LIVES = 3;
const LIFE: IconName = "heart";

export function Lives({ left }: { left: number }) {
  return (
    <span className="lives" title={`${left} ${left === 1 ? "life" : "lives"} left`} aria-label={`${left} ${left === 1 ? "life" : "lives"} left`}>
      {Array.from({ length: LIVES }, (_, i) => (
        <Icon key={i} name={LIFE} size={20} className={`life ${i < left ? "" : "lost"}`} />
      ))}
    </span>
  );
}

/** The closest unused item to the target rating (one of the 3 closest, so runs differ). */
function pickNext<T extends { id: string; rating: number }>(bank: T[], target: number, used: Set<string>): T | null {
  let pool = bank.filter((x) => !used.has(x.id));
  if (!pool.length) {
    used.clear();
    pool = bank;
  }
  if (!pool.length) return null;
  const sorted = [...pool].sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
  const best = Math.abs(sorted[0].rating - target);
  const near = sorted.slice(0, 3).filter((x) => Math.abs(x.rating - target) <= best + 40);
  const pick = near[Math.floor(Math.random() * near.length)] ?? sorted[0];
  used.add(pick.id);
  return pick;
}

export function useRun<T extends { id: string; rating: number }>(bank: T[] | null, type: RunType) {
  const auth = useAuth();
  // the account's best, or this browser's if that is higher (e.g. accounts were offline)
  const bestNow = Math.max(auth.profile?.bestRun?.[type] ?? 0, getLocalRunBest(type));
  const [stage, setStage] = useState<"intro" | "play" | "over">("intro");
  const [lives, setLives] = useState(LIVES);
  const [solved, setSolved] = useState(0);
  const [target, setTarget] = useState(RUN_START);
  const [current, setCurrent] = useState<T | null>(null);
  const [bestBefore, setBestBefore] = useState(0);
  const [count, setCount] = useState(0); // items shown so far in this run
  const used = useRef(new Set<string>());

  function start() {
    if (!bank) return;
    used.current = new Set();
    setLives(LIVES);
    setSolved(0);
    setTarget(RUN_START);
    setBestBefore(bestNow);
    setCurrent(pickNext(bank, RUN_START, used.current));
    setCount(1);
    setStage("play");
  }
  function solve() {
    if (!bank) return;
    const t = target + 30 + Math.round(Math.random() * 20);
    setSolved((s) => s + 1);
    setTarget(t);
    setCurrent(pickNext(bank, t, used.current));
    setCount((c) => c + 1);
  }
  /** a mistake: one life less. Returns the lives left. */
  function miss(): number {
    const left = Math.max(0, lives - 1);
    setLives(left);
    return left;
  }
  function advance() {
    if (!bank) return;
    setCurrent(pickNext(bank, target, used.current));
    setCount((c) => c + 1);
  }
  function finish() {
    setStage("over");
  }

  return { stage, lives, solved, target, current, count, bestNow, bestBefore, start, solve, miss, advance, finish, auth };
}

/** Before the run: the rules and the best so far. */
export function RunIntro({ icon, title, rules, best, onStart, loading, error }: { icon: IconName; title: string; rules: { icon: IconName; text: string }[]; best: number; onStart: () => void; loading: boolean; error: boolean }) {
  return (
    <div className="center-page">
      <div className="card run-card">
        <IconBadge name={icon} size={52} />
        <h1>{title}</h1>
        <ul className="run-rules">
          {rules.map((r) => (
            <li key={r.text}>
              <Icon name={r.icon} /> {r.text}
            </li>
          ))}
        </ul>
        <span className="run-best">
          <Icon name="trophy" size={17} /> Your best: {best}
        </span>
        {error && (
          <Note tone="bad" icon="warning" title="Couldn't load this run">
            <div className="small">Check your connection and reload the page.</div>
          </Note>
        )}
        <div className="row">
          <button className="btn primary big" onClick={onStart} disabled={loading || error}>
            {loading ? (
              <span className="run-loading">Loading…</span>
            ) : (
              <>
                <Icon name="start" /> Start run
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

/** After the third mistake: the score, the best, and saving a new best. */
export function RunOver({ type, solved, bestBefore, onAgain, unit }: { type: RunType; solved: number; bestBefore: number; onAgain: () => void; unit: string }) {
  const isNew = solved > bestBefore;
  const saved = useRef(false);
  useEffect(() => {
    if (!isNew || saved.current) return;
    saved.current = true;
    Promise.resolve()
      .then(() => saveRunBest(type, solved))
      .catch((e) => console.warn("Could not save the run best", e));
  }, [isNew, type, solved]);
  const lead = isNew
    ? "Saved to your profile. Go again and push it higher."
    : bestBefore > 0 && solved >= bestBefore - 2
      ? `So close to your best of ${bestBefore}. One more go?`
      : "Every run trains your eye. Go again and beat it.";
  return (
    <div className="center-page">
      <div className="card run-card">
        <IconBadge name={isNew ? "trophy" : "target"} size={52} />
        <h1>Run over</h1>
        <span className="run-big">{solved}</span>
        <p className="muted">{unit}</p>
        <span className={`run-best ${isNew ? "new" : ""}`}>
          <Icon name={isNew ? "star" : "trophy"} size={17} /> {isNew ? "New best" : `Best: ${Math.max(bestBefore, solved)}`}
        </span>
        <p className="small muted">{lead}</p>
        <div className="row">
          <button className="btn primary" onClick={onAgain}>
            <Icon name="restart" /> Play again
          </button>
          <Link className="btn" to="/arena">
            <Icon name="swords" /> Ranked match
          </Link>
        </div>
      </div>
    </div>
  );
}

export function RunStats({ solved, rating, best }: { solved: number; rating?: number; best: number }) {
  return (
    <div className="run-stats">
      <div className="run-stat good">
        <b>{solved}</b>
        <span>Solved</span>
      </div>
      <div className="run-stat">
        <b>{rating ?? "-"}</b>
        <span>Rating</span>
      </div>
      <div className="run-stat">
        <b>{Math.max(best, solved)}</b>
        <span>Your best</span>
      </div>
    </div>
  );
}

export function RunShell({ pick, stage, panel }: { pick?: boolean; stage: ReactNode; panel: ReactNode }) {
  return (
    <div className={`play ${pick ? "is-pick" : ""}`}>
      <section className="play-stage">{stage}</section>
      <aside className="play-side">{panel}</aside>
    </div>
  );
}

/* ======================================================================
   Puzzle Run
   ====================================================================== */

export function PuzzleRunPage() {
  const [bank, setBank] = useState<Puzzle[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadPracticePuzzles()
      .then((list) => {
        if (!alive) return;
        if (list.length) setBank(list);
        else setError(true);
      })
      .catch(() => alive && setError(true));
    return () => {
      alive = false;
    };
  }, []);

  const run = useRun(bank, "puzzle");
  const [phase, setPhase] = useState<PuzzlePhase>("setup");
  const [waiting, setWaiting] = useState(false); // a mistake was shown; waiting for "Next puzzle"
  const cur = run.current;
  const judge = useMemo(() => (cur ? makeLocalJudge(cur) : null), [cur]);
  const played = useRef<string[]>([]);
  useEffect(() => {
    played.current = [];
  }, [cur]);
  useEffect(() => setWaiting(false), [cur]);

  if (run.stage === "intro")
    return (
      <RunIntro
        icon="target"
        title="Puzzle Run"
        rules={[
          { icon: LIFE, text: "You have 3 lives. A wrong move costs one." },
          { icon: "zap", text: "Puzzles start easy and get harder with every solve." },
          { icon: "shield", text: "Just practice: your PLO doesn't change." },
        ]}
        best={run.bestNow}
        onStart={run.start}
        loading={!bank && !error}
        error={error}
      />
    );
  if (run.stage === "over" || !cur || !judge)
    return <RunOver type="puzzle" solved={run.solved} bestBefore={run.bestBefore} onAgain={run.start} unit={run.solved === 1 ? "puzzle solved" : "puzzles solved"} />;

  const solver = solverSide(cur.fen, cur.setup);
  const side = solver === "white" ? "White" : "Black";
  const out = run.lives === 0;
  let status: ReactNode;
  if (phase === "solved") status = <Note tone="good" icon="correct" title="Solved" />;
  else if (phase === "review" || phase === "failed")
    status = (
      <Note tone="bad" icon="wrong" title={out ? "Out of lives" : "Not this one"}>
        <div className="small">{phase === "review" ? "Watch the right line on the board." : out ? "That was your last life. See how you did." : "That costs one life. Ready for the next one?"}</div>
      </Note>
    );
  else
    status = (
      <Note
        tone="good"
        icon="hand"
        title={
          <>
            Your move <TurnChip side={solver} size="sm" text={`You are ${side}`} />
          </>
        }
      >
        <div className="small">Find the best move for {side}.</div>
      </Note>
    );

  return (
    <RunShell
      stage={
        <>
          <PuzzleBoard
            key={cur.id}
            fen={cur.fen}
            setup={cur.setup}
            onMove={(uci) => {
              played.current.push(uci);
              return judge(uci);
            }}
            onPhase={setPhase}
            reviewStepMs={750}
            onFinished={(ok) => {
              recordHistory({ kind: "puzzle", source: "run", correct: ok, rating: cur.rating, puzzleId: cur.id, fen: cur.fen, setup: cur.setup, line: cur.solution, played: played.current });
              if (ok) run.solve();
              else {
                run.miss();
                setWaiting(true);
              }
            }}
          />
          <div className="ws-controls play-ctl">
            <TurnChip side={solver} />
            <span className="meta">Puzzle {run.count}</span>
            <span className="meta">Rated {cur.rating}</span>
          </div>
        </>
      }
      panel={
        <Panel
          head={<PanelHead kicker={{ to: "/runs", label: "Runs" }} icon="target" title="Puzzle Run" meta={<Lives left={run.lives} />} sub="Practice only. Solve as many as you can." />}
          foot={
            waiting ? (
              <button className="btn primary" onClick={() => (out ? run.finish() : run.advance())}>
                {out ? "See result" : "Next puzzle"} <Icon name="forward" />
              </button>
            ) : (
              <button className="btn" onClick={run.finish}>
                <Icon name="flag" /> End run
              </button>
            )
          }
        >
          {status}
          <RunStats solved={run.solved} rating={cur.rating} best={run.bestBefore} />
          {waiting && cur.gameUrl && (
            <a className="small muted run-link" href={cur.gameUrl} target="_blank" rel="noreferrer">
              See the game this came from
            </a>
          )}
        </Panel>
      }
    />
  );
}
