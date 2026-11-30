import "../styles/pages/runs.css";
import { useEffect, useMemo, useState } from "react";
import { loadPracticePositions, type PositionItem } from "../lib/banks";
import { Note, Panel, PanelHead } from "../components/Workspace";
import { Icon } from "../components/Icon";
import { PositionPick, type PickSide, type PickVerdict } from "../components/PositionPick";
import { ArrowToggle } from "../components/ArrowToggle";
import { PhoneStatus, PickLayoutToggle, PlayPhone, RunBar, useIsPhone, usePickLayout } from "../components/PlayPhone";
import { Lives, RunIntro, RunOver, RunShell, RunStats, RunTrail, useRun } from "./PuzzleRunPage";
import { recordHistory, type HistoryEntry } from "../lib/history";
import { PositionReview } from "./HistoryPage";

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
  // looking back at an item of the trail; `coach` opens the coach with it
  const [reviewing, setReviewingState] = useState<{ i: number; coach: boolean } | null>(null);
  const setReviewing = (i: number | null, coach = false) => setReviewingState(i === null ? null : { i, coach });
  const phone = useIsPhone();
  const [layout, setLayout] = usePickLayout();
  // a new run starts with an empty trail
  const startRun = () => {
    setLog([]);
    setReviewing(null);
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
  if (reviewing !== null && log[reviewing.i])
    return (
      <PositionReview
        e={log[reviewing.i]}
        coach={reviewing.coach}
        backLabel={run.stage === "over" ? "Back to the result" : "Back to the run"}
        onBack={() => setReviewing(null)}
        trail={<RunTrail log={log} active={reviewing.i} onOpen={(i) => setReviewing(i)} />}
      />
    );
  if (run.stage === "over" || !cur)
    return (
      <RunOver type="position" solved={run.solved} bestBefore={run.bestBefore} onAgain={startRun} unit={run.solved === 1 ? "position solved" : "positions solved"}>
        {log.length > 0 && <RunTrail log={log} onOpen={(i) => setReviewing(i)} title="Look back at this run" />}
      </RunOver>
    );

  const left = swapped ? cur.b : cur.a;
  const right = swapped ? cur.a : cur.b;
  const answer: PickSide = (cur.answer === "a") !== swapped ? "left" : "right";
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

  const stage = (
    <PositionPick
      key={cur.id}
      left={left}
      right={right}
      forSide={cur.forSide}
      onPick={onPick}
      verdict={verdict}
      layout={phone ? layout : "row"}
    />
  );
  const solvedNow = run.solved + (right_ ? 1 : 0);
  const verdictTitle = right_ ? "Correct" : out ? "Out of lives" : "Not this one";
  const why = (cur.concept || explanation) && (
    <>
      {cur.concept && <b>{cur.concept.replace(/\.$/, "")}. </b>}
      {explanation}
    </>
  );
  const nextBtn = (
    <button className="btn primary" onClick={next}>
      {out && !right_ ? "See result" : "Next"} <Icon name="forward" />
    </button>
  );
  // once you have picked (right or wrong), the coach can talk about this pair
  const coachBtn = verdict && (
    <button className="btn" onClick={() => setReviewing(log.length - 1, true)} title="Ask the coach about these two positions">
      <Icon name="coach" /> Coach
    </button>
  );
  // the pair before this one (once this one is answered it is in the log too, so skip it)
  const prevIdx = log.length - (verdict ? 2 : 1);
  const lookBack = prevIdx >= 0 && (
    <button className="btn run-back" onClick={() => setReviewing(prevIdx)} title="Look at the positions before these again">
      <Icon name="back" /> Previous
    </button>
  );
  const gameLink = verdict && cur.gameUrl && (
    <a className="small muted run-link" href={cur.gameUrl} target="_blank" rel="noreferrer">
      See the game this came from
    </a>
  );

  if (phone)
    return (
      <PlayPhone
        kind="pick"
        layout={layout}
        bar={
          <RunBar
            title={`Position ${run.count}`}
            sub={cur.rating ? `Rated ${cur.rating}` : undefined}
            stats={[
              { label: "Solved", value: solvedNow, good: true },
              { label: "Best", value: Math.max(run.bestBefore, solvedNow) },
            ]}
            lives={<Lives left={run.lives} />}
          />
        }
        stage={stage}
        status={
          verdict ? (
            <PhoneStatus
              tone={right_ ? "good" : "bad"}
              icon={right_ ? "correct" : "wrong"}
              title={verdictTitle}
              action={
                <>
                  {coachBtn}
                  {nextBtn}
                </>
              }
            />
          ) : (
            <PhoneStatus tone="plain" lead={<PickLayoutToggle layout={layout} onChange={setLayout} />} action={<ArrowToggle label />} />
          )
        }
      >
        {verdict && why && <p className="pm-why">{why}</p>}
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
    );

  return (
    <RunShell
      pick
      stage={stage}
      panel={
        <Panel
          head={<PanelHead kicker={{ to: "/runs", label: "Runs" }} icon="scale" title="Position Run" meta={<Lives left={run.lives} />} />}
          foot={
            <>
              {lookBack}
              {coachBtn}
              {verdict ? (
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
            <Note tone={right_ ? "good" : "bad"} icon={right_ ? "correct" : "wrong"} title={verdictTitle}>
              {why && <div className="small">{why}</div>}
            </Note>
          )}
          <RunStats solved={solvedNow} rating={cur.rating} best={run.bestBefore} />
          {log.length > 0 && <RunTrail log={log} onOpen={(i) => setReviewing(i)} title="Look back and ask the coach" />}
          {gameLink}
        </Panel>
      }
    />
  );
}
