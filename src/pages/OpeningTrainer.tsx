import "../styles/pages/openings.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { getOpening, parseLine, type LineKind, type Opening, type OpeningLineSource } from "../data/openings";
import { ARROW, Board } from "../components/Board";
import { EvalBar } from "../components/EvalBar";
import { MoveList, NavButtons } from "../components/MoveList";
import { EngineMini, Markdown, MovesPanel } from "../components/Panels";
import { TopMoves, type MoveComparison } from "../components/TopMoves";
import { CoachSheet, ModeSwitch, Note, Panel, PanelHead, TurnStatus, Workspace, type ModeOption } from "../components/Workspace";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import type { CoachAsk } from "../components/CoachChat";
import type { CoachContext } from "../lib/coach";
import { useAnalysis, useArrowKeys, useEngine, useExplorer } from "../lib/hooks";
import { useGame, sansToMoves } from "../lib/useGame";
import { bookMoves, fetchExplorer, movesTotal, pickWeighted, type BandId } from "../lib/explorer";
import { START_FEN, classify, sanToUci, uciLineToSan, uciToMove, winLoss, type MoveClass } from "../lib/chessUtils";
import { CancelledError, type Score } from "../lib/engine";
import { complete } from "../lib/progress";
import { sounds } from "../lib/sound";

type Mode = "learn" | "practice" | "explore";

/** Opponent replies and popularity numbers always come from club-level games. */
const BAND: BandId = "club";

const MODES: ModeOption<Mode>[] = [
  { id: "learn", label: "Learn", icon: "openings", hint: "Watch the main ideas move by move." },
  { id: "practice", label: "Practice", icon: "target", hint: "Play your side. We check every move." },
  { id: "explore", label: "What if?", icon: "analysis", hint: "Try any move and see the replies." },
];

const KIND_LABEL: Record<LineKind, string> = { main: "Main line", alternative: "Alternative", trap: "Trap" };

/** How a move's quality reads in a sentence: "Nf3 is a good move". */
const CLASS_PHRASE: Record<MoveClass, string> = {
  book: "a book move",
  best: "the best move",
  excellent: "an excellent move",
  good: "a good move",
  inaccuracy: "an inaccuracy",
  mistake: "a mistake",
  blunder: "a blunder",
};

/** "Main line: Closed Ruy Lopez" — skips the prefix when the name already says it ("Trap: …"). */
function lineLabel(l: OpeningLineSource) {
  const kind = KIND_LABEL[l.kind];
  return l.name.toLowerCase().startsWith(kind.toLowerCase()) ? l.name : `${kind}: ${l.name}`;
}

interface Feedback {
  tone: "good" | "ok" | "bad" | "info" | "win";
  title: string;
  text?: string;
  betterSan?: string;
}

const FEEDBACK_STYLE: Record<Feedback["tone"], { tone: "good" | "bad" | "win" | "info" | "neutral"; icon: IconName }> = {
  good: { tone: "good", icon: "correct" },
  ok: { tone: "info", icon: "check" },
  bad: { tone: "bad", icon: "wrong" },
  info: { tone: "info", icon: "info" },
  win: { tone: "win", icon: "trophy" },
};

const sideName = (s: "white" | "black") => (s === "white" ? "White" : "Black");

export function OpeningTrainer() {
  const { id } = useParams();
  const opening = getOpening(id ?? "");
  if (!opening) {
    return (
      <div className="center-page">
        <div className="card result-card">
          <IconBadge name="openings" tone="neutral" size={48} />
          <h2>Opening not found</h2>
          <Link to="/openings" className="btn primary">
            <Icon name="back" /> Back to openings
          </Link>
        </div>
      </div>
    );
  }
  return <Trainer key={opening.id} opening={opening} />;
}

