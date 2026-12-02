import "../styles/pages/practice.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { ARROW, Board } from "../components/Board";
import { BestMoveSwitch } from "../components/BestMoveSwitch";
import { useSettings } from "../lib/settings";
import { EditorBoard, EditorOptions, EditorPalette, checkFen, looksLikeFen, useBoardEditor } from "../components/BoardEditor";
import { EvalBar } from "../components/EvalBar";
import { ClassBadge, MoveList, NavButtons } from "../components/MoveList";
import { BreakdownPanel, EnginePanel } from "../components/Panels";
import { TopMoves } from "../components/TopMoves";
import { CoachSheet, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import type { CoachAsk } from "../components/CoachChat";
import { Icon, type IconName } from "../components/Icon";
import { OPENINGS, parseLine } from "../data/openings";
import { useAnalysis, useArrowKeys, useEngine } from "../lib/hooks";
import { useGame, sansToMoves, type PlayedMove } from "../lib/useGame";
import { CancelledError, type Analysis, type Score } from "../lib/engine";
import { CLASS_META, START_FEN, classify, formatLine, formatScore, uciLineToSan, winLoss, type MoveClass } from "../lib/chessUtils";
import { chooseOpponentMove, type OpponentChoice } from "../lib/opponent";
import type { CoachContext } from "../lib/coach";
import type { BandId } from "../lib/explorer";
import { complete } from "../lib/progress";
import { sounds } from "../lib/sound";

type Stage = "setup" | "practice";
type SetupMode = "moves" | "editor" | "paste";
type ReplyMode = "best" | "club" | "manual";
type Side = "white" | "black";

interface Origin {
  startFen: string;
  sans: string[];
}

interface Judgment {
  fenAfter: string; // identifies the move (the list can be rewritten when you go back and branch)
  san: string;
  color: "w" | "b";
  cls: MoveClass;
  loss: number;
  scoreBefore: Score;
  scoreAfter: Score;
  bestSan?: string;
  bestLine: string[];
  fenBefore: string;
  before: Analysis;
}

interface OppInfo {
  fenAfter: string;
  san: string;
  source: OpponentChoice["source"];
  note?: string;
}

const SOURCE_LABEL: Record<OpponentChoice["source"], string> = {
  engine: "Stockfish's best move",
  book: "a standard opening move",
  lichess: "a popular move in real club games",
  "club-engine": "a natural club-player move",
};

/** Depth the engine must reach before we show "the best move". */
const REVEAL_DEPTH = 12;

const sideName = (c: "w" | "b") => (c === "w" ? "White" : "Black");
const cap = (s: Side) => (s === "white" ? "White" : "Black");

/** Position reached by playing `origin.sans` from `origin.startFen`. */
function fenAfter(origin: Origin): string {
  const g = new Chess(origin.startFen);
  origin.sans.forEach((s) => g.move(s));
  return g.fen();
}

/** "12. Nf3" / "12... Nc6" for the move that brought the game to `ply` (1-based). */
function moveLabel(startFen: string, ply: number, san: string): string {
  const [, turn, , , , full] = startFen.split(" ");
  const offset = turn === "b" ? 1 : 0;
  const slot = ply - 1 + offset; // 0 = White's first move from startFen's move number
  const no = Number(full ?? 1) + Math.floor(slot / 2);
  return `${no}${slot % 2 === 0 ? "." : "..."} ${san}`;
}

/** Parse "1.e4 e5 2.Nf3", a full PGN, or a FEN (short FENs are fine). FENs get the same checks as the board editor. */
function parseInput(text: string): Origin | { error: string } {
  const t = text.trim();
  if (!t) return { error: "Paste a FEN or some moves first." };
  if (looksLikeFen(t)) {
    const r = checkFen(t);
    if (!r.fen || r.error) return { error: r.error ?? "That position isn't valid." };
    return { startFen: r.fen, sans: [] };
  }
  const g = new Chess();
  try {
    g.loadPgn(t);
  } catch (e) {
    return { error: `Couldn't read those moves (${(e as Error).message}). Write them like "1. e4 e5 2. Nf3" and press Load again.` };
  }
  const hist = g.history({ verbose: true });
  const start = hist[0]?.before ?? g.fen();
  if (start !== START_FEN) {
    // a [FEN "..."] header: check the starting position like any other FEN
    const r = checkFen(start);
    if (!r.fen) return { error: r.error ?? "The game's starting position isn't valid." };
    if (r.error && hist.length === 0) return { error: r.error };
  }
  return { startFen: start, sans: hist.map((m) => m.san) };
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    sounds.notify();
    return true;
  } catch {
    window.prompt("Copy this:", text);
    return false;
  }
}

/** /practice?fen=... (e.g. "Practise from here" on the Analysis board): same checks as a pasted FEN. */
function originFromLink(fen: string | null): { origin: Origin | null; error: string } {
  if (!fen) return { origin: null, error: "" };
  const r = checkFen(fen);
  if (r.fen && !r.error) return { origin: { startFen: r.fen, sans: [] }, error: "" };
  return { origin: null, error: `The position from the link can't be practised: ${r.error ?? "it isn't valid."}` };
}

