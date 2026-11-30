import "../styles/pages/runs.css";
import { Chess } from "chess.js";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { SaveNudge } from "../components/SaveNudge";
import { loadPracticePuzzles, type Puzzle } from "../lib/banks";
import { useAuth } from "../lib/auth";
import { getLocalRunBest, saveRunBest } from "../lib/profiles";
import { Note, Panel, PanelHead } from "../components/Workspace";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import { PuzzleBoard, makeLocalJudge, solverSide, type PuzzlePhase } from "../components/PuzzleBoard";
import { TurnChip } from "../components/TurnChip";
import { recordHistory, type HistoryEntry } from "../lib/history";
import { curveTarget } from "../lib/curve";
import { ArrowToggle } from "../components/ArrowToggle";
import { PhoneStatus, PlayPhone, RunBar, useIsPhone } from "../components/PlayPhone";
import { uciLineToSan } from "../lib/chessUtils";
import { PuzzleReview } from "./HistoryPage";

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
  // the easiest rating in the bank: the curve starts there (very easy warm-up, then a slow climb)
  const min = useMemo(() => (bank && bank.length ? Math.min(...bank.map((x) => x.rating)) : RUN_START), [bank]);

  function start() {
    if (!bank) return;
    used.current = new Set();
    const t = curveTarget(min, 0);
    setLives(LIVES);
    setSolved(0);
    setTarget(t);
    setBestBefore(bestNow);
    setCurrent(pickNext(bank, t, used.current));
    setCount(1);
    setStage("play");
  }
  function solve() {
    if (!bank) return;
    const t = curveTarget(min, solved + 1);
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
export function RunOver({ type, solved, bestBefore, onAgain, unit, children }: { type: RunType; solved: number; bestBefore: number; onAgain: () => void; unit: string; children?: ReactNode }) {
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
        <Link to="/runs" className="run-close" aria-label="Close and go back to Runs" title="Back to Runs">
          <Icon name="close" size={20} />
        </Link>
        <IconBadge name={isNew ? "trophy" : "target"} size={52} />
        <h1>Run over</h1>
        <span className="run-big">{solved}</span>
        <p className="muted">{unit}</p>
        <span className={`run-best ${isNew ? "new" : ""}`}>
          <Icon name={isNew ? "star" : "trophy"} size={17} /> {isNew ? "New best" : `Best: ${Math.max(bestBefore, solved)}`}
        </span>
        <p className="small muted">{lead}</p>
        {children}
        <SaveNudge what="your best score" back="/runs" />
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
      {rating !== undefined && (
        <div className="run-stat">
          <b>{rating}</b>
          <span>Rating</span>
        </div>
      )}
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
  // every finished puzzle of this run, so you can go back and look at it (and ask the coach)
  const [log, setLog] = useState<HistoryEntry[]>([]);
  // looking back at an item of the trail; `coach` opens the coach with it
  const [reviewing, setReviewingState] = useState<{ i: number; coach: boolean } | null>(null);
  const setReviewing = (i: number | null, coach = false) => setReviewingState(i === null ? null : { i, coach });
  const phone = useIsPhone();
  // a new run starts with an empty trail
  const startRun = () => {
    setLog([]);
    setReviewing(null);
    run.start();
  };
  // the current puzzle is over (true: solved): its result, Coach and Next stay up until "Next"
  const [done, setDone] = useState<boolean | null>(null);
  const waiting = done !== null;
  const cur = run.current;
  const judge = useMemo(() => (cur ? makeLocalJudge(cur) : null), [cur]);
  const played = useRef<string[]>([]);
  useEffect(() => {
    played.current = [];
    setDone(null);
  }, [cur]);

  if (run.stage === "intro")
    return (
      <RunIntro
        icon="target"
        title="Puzzle Run"
        rules={[
          { icon: LIFE, text: "You have 3 lives. A wrong move costs one." },
          { icon: "zap", text: "The first dozen are very easy. Then they get harder, slowly." },
          { icon: "shield", text: "Just practice: your PLO doesn't change." },
        ]}
        best={run.bestNow}
        onStart={startRun}
        loading={!bank && !error}
        error={error}
      />
    );
  const review =
    reviewing !== null && log[reviewing.i] ? (
      <PuzzleReview
        e={log[reviewing.i]}
        coach={reviewing.coach}
        backLabel={run.stage === "over" ? "Back to the result" : "Back to the run"}
        onBack={() => setReviewing(null)}
        trail={<RunTrail log={log} active={reviewing.i} onOpen={(i) => setReviewing(i)} />}
      />
    ) : null;
  if (run.stage === "over" || !cur || !judge)
    return (
      review ?? <RunOver type="puzzle" solved={run.solved} bestBefore={run.bestBefore} onAgain={startRun} unit={run.solved === 1 ? "puzzle solved" : "puzzles solved"}>
        {log.length > 0 && <RunTrail log={log} onOpen={(i) => setReviewing(i)} title="Look back at this run" />}
      </RunOver>
    );

  const solver = solverSide(cur.fen, cur.setup);
  const out = run.lives === 0;
  const missed = phase === "review" || phase === "failed";
  // "White to move" shows once, by the board; the panel only speaks up for a result
  const verdict: { tone: "good" | "bad"; title: string; sub?: string } | null =
    phase === "solved"
      ? { tone: "good", title: "Solved" }
      : missed
        ? { tone: "bad", title: out ? "Out of lives" : "Not this one", sub: phase === "review" ? "Watch the right line on the board." : out ? "That was your last life." : "That costs one life." }
        : null;
  const solvedNow = run.solved + (done ? 1 : 0);
  const nextBtn = (
    <button className="btn primary" onClick={() => (done ? run.solve() : out ? run.finish() : run.advance())}>
      {out && !done ? "See result" : "Next"} <Icon name="forward" />
    </button>
  );
  // once this puzzle is over (right or wrong), the coach can talk about it
  const coachBtn = waiting && (
    <button className="btn" onClick={() => setReviewing(log.length - 1, true)} title="Ask the coach about this puzzle">
      <Icon name="coach" /> Coach
    </button>
  );
  // the puzzle before this one (once this one is over it is in the log too, so skip it)
  const prevIdx = log.length - (waiting ? 2 : 1);
  const lookBack = prevIdx >= 0 && (
    <button className="btn run-back" onClick={() => setReviewing(prevIdx)} title="Look at the puzzle before this one again">
      <Icon name="back" /> Previous
    </button>
  );
  const gameLink = waiting && cur.gameUrl && (
    <a className="small muted run-link" href={cur.gameUrl} target="_blank" rel="noreferrer">
      See the game this came from
    </a>
  );

  const board = (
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
        const entry: HistoryEntry = { kind: "puzzle", source: "run", at: Date.now(), correct: ok, rating: cur.rating, puzzleId: cur.id, fen: cur.fen, setup: cur.setup, line: cur.solution, played: [...played.current] };
        recordHistory(entry);
        setLog((l) => [...l, { ...entry, id: `run-${l.length}` }]);
        if (!ok) run.miss();
        setDone(ok);
      }}
    />
  );

  const live = phone ? (
      <PlayPhone
        bar={
          <RunBar
            title={`Puzzle ${run.count}`}
            sub={`Rated ${cur.rating}`}
            stats={[
              { label: "Solved", value: solvedNow, good: true },
              { label: "Best", value: Math.max(run.bestBefore, solvedNow) },
            ]}
            lives={<Lives left={run.lives} />}
          />
        }
        stage={board}
        status={
          verdict ? (
            <PhoneStatus tone={verdict.tone} icon={verdict.tone === "good" ? "correct" : "wrong"} title={verdict.title} sub={verdict.sub}
              action={
                waiting && (
                  <>
                    {coachBtn}
                    {nextBtn}
                  </>
                )
              }
            />
          ) : (
            <PhoneStatus tone="plain" lead={<TurnChip side={solver} />} action={<ArrowToggle label />} />
          )
        }
      >
        <div className="pm-actions">
          {lookBack}
          <span className="grow" />
          <button className="btn ghost small" onClick={run.finish}>
            <Icon name="flag" size={16} /> End run
          </button>
        </div>
        {log.length > 0 && <RunTrail log={log} onOpen={(i) => setReviewing(i)} />}
        {gameLink}
      </PlayPhone>
    ) : (
    <RunShell
      stage={
        <>
          {board}
          <div className="ws-controls play-ctl">
            <TurnChip side={solver} />
            <span className="meta">Puzzle {run.count}</span>
            <span className="meta">Rated {cur.rating}</span>
          </div>
        </>
      }
      panel={
        <Panel
          head={<PanelHead kicker={{ to: "/runs", label: "Runs" }} icon="target" title="Puzzle Run" meta={<Lives left={run.lives} />} />}
          foot={
            <>
              {lookBack}
              {coachBtn}
              {waiting ? (
                nextBtn
              ) : (
                <button className="btn" onClick={run.finish}>
                  <Icon name="flag" /> End run
                </button>
              )}
            </>
          }
        >
          {verdict && (
            <Note tone={verdict.tone} icon={verdict.tone === "good" ? "correct" : "wrong"} title={verdict.title}>
              {verdict.sub && <div className="small">{verdict.sub}</div>}
            </Note>
          )}
          <RunStats solved={solvedNow} best={run.bestBefore} />
          {log.length > 0 && <RunTrail log={log} onOpen={(i) => setReviewing(i)} title="Look back and ask the coach" />}
          {gameLink}
        </Panel>
      }
    />
  );

  // Looking back keeps the live puzzle mounted (hidden), so "Back to the run" returns to exactly
  // where you were: mid-puzzle, or on the result with Coach and Next.
  return (
    <>
      {review}
      <div style={{ display: review ? "none" : "contents" }}>{live}</div>
    </>
  );
}