function Trainer({ opening }: { opening: Opening }) {
  const [side, setSide] = useState<"white" | "black">(opening.side);
  const [mode, setMode] = useState<Mode>("learn");
  const [lineId, setLineId] = useState(opening.lines[0].id);
  const [focusLine, setFocusLine] = useState<string | null>(null);
  /** Learn: show the next line move as an arrow. */
  const [learnArrow, setLearnArrow] = useState(true);
  /** Practice: hint revealed (book / engine arrow). */
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  /** Practice: the student's last move compared with the engine's top 3 moves. */
  const [compare, setCompare] = useState<MoveComparison | null>(null);
  const [stats, setStats] = useState({ book: 0, mistakes: 0 });
  const [lineDone, setLineDone] = useState(false);
  const [oppThinking, setOppThinking] = useState(false);
  /** Bumped on every (re)start of Practice so the opponent effect re-runs even when the position didn't change. */
  const [practiceRun, setPracticeRun] = useState(0);
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);

  const game = useGame(START_FEN);
  const liveEngine = useEngine();
  const workEngine = useEngine();
  const userColor = side === "white" ? "w" : "b";
  const turn = game.fen.split(" ")[1];

  const { analysis } = useAnalysis(liveEngine, game.fen, { enabled: mode !== "practice" || showHint || coachOpen, multipv: 3 });
  const explorer = useExplorer(game.fen, BAND, mode === "explore" || coachOpen);
  const book = useMemo(() => bookMoves(game.fen, opening.id), [game.fen, opening.id]);

  const line = opening.lines.find((l) => l.id === lineId)!;
  const parsedLine = useMemo(() => parseLine(line.pgn), [line]);
  // reqId = "epoch": bumped on restart/take-back so stale async results are ignored.
  const reqId = useRef(0);
  const oppReq = useRef(0);
  const [oppNote, setOppNote] = useState<{ san: string; note: string } | null>(null);

  function askCoach(text: string, context?: Partial<CoachContext>) {
    setAutoAsk({ id: Date.now(), text, context });
    setCoachOpen(true);
  }

  // ---------------------------------------------------------------- modes
  const startLearn = useCallback(
    (lid: string) => {
      const l = opening.lines.find((x) => x.id === lid)!;
      const sans = parseLine(l.pgn).map((m) => m.san);
      reqId.current++;
      oppReq.current++;
      setOppThinking(false);
      setOppNote(null);
      setLineId(lid);
      setMode("learn");
      setFeedback(null);
      setCompare(null);
      game.load(START_FEN, sansToMoves(START_FEN, sans), 0);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [opening],
  );

  useEffect(() => {
    startLearn(opening.lines[0].id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function startPractice(lid: string | null) {
    reqId.current++;
    oppReq.current++;
    setOppNote(null);
    setOppThinking(false);
    setFocusLine(lid);
    setMode("practice");
    setShowHint(false);
    setLineDone(false);
    setStats({ book: 0, mistakes: 0 });
    setCompare(null);
    // Restarting at the start position leaves game.fen unchanged; this makes the opponent effect run again
    // (otherwise a pending opponent move is discarded by the oppReq bump above and the opponent never moves).
    setPracticeRun((n) => n + 1);
    setFeedback({
      tone: "info",
      title: lid ? `Practising: ${opening.lines.find((l) => l.id === lid)?.name}` : `Practising the ${opening.name}`,
      text: `You play ${sideName(side)}. Your opponent replies like a club player${lid ? " following this line" : ", sometimes with the main line and sometimes with sidelines or mistakes"}.`,
    });
    game.reset(START_FEN);
  }

  function startExplore() {
    reqId.current++;
    oppReq.current++;
    setOppThinking(false);
    setOppNote(null);
    setMode("explore");
    setFeedback(null);
    setCompare(null);
    // keep the current position: truncate the line to where we are
    game.load(game.startFen, game.moves.slice(0, game.ply));
  }

  function changeMode(m: Mode) {
    if (m === mode) return;
    if (m === "learn") startLearn(lineId);
    else if (m === "practice") startPractice(null);
    else startExplore();
  }

  // ---------------------------------------------------------------- opponent (practice)
  const gameOver = useMemo(() => new Chess(game.fen).isGameOver(), [game.fen]);
  useEffect(() => {
    if (mode !== "practice" || !game.atEnd || turn === userColor || gameOver || !workEngine) return;
    const my = ++oppReq.current;
    const epoch = reqId.current;
    setOppThinking(true);
    const timer = setTimeout(async () => {
      const fen = game.fen;
      let chosen: { san?: string; uci?: string; note?: string; bad?: boolean } | null = null;
      // 1) Follow the focused line while we're still on it
      if (focusLine) {
        const fl = parseLine(opening.lines.find((l) => l.id === focusLine)!.pgn);
        const onLine = game.sans.every((s, i) => fl[i]?.san === s);
        const next = fl[game.sans.length];
        if (onLine && next) chosen = { san: next.san, note: next.note, bad: next.bad };
      }
      // 2) Otherwise pick from the opening's book (mistakes are rarer)
      if (!chosen) {
        const pick = pickWeighted(book.map((b) => ({ ...b, weight: b.bad ? b.weight * 0.6 : b.weight })));
        if (pick) chosen = { san: pick.san, note: pick.note, bad: pick.bad };
      }
      // 3) Out of book: what club players play on Lichess
      if (!chosen) {
        const ex = await fetchExplorer(fen, BAND);
        if (ex.available && ex.moves?.length) {
          const total = ex.total || 1;
          const pool = ex.moves.filter((m) => movesTotal(m) / total >= 0.04).map((m) => ({ ...m, weight: movesTotal(m) }));
          const pick = pickWeighted(pool);
          if (pick) chosen = { uci: pick.uci, note: `A popular club move here (${Math.round((movesTotal(pick) / total) * 100)}% of games).` };
        }
      }
      // 4) Finally, a club-strength engine move
      if (!chosen) {
        try {
          const a = await workEngine.analyze(fen, { depth: 10, skill: 12 });
          if (a.bestMove) chosen = { uci: a.bestMove };
        } catch (e) {
          if (!(e instanceof CancelledError)) console.error(e);
        }
      }
      if (my !== oppReq.current || epoch !== reqId.current || !chosen) return setOppThinking(false);
      const played = chosen.san ? game.apply(chosen.san) : game.playUci(chosen.uci!);
      setOppThinking(false);
      if (played && chosen.bad) {
        setFeedback({ tone: "win", title: `Your opponent played ${played.san}?`, text: `${chosen.note ?? "That's a known mistake."} Can you punish it?` });
      } else if (played && chosen.note) {
        setOppNote({ san: played.san, note: chosen.note });
      }
    }, 550);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, game.fen, game.atEnd, turn, userColor, gameOver, workEngine, practiceRun]);

  // Switching sides restarts practice (the opponent moves first if you play Black)
  const firstSide = useRef(true);
  useEffect(() => {
    if (firstSide.current) {
      firstSide.current = false;
      return;
    }
    if (mode === "practice") startPractice(focusLine);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side]);

  // ---------------------------------------------------------------- user moves
  /** Engine's top 3 moves in the position before the student's move, plus the eval after their move. */
  async function engineCompare(fenBefore: string, san: string, fenAfter: string, my: number) {
    if (!workEngine) return null;
    const before = await workEngine.analyze(fenBefore, { depth: 13, multipv: 3 });
    if (my !== reqId.current) return null;
    let afterScore: Score | null = before.lines.find((l) => uciLineToSan(fenBefore, l.moves, 1)[0] === san)?.score ?? null;
    if (!afterScore) {
      const after = await workEngine.analyze(fenAfter, { depth: 13 });
      if (my !== reqId.current) return null;
      afterScore = after.lines[0]?.score ?? null;
    }
    setCompare((c) => (c && c.fen === fenBefore && c.played === san ? { ...c, analysis: before, playedScore: afterScore } : c));
    return { before, afterScore };
  }

  async function judgeMove(fenBefore: string, san: string, fenAfter: string) {
    const my = reqId.current;
    setCompare({ fen: fenBefore, analysis: null, played: san });
    const runCompare = () =>
      engineCompare(fenBefore, san, fenAfter, my).catch((e) => {
        if (!(e instanceof CancelledError)) console.error(e);
        return null;
      });
    const entry = bookMoves(fenBefore, opening.id).find((b) => b.san === san);
    const afterBook = bookMoves(fenAfter, opening.id);
    if (entry && !entry.bad) {
      const newBook = stats.book + 1;
      setStats((s) => ({ ...s, book: s.book + 1 }));
      sounds.notify();
      if (!afterBook.length) {
        const clean = stats.mistakes === 0;
        const xp = complete(`opening:${opening.id}`, clean ? 40 : 20);
        sounds.success();
        setLineDone(true);
        setFeedback({
          tone: "win",
          title: `End of the book line! +${xp} XP`,
          text: `${entry.note ? entry.note + "\n\n" : ""}You played ${newBook} book moves${clean ? " without a single mistake" : ""}. Keep playing to practise the middlegame, or restart to see a different line.`,
        });
      } else {
        setFeedback({ tone: "good", title: entry.kind === "main" ? `${san} is the main line` : `${san} is a book move`, text: entry.note });
      }
      void runCompare();
      return;
    }
    if (entry?.bad) {
      setStats((s) => ({ ...s, mistakes: s.mistakes + 1 }));
      sounds.wrong();
      setFeedback({ tone: "bad", title: `${san}? You walked into a trap!`, text: entry.note });
      void runCompare();
      return;
    }
    // Not in our book: ask the engine (and Lichess) how good it is
    setFeedback({ tone: "info", title: `Checking ${san}…`, text: "This move isn't in our repertoire, so the engine is checking it." });
    if (!workEngine) return;
    try {
      const res = await runCompare();
      if (!res || my !== reqId.current) return;
      const { before, afterScore } = res;
      const beforeScore = before.lines[0]?.score;
      if (!beforeScore || !afterScore) return;
      const bestUci = before.lines[0]?.moves[0] ?? before.bestMove;
      const uci = sanToUci(fenBefore, san);
      const loss = winLoss(beforeScore, afterScore, userColor);
      const cls = classify(loss, uci === bestUci);
      const bestSan = bestUci ? uciLineToSan(fenBefore, [bestUci])[0] : undefined;
      const bookMain = bookMoves(fenBefore, opening.id).find((b) => !b.bad);
      const ex = await fetchExplorer(fenBefore, BAND);
      if (my !== reqId.current) return;
      const exMove = ex.available ? ex.moves?.find((m) => m.san === san) : undefined;
      const popularity = exMove && ex.total ? ` Club players choose it in ${Math.round((movesTotal(exMove) / ex.total) * 100)}% of games.` : "";
      if (cls === "best" || cls === "excellent" || cls === "good") {
        setFeedback({
          tone: "ok",
          title: `${san} is ${CLASS_PHRASE[cls]}, but not our main line`,
          text: `The engine is happy with it.${popularity}${bookMain ? ` Our repertoire move here is **${bookMain.san}**.` : ""}`,
          betterSan: bookMain?.san,
        });
      } else {
        setStats((s) => ({ ...s, mistakes: s.mistakes + 1 }));
        sounds.wrong();
        setFeedback({
          tone: "bad",
          title: `${san} is ${CLASS_PHRASE[cls]}`,
          text: `This makes your position worse.${popularity} ${bookMain ? `The book move is **${bookMain.san}**` : `Better was **${bestSan}**`}${bookMain && bestSan && bestSan !== bookMain.san ? ` (the engine also likes **${bestSan}**)` : ""}. Take it back and try again, or ask why.`,
          betterSan: bookMain?.san ?? bestSan,
        });
      }
    } catch (e) {
      if (!(e instanceof CancelledError)) console.error(e);
    }
  }

  function onMove(from: Square, to: Square, promotion?: string): boolean {
    const fenBefore = game.fen;
    setOppNote(null);
    if (mode === "learn") {
      // Playing the next line move advances; anything else switches to "what if" mode.
      const next = game.moves[game.ply];
      const g = new Chess(fenBefore);
      let san: string;
      try {
        san = g.move({ from, to, promotion }).san;
      } catch {
        return false;
      }
      if (next && next.san === san) {
        game.setPly(game.ply + 1);
        sounds.move();
        return true;
      }
      setMode("explore");
      game.load(game.startFen, game.moves.slice(0, game.ply));
      game.apply({ from, to, promotion });
      setFeedback({ tone: "info", title: `You left the line with ${san}`, text: "You're now in **What if?** mode. See how players and the engine answer it, or ask the coach." });
      return true;
    }
    const played = game.apply({ from, to, promotion });
    if (!played) return false;
    // What if?: the "You left the line" note only describes the move that left the line.
    if (mode === "explore") setFeedback(null);
    if (mode === "practice") {
      setShowHint(false);
      void judgeMove(fenBefore, played.san, played.fen);
    }
    return true;
  }

  function playSan(san: string) {
    const g = new Chess(game.fen);
    try {
      const m = g.move(san);
      onMove(m.from, m.to, m.promotion);
    } catch {
      /* ignore */
    }
  }

  function takeBack() {
    reqId.current++;
    oppReq.current++;
    setOppNote(null);
    setOppThinking(false);
    setLineDone(false);
    // undo opponent's reply too, so it's the user's turn again
    const n = turn === userColor ? 2 : 1;
    game.undo(Math.min(n, game.ply));
    setCompare(null);
    setFeedback({ tone: "info", title: "Move taken back", text: "It's your move again. Try a different one." });
  }

  /** "Why?" — asks about the user's own last move, in the position where it was played. */
  function askWhy() {
    // the opponent may already have replied
    const idx = game.sans.length - 1 - (turn === userColor ? 1 : 0);
    if (idx < 0) return;
    const san = game.sans[idx];
    const fenAfter = game.moves[idx].fen;
    const fenBefore = idx === 0 ? game.startFen : game.moves[idx - 1].fen;
    const base = getContext();
    const context: Partial<CoachContext> = {
      fen: fenAfter,
      moves: game.sans.slice(0, idx + 1),
      notes: `${base.notes ?? ""} The student's move ${san} was played from this position (FEN before the move): ${fenBefore}.`.trim(),
    };
    if (idx !== game.ply - 1) {
      // the live analysis and explorer describe the later position, not this one
      context.analysis = null;
      context.explorer = null;
      context.book = bookMoves(fenAfter, opening.id);
    }
    askCoach(`Why was my last move ${san} a mistake, and what should I play instead?`, context);
  }

  useArrowKeys({
    left: () => mode !== "practice" && game.setPly(game.ply - 1),
    right: () => mode !== "practice" && game.setPly(game.ply + 1),
    home: () => mode !== "practice" && game.setPly(0),
    end: () => mode !== "practice" && game.setPly(game.moves.length),
  });

  // ---------------------------------------------------------------- arrows
  const bookMain = book.find((b) => !b.bad);
  const arrows: Arrow[] = [];
  if (mode === "learn" && learnArrow) {
    const next = game.moves[game.ply];
    if (next) arrows.push({ startSquare: next.from, endSquare: next.to, color: ARROW.best });
  }
  if (mode === "practice" && showHint && turn === userColor) {
    const uci = bookMain ? sanToUci(game.fen, bookMain.san) : analysis?.bestMove;
    if (uci) arrows.push({ startSquare: uci.slice(0, 2), endSquare: uci.slice(2, 4), color: ARROW.idea });
  }
  if (mode === "explore" && analysis?.bestMove) {
    const u = uciToMove(analysis.bestMove);
    arrows.push({ startSquare: u.from, endSquare: u.to, color: ARROW.best });
  }

  const currentNote = mode === "learn" && game.ply > 0 ? parsedLine[game.ply - 1] : null;
  const movable = mode === "practice" ? (game.atEnd && turn === userColor && !oppThinking ? side : "none") : "both";

  function getContext(): CoachContext {
    return {
      activity:
        mode === "learn"
          ? `Learning the ${opening.name}, line "${line.name}", playing as ${side}`
          : mode === "practice"
            ? `Practising the ${opening.name} as ${side} against a club-level opponent`
            : `Exploring "what if" moves in the ${opening.name} (student plays ${side})`,
      fen: game.fen,
      moves: game.sans.slice(0, game.ply),
      analysis,
      book,
      explorer: explorer.result,
      notes: [opening.description, currentNote?.note ? `Book comment on the last move: ${currentNote.note}` : "", feedback?.text ? `App feedback shown: ${feedback.title}. ${feedback.text}` : ""]
        .filter(Boolean)
        .join(" "),
    };
  }

  const other = side === "white" ? "black" : "white";
  /** The one colour control: shows the side you play and switches it. */
  const sideSwitch = (
    <button className="btn small side-switch" onClick={() => setSide(other)} title={`Switch to ${sideName(other)}`} aria-label={`You play ${sideName(side)}. Switch to ${sideName(other)}`}>
      <span className={`side-dot ${side}`} /> Playing {sideName(side)} <Icon name="flip" size={14} />
    </button>
  );

  // ---------------------------------------------------------------- board controls (one row)
  // Learn / What if: move navigation on the left, the arrow toggle (ghost) on the right.
  // Practice has no history to browse, so the row stays empty there.
  let controls;
  if (mode !== "practice") {
    controls = (
      <>
        <NavButtons ply={game.ply} max={game.moves.length} setPly={game.setPly} />
        <span className="grow" />
        {mode === "learn" && (
          <button
            className="btn ghost icon-only"
            onClick={() => setLearnArrow((v) => !v)}
            aria-pressed={learnArrow}
            title={learnArrow ? "Hide the next-move arrow" : "Show the next move as an arrow"}
            aria-label={learnArrow ? "Hide the next-move arrow" : "Show the next move as an arrow"}
          >
            <Icon name={learnArrow ? "show" : "hide"} />
          </button>
        )}
      </>
    );
  }

  // ---------------------------------------------------------------- panel
  const head = (
    <PanelHead kicker={{ to: "/openings", label: "Openings" }} meta={sideSwitch} icon={opening.icon} title={opening.name}>
      <ModeSwitch modes={MODES} value={mode} onChange={changeMode} />
    </PanelHead>
  );

  const fb = feedback ? FEEDBACK_STYLE[feedback.tone] : null;
  const feedbackNote = feedback && fb && (
    <Note tone={fb.tone} icon={fb.icon} title={feedback.title}>
      {feedback.text && <Markdown text={feedback.text} />}
      {mode === "practice" && feedback.tone === "bad" && (
        <div className="row">
          <button className="btn small" onClick={takeBack}>
            <Icon name="takeback" size={16} /> Take back
          </button>
          <button className="btn small" onClick={askWhy}>
            <Icon name="coach" size={16} /> Why?
          </button>
        </div>
      )}
    </Note>
  );

  let body;
  let foot;
  if (mode === "learn") {
    const atEndOfLine = game.ply > 0 && game.ply === game.moves.length;
    body = (
      <>
        <label className="ot-line-pick">
          <span className="section-label">Line</span>
          <select className="select" value={lineId} onChange={(e) => startLearn(e.target.value)}>
            {opening.lines.map((l) => (
              <option key={l.id} value={l.id}>
                {lineLabel(l)}
              </option>
            ))}
          </select>
          <span className="muted small">{line.summary}</span>
        </label>

        {game.ply === 0 ? (
          <Note tone="neutral" icon="openings" title={`About the ${opening.name}`}>
            <Markdown text={opening.description} />
            <ul className="ot-ideas">
              {opening.ideas.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </Note>
        ) : (
          <Note
            tone={currentNote?.bad ? "bad" : currentNote?.good ? "good" : "info"}
            icon={currentNote?.bad ? "warning" : currentNote?.good ? "star" : "openings"}
            title={
              <>
                {Math.ceil(game.ply / 2)}
                {game.ply % 2 === 1 ? ". " : "... "}
                {game.moves[game.ply - 1].san}
                {currentNote?.bad && <span className="ot-tag bad">Mistake</span>}
              </>
            }
          >
            {currentNote?.note ? <Markdown text={currentNote.note} /> : <div className="muted">A natural move. Keep going.</div>}
          </Note>
        )}

        {atEndOfLine && (
          <Note tone="win" icon="endgames" title="End of the line">
            Now practise it: you play {sideName(side)} and we check every move.
          </Note>
        )}

        <MoveList sans={game.sans} current={game.ply} onSelect={game.setPly} />
      </>
    );
    // One clear next step: walk through the line, and once it is done, practise it.
    foot = atEndOfLine ? (
      <>
        <button className="btn primary" onClick={() => startPractice(lineId)}>
          <Icon name="target" /> Practise this line
        </button>
      </>
    ) : (
      <>
        <button className="btn primary" onClick={() => game.setPly(game.ply + 1)} disabled={game.ply >= game.moves.length}>
          {game.ply === 0 ? `Show 1.${game.moves[0]?.san ?? ""}` : "Next move"} <Icon name="forward" />
        </button>
        <button className="btn" onClick={() => startPractice(lineId)}>
          <Icon name="target" /> Practise
        </button>
      </>
    );
  } else if (mode === "practice") {
    const yourTurn = turn === userColor && !oppThinking;
    const focusName = focusLine ? opening.lines.find((l) => l.id === focusLine)?.name : null;
    const finished = lineDone || gameOver;
    body = (
      <>
        {gameOver ? (
          <Note tone="neutral" icon="endgames" title="Game over">
            Press Restart to play again.
          </Note>
        ) : (
          <TurnStatus yours={yourTurn} sub={yourTurn ? (lineDone ? "The book line is done, so play on or restart." : `Find the book move for ${sideName(side)}.`) : undefined} />
        )}

        {feedbackNote}

        {compare && <TopMoves compare={compare} collapsed />}

        {oppNote && (
          <Note tone="neutral" icon="people" title={`Opponent played ${oppNote.san}`}>
            <Markdown text={oppNote.note} />
          </Note>
        )}

        {showHint && yourTurn && !gameOver && (
          <Note tone="info" icon="hint" title="Hint">
            {bookMain
              ? "The orange arrow shows the book move."
              : analysis?.bestMove
                ? "You're out of book. The orange arrow shows the engine's choice."
                : "Looking for a good move…"}
          </Note>
        )}

        <div className="meta-row ot-stats">
          <span className="meta">
            <Icon name="openings" size={13} /> Book moves: {stats.book}
          </span>
          <span className="meta">
            <Icon name="wrong" size={13} /> Mistakes: {stats.mistakes}
          </span>
          {focusName && (
            <span className="meta ot-focus" title={focusName}>
              <Icon name="target" size={13} /> {focusName}
            </span>
          )}
        </div>

        <MoveList sans={game.sans} current={game.ply} emptyText={side === "black" ? "Your opponent moves first." : "Make your first move."} />
      </>
    );
    foot = (
      <>
        <button
          className="btn"
          onClick={() => setShowHint((h) => !h)}
          disabled={!yourTurn || gameOver}
          aria-pressed={showHint}
          title={showHint ? "Hide the hint arrow" : "Show the book move as an arrow"}
        >
          {/* label stays short so the three footer buttons fit on one row in a 308px panel */}
          <Icon name={showHint ? "hide" : "hint"} /> Hint
        </button>
        <button className="btn" onClick={takeBack} disabled={game.ply === 0}>
          <Icon name="takeback" /> Take back
        </button>
        <button className={`btn ${finished ? "primary" : ""}`} onClick={() => startPractice(focusLine)}>
          <Icon name="restart" /> Restart
        </button>
      </>
    );
  } else {
    const toMove = turn === "w" ? "White" : "Black";
    body = (
      <>
        {feedbackNote ?? (
          <Note tone="neutral" icon="analysis" title={`${toMove} to move`}>
            Play any move on the board, or tap one below.
          </Note>
        )}

        <div className="ot-block">
          <h4 className="section-label">
            <Icon name="people" size={15} /> What players play here
          </h4>
          <MovesPanel book={book} explorer={explorer.result} loading={explorer.loading} onPlay={playSan} />
        </div>

        <div className="ot-block">
          <h4 className="section-label">
            <Icon name="engine" size={15} /> Engine
          </h4>
          <EngineMini analysis={analysis} fen={game.fen} />
        </div>

        <MoveList sans={game.sans} current={game.ply} onSelect={game.setPly} emptyText="No moves yet. Play any move to start." />
      </>
    );
    foot = (
      <>
        <button
          className="btn"
          onClick={() => {
            reqId.current++;
            setFeedback(null);
            game.reset(START_FEN);
          }}
          disabled={game.moves.length === 0}
        >
          <Icon name="restart" /> Back to start
        </button>
      </>
    );
  }

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      evalBar={mode !== "practice" ? <EvalBar score={analysis?.lines[0]?.score} orientation={side} /> : undefined}
      board={<Board fen={game.fen} orientation={side} onMove={onMove} movable={movable} lastMove={game.lastMove} arrows={arrows} />}
      controls={controls}
      panel={
        <Panel head={head} foot={foot} className="ot-panel">
          {body}
        </Panel>
      }
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          getContext={getContext}
          resetKey={opening.id}
          autoAsk={autoAsk}
          suggestions={["Why is this move played?", "What's the plan for both sides?", "What do club players often get wrong here?", "What if my opponent plays something else?"]}
        />
      }
    />
  );
}
