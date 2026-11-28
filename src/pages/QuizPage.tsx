import "../styles/pages/middlegame.css";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BETTER_POSITION_QUIZ, type QuizItem } from "../data/middlegame";
import { BreakdownPanel } from "../components/Panels";
import { MiniBoard } from "../components/MiniBoard";
import { Note, Panel, PanelHead } from "../components/Workspace";
import { Icon, IconBadge } from "../components/Icon";
import { useEngine } from "../lib/hooks";
import { CancelledError, type Score } from "../lib/engine";
import { describeScore, formatScore } from "../lib/chessUtils";
import { complete } from "../lib/progress";
import { sounds } from "../lib/sound";

type Side = "left" | "right";

const ROUND_SIZE = 10;
const SEEN_KEY = "chessmove.quiz.seen";
const ROUND_KEY = "chessmove.quiz.round";
const LEVEL = { 1: "Easy", 2: "Medium", 3: "Hard" } as const;

function readSeen(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    return new Set(raw ? (JSON.parse(raw) as string[]) : []);
  } catch {
    return new Set();
  }
}
function writeSeen(seen: Set<string>) {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify([...seen]));
  } catch {
    /* private window: the round still works, it just won't be remembered */
  }
}
function readRound(): number {
  try {
    return Math.max(1, Number(localStorage.getItem(ROUND_KEY)) || 1);
  } catch {
    return 1;
  }
}
function writeRound(n: number) {
  try {
    localStorage.setItem(ROUND_KEY, String(n));
  } catch {
    /* ignore */
  }
}

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Ten questions the player hasn't seen yet, easiest first. Starts over once the whole bank is done. */
function drawRound(bank: QuizItem[]): QuizItem[] {
  let seen = readSeen();
  let fresh = bank.filter((q) => !seen.has(q.id));
  if (!fresh.length) {
    seen = new Set();
    writeSeen(seen);
    fresh = bank;
  }
  let pick = shuffled(fresh).slice(0, ROUND_SIZE);
  if (pick.length < ROUND_SIZE && bank.length > pick.length) {
    // the last few unseen ones, topped up with old ones
    const ids = new Set(pick.map((q) => q.id));
    pick = pick.concat(shuffled(bank.filter((q) => !ids.has(q.id))).slice(0, ROUND_SIZE - pick.length));
  }
  return pick.sort((x, y) => (x.difficulty ?? 2) - (y.difficulty ?? 2));
}

function scoreTone(s: Score) {
  return s.type === "mate" ? (s.value > 0 ? "w" : "b") : s.value >= 0 ? "w" : "b";
}

function QuizBoard({
  fen,
  label,
  picked,
  correct,
  side,
  orientation,
  evalScore,
  onPick,
}: {
  fen: string;
  label: string;
  picked: Side | null;
  correct: Side;
  side: Side;
  orientation: "white" | "black";
  evalScore?: Score;
  onPick: () => void;
}) {
  const state = picked ? (correct === side ? "is-right" : picked === side ? "is-wrong" : "is-dim") : "";
  const toMove = fen.split(" ")[1] === "b" ? "Black" : "White";
  return (
    <div className={`qz-pos ${state}`}>
      <div className="qz-pos-label">
        <span className="grow">{label}</span>
        {picked === side && (
          <span className="meta" title="Your pick">
            <Icon name="hand" size={12} />
            <span className="qz-pick-text">Your pick</span>
          </span>
        )}
        {picked && correct === side && (
          <span className="qz-better">
            <Icon name="correct" size={15} /> Better
          </span>
        )}
      </div>
      <button className="qz-board-btn" onClick={onPick} disabled={Boolean(picked)} aria-label={`Choose ${label}`}>
        <MiniBoard fen={fen} orientation={orientation} className="qz-board" />
      </button>
      <div className="qz-pos-eval small">
        {!picked ? (
          <span className="muted qz-to-move">
            <span className={`side-dot ${toMove === "White" ? "white" : "black"}`} aria-hidden />
            {toMove} to move
          </span>
        ) : evalScore ? (
          <>
            <span className={`score-chip ${scoreTone(evalScore)}`}>{formatScore(evalScore)}</span>
            <span className="muted grow qz-eval-text">{describeScore(evalScore)}</span>
          </>
        ) : (
          <span className="muted">
            <Icon name="engine" size={14} /> Engine is checking…
          </span>
        )}
      </div>
    </div>
  );
}

