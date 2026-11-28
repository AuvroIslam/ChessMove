import "../styles/pages/runs.css";
import { useEffect, useMemo, useState } from "react";
import { loadPracticePositions, type PositionItem } from "../lib/banks";
import { CoachSheet, Note, Panel, PanelHead } from "../components/Workspace";
import { Icon } from "../components/Icon";
import { PositionPick, type PickSide, type PickVerdict } from "../components/PositionPick";
import { Lives, RunIntro, RunOver, RunShell, RunStats, RunTrail, useRun } from "./PuzzleRunPage";
import { recordHistory, type HistoryEntry } from "../lib/history";
import { PositionReview, positionCoachContext } from "./HistoryPage";

export function PositionRunPage() {
  const [bank, setBank] = useState<PositionItem[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    loadPracticePositions()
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

  const run = useRun(bank, "position");
  const cur = run.current;
  const [log, setLog] = useState<HistoryEntry[]>([]);
  const [reviewing, setReviewing] = useState<number | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  // a new run starts with an empty trail
  const startRun = () => {
    setLog([]);
    setReviewing(null);
    setCoachOpen(false);
    run.start();
  };
  // show A and B on random sides, so the answer isn't always on the left
  const swapped = useMemo(() => (cur ? Math.random() < 0.5 : false), [cur]);
  const [verdict, setVerdict] = useState<PickVerdict | null>(null);
  useEffect(() => setVerdict(null), [cur]);

  if (run.stage === "intro")
    return (
      <RunIntro
        icon="scale"
        title="Position Run"
        rules={[
          { icon: "scale", text: "Two positions. Tap the one that is better." },
          { icon: "zap", text: "You have 3 lives. The first dozen are very easy, then they get harder slowly." },
          { icon: "shield", text: "Just practice: your PLO doesn't change." },
        ]}
        best={run.bestNow}
        onStart={startRun}
        loading={!bank && !error}
        error={error}
      />
    );
  if (reviewing !== null && log[reviewing])
    return (
      <PositionReview
        e={log[reviewing]}
        backLabel={run.stage === "over" ? "Back to the result" : "Back to the run"}
        onBack={() => setReviewing(null)}
        trail={<RunTrail log={log} active={reviewing} onOpen={setReviewing} />}
      />
    );
  if (run.stage === "over" || !cur)
    return (
      <RunOver type="position" solved={run.solved} bestBefore={run.bestBefore} onAgain={startRun} unit={run.solved === 1 ? "position right" : "positions right"}>
        {log.length > 0 && <RunTrail log={log} onOpen={setReviewing} title="Look back at this run" />}
      </RunOver>
    );

  const left = swapped ? cur.b : cur.a;
  const right = swapped ? cur.a : cur.b;
  const answer: PickSide = (cur.answer === "a") !== swapped ? "left" : "right";
  const sideName = cur.forSide === "white" ? "White" : "Black";
  const label = { A: swapped ? "Position 2" : "Position 1", B: swapped ? "Position 1" : "Position 2" };
  const explanation = (cur.explanation ?? "").replace(/\b([AB])\b/g, (m) => label[m as "A" | "B"]);
  const right_ = verdict && verdict.picked === verdict.answer;
  const out = run.lives === 0;

  function onPick(side: PickSide) {
    if (verdict) return;
    setVerdict({ picked: side, answer });
    if (cur) {
      const entry: HistoryEntry = { kind: "position", source: "run", at: Date.now(), correct: side === answer, rating: cur.rating ?? 0, left, right, forSide: cur.forSide, picked: side, answer, explanation };
      recordHistory(entry);
      setLog((l) => [...l, { ...entry, id: `run-${l.length}` }]);
    }
    if (side !== answer) run.miss();
  }
  function next() {
    if (right_) run.solve();
    else if (out) run.finish();
    else run.advance();
  }

  return (
    <RunShell
      pick
      stage={<PositionPick key={cur.id} left={left} right={right} forSide={cur.forSide} onPick={onPick} verdict={verdict} />}
      panel={
        <>
        <Panel
          head={<PanelHead kicker={{ to: "/runs", label: "Runs" }} icon="scale" title="Position Run" meta={<Lives left={run.lives} />} sub="Practice only. Get as many right as you can." />}
          foot={
            verdict ? (
              <button className="btn primary" onClick={next}>
                {out && !right_ ? "See result" : "Next position"} <Icon name="forward" />
              </button>
            ) : (
              <button className="btn" onClick={run.finish}>
                <Icon name="flag" /> End run
              </button>
            )
          }

        >
          {!verdict ? (
            <Note tone="good" icon="hand" title="Your pick">
              <div className="small">Which position is better for {sideName}? Tap that board.</div>
            </Note>
          ) : (
            <Note tone={right_ ? "good" : "bad"} icon={right_ ? "correct" : "wrong"} title={right_ ? "Correct" : out ? "Out of lives" : "Not this one"}>
              {(cur.concept || explanation) && (
                <div className="small">
                  {cur.concept && <b>{cur.concept.replace(/\.$/, "")}. </b>}
                  {explanation}
                </div>
              )}
            </Note>
          )}
          <RunStats solved={run.solved + (right_ ? 1 : 0)} rating={cur.rating} best={run.bestBefore} />
          <button className="btn pr-coach" onClick={() => setCoachOpen(true)}>
            <Icon name="coach" size={22} /> Ask the coach
          </button>
          {log.length > 0 && <RunTrail log={log} onOpen={setReviewing} />}
          {verdict && cur.gameUrl && (
            <a className="small muted run-link" href={cur.gameUrl} target="_blank" rel="noreferrer">
              See the game this came from
            </a>
          )}
        </Panel>
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          resetKey={cur.id}
          greeting={verdict ? "Ask me why one position is better than the other." : "Not sure? Ask me what to compare. I'll help you look without giving the answer away, unless you ask for it."}
          suggestions={verdict ? ["Why is that one better?", "What should I have noticed?"] : ["What should I compare first?", "Give me a hint", "Just tell me the answer"]}
          getContext={() =>
            positionCoachContext(
              { left, right, forSide: cur.forSide, answer, picked: verdict?.picked, correct: verdict ? verdict.picked === verdict.answer : undefined, explanation },
              undefined,
              !verdict,
            )
          }
        />
        </>
      }
    />
  );
}
