import "../styles/pages/practice.css";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { ARROW, Board } from "../components/Board";
import { checkFen } from "../components/BoardEditor";
import { EvalBar } from "../components/EvalBar";
import { MoveList, NavButtons } from "../components/MoveList";
import { BreakdownPanel, EngineMini, EnginePanel, MovesPanel } from "../components/Panels";
import { CoachSheet, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import type { CoachAsk } from "../components/CoachChat";
import { Icon } from "../components/Icon";
import { useAnalysis, useArrowKeys, useEngine, useExplorer } from "../lib/hooks";
import { sansToMoves, useGame, type PlayedMove } from "../lib/useGame";
import { bookMoves, type BandId } from "../lib/explorer";
import { START_FEN, uciLineToSan } from "../lib/chessUtils";
import { sounds } from "../lib/sound";

const BAND: BandId = "club";

/** Accepts full or short FENs; positions that are already over are fine to look at here. */
function readFen(text: string): { fen: string } | { error: string } {
  const r = checkFen(text);
  if (r.fen) return { fen: new Chess(r.fen).fen() };
  return { error: r.error ?? "That FEN isn't valid." };
}

/**
 * A pasted game: a full PGN (headers and all, even squashed onto one line by the input box) or a
 * bare move list ("1. e4 e5 2. Nf3"). Returns the start position and the moves, or null.
 */
function readPgn(text: string): { startFen: string; moves: PlayedMove[] } | null {
  const t = text
    .trim()
    .replace(/\]\s*\[/g, "]\n[") // headers on their own lines
    .replace(/\]\s*(?=[^\s[])/, "]\n\n"); // a blank line before the moves
  if (!/\b(?:[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]|O-O(?:-O)?)\b/.test(t)) return null;
  const g = new Chess();
  try {
    g.loadPgn(t);
  } catch {
    return null;
  }
  const sans = g.history();
  if (!sans.length) return null;
  const startFen = g.getHeaders().FEN || START_FEN;
  try {
    return { startFen, moves: sansToMoves(startFen, sans) };
  } catch {
    return null;
  }
}

export function AnalysisPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const initial = useMemo(() => {
    const f = params.get("fen");
    if (f) {
      const r = readFen(f);
      if ("fen" in r) return r.fen;
    }
    return START_FEN;
  }, [params]);
  const game = useGame(initial);
  const engine = useEngine();
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [fenInput, setFenInput] = useState("");
  const [fenError, setFenError] = useState("");
  const [showLines, setShowLines] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);
  const [copied, setCopied] = useState(false);
  const { analysis, thinking } = useAnalysis(engine, game.fen, { multipv: 3 });
  const live = analysis && analysis.fen === game.fen ? analysis : null;
  const explorer = useExplorer(game.fen, BAND, true);
  const book = useMemo(() => bookMoves(game.fen), [game.fen]);
  const over = useMemo(() => new Chess(game.fen).isGameOver(), [game.fen]);

  useArrowKeys({ left: () => game.setPly(game.ply - 1), right: () => game.setPly(game.ply + 1), home: () => game.setPly(0), end: () => game.setPly(game.moves.length) });

  function onMove(from: Square, to: Square, promotion?: string) {
    return Boolean(game.apply({ from, to, promotion }));
  }
  function playSan(san: string) {
    game.apply(san);
  }
  function playUci(u: string) {
    const san = uciLineToSan(game.fen, [u])[0];
    if (san) playSan(san);
  }

  function loadFen() {
    const r = readFen(fenInput);
    if ("error" in r) {
      // not a FEN: maybe a whole game. Load it with every move, at the final position.
      const pgn = readPgn(fenInput);
      if (!pgn) {
        setFenError(`${r.error} You can also paste a whole game (PGN) or a move list like "1. e4 e5 2. Nf3".`);
        return;
      }
      game.load(pgn.startFen, pgn.moves);
      setOrientation(pgn.startFen.split(" ")[1] === "w" ? "white" : "black");
      setFenError("");
      setFenInput("");
      return;
    }
    game.reset(r.fen);
    setOrientation(r.fen.split(" ")[1] === "w" ? "white" : "black");
    setFenError("");
    setFenInput("");
  }

  async function copyFen() {
    try {
      await navigator.clipboard.writeText(game.fen);
      sounds.notify();
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt("Copy this FEN:", game.fen);
    }
  }

  function ask(text: string) {
    // freeze the position: the question may wait in the coach's queue while you keep moving
    setAutoAsk({ id: Date.now(), text, context: { fen: game.fen, startFen: game.startFen, moves: game.sans.slice(0, game.ply), analysis: live, book, explorer: explorer.result } });
    setCoachOpen(true);
  }

  const arrows: Arrow[] = [];
  if (live?.lines[0]?.moves[0]) {
    const u = live.lines[0].moves[0];
    arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: ARROW.best });
  }
  const bestSan = live?.lines[0]?.moves[0] ? uciLineToSan(game.fen, [live.lines[0].moves[0]])[0] : undefined;

  const panel = (
    <Panel
      className="fp-panel"
      head={<PanelHead icon="analysis" title="Analysis board" sub="Move both sides to try ideas. Everything below follows the board." />}
      foot={
        <>
          <button
            className="btn primary"
            onClick={() => navigate(`/practice?fen=${encodeURIComponent(game.fen)}`)}
            disabled={over}
            title={over ? "The game is over in this position" : "Open this position in Free practice and play it out against the engine"}
          >
            <Icon name="practice" /> Practise from here
          </button>
        </>
      }
    >
      <form
        className="fp-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          loadFen();
        }}
      >
        <input className="input grow" value={fenInput} onChange={(e) => setFenInput(e.target.value)} placeholder="Paste a FEN or a whole game (PGN)" aria-label="FEN or PGN" spellCheck={false} />
        <button className="btn" disabled={!fenInput.trim()}>
          Load
        </button>
        <button type="button" className="btn ghost icon-only" onClick={copyFen} title={copied ? "Copied" : "Copy this position as FEN"} aria-label="Copy this position as FEN">
          <Icon name={copied ? "check" : "copy"} />
        </button>
      </form>
      {fenError && (
        <Note tone="bad" icon="warning">
          <span className="small">{fenError}</span>
        </Note>
      )}

      <div className="fp-section">
        <h3 className="fp-sec-title">
          <Icon name="engine" size={16} /> Engine
        </h3>
        <EngineMini analysis={live} fen={game.fen} />
        {bestSan && (
          <div className="row wrap">
            <button className="btn small" onClick={() => ask(`Explain the engine's top move ${bestSan}. What's the idea?`)}>
              <Icon name="coach" size={15} /> Why {bestSan}?
            </button>
          </div>
        )}
        <button className="disclosure-head" onClick={() => setShowLines((v) => !v)} aria-expanded={showLines}>
          <Icon name="engine" size={16} /> Engine lines
        </button>
        {showLines && <EnginePanel analysis={live} thinking={thinking} fen={game.fen} onPlay={playUci} />}
      </div>

      <div className="fp-section">
        <h3 className="fp-sec-title">Moves played</h3>
        <MoveList
          sans={game.sans}
          current={game.ply}
          onSelect={game.setPly}
          startMoveNumber={Number(game.startFen.split(" ")[5] ?? 1)}
          startsWithBlack={game.startFen.split(" ")[1] === "b"}
          emptyText="No moves yet. Make a move on the board."
        />
      </div>

      <div className="fp-section">
        <h3 className="fp-sec-title">
          <Icon name="people" size={16} /> What players play here
        </h3>
        <MovesPanel book={book} explorer={explorer.result} loading={explorer.loading} onPlay={playSan} />
      </div>

      <div className="fp-section">
        <div className="row between">
          <h3 className="fp-sec-title">
            <Icon name="scale" size={16} /> Who's better and why
          </h3>
          <button className="btn ghost small" onClick={() => setShowDetails((v) => !v)} aria-expanded={showDetails}>
            {showDetails ? "Less detail" : "More detail"}
            <Icon name="expand" size={14} className={showDetails ? "fp-rot" : ""} />
          </button>
        </div>
        <BreakdownPanel fen={game.fen} compact={!showDetails} />
      </div>
    </Panel>
  );

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      evalBar={<EvalBar score={live?.lines[0]?.score} orientation={orientation} />}
      board={<Board fen={game.fen} orientation={orientation} onMove={onMove} movable="both" lastMove={game.lastMove} arrows={arrows} />}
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
          <button className="btn ghost icon-only" onClick={() => game.reset(START_FEN)} title="Reset to the starting position" aria-label="Reset to the starting position">
            <Icon name="restart" />
          </button>
        </>
      }
      panel={panel}
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          autoAsk={autoAsk}
          getContext={() => ({
            activity: "Free analysis on the analysis board",
            fen: game.fen,
            startFen: game.startFen,
            moves: game.sans.slice(0, game.ply),
            analysis: live,
            book,
            explorer: explorer.result,
          })}
          suggestions={["Who is better and why?", "What's the best plan here?", "What are the threats?", "Explain the engine's top move"]}
        />
      }
    />
  );
}
