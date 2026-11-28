// Look again at a puzzle or position you played (from the profile's "Recent puzzles").
// Puzzles: step through the right line, see where your move went wrong, try it again, or open any
// step on the analysis board. Positions: both boards with the answer marked and the engine's view.
import "../styles/pages/runs.css";
import "../styles/pages/history.css";
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { Arrow } from "react-chessboard";
import { ARROW, Board } from "../components/Board";
import { MiniBoard } from "../components/MiniBoard";
import { PuzzleBoard, makeLocalJudge, solverSide } from "../components/PuzzleBoard";
import { TurnChip } from "../components/TurnChip";
import { Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import { Icon } from "../components/Icon";
import { getHistoryEntry, type HistoryEntry } from "../lib/history";
import { useAuth } from "../lib/auth";
import { applyUci } from "../lib/chessUtils";
import { useArrowKeys, useEngine } from "../lib/hooks";
import { describeScore, formatScore } from "../lib/chessUtils";
import type { Score } from "../lib/engine";
import { when } from "../components/HistoryList";

export function HistoryPage() {
  const { id = "" } = useParams();
  const { user, loading } = useAuth();
  const [entry, setEntry] = useState<HistoryEntry | null | "missing">(null);
  // after a reload, wait until the sign-in is restored: the entry is stored under your uid
  const uid = user?.uid ?? null;
  useEffect(() => {
    if (loading || (!uid && !id.startsWith("local-"))) return;
    let alive = true;
    setEntry(null);
    getHistoryEntry(id).then((e) => alive && setEntry(e ?? "missing"));
    return () => {
      alive = false;
    };
  }, [id, uid, loading]);

  if (entry === null) return <div className="center-page muted">Loading…</div>;
  if (entry === "missing")
    return (
      <div className="center-page">
        <div className="card result-card">
          <h2>Can't find that one</h2>
          <p className="muted">It may have been played on another device, or while accounts were offline.</p>
          <Link to="/profile" className="btn">
            <Icon name="back" /> Back to your profile
          </Link>
        </div>
      </div>
    );
  return entry.kind === "puzzle" ? <PuzzleReview e={entry} /> : <PositionReview e={entry} />;
}

function Head({ e }: { e: HistoryEntry }) {
  return (
    <PanelHead
      kicker={{ to: "/profile", label: "Profile" }}
      icon={e.kind === "puzzle" ? "target" : "scale"}
      title={e.kind === "puzzle" ? "Puzzle review" : "Position review"}
      meta={<span className="meta">{e.rating > 0 ? `Rated ${Math.round(e.rating)} · ` : ""}{when(e.at)}</span>}
      sub={e.source === "match" ? "From a ranked match." : e.kind === "puzzle" ? "From a Puzzle Run." : "From a Position Run."}
    />
  );
}

/* ------------------------------------------------------------------ puzzles */

function PuzzleReview({ e }: { e: HistoryEntry }) {
  const fen0 = e.fen ?? "";
  const setup = e.setup ?? "";
  const line = e.line ?? [];
  const solver = solverSide(fen0, setup);
  // positions: [before setup, after setup, after line[0], ...]
  const steps = useMemo(() => {
    const out: { fen: string; last: [string, string] | null; uci?: string }[] = [{ fen: fen0, last: null }];
    let cur = fen0;
    for (const u of [setup, ...line]) {
      if (!u) continue;
      const r = applyUci(cur, u);
      if (!r) break;
      cur = r.fen;
      out.push({ fen: cur, last: [u.slice(0, 2), u.slice(2, 4)], uci: u });
    }
    return out;
  }, [fen0, setup, line]);
  // where the solver went wrong: the first solver move that differs from the line
  const miss = useMemo(() => {
    const played = e.played ?? [];
    for (let i = 0; i < played.length; i++) {
      const right = line[i * 2];
      if (played[i] !== right) return { ply: i * 2, played: played[i], right };
    }
    return null;
  }, [e.played, line]);
  // start on the puzzle position (after the setup move)
  const [step, setStep] = useState(Math.min(1, steps.length - 1));
  const [retry, setRetry] = useState(0);
  const [trying, setTrying] = useState(false);
  useArrowKeys({
    left: () => setStep((s) => Math.max(0, s - 1)),
    right: () => setStep((s) => Math.min(steps.length - 1, s + 1)),
  });

  const cur = steps[step];
  // show the mistake on the step where it was made: the board before the solver's wrong move
  const missStep = miss ? miss.ply + 1 : -1;
  const arrows: Arrow[] = [];
  if (!trying && miss && step === missStep) {
    arrows.push({ startSquare: miss.played.slice(0, 2), endSquare: miss.played.slice(2, 4), color: ARROW.threat });
    if (miss.right) arrows.push({ startSquare: miss.right.slice(0, 2), endSquare: miss.right.slice(2, 4), color: ARROW.best });
  }
  const sideName = solver === "white" ? "White" : "Black";

  return (
    <Workspace
      board={
        trying ? (
          <PuzzleBoard key={retry} fen={fen0} setup={setup} onMove={makeLocalJudge({ fen: fen0, setup, solution: line })} onFinished={() => undefined} />
        ) : (
          <Board fen={cur.fen} orientation={solver} movable="none" lastMove={cur.last} arrows={arrows} />
        )
      }
      controls={
        trying ? (
          <>
            <TurnChip side={solver} />
            <span className="grow" />
            <button className="btn" onClick={() => setRetry((r) => r + 1)}>
              <Icon name="restart" /> Again
            </button>
          </>
        ) : (
          <>
            <TurnChip side={solver} text={`You are ${sideName}`} />
            <span className="grow" />
            <button className="btn icon-only" onClick={() => setStep(0)} disabled={step === 0} aria-label="First" title="First">
              <Icon name="first" />
            </button>
            <button className="btn icon-only" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0} aria-label="Back" title="Back">
              <Icon name="prev" />
            </button>
            <button className="btn icon-only" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))} disabled={step >= steps.length - 1} aria-label="Forward" title="Forward">
              <Icon name="next" />
            </button>
          </>
        )
      }
      panel={
        <Panel
          head={<Head e={e} />}
          foot={
            <>
              <button className="btn primary" onClick={() => setTrying((t) => !t)}>
                <Icon name={trying ? "show" : "restart"} /> {trying ? "Show the answer" : "Try it again"}
              </button>
              <Link className="btn" to={`/analysis?fen=${encodeURIComponent(trying ? steps[Math.min(1, steps.length - 1)].fen : cur.fen)}`}>
                <Icon name="analysis" /> Analyse
              </Link>
            </>
          }
        >
          {e.correct ? (
            <Note tone="good" icon="correct" title="You solved it">
              <div className="small">Step through the line to see it again.</div>
            </Note>
          ) : (
            <Note tone="bad" icon="wrong" title="You missed this one">
              <div className="small">
                {miss ? (
                  <>
                    You played <b>{san(steps[missStep]?.fen ?? steps[0].fen, miss.played)}</b>. The right move was <b>{san(steps[missStep]?.fen ?? steps[0].fen, miss.right)}</b> (green arrow on that step).
                  </>
                ) : (
                  "Step through the right line below."
                )}
              </div>
            </Note>
          )}
          <div className="hist-steps" role="list">
            {steps.slice(1).map((s, i) => {
              const solverMove = i >= 1 && (i - 1) % 2 === 0;
              const before = steps[i].fen;
              // the right move you missed: line[miss.ply] is button i = miss.ply + 1
              const isMiss = Boolean(miss && i === miss.ply + 1);
              return (
                <button key={i} role="listitem" className={`hist-step ${step === i + 1 ? "active" : ""} ${i === 0 ? "setup" : solverMove ? "you" : "them"} ${isMiss ? "miss" : ""}`} onClick={() => setStep(i + 1)}>
                  {i === 0 ? "Their move " : ""}
                  {san(before, s.uci ?? "")}
                </button>
              );
            })}
          </div>
          {e.puzzleId && (
            <a className="muted small hist-src" href={`https://lichess.org/training/${e.puzzleId}`} target="_blank" rel="noreferrer">
              <Icon name="info" size={14} /> Puzzle {e.puzzleId} on Lichess
            </a>
          )}
        </Panel>
      }
    />
  );
}