export function FreePracticePage() {
  const [params] = useSearchParams();
  // read the link once: the page keeps its own state after that
  const [link] = useState(() => originFromLink(params.get("fen")));
  const [stage, setStage] = useState<Stage>("setup");
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [side, setSide] = useState<Side>("white");

  return stage === "setup" || !origin ? (
    <Setup
      initial={origin ?? link.origin}
      initialSide={origin ? side : null}
      initialError={origin ? "" : link.error}
      onStart={(o, s) => {
        setOrigin(o);
        setSide(s);
        setStage("practice");
      }}
    />
  ) : (
    <Practice origin={origin} side={side} onBack={() => setStage("setup")} />
  );
}

// ===========================================================================
// Step 1 — choose the position
// ===========================================================================

const SETUP_MODES: { id: SetupMode; label: string; icon: IconName; hint: string }[] = [
  { id: "moves", label: "Moves", icon: "knight", hint: "Play moves for both sides to reach a position." },
  { id: "editor", label: "Set up", icon: "edit", hint: "Place the pieces and pick who moves next." },
  { id: "paste", label: "Paste", icon: "paste", hint: "Paste a FEN, PGN or moves, then press Load." },
];

function Setup({ initial, initialSide, initialError = "", onStart }: { initial: Origin | null; initialSide: Side | null; initialError?: string; onStart: (origin: Origin, side: Side) => void }) {
  const [mode, setMode] = useState<SetupMode>("moves");
  const game = useGame(initial?.startFen ?? START_FEN);
  const ed = useBoardEditor(START_FEN);
  const [movesText, setMovesText] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [error, setError] = useState(initialError);
  const [sideChoice, setSideChoice] = useState<"auto" | Side>(() => {
    if (!initial || !initialSide) return "auto";
    try {
      const toMoveThen: Side = fenAfter(initial).split(" ")[1] === "w" ? "white" : "black";
      return initialSide === toMoveThen ? "auto" : initialSide;
    } catch {
      return "auto";
    }
  });
  const [orientation, setOrientation] = useState<Side>(() => {
    if (initialSide) return initialSide;
    try {
      return initial && fenAfter(initial).split(" ")[1] === "b" ? "black" : "white";
    } catch {
      return "white";
    }
  });
  const engine = useEngine();
  const { analysis } = useAnalysis(engine, game.fen, { multipv: 1, depth: 14, enabled: mode !== "editor" });
  const live = analysis && analysis.fen === game.fen ? analysis : null;

  // "Change position" brings you back here with the position you practised from.
  useEffect(() => {
    if (!initial) return;
    try {
      game.load(initial.startFen, sansToMoves(initial.startFen, initial.sans));
    } catch {
      /* keep the start position */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useArrowKeys({
    left: () => mode !== "editor" && game.setPly(game.ply - 1),
    right: () => mode !== "editor" && game.setPly(game.ply + 1),
    home: () => mode !== "editor" && game.setPly(0),
    end: () => mode !== "editor" && game.setPly(game.moves.length),
  });

  const editing = mode === "editor";
  const toMove: Side = (editing ? ed.turn : game.fen.split(" ")[1]) === "w" ? "white" : "black";
  const side = sideChoice === "auto" ? toMove : sideChoice;
  const over = useMemo(() => {
    try {
      return new Chess(game.fen).isGameOver();
    } catch {
      return false;
    }
  }, [game.fen]);
  const editorBlocked = editing && (!ed.result.fen || Boolean(ed.result.error));
  const blocked = editing ? editorBlocked : over;

  function load(startFen: string, sans: string[]) {
    try {
      game.load(startFen, sansToMoves(startFen, sans));
      setError("");
      setMode("moves");
      return true;
    } catch (e) {
      setError(`Couldn't load that position (${(e as Error).message}). Check the moves and try again.`);
      return false;
    }
  }

  function loadText(text: string, clear: () => void) {
    const r = parseInput(text);
    if ("error" in r) setError(r.error);
    else if (load(r.startFen, r.sans)) {
      clear();
      setOrientation(fenAfter(r).split(" ")[1] === "w" ? "white" : "black");
    }
  }

  function switchMode(m: SetupMode) {
    if (m === mode) return;
    setError("");
    if (m === "editor") ed.loadFen(game.fen);
    if (mode === "editor") {
      // carry a valid set-up position over (unless nothing was changed)
      const f = ed.result.fen;
      const same = (a: string, b: string) => a.split(" ").slice(0, 3).join(" ") === b.split(" ").slice(0, 3).join(" ");
      if (f && !ed.result.error && !same(f, game.fen)) {
        game.load(f, []);
        setOrientation(f.split(" ")[1] === "w" ? "white" : "black");
      }
    }
    setMode(m);
  }

  function start() {
    if (editing) {
      if (ed.result.fen && !ed.result.error) onStart({ startFen: ed.result.fen, sans: [] }, side);
      return;
    }
    onStart({ startFen: game.startFen, sans: game.sans.slice(0, game.ply) }, side);
  }

  const where =
    game.ply === 0
      ? game.startFen === START_FEN
        ? "the starting position"
        : "your set-up position"
      : `after ${moveLabel(game.startFen, game.ply, game.moves[game.ply - 1].san)}`;
  const current = SETUP_MODES.find((m) => m.id === mode)!;

  const panel = (
    <Panel
      className="fp-panel"
      head={<PanelHead icon="practice" title="Free practice" sub="Set up a position, then practise it against the engine." />}
      foot={
        <button className={`btn ${mode === "paste" && pasteText.trim() ? "" : "primary"} big block`} disabled={blocked} onClick={start}>
          <Icon name="start" />
          {editorBlocked ? "Fix the position first" : over && !editing ? "This game is already over" : `Start practising as ${cap(side)}`}
        </button>
      }
    >
      <div>
        <div className="fp-choices" role="tablist" aria-label="How to choose the position">
          {SETUP_MODES.map((m) => (
            <button key={m.id} role="tab" aria-selected={mode === m.id} className={`fp-choice ${mode === m.id ? "active" : ""}`} onClick={() => switchMode(m.id)}>
              <Icon name={m.icon} size={17} />
              <span>{m.label}</span>
            </button>
          ))}
        </div>
        <p className="mode-hint">{current.hint}</p>
      </div>

      {mode === "moves" && (
        <>
          <MoveList
            sans={game.sans}
            current={game.ply}
            onSelect={game.setPly}
            startMoveNumber={Number(game.startFen.split(" ")[5] ?? 1)}
            startsWithBlack={game.startFen.split(" ")[1] === "b"}
            emptyText="No moves yet. Make the first move on the board."
          />
          <select
            className="select"
            value=""
            aria-label="Start from an opening"
            onChange={(e) => {
              const [oid, lid] = e.target.value.split(":");
              const line = OPENINGS.find((o) => o.id === oid)?.lines.find((l) => l.id === lid);
              if (line) load(START_FEN, parseLine(line.pgn).map((m) => m.san));
            }}
          >
            <option value="">Or start from an opening…</option>
            {OPENINGS.map((o) => (
              <optgroup key={o.id} label={o.name}>
                {o.lines.map((l) => (
                  <option key={l.id} value={`${o.id}:${l.id}`}>
                    {l.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <form
            className="fp-input-row"
            onSubmit={(e) => {
              e.preventDefault();
              loadText(movesText, () => setMovesText(""));
            }}
          >
            <input className="input grow" value={movesText} onChange={(e) => setMovesText(e.target.value)} placeholder="Or type moves: 1.d4 d5 2.c4" aria-label="Type moves" />
            <button className="btn" disabled={!movesText.trim()}>
              Load
            </button>
          </form>
        </>
      )}

      {mode === "editor" && (
        <>
          <EditorPalette ed={ed} variant="grid" className="fp-phone-only" />
          <EditorOptions ed={ed} />
          {ed.result.error && (
            <Note tone="bad" icon="warning" title="This position can't be played yet">
              <span className="small">{ed.result.error}</span>
            </Note>
          )}
        </>
      )}

      {mode === "paste" && (
        <form
          className="fp-paste"
          onSubmit={(e) => {
            e.preventDefault();
            loadText(pasteText, () => setPasteText(""));
          }}
        >
          <textarea
            rows={3}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            placeholder={"e.g. 1. e4 e5 2. Nf3 Nc6\nor a FEN: r1bqkbnr/pppp1ppp/2n5/…"}
            spellCheck={false}
            aria-label="FEN or PGN"
          />
          <button className="btn primary" disabled={!pasteText.trim()}>
            <Icon name="paste" size={16} /> Load
          </button>
        </form>
      )}

      {error && (
        <Note tone="bad" icon="warning">
          <span className="small">{error}</span>
        </Note>
      )}

      <div className="fp-summary">
        {!editing && (
          <div className="small">
            Starting from <b>{where}</b>, with {cap(toMove)} to move.
            {live?.lines[0] && <span className="muted"> Engine evaluation {formatScore(live.lines[0].score)}.</span>}
          </div>
        )}
        <div className="fp-field">
          <span className="fp-label">I play</span>
          <div className="segmented fp-side-switch">
            {(["white", "black"] as const).map((s) => (
              <button key={s} className={side === s ? "active" : ""} onClick={() => setSideChoice(s === toMove ? "auto" : s)} aria-pressed={side === s}>
                <span className={`fp-dot ${s}`} />
                {cap(s)}
                {s === toMove && <span className="tiny muted">(to move)</span>}
              </button>
            ))}
          </div>
        </div>
        {side !== toMove && !blocked && <p className="tiny muted fp-tight">Your opponent moves first.</p>}
      </div>
    </Panel>
  );

  if (editing) {
    return <Workspace drawArrows={false} board={<EditorBoard ed={ed} />} controls={<EditorPalette ed={ed} className="fp-desktop-only" />} panel={panel} />;
  }

  return (
    <Workspace
      evalBar={<EvalBar score={live?.lines[0]?.score} orientation={orientation} />}
      board={<Board fen={game.fen} orientation={orientation} movable="both" lastMove={game.lastMove} onMove={(from, to, promotion) => Boolean(game.apply({ from, to, promotion }))} />}
      controls={
        <>
          <NavButtons ply={game.ply} max={game.moves.length} setPly={game.setPly} />
          <button className="btn icon-only" onClick={() => game.undo()} disabled={game.ply === 0} title="Undo last move" aria-label="Undo last move">
            <Icon name="takeback" />
          </button>
          <span className="fp-ctl-gap" />
          <button className="btn ghost icon-only" onClick={() => setOrientation(orientation === "white" ? "black" : "white")} title="Flip board" aria-label="Flip board">
            <Icon name="flip" />
          </button>
          <button className="btn ghost icon-only" onClick={() => game.reset(START_FEN)} title="Back to the starting position" aria-label="Back to the starting position">
            <Icon name="restart" />
          </button>
        </>
      }
      panel={panel}
    />
  );
}

// ===========================================================================
// Step 2 — practise from the position
// ===========================================================================

function Practice({ origin, side, onBack }: { origin: Origin; side: Side; onBack: () => void }) {
  const navigate = useNavigate();
  const startFen = useMemo(() => fenAfter(origin), [origin]);
  const game = useGame(startFen);
  const liveEngine = useEngine();
  const workEngine = useEngine();
  const oppEngine = useEngine();
  const userColor = side === "white" ? "w" : "b";
  const band: BandId = "club";

  const [replyMode, setReplyMode] = useState<ReplyMode>("best");
  const [showEval, setShowEval] = useState(true);
  const [orientation, setOrientation] = useState<Side>(side);
  const [showLines, setShowLines] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [revealedFen, setRevealedFen] = useState<string | null>(null);
  const { showBest } = useSettings();
  const [hintFen, setHintFen] = useState<string | null>(null);
  const [judgments, setJudgments] = useState<Record<number, Judgment>>({});
  // move checks still running, by token (the student's and the opponent's can overlap)
  const [judging, setJudging] = useState<Record<number, { idx: number; fen: string; color: "w" | "b" }>>({});
  const [oppInfo, setOppInfo] = useState<OppInfo | null>(null);
  const [pendingReply, setPendingReply] = useState(startFen.split(" ")[1] !== userColor);
  const [manualOnce, setManualOnce] = useState(false);
  const [oppThinking, setOppThinking] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);
  const [copied, setCopied] = useState<"pgn" | "fen" | null>(null);
  const oppReq = useRef(0);
  const cache = useRef(new Map<string, Analysis>());
  const movesRef = useRef<PlayedMove[]>(game.moves);
  const judgeTok = useRef(0);
  const latestJudge = useRef<Record<number, number>>({});
  const awarded = useRef(new Set<string>());

  useEffect(() => {
    movesRef.current = game.moves;
  }, [game.moves]);

  const { analysis, thinking } = useAnalysis(liveEngine, game.fen, { multipv: 3, depth: 18 });
  // right after a move, `analysis` can still belong to the previous position — never trust it for this one
  const live = analysis && analysis.fen === game.fen ? analysis : null;
  useEffect(() => {
    if (analysis && !thinking && analysis.depth >= 14 && analysis.fen === game.fen) cache.current.set(analysis.fen, analysis);
  }, [analysis, thinking, game.fen]);

  const chess = useMemo(() => new Chess(game.fen), [game.fen]);
  const turn = chess.turn();
  const isUserTurn = turn === userColor;
  const gameOver = chess.isGameOver();
  const bestUci = live?.lines[0]?.moves[0] ?? live?.bestMove ?? null;
  const bestSan = bestUci ? uciLineToSan(game.fen, [bestUci])[0] : undefined;
  const depth = live?.depth ?? 0;
  // only reveal a move the engine is fairly sure about (or a finished search, e.g. a forced mate found early)
  const bestReady = Boolean(bestUci && bestSan) && (depth >= REVEAL_DEPTH || !thinking);

  useArrowKeys({ left: () => goTo(game.ply - 1), right: () => goTo(game.ply + 1), home: () => goTo(0), end: () => goTo(game.moves.length) });

  function stopReply() {
    oppReq.current++;
    oppEngine?.cancelAll();
    setOppThinking(false);
  }

  function goTo(n: number) {
    stopReply();
    setPendingReply(false);
    setManualOnce(false);
    game.setPly(n);
  }

  // ---------------------------------------------------------------- judge every move played
  async function judge(idx: number, fenBefore: string, played: PlayedMove, color: "w" | "b") {
    if (!workEngine) return;
    const tok = ++judgeTok.current;
    latestJudge.current[idx] = tok;
    setJudging((j) => ({ ...j, [tok]: { idx, fen: played.fen, color } }));
    try {
      const cb = cache.current.get(fenBefore);
      // top 3 lines, so the student can compare their move with the engine's best options
      const before = cb && cb.fen === fenBefore && cb.lines.length >= 3 ? cb : await workEngine.analyze(fenBefore, { depth: 14, multipv: 3 });
      const ca = cache.current.get(played.fen);
      const after = ca && ca.fen === played.fen ? ca : await workEngine.analyze(played.fen, { depth: 14 });
      // a newer move replaced this one (you went back and branched) — drop the stale result
      if (latestJudge.current[idx] !== tok || movesRef.current[idx]?.fen !== played.fen) return;
      const sb = before.lines[0]?.score;
      const sa = after.lines[0]?.score;
      if (!sb || !sa) return;
      const loss = winLoss(sb, sa, color);
      const playedUci = played.from + played.to + (played.san.includes("=") ? played.san.split("=")[1][0].toLowerCase() : "");
      const cls = classify(loss, playedUci === before.bestMove || playedUci === before.lines[0]?.moves[0]);
      const bestLine = uciLineToSan(fenBefore, before.lines[0]?.moves ?? [], 6);
      setJudgments((j) => ({
        ...j,
        [idx]: { fenAfter: played.fen, san: played.san, color, cls, loss, scoreBefore: sb, scoreAfter: sa, bestSan: bestLine[0], bestLine, fenBefore, before },
      }));
      if (color === userColor) {
        if (cls === "mistake" || cls === "blunder") sounds.wrong();
        else if (cls === "best") sounds.notify();
      }
    } catch (e) {
      if (!(e instanceof CancelledError)) console.error(e);
    } finally {
      setJudging((j) => {
        const next = { ...j };
        delete next[tok];
        return next;
      });
    }
  }

  function afterMove(fenBefore: string, played: PlayedMove, color: "w" | "b", idx: number) {
    setRevealedFen(null);
    setHintFen(null);
    movesRef.current = [...movesRef.current.slice(0, idx), played];
    // the move list may have been rewritten from this point
    setJudgments((j) => Object.fromEntries(Object.entries(j).filter(([k]) => Number(k) < idx)));
    void judge(idx, fenBefore, played, color);
  }

  /** XP once per checkmate the student actually found themselves. */
  function checkFinish(played: PlayedMove, color: "w" | "b", byHand: boolean) {
    if (color !== userColor || !new Chess(played.fen).isCheckmate()) return;
    sounds.success();
    if (byHand && replyMode !== "manual" && !awarded.current.has(played.fen)) {
      awarded.current.add(played.fen);
      complete("practice:checkmate", 20);
    }
  }

  function onMove(from: Square, to: Square, promotion?: string, byHand = true): boolean {
    const fenBefore = game.fen;
    const idx = game.ply;
    const color = turn;
    const played = game.apply({ from, to, promotion });
    if (!played) return false;
    afterMove(fenBefore, played, color, idx);
    setOppInfo(null);
    if (color === userColor) setPendingReply(replyMode !== "manual");
    else setManualOnce(false);
    checkFinish(played, color, byHand);
    return true;
  }

  function playUciAsMove(uci: string) {
    onMove(uci.slice(0, 2) as Square, uci.slice(2, 4) as Square, uci[4], false);
  }

  // ---------------------------------------------------------------- opponent replies
  async function opponentMove(style: "best" | "club") {
    if (!oppEngine || isUserTurn || gameOver) return;
    const my = ++oppReq.current;
    const fen = game.fen;
    const idx = game.ply;
    const color = turn;
    setManualOnce(false);
    setOppThinking(true);
    try {
      await new Promise((r) => setTimeout(r, 350));
      if (my !== oppReq.current) return;
      let choice = await chooseOpponentMove(oppEngine, fen, style, band);
      if (my !== oppReq.current || !choice) return;
      let played = game.playUci(choice.uci);
      if (!played && choice.source !== "engine") {
        // e.g. an explorer move we couldn't read — fall back to the engine
        choice = await chooseOpponentMove(oppEngine, fen, "best", band);
        if (my !== oppReq.current || !choice) return;
        played = game.playUci(choice.uci);
      }
      if (!played) return;
      setOppInfo({ fenAfter: played.fen, san: played.san, source: choice.source, note: choice.note });
      afterMove(fen, played, color, idx);
    } catch (e) {
      if (!(e instanceof CancelledError)) console.error(e);
    } finally {
      if (my === oppReq.current) {
        setOppThinking(false);
        setPendingReply(false);
      }
    }
  }

  useEffect(() => {
    if (!pendingReply || isUserTurn || gameOver || !game.atEnd || !oppEngine || replyMode === "manual") return;
    void opponentMove(replyMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingReply, isUserTurn, gameOver, game.atEnd, oppEngine, replyMode]);

  function changeReplyMode(m: ReplyMode) {
    if (m === replyMode) return;
    const waiting = pendingReply || oppThinking;
    stopReply();
    // switching to "I move both sides" cancels the reply; switching style restarts it
    setPendingReply(m !== "manual" && waiting);
    setReplyMode(m);
  }

  // ---------------------------------------------------------------- coach
  function ask(text: string, context?: Partial<CoachContext>) {
    setAutoAsk({ id: Date.now(), text, context });
    setCoachOpen(true);
  }

  const getContext = (): CoachContext => ({
    activity: `Free practice: the student set up this position and plays ${side}. They are learning by trying moves and asking why.`,
    fen: game.fen,
    startFen: origin.startFen,
    moves: [...origin.sans, ...game.sans.slice(0, game.ply)],
    analysis: live,
  });
  /** The position shown now, frozen for a question (it may wait in the coach's queue while the game moves on). */
  const here = (): Partial<CoachContext> => ({ fen: game.fen, moves: [...origin.sans, ...game.sans.slice(0, game.ply)], analysis: live });

  // ---------------------------------------------------------------- derived UI state
  const lastIdx = game.ply - 1;
  const lastJ = lastIdx >= 0 ? judgments[lastIdx] : undefined;
  const lastJudgment = lastJ && lastJ.fenAfter === game.moves[lastIdx]?.fen ? lastJ : undefined;
  const lastMoveIsUser = lastIdx >= 0 && new Chess(game.moves[lastIdx].fen).turn() !== userColor;
  const userJudgment = lastJudgment && lastJudgment.color === userColor ? lastJudgment : undefined;
  const previousUserIdx = lastMoveIsUser ? lastIdx : lastIdx - 1;
  const prevUserJ = previousUserIdx >= 0 ? judgments[previousUserIdx] : undefined;
  const shownJudgment = userJudgment ?? (prevUserJ && prevUserJ.fenAfter === game.moves[previousUserIdx]?.fen && prevUserJ.color === userColor ? prevUserJ : undefined);
  const currentOpp = oppInfo && oppInfo.fenAfter === game.fen ? oppInfo : null;
  const revealed = (showBest || revealedFen === game.fen) && bestReady;
  const hinted = hintFen === game.fen && bestReady;
  const classes = game.moves.map((m, i) => (judgments[i]?.fenAfter === m.fen ? judgments[i].cls : null));
  // "Checking your move..." only while the check of the student's latest move (on this branch) is running
  const checkingUserMove =
    !shownJudgment &&
    previousUserIdx >= 0 &&
    Object.values(judging).some((p) => p.color === userColor && p.idx === previousUserIdx && p.fen === game.moves[previousUserIdx]?.fen);
  // the automatic reply is about to start (avoids a flash of the "Their move" buttons)
  const replying = oppThinking || (pendingReply && replyMode !== "manual" && !isUserTurn && game.atEnd && !gameOver);

  const arrows: Arrow[] = [];
  if (revealed && bestUci) arrows.push({ startSquare: bestUci.slice(0, 2), endSquare: bestUci.slice(2, 4), color: ARROW.best });
  if (showLines && live?.lines[1]?.moves[0]) {
    const u = live.lines[1].moves[0];
    arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: ARROW.info });
  }
  const highlights = hinted && bestUci ? { [bestUci.slice(0, 2)]: { boxShadow: "inset 0 0 0 4px rgba(255, 200, 0, 0.85)" } } : undefined;

  const movable =
    gameOver || replying
      ? "none"
      : replyMode === "manual"
        ? "both"
        : isUserTurn
          ? side
          : manualOnce
            ? side === "white"
              ? "black"
              : "white"
            : "none";

  function pgn(): string {
    const g = new Chess(origin.startFen);
    [...origin.sans, ...game.sans].forEach((s) => g.move(s));
    g.setHeader("Event", "PeakChess free practice");
    g.setHeader("White", side === "white" ? "You" : "Opponent");
    g.setHeader("Black", side === "black" ? "You" : "Opponent");
    return g.pgn();
  }

  async function copy(kind: "pgn" | "fen") {
    if (await copyText(kind === "pgn" ? pgn() : game.fen)) {
      setCopied(kind);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1500);
    }
  }

  /** Back to the student's last decision (before their last move), so they can try something else. */
  function retry() {
    let i = game.ply - 1;
    while (i >= 0 && new Chess(game.moves[i].fen).turn() === userColor) i--;
    goTo(Math.max(0, i));
  }

  const userWon = gameOver && chess.isCheckmate() && chess.turn() !== userColor;
  const userLost = gameOver && chess.isCheckmate() && chess.turn() === userColor;
  const resultText = !gameOver ? null : userWon ? "Checkmate. You win!" : userLost ? "You've been checkmated." : "The game is drawn.";
  const opp: Side = side === "white" ? "black" : "white";
  const judgmentIdx = shownJudgment ? game.moves.findIndex((m) => m.fen === shownJudgment.fenAfter) : -1;

  const panel = (
    <Panel
      className="fp-panel"
      head={
        <PanelHead
          kicker={{ label: "Change position", onClick: onBack }}
          meta={<span className={`side-pill ${side}`}>You play {cap(side)}</span>}
          title="Practice game"
          right={
            <select className="select fp-reply" value={replyMode} onChange={(e) => changeReplyMode(e.target.value as ReplyMode)} aria-label="How your opponent replies" title="How your opponent replies">
              <option value="best">Opponent: best move</option>
              <option value="club">Opponent: club player</option>
              <option value="manual">I move both sides</option>
            </select>
          }
        />
      }
      foot={
        <>
          <button className="btn" onClick={() => goTo(Math.max(0, game.ply - (isUserTurn ? 2 : 1)))} disabled={game.ply === 0} title="Take back your last move (and the reply)">
            <Icon name="takeback" /> Take back
          </button>
          <button className="btn" onClick={() => navigate("/review", { state: { pgn: pgn() } })} disabled={game.moves.length === 0} title="Review the whole game move by move">
            <Icon name="review" /> Review
          </button>
        </>
      }
    >
      {resultText && (
        <Note tone={userWon ? "win" : userLost ? "bad" : "neutral"} icon={userWon ? "trophy" : userLost ? "wrong" : "scale"} title={resultText}>
          <div className="row wrap">
            <button className="btn small" onClick={retry}>
              <Icon name="takeback" size={16} /> Go back and try again
            </button>
          </div>
        </Note>
      )}

      {!gameOver && <BestMoveSwitch />}

      {/* 1. Whose turn is it, and what can I do? (always first: the current step) */}
      {!gameOver &&
        (isUserTurn ? (
          <Note tone="good" icon="hand" title="Your move">
            {!revealed ? (
              <>
                <div className="turn-sub">{hinted ? "The best move starts with the highlighted piece." : "Play a move on the board, or get a little help."}</div>
                <div className="row wrap">
                  <button className="btn small" onClick={() => setRevealedFen(game.fen)} disabled={!bestReady}>
                    <Icon name="hint" size={16} /> {bestReady ? "Show best move" : `Engine thinking… (depth ${depth})`}
                  </button>
                  <button className="btn small" onClick={() => setHintFen(game.fen)} disabled={!bestReady || hinted}>
                    <Icon name="show" size={16} /> Which piece?
                  </button>
                </div>
              </>
            ) : (
              <div className="fp-best">
                <div>
                  Best move <b className="fp-best-move">{bestSan}</b>{" "}
                  <span className="muted small">
                    {formatScore(live?.lines[0]?.score)} at depth {depth}
                    {thinking ? ", still checking" : ""}
                  </span>
                </div>
                {live?.lines[0] && <div className="muted small fp-line">{formatLine(game.fen, uciLineToSan(game.fen, live.lines[0].moves, 8))}</div>}
                <div className="row wrap">
                  <button className="btn small" onClick={() => ask(`Why is ${bestSan} the best move here? What's the idea, and what happens if I play something else?`, here())}>
                    <Icon name="coach" size={16} /> Why is it best?
                  </button>
                  <button className="btn small" onClick={() => bestUci && playUciAsMove(bestUci)} disabled={movable === "none"}>
                    <Icon name="start" size={16} /> Play it for me
                  </button>
                </div>
              </div>
            )}
          </Note>
        ) : (
          <Note tone="neutral" icon="bot" title={replying ? "Opponent is thinking…" : `${cap(opp)} to move`}>
            <div className="turn-sub">
              {replying
                ? "Your opponent is thinking…"
                : manualOnce
                  ? "Make their move on the board."
                  : replyMode === "manual"
                    ? "You play both sides: make their move on the board, or let the engine pick."
                    : "Choose how your opponent replies."}
            </div>
            {!replying && (
              <div className="row wrap">
                <button className="btn small primary" onClick={() => void opponentMove("best")}>
                  <Icon name="engine" size={16} /> Engine reply
                </button>
                <button className="btn small" onClick={() => void opponentMove("club")}>
                  <Icon name="people" size={16} /> Club reply
                </button>
                {replyMode !== "manual" && !manualOnce && (
                  <button className="btn small" onClick={() => setManualOnce(true)}>
                    <Icon name="hand" size={16} /> I'll move for them
                  </button>
                )}
                <button className="btn small" onClick={() => ask("What will my opponent most likely play here, what are their best options, and what should I watch out for?", here())}>
                  <Icon name="coach" size={16} /> What will they play?
                </button>
              </div>
            )}
          </Note>
        ))}

      {/* 2. The last exchange in one note: how good my move was, and what they replied */}
      {shownJudgment && (
        <Note tone={shownJudgment.cls === "mistake" || shownJudgment.cls === "blunder" ? "bad" : shownJudgment.cls === "inaccuracy" ? "info" : "good"}>
          <div className="note-title">
            <ClassBadge cls={shownJudgment.cls} />
            <span>
              {shownJudgment.san}: {CLASS_META[shownJudgment.cls].label}
            </span>
          </div>
          <div className="tiny muted">
            Evaluation went from {formatScore(shownJudgment.scoreBefore)} to {formatScore(shownJudgment.scoreAfter)}
          </div>
          {shownJudgment.cls !== "best" && shownJudgment.bestSan && (
            <div className="small fp-line">
              The engine preferred <b>{shownJudgment.bestSan}</b>: <span className="muted">{formatLine(shownJudgment.fenBefore, shownJudgment.bestLine)}</span>
            </div>
          )}
          {currentOpp && (
            <div className="small fp-reply-line">
              {sideName(turn === "w" ? "b" : "w")} replied <b>{currentOpp.san}</b>
              <span className="muted">
                , {SOURCE_LABEL[currentOpp.source]}.{currentOpp.note ? ` ${currentOpp.note}` : ""}
              </span>
            </div>
          )}
          <div className="row wrap inline-actions">
            {shownJudgment.cls !== "best" ? (
              <>
                <button
                  className="btn small"
                  onClick={() =>
                    ask(`I played ${shownJudgment.san}. Why is ${shownJudgment.bestSan} better than my move? What did I miss?`, {
                      fen: shownJudgment.fenBefore,
                      moves: [...origin.sans, ...game.sans.slice(0, Math.max(0, judgmentIdx))],
                      analysis: shownJudgment.before,
                    })
                  }
                >
                  <Icon name="coach" size={16} /> Why is {shownJudgment.bestSan} better?
                </button>
                <button className="btn small" onClick={() => goTo(Math.max(0, judgmentIdx))}>
                  <Icon name="takeback" size={16} /> Try another move
                </button>
              </>
            ) : (
              <button className="btn small" onClick={() => ask(`I played ${shownJudgment.san}, the engine's top move. Explain why it's strong and what the plan is now.`, here())}>
                <Icon name="coach" size={16} /> Why is it good?
              </button>
            )}
            {currentOpp && (
              <button className="btn small" onClick={() => ask(`Why did my opponent play ${currentOpp.san}? What is it threatening, and how should I respond?`, here())}>
                <Icon name="coach" size={16} /> Why {currentOpp.san}?
              </button>
            )}
          </div>
        </Note>
      )}
      {checkingUserMove && (
        <p className="small muted fp-tight">
          <Icon name="engine" size={15} /> Checking your move…
        </p>
      )}

      {/* the opponent's reply on its own, when there is no verdict to attach it to */}
      {currentOpp && !shownJudgment && (
        <Note tone="neutral" icon="bot" title={`${sideName(turn === "w" ? "b" : "w")} played ${currentOpp.san}`}>
          <div className="small">
            {SOURCE_LABEL[currentOpp.source][0].toUpperCase() + SOURCE_LABEL[currentOpp.source].slice(1)}. {currentOpp.note}
          </div>
          <div className="row">
            <button className="btn small" onClick={() => ask(`Why did my opponent play ${currentOpp.san}? What is it threatening, and how should I respond?`, here())}>
              <Icon name="coach" size={16} /> Why?
            </button>
          </div>
        </Note>
      )}

      {/* 3. Look-back: my move vs the engine's top 3, folded */}
      {shownJudgment && (
        <TopMoves collapsed compare={{ fen: shownJudgment.fenBefore, analysis: shownJudgment.before, played: shownJudgment.san, playedScore: shownJudgment.scoreAfter }} />
      )}

      <div className="fp-section">
        <div className="row end fp-copy">
          <button className="btn ghost small" onClick={() => copy("fen")} title="Copy this position as FEN">
            <Icon name={copied === "fen" ? "check" : "copy"} size={15} /> {copied === "fen" ? "Copied" : "Copy FEN"}
          </button>
          <button className="btn ghost small" onClick={() => copy("pgn")} title="Copy the whole game as PGN">
            <Icon name={copied === "pgn" ? "check" : "copy"} size={15} /> {copied === "pgn" ? "Copied" : "Copy PGN"}
          </button>
        </div>
        <MoveList
          sans={game.sans}
          current={game.ply}
          onSelect={goTo}
          classes={classes}
          startMoveNumber={Number(startFen.split(" ")[5] ?? 1)}
          startsWithBlack={startFen.split(" ")[1] === "b"}
          emptyText="No moves yet. Play one on the board to start."
        />
        {game.ply < game.moves.length && <p className="tiny muted fp-tight">You went back. Play a different move to try another idea, or use the arrows to return.</p>}
      </div>

      <div className="fp-section">
        <button className="disclosure-head" onClick={() => setShowLines((v) => !v)} aria-expanded={showLines}>
          <Icon name="engine" size={16} /> Engine lines
        </button>
        {showLines && <EnginePanel analysis={live} thinking={thinking} fen={game.fen} onPlay={movable === "none" ? undefined : playUciAsMove} />}
        <button className="disclosure-head" onClick={() => setShowBreakdown((v) => !v)} aria-expanded={showBreakdown}>
          <Icon name="scale" size={16} /> Who's better and why
        </button>
        {showBreakdown && <BreakdownPanel fen={game.fen} analysis={live} compact />}
      </div>
    </Panel>
  );

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      evalBar={showEval ? <EvalBar score={live?.lines[0]?.score} orientation={orientation} /> : undefined}
      board={<Board fen={game.fen} orientation={orientation} movable={movable} onMove={onMove} lastMove={game.lastMove} arrows={arrows} highlights={highlights} />}
      controls={
        <>
          <NavButtons ply={game.ply} max={game.moves.length} setPly={goTo} />
          <span className="fp-ctl-gap" />
          <button className="btn ghost icon-only" onClick={() => setOrientation(orientation === "white" ? "black" : "white")} title="Flip board" aria-label="Flip board">
            <Icon name="flip" />
          </button>
          <button
            className={`btn ghost icon-only ${showEval ? "fp-on" : ""}`}
            onClick={() => setShowEval((v) => !v)}
            title={showEval ? "Hide the evaluation bar" : "Show the evaluation bar"}
            aria-label={showEval ? "Hide the evaluation bar" : "Show the evaluation bar"}
            aria-pressed={showEval}
          >
            <Icon name={showEval ? "show" : "hide"} />
          </button>
        </>
      }
      panel={panel}
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          getContext={getContext}
          autoAsk={autoAsk}
          resetKey={startFen}
          greeting={`Practice time! You play **${side}**. Make a move and I'll tell you how good it was, or ask me **"what's the best move?"**, **"why?"** or **"what if I play Nf3?"**.`}
          suggestions={["What's the plan here?", "What is my opponent threatening?", "Which of my pieces is worst?"]}
        />
      }
    />
  );
}