export function QuizPage() {
  const [bank, setBank] = useState<QuizItem[] | null>(null);
  const [items, setItems] = useState<QuizItem[]>([]);
  const [roundNo, setRoundNo] = useState(readRound);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<Side | null>(null);
  const [score, setScore] = useState(0);
  const [evals, setEvals] = useState<{ left?: Score; right?: Score }>({});
  const [done, setDone] = useState<number | null>(null);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const engine = useEngine();

  // Load the big bank of positions from real games; the 4 built-in ones are always there.
  useEffect(() => {
    let alive = true;
    fetch("/data/better-quiz.json")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: { items?: QuizItem[] }) => (Array.isArray(j.items) ? j.items : []))
      .catch(() => [] as QuizItem[])
      .then((loaded) => {
        if (!alive) return;
        const all = [...BETTER_POSITION_QUIZ, ...loaded];
        setBank(all);
        setItems(drawRound(all));
      });
    return () => {
      alive = false;
    };
  }, []);

  // Randomly swap A/B so the answer isn't always on the left (new draw each round)
  const swaps = useMemo(() => items.map(() => Math.random() < 0.5), [items]);

  const item = items[idx] as QuizItem | undefined;
  const swapped = swaps[idx] ?? false;
  const leftFen = item ? (swapped ? item.b : item.a) : "";
  const rightFen = item ? (swapped ? item.a : item.b) : "";
  const correct: Side = item && (item.answer === "a") !== swapped ? "left" : "right";
  const stored = item?.evals;

  useEffect(() => {
    setEvals({});
    if (!picked || !leftFen) return;
    if (stored) {
      // positions from real games come with their Stockfish numbers, no need to wait
      const [ea, eb] = stored;
      setEvals({ left: { type: "cp", value: swapped ? eb : ea }, right: { type: "cp", value: swapped ? ea : eb } });
      return;
    }
    if (!engine) return;
    let alive = true;
    (async () => {
      try {
        const l = await engine.analyze(leftFen, { depth: 16 });
        if (alive) setEvals((e) => ({ ...e, left: l.lines[0]?.score }));
        const r = await engine.analyze(rightFen, { depth: 16 });
        if (alive) setEvals((e) => ({ ...e, right: r.lines[0]?.score }));
      } catch (e) {
        if (!(e instanceof CancelledError)) console.error(e);
      }
    })();
    return () => {
      alive = false;
      engine.cancelAll();
    };
  }, [engine, picked, leftFen, rightFen, stored, swapped]);

  function pick(p: Side) {
    if (picked || !item) return;
    setPicked(p);
    const seen = readSeen();
    seen.add(item.id);
    writeSeen(seen);
    if (p === correct) {
      setScore((s) => s + 1);
      sounds.success();
    } else sounds.wrong();
  }

  function next() {
    if (idx + 1 >= items.length) {
      setDone(complete("quiz:better", 40));
      return;
    }
    setIdx(idx + 1);
    setPicked(null);
    setShowBreakdown(false);
  }

  function nextRound() {
    const n = roundNo + 1;
    writeRound(n);
    setRoundNo(n);
    setItems(bank ? drawRound(bank) : []);
    setIdx(0);
    setPicked(null);
    setScore(0);
    setDone(null);
    setShowBreakdown(false);
  }

  if (!bank || !item) {
    return (
      <div className="center-page">
        <p className="muted qz-loading">
          <Icon name="engine" size={16} /> Loading positions…
        </p>
      </div>
    );
  }

  if (done !== null) {
    const perfect = score === items.length;
    const good = score >= items.length / 2;
    return (
      <div className="center-page">
        <div className="card result-card">
          <IconBadge name={perfect ? "trophy" : good ? "star" : "openings"} size={56} />
          <h2>
            You got {score} of {items.length} right
          </h2>
          <p className="muted">+{done} XP. Judging positions is the skill behind every good plan. The next round has new positions.</p>
          <div className="row center wrap">
            <button className="btn primary" onClick={nextRound}>
              <Icon name="forward" /> Next round
            </button>
            <Link to="/middlegame" className="btn">
              Back to lessons
            </Link>
          </div>
          <p className="small muted">
            Round {roundNo} · {bank.length} questions
          </p>
        </div>
      </div>
    );
  }

  const sideName = item.forSide === "white" ? "White" : "Black";
  // The data calls the positions A and B; on screen A is Position 1 unless the pair was swapped.
  const posLabel = { A: swapped ? "Position 2" : "Position 1", B: swapped ? "Position 1" : "Position 2" };
  const explanation = item.explanation.replace(/\b([AB])\b/g, (m) => posLabel[m as "A" | "B"]);
  const isLastQ = idx + 1 >= items.length;
  const sources = item.sources ? (swapped ? [item.sources[1], item.sources[0]] : item.sources) : null;
  const hint =
    item.sameMaterial === false
      ? "Count the material first, then compare the kings, pieces and pawns."
      : "The material count is the same in both. Look for one key difference, then tap that board.";

  return (
    <div className="qz">
      <section className="qz-boards">
        <QuizBoard fen={leftFen} label="Position 1" side="left" orientation={item.forSide} picked={picked} correct={correct} evalScore={evals.left} onPick={() => pick("left")} />
        <QuizBoard fen={rightFen} label="Position 2" side="right" orientation={item.forSide} picked={picked} correct={correct} evalScore={evals.right} onPick={() => pick("right")} />
      </section>

      <aside className="qz-panel">
        <Panel
          head={
            <PanelHead
              kicker={{ to: "/middlegame", label: "Middlegame" }}
              meta={
                <span className="meta">
                  Question {idx + 1} of {items.length} · Score {score}
                </span>
              }
              icon="scale"
              title="Which is better?"
            >
              <div className="qz-bar" aria-hidden>
                <span style={{ width: `${((idx + (picked ? 1 : 0)) / items.length) * 100}%` }} />
              </div>
            </PanelHead>
          }
          foot={
            picked ? (
              <button className="btn primary" onClick={next}>
                {isLastQ ? "See results" : "Next question"} <Icon name="forward" />
              </button>
            ) : undefined
          }
        >
          <div className="qz-question">
            <div className="row wrap">
              <span className="meta">{item.title}</span>
              <span className={`side-pill ${item.forSide}`}>For {sideName}</span>
              {item.difficulty && <span className="meta">{LEVEL[item.difficulty]}</span>}
            </div>
            <p>
              Which position is better for <b>{sideName}</b>?
            </p>
            {!picked && <p className="small muted">{hint}</p>}
          </div>

          {picked && (
            <Note tone={picked === correct ? "good" : "bad"} icon={picked === correct ? "correct" : "wrong"} title={picked === correct ? "Correct!" : "Not this time"}>
              <div className="small">
                <b>Key idea: {item.concept}.</b> {explanation}
              </div>
            </Note>
          )}

          {picked && sources && (
            <p className="qz-source small muted">
              <Icon name="swords" size={13} />
              <span>From real games:</span>
              <a href={sources[0]} target="_blank" rel="noreferrer">
                Position 1
              </a>
              <span aria-hidden>·</span>
              <a href={sources[1]} target="_blank" rel="noreferrer">
                Position 2
              </a>
            </p>
          )}

          {picked && (
            <section className="mg-breakdown">
              <button className="disclosure-head" onClick={() => setShowBreakdown((s) => !s)} aria-expanded={showBreakdown}>
                <Icon name="stats" size={16} />
                <span className="grow">Compare the breakdowns</span>
              </button>
              {showBreakdown && (
                <div className="mg-breakdown-body qz-breakdowns">
                  <div>
                    <h4 className="section-label">Position 1</h4>
                    <BreakdownPanel fen={leftFen} compact />
                  </div>
                  <div>
                    <h4 className="section-label">Position 2</h4>
                    <BreakdownPanel fen={rightFen} compact />
                  </div>
                </div>
              )}
            </section>
          )}

          {!picked && (
            <p className="qz-bank small muted">
              Round {roundNo} · {bank.length} questions
            </p>
          )}
        </Panel>
      </aside>
    </div>
  );
}