function san(fen: string, uci?: string): string {
  if (!uci) return "";
  return applyUci(fen, uci)?.san ?? uci;
}

/* ------------------------------------------------------------------ positions */

function PositionReview({ e }: { e: HistoryEntry }) {
  const left = e.left ?? "";
  const right = e.right ?? "";
  const forSide = e.forSide ?? "white";
  const engine = useEngine();
  const [evals, setEvals] = useState<{ left?: Score; right?: Score }>({});
  useEffect(() => {
    if (!engine) return;
    let alive = true;
    (async () => {
      try {
        const l = await engine.analyze(left, { depth: 16 });
        if (alive) setEvals((v) => ({ ...v, left: l.lines[0]?.score }));
        const r = await engine.analyze(right, { depth: 16 });
        if (alive) setEvals((v) => ({ ...v, right: r.lines[0]?.score }));
      } catch {
        /* cancelled */
      }
    })();
    return () => {
      alive = false;
      engine.cancelAll();
    };
  }, [engine, left, right]);
  const sideName = forSide === "white" ? "White" : "Black";

  return (
    <div className="hist-pos">
      <section className="hist-pos-boards">
        {(["left", "right"] as const).map((s) => {
          const fen = s === "left" ? left : right;
          const isAnswer = e.answer === s;
          const isPick = e.picked === s;
          const sc = s === "left" ? evals.left : evals.right;
          return (
            <div key={s} className={`pp-pos ${isAnswer ? "is-right" : isPick ? "is-wrong" : "is-dim"}`}>
              <div className="pp-label">
                <span className="grow">{s === "left" ? "Position 1" : "Position 2"}</span>
                {isAnswer && (
                  <span className="pp-better">
                    <Icon name="correct" size={15} /> Better
                  </span>
                )}
                {isPick && !isAnswer && (
                  <span className="pp-worse">
                    <Icon name="wrong" size={15} /> Your pick
                  </span>
                )}
              </div>
              <MiniBoard fen={fen} orientation={forSide} className="pp-board" />
              <div className="pp-foot">
                {sc ? (
                  <>
                    <b className="num">{formatScore(sc)}</b> <span className="muted">{describeScore(sc)}</span>
                  </>
                ) : (
                  <span className="muted">Engine is checking…</span>
                )}
                <span className="grow" />
                <Link className="btn small" to={`/analysis?fen=${encodeURIComponent(fen)}`}>
                  <Icon name="analysis" size={16} /> Analyse
                </Link>
              </div>
            </div>
          );
        })}
      </section>
      <aside className="hist-pos-side">
        <Panel head={<Head e={e} />}>
          <p className="pp-q">
            Which is better for <TurnChip side={forSide} size="sm" text={sideName} />?
          </p>
          {e.correct ? <Note tone="good" icon="correct" title="You got it right" /> : <Note tone="bad" icon="wrong" title="You picked the other one" />}
          {e.explanation && <p className="small">{e.explanation}</p>}
          <p className="muted small">The engine numbers are from White's side: plus means White is better.</p>
        </Panel>
      </aside>
    </div>
  );
}
