import "../styles/pages/middlegame.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { MIDDLEGAME_LESSONS, type Lesson } from "../data/middlegame";
import { ARROW, Board } from "../components/Board";
import { EvalBar } from "../components/EvalBar";
import { BreakdownPanel, Markdown } from "../components/Panels";
import { CoachSheet, Kicker, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import type { CoachAsk } from "../components/CoachChat";
import { Icon, IconBadge } from "../components/Icon";
import { useAnalysis, useArrowKeys, useEngine } from "../lib/hooks";
import { complete } from "../lib/progress";
import { playMoveSound, sounds } from "../lib/sound";

export function LessonPage() {
  const { id } = useParams();
  const lesson = MIDDLEGAME_LESSONS.find((l) => l.id === id);
  if (!lesson) {
    return (
      <div className="center-page">
        <div className="card result-card">
          <IconBadge name="warning" size={56} tone="neutral" />
          <h2>We couldn't find this lesson</h2>
          <p className="muted small">The link may be out of date. Pick a lesson from the middlegame list instead.</p>
          <Kicker to="/middlegame" label="Middlegame lessons" />
        </div>
      </div>
    );
  }
  return <LessonView key={lesson.id} lesson={lesson} />;
}

type Status = "idle" | "wrong" | "solved";

function LessonView({ lesson }: { lesson: Lesson }) {
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);
  const step = lesson.steps[stepIdx];
  const [fen, setFen] = useState(step.fen);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [playedSan, setPlayedSan] = useState<string | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [solved, setSolved] = useState<Set<number>>(new Set());
  const [finishedXp, setFinishedXp] = useState<number | null>(null);
  const [breakdownOpen, setBreakdownOpen] = useState(Boolean(step.breakdown));
  const [breakdownDetails, setBreakdownDetails] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);
  const engine = useEngine();
  const { analysis } = useAnalysis(engine, fen, { multipv: 1, depth: 16 });

  /** Pending "take back the wrong move" timer — cancelled when the step changes so it can't reset the board to an old position. */
  const revertTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(revertTimer.current), []);

  const exercises = useMemo(() => lesson.steps.map((s, i) => (s.task || s.choice ? i : -1)).filter((i) => i >= 0), [lesson]);
  const turn = new Chess(step.fen).turn() === "w" ? "white" : "black";
  const orientation = step.orientation ?? (step.task ? turn : "white");
  const isExercise = Boolean(step.task || step.choice);
  /** The exercise on this step is still open: hide the evaluation so it doesn't give the answer away. */
  const exerciseOpen = isExercise && !solved.has(stepIdx);
  const taskOpen = Boolean(step.task) && status !== "solved";
  const isLast = stepIdx === lesson.steps.length - 1;
  const solvedCount = exercises.filter((i) => solved.has(i)).length;
  const allSolved = solvedCount >= exercises.length;
  const correctChoice = step.choice?.options.findIndex((o) => o.correct) ?? -1;

  function goTo(i: number) {
    if (i < 0 || i >= lesson.steps.length || i === stepIdx) return;
    // Reset everything in the same update as the step change, so the board never
    // shows the previous step's position under the new step's arrows.
    const s = lesson.steps[i];
    const wasSolved = solved.has(i);
    window.clearTimeout(revertTimer.current);
    setStepIdx(i);
    setFen(s.fen);
    setLastMove(null);
    setStatus(wasSolved ? "solved" : "idle");
    setPlayedSan(null);
    // a solved multiple-choice question stays answered when you come back to it
    setPicked(wasSolved && s.choice ? s.choice.options.findIndex((o) => o.correct) : null);
    setShowHint(false);
    setBreakdownOpen(Boolean(s.breakdown));
    setBreakdownDetails(false);
  }

  useArrowKeys({ left: () => goTo(stepIdx - 1), right: () => goTo(stepIdx + 1) });

  function markSolved() {
    setSolved((s) => new Set(s).add(stepIdx));
  }

  function onMove(from: Square, to: Square, promotion?: string): boolean {
    if (!step.task || status === "solved") return false;
    const g = new Chess(fen);
    let san: string;
    try {
      san = g.move({ from, to, promotion }).san;
    } catch {
      return false;
    }
    setFen(g.fen());
    setLastMove([from, to]);
    setPlayedSan(san);
    playMoveSound(san);
    if (step.task.solutions.includes(san)) {
      setStatus("solved");
      markSolved();
      setTimeout(() => sounds.success(), 150);
    } else {
      setStatus("wrong");
      setTimeout(() => sounds.wrong(), 150);
      const startFen = step.fen;
      window.clearTimeout(revertTimer.current);
      revertTimer.current = window.setTimeout(() => {
        setFen(startFen);
        setLastMove(null);
      }, 900);
    }
    return true;
  }

  function choose(i: number) {
    if (!step.choice || picked !== null) return;
    setPicked(i);
    if (step.choice.options[i].correct) {
      markSolved();
      sounds.success();
    } else sounds.wrong();
  }

  function finish() {
    const xp = complete(`lesson:${lesson.id}`, 50);
    setFinishedXp(xp);
    sounds.success();
  }

  function ask(text: string, context?: CoachAsk["context"]) {
    setAutoAsk({ id: Date.now(), text, context });
    setCoachOpen(true);
  }

  // ---- board decorations
  const arrows: Arrow[] = (step.arrows ?? []).map(([f, t, c]) => ({
    startSquare: f,
    endSquare: t,
    color: c === "red" ? ARROW.threat : c === "green" ? ARROW.best : (c ?? ARROW.idea),
  }));
  if (showHint && step.task && status !== "solved" && analysis?.bestMove && fen === step.fen) {
    arrows.push({ startSquare: analysis.bestMove.slice(0, 2), endSquare: analysis.bestMove.slice(2, 4), color: ARROW.idea });
  }
  const highlights = Object.fromEntries((step.highlight ?? []).map((s) => [s, { boxShadow: "inset 0 0 0 4px rgba(255, 200, 0, 0.75)" }]));

  // ---- "who's better" section: after the exercise is solved, or always on steps without one
  const breakdownAvailable = !exerciseOpen;

  // ---- the one primary action
  // While an exercise is unanswered, moving on is a "Skip" (grey); once solved it's the green "Next".
  // On the last step with unsolved exercises, the next step is to go back to the first unsolved one.
  const firstUnsolved = exercises.find((i) => !solved.has(i));
  let primary;
  if (!isLast) {
    primary = exerciseOpen ? (
      <button className="btn" onClick={() => goTo(stepIdx + 1)}>
        Skip <Icon name="forward" />
      </button>
    ) : (
      <button className="btn primary" onClick={() => goTo(stepIdx + 1)}>
        Next <Icon name="forward" />
      </button>
    );
  } else if (finishedXp === null && !allSolved && firstUnsolved !== undefined && firstUnsolved !== stepIdx) {
    primary = (
      <button className="btn primary" onClick={() => goTo(firstUnsolved)}>
        <Icon name="target" /> Go to step {firstUnsolved + 1}
      </button>
    );
  } else if (finishedXp === null) {
    primary = (
      <button className="btn primary" onClick={finish} disabled={!allSolved}>
        <Icon name="check" /> Finish lesson
      </button>
    );
  } else {
    primary = (
      <button className="btn primary" onClick={() => navigate("/middlegame")}>
        All lessons
      </button>
    );
  }

  const head = (
    <PanelHead
      kicker={{ to: "/middlegame", label: "Middlegame" }}
      meta={
        <span className="meta mg-step-count">
          Step {stepIdx + 1} of {lesson.steps.length}
          {exercises.length > 0 && ` · ${solvedCount}/${exercises.length} solved`}
        </span>
      }
      icon={lesson.icon}
      title={<span className="mg-lesson-title">{lesson.title}</span>}
    />
  );

  const foot = (
    <>
      <button className="btn icon-only mg-foot-back" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)} aria-label="Previous step" title="Previous step">
        <Icon name="back" />
      </button>
      {primary}
    </>
  );

  const controls = (
    <div className="mg-controls">
      <button className="btn ghost icon-only" disabled={stepIdx === 0} onClick={() => goTo(stepIdx - 1)} aria-label="Previous step" title="Previous step">
        <Icon name="prev" />
      </button>
      <div className="mg-dots" role="tablist" aria-label="Lesson steps">
        {lesson.steps.map((s, i) => {
          const ex = Boolean(s.task || s.choice);
          return (
            <button
              key={i}
              role="tab"
              aria-selected={i === stepIdx}
              className={`mg-dot ${i === stepIdx ? "is-active" : ""} ${solved.has(i) ? "is-solved" : ""} ${ex ? "is-exercise" : ""}`}
              onClick={() => goTo(i)}
              title={`${i + 1}. ${s.title}${ex ? (solved.has(i) ? " (solved)" : " (exercise)") : ""}`}
              aria-label={`Step ${i + 1}: ${s.title}`}
            >
              <span />
            </button>
          );
        })}
      </div>
      <button className="btn ghost icon-only" disabled={isLast} onClick={() => goTo(stepIdx + 1)} aria-label="Next step" title="Next step">
        <Icon name="next" />
      </button>
    </div>
  );

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      evalBar={exerciseOpen ? undefined : <EvalBar score={analysis?.lines[0]?.score} orientation={orientation} />}
      board={
        <Board
          fen={fen}
          orientation={orientation}
          onMove={onMove}
          movable={taskOpen ? turn : "none"}
          arrows={taskOpen ? arrows.filter((a) => a.color === ARROW.idea) : arrows}
          highlights={highlights}
          lastMove={lastMove}
        />
      }
      controls={controls}
      panel={
        <Panel className="mg-lesson" head={head} foot={foot}>
          {isLast && finishedXp === null && !allSolved && (
            <Note tone="info" icon="target" title="Almost there">
              Solve every exercise to finish ({solvedCount} of {exercises.length} done).
            </Note>
          )}
          <div className="mg-step-text">
            <h3 className="mg-step-title">{step.title}</h3>
            <Markdown text={step.text} />
          </div>

          {step.task && (
            <div className="mg-task">
              <div className="mg-task-prompt">
                <Icon name="target" size={18} />
                <span className="grow">{step.task.prompt}</span>
              </div>
              {status !== "solved" && (
                <div className="row between">
                  <span className="small muted">{status === "wrong" ? "Try another move." : `Your move: play it on the board for ${turn === "white" ? "White" : "Black"}.`}</span>
                  {!showHint && (
                    <button className="btn small ghost" onClick={() => setShowHint(true)}>
                      <Icon name="hint" size={16} /> Hint
                    </button>
                  )}
                </div>
              )}
              {showHint && status !== "solved" && (
                <Note tone="info" icon="hint" title="Hint">
                  <span className="small">{step.task.hint}</span>
                </Note>
              )}
              {status === "wrong" && (
                <Note tone="bad" icon="wrong" title="Not quite">
                  <span className="small">That's not the move we're looking for. Try again.</span>
                </Note>
              )}
              {status === "solved" && (
                <Note tone="good" icon="correct" title="Correct!">
                  <Markdown text={step.task.success} />
                  <div className="row">
                    <button
                      className="btn small"
                      onClick={() =>
                        ask(playedSan ? `Why is ${playedSan} the right move here?` : "Why is this the right move here?", {
                          fen: step.fen,
                          analysis: null,
                        })
                      }
                    >
                      <Icon name="coach" size={16} /> Why?
                    </button>
                  </div>
                </Note>
              )}
            </div>
          )}

          {step.choice && (
            <div className="mg-task">
              <div className="mg-task-prompt">
                <Icon name="help" size={18} />
                <span className="grow">{step.choice.question}</span>
              </div>
              {picked === null && !solved.has(stepIdx) && <span className="small muted">Pick one answer.</span>}
              <div className="mg-options">
                {step.choice.options.map((o, i) => {
                  const state = picked !== null ? (i === correctChoice ? "is-correct" : i === picked ? "is-wrong" : "is-dim") : "";
                  return (
                    <button key={i} className={`mg-option ${state}`} onClick={() => choose(i)} disabled={picked !== null}>
                      <span className="mg-option-letter">{String.fromCharCode(65 + i)}</span>
                      <span className="grow">{o.text}</span>
                      {state === "is-correct" && <Icon name="correct" size={18} />}
                      {state === "is-wrong" && <Icon name="wrong" size={18} />}
                    </button>
                  );
                })}
              </div>
              {picked !== null && (
                <Note tone={picked === correctChoice ? "good" : "bad"} icon={picked === correctChoice ? "correct" : "wrong"} title={picked === correctChoice ? "Correct!" : "Not quite"}>
                  <span className="small">{step.choice.explanation}</span>
                  {picked !== correctChoice && (
                    <div className="row">
                      <button className="btn small" onClick={() => setPicked(null)}>
                        <Icon name="restart" size={16} /> Try again
                      </button>
                    </div>
                  )}
                </Note>
              )}
            </div>
          )}

          {breakdownAvailable && (
            <section className="mg-breakdown">
              <button className="disclosure-head" onClick={() => setBreakdownOpen((o) => !o)} aria-expanded={breakdownOpen}>
                <Icon name="scale" size={16} />
                <span className="grow">Who's better and why</span>
              </button>
              {breakdownOpen && (
                <div className="mg-breakdown-body">
                  <BreakdownPanel fen={fen} analysis={analysis} compact={!breakdownDetails} />
                  <button className="btn ghost small" onClick={() => setBreakdownDetails((d) => !d)}>
                    <Icon name={breakdownDetails ? "hide" : "show"} size={16} /> {breakdownDetails ? "Hide details" : "Show details"}
                  </button>
                </div>
              )}
            </section>
          )}

          {isLast && finishedXp === null && allSolved && (
            <Note tone="info" icon="endgames" title="Last step">
              <span className="small">Press Finish lesson to collect your XP.</span>
            </Note>
          )}
          {finishedXp !== null && (
            <Note tone="win" icon="trophy" title={`Lesson complete: +${finishedXp} XP`}>
              <span className="small">Nice work. Pick another lesson, or try the quiz.</span>
            </Note>
          )}
        </Panel>
      }
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          autoAsk={autoAsk}
          resetKey={`${lesson.id}-${stepIdx}`}
          getContext={() => ({
            activity: `Middlegame lesson "${lesson.title}", step "${step.title}"${exerciseOpen ? ". The student is trying to solve an exercise, so give hints rather than the answer unless asked" : ""}`,
            fen,
            analysis: exerciseOpen ? null : analysis,
            notes: step.text + (step.task ? ` Exercise: ${step.task.prompt}` : "") + (step.choice ? ` Question: ${step.choice.question}` : ""),
          })}
          suggestions={["Explain this position simply", "What's the plan for White?", "What's the plan for Black?", "Give me a hint"]}
        />
      }
    />
  );
}