/** The items finished in this run: tap one to look at it again (and ask the coach about it). */
export function RunTrail({ log, onOpen, active, title = "This run" }: { log: HistoryEntry[]; onOpen: (i: number) => void; active?: number; title?: string }) {
  return (
    <div className="run-trail">
      <span className="section-label">{title}</span>
      <div className="run-trail-row" role="list">
        {log.map((e, i) => (
          <button
            key={i}
            role="listitem"
            className={`run-trail-dot ${e.correct ? "ok" : "bad"} ${active === i ? "active" : ""}`}
            onClick={() => onOpen(i)}
            title={`${e.kind === "puzzle" ? "Puzzle" : "Position"} ${i + 1}: ${e.correct ? "right" : "missed"}. Tap to look at it again.`}
            aria-label={`${e.kind === "puzzle" ? "Puzzle" : "Position"} ${i + 1}, ${e.correct ? "right" : "missed"}`}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}

/** What the coach knows about a puzzle. `live`: the student is still solving it, so hints only. */
export function puzzleCoachContext(p: { fen: string; setup: string; solution?: string[]; line?: string[] }, where: string, live: boolean) {
  const start = applySetup(p.fen, p.setup);
  const line = p.solution ?? p.line ?? [];
  const sans = uciLineToSan(start, line, 12);
  const solver = solverSide(p.fen, p.setup) === "white" ? "White" : "Black";
  return {
    activity: `Solving a tactics puzzle in ${where}. The student plays ${solver}.`,
    fen: start,
    notes: live
      ? `The puzzle's solution is: ${sans.join(" ")}. The student is still solving it: give a hint (what to look at, which piece or idea) and do NOT say the solution moves unless the student clearly asks for the answer. Don't put the solution in a LINE.`
      : `The puzzle's solution is: ${sans.join(" ")}. The student already played this puzzle and wants to understand it.`,
  };
}

function applySetup(fen: string, setup: string): string {
  if (!setup) return fen;
  try {
    const g = new Chess(fen);
    g.move({ from: setup.slice(0, 2), to: setup.slice(2, 4), promotion: setup[4] });
    return g.fen();
  } catch {
    return fen;
  }
}
