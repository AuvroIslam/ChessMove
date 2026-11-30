import "../styles/pages/play-review.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { ARROW, Board } from "../components/Board";
import { EvalBar } from "../components/EvalBar";
import { MoveList, NavButtons } from "../components/MoveList";
import { EngineMini } from "../components/Panels";
import { CoachSheet, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import { useAnalysis, useArrowKeys, useEngine } from "../lib/hooks";
import { useGame } from "../lib/useGame";
import { CancelledError } from "../lib/engine";
import { START_FEN, uciLineToSan } from "../lib/chessUtils";
import { complete, isDone } from "../lib/progress";
import { sounds } from "../lib/sound";

type Tone = "green" | "blue" | "gold" | "red";

interface Bot {
  id: string;
  name: string;
  icon: IconName;
  /** Badge colour — grouped by strength so the grid reads from easy to hard. */
  tone: Tone;
  rating: number;
  skill: number;
  depth: number;
  /** Chance of choosing one of the engine's lower-ranked candidate moves. */
  sloppiness: number;
  blurb: string;
}

const BOTS: Bot[] = [
  { id: "pawny", name: "Pawny", icon: "botPawn", tone: "green", rating: 400, skill: 0, depth: 2, sloppiness: 0.6, blurb: "Just learned how the pieces move. Hangs things a lot." },
  { id: "rex", name: "Rookie Rex", icon: "botRook", tone: "green", rating: 700, skill: 1, depth: 3, sloppiness: 0.4, blurb: "Loves attacking, forgets to defend." },
  { id: "knightly", name: "Sir Knightly", icon: "botKnight", tone: "blue", rating: 1000, skill: 3, depth: 5, sloppiness: 0.25, blurb: "Knows the basics, misses tactics." },
  { id: "bella", name: "Bishop Bella", icon: "botBishop", tone: "blue", rating: 1300, skill: 6, depth: 7, sloppiness: 0.15, blurb: "A solid club player." },
  { id: "carl", name: "Castle Carl", icon: "botKing", tone: "gold", rating: 1600, skill: 9, depth: 9, sloppiness: 0.08, blurb: "Plays good positional chess." },
  { id: "quinn", name: "Queen Quinn", icon: "botQueen", tone: "gold", rating: 1900, skill: 13, depth: 11, sloppiness: 0.03, blurb: "Sharp and tactical." },
  { id: "gus", name: "Grandmaster Gus", icon: "botCrown", tone: "red", rating: 2300, skill: 17, depth: 14, sloppiness: 0, blurb: "Very strong. Good luck!" },
  { id: "fish", name: "Stockfish", icon: "botFish", tone: "red", rating: 3000, skill: 20, depth: 18, sloppiness: 0, blurb: "Full strength. You will lose." },
];

const LEVEL: Record<Tone, string> = { green: "Beginner", blue: "Club", gold: "Strong", red: "Expert" };

type Phase = "setup" | "playing" | "over";
type ColorChoice = "white" | "black" | "random";

interface Result {
  title: string;
  outcome: "win" | "loss" | "draw";
  xp: number;
}

export function PlayPage() {
  const navigate = useNavigate();
  const [phase, setPhase] = useState<Phase>("setup");
  const [bot, setBot] = useState<Bot>(BOTS[2]);
  const [colorChoice, setColorChoice] = useState<ColorChoice>("white");
  const [userSide, setUserSide] = useState<"white" | "black">("white");
  const [orientation, setOrientation] = useState<"white" | "black">("white");
  const [showEval, setShowEval] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [botThinking, setBotThinking] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  /** Bumped on every new game so the coach starts a fresh conversation. */
  const [gameNo, setGameNo] = useState(0);
  const game = useGame(START_FEN);
  const botEngine = useEngine();
  const helper = useEngine();
  const token = useRef(0);
  /** Latest position, so a slow hint for an older position can be ignored. */
  const fenRef = useRef(game.fen);
  fenRef.current = game.fen;
  const userColor = userSide === "white" ? "w" : "b";
  const chess = useMemo(() => new Chess(game.fen), [game.fen]);
  const turn = chess.turn();
  const engineVisible = phase === "over" || showEval;
  const { analysis } = useAnalysis(helper, game.fen, { enabled: engineVisible, multipv: 2, depth: 16 });

  // After the game, step through it with the arrow keys.
  useArrowKeys({
    left: () => phase === "over" && game.setPly(Math.max(0, game.ply - 1)),
    right: () => phase === "over" && game.setPly(Math.min(game.sans.length, game.ply + 1)),
    home: () => phase === "over" && game.setPly(0),
    end: () => phase === "over" && game.setPly(game.sans.length),
  });

  // "Resign" asks for a second tap, so a stray tap on a phone doesn't end the game.
  useEffect(() => {
    if (!confirmResign) return;
    const t = setTimeout(() => setConfirmResign(false), 3000);
    return () => clearTimeout(t);
  }, [confirmResign]);

  function start() {
    token.current++;
    const side = colorChoice === "random" ? (Math.random() < 0.5 ? "white" : "black") : colorChoice;
    setUserSide(side);
    setOrientation(side);
    game.reset(START_FEN);
    setHint(null);
    setResult(null);
    setConfirmResign(false);
    setCoachOpen(false);
    setGameNo((n) => n + 1);
    setPhase("playing");
  }

  // Game over detection
  useEffect(() => {
    if (phase !== "playing") return;
    if (chess.isGameOver()) {
      if (chess.isCheckmate()) {
        const userWon = chess.turn() !== userColor;
        finish(userWon ? "You win by checkmate!" : `${bot.name} wins by checkmate`, userWon ? "win" : "loss");
      } else if (chess.isStalemate()) finish("Draw by stalemate", "draw");
      else if (chess.isThreefoldRepetition()) finish("Draw by repetition", "draw");
      else if (chess.isInsufficientMaterial()) finish("Draw: not enough pieces left to mate", "draw");
      else finish("Draw", "draw");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game.fen, phase]);

  function finish(title: string, outcome: Result["outcome"]) {
    token.current++;
    setBotThinking(false);
    setHint(null);
    let xp = 0;
    if (outcome === "win") {
      xp = complete(`beat:${bot.id}`, Math.round(bot.rating / 20));
      sounds.success();
    } else sounds.notify();
    setResult({ title, outcome, xp });
    setPhase("over");
  }

  // Bot move
  useEffect(() => {
    if (phase !== "playing" || turn === userColor || chess.isGameOver() || !botEngine || !game.atEnd) return;
    const my = ++token.current;
    setBotThinking(true);
    const delay = 300 + Math.random() * 500;
    const timer = setTimeout(async () => {
      try {
        const a = await botEngine.analyze(game.fen, { depth: bot.depth, multipv: bot.sloppiness > 0 ? 4 : 1, skill: bot.skill });
        if (my !== token.current) return;
        let uci = a.bestMove;
        if (bot.sloppiness > 0 && a.lines.length > 1 && Math.random() < bot.sloppiness) {
          const alt = a.lines[1 + Math.floor(Math.random() * (a.lines.length - 1))];
          uci = alt.moves[0] ?? uci;
        }
        if (bot.sloppiness >= 0.4 && Math.random() < bot.sloppiness / 6) {
          const legal = new Chess(game.fen).moves({ verbose: true });
          const rnd = legal[Math.floor(Math.random() * legal.length)];
          uci = rnd.from + rnd.to + (rnd.promotion ?? "");
        }
        if (uci) game.playUci(uci);
      } catch (e) {
        if (!(e instanceof CancelledError)) console.error(e);
      } finally {
        if (my === token.current) setBotThinking(false);
      }
    }, delay);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, game.fen, turn, userColor, botEngine]);

  function onMove(from: Square, to: Square, promotion?: string) {
    if (phase !== "playing" || turn !== userColor || !game.atEnd) return false;
    setHint(null);
    return Boolean(game.apply({ from, to, promotion }));
  }

  function takeBack() {
    token.current++;
    setBotThinking(false);
    setHint(null);
    game.undo(turn === userColor ? 2 : 1);
  }

  async function askHint() {
    // The bot's engine is idle on the user's turn. Using it (instead of `helper` with
    // supersede) keeps the live evaluation running when "Show evaluation" is on.
    const eng = botEngine ?? helper;
    if (!eng) return;
    const fen = game.fen;
    setHintLoading(true);
    try {
      const a = await eng.analyze(fen, { depth: 14 });
      // ignore the answer if the position changed meanwhile (move, take back, resign)
      if (fen === fenRef.current && a.bestMove) setHint(a.bestMove);
    } catch {
      /* ignore */
    } finally {
      setHintLoading(false);
    }
  }

  function resign() {
    if (!confirmResign) {
      setConfirmResign(true);
      return;
    }
    setConfirmResign(false);
    finish(`You resigned. ${bot.name} wins.`, "loss");
  }

  function pgn() {
    const g = new Chess();
    game.sans.forEach((s) => g.move(s));
    const white = userSide === "white" ? "You" : `${bot.name} (bot)`;
    const black = userSide === "black" ? "You" : `${bot.name} (bot)`;
    g.setHeader("Event", "PeakChess bot game");
    g.setHeader("White", white);
    g.setHeader("Black", black);
    g.setHeader("Date", new Date().toISOString().slice(0, 10).replace(/-/g, "."));
    return g.pgn();
  }

  if (phase === "setup") {
    return (
      <BotPicker
        bot={bot}
        setBot={setBot}
        colorChoice={colorChoice}
        setColorChoice={setColorChoice}
        showEval={showEval}
        setShowEval={setShowEval}
        onStart={start}
      />
    );
  }

  const arrows: Arrow[] = hint ? [{ startSquare: hint.slice(0, 2), endSquare: hint.slice(2, 4), color: ARROW.idea }] : [];
  const hintSan = hint ? uciLineToSan(game.fen, [hint], 1)[0] : null;
  const myTurn = phase === "playing" && turn === userColor && game.atEnd;
  const sideName = userSide === "white" ? "White" : "Black";

  const top = (
    <>
      <span className="play-tag">
        <IconBadge name={bot.icon} tone={bot.tone} size={28} fill={0.82} />
        {bot.name}
        <span className="muted small">{bot.rating}</span>
      </span>
      {botThinking && (
        <span className="play-thinking muted small">
          <span className="play-dots" aria-hidden>
            <i />
            <i />
            <i />
          </span>
          thinking
        </span>
      )}
    </>
  );

  const evalToggle = (
    <button
      className={`btn ghost icon-only ${showEval ? "play-on" : ""}`}
      onClick={() => setShowEval((s) => !s)}
      title={showEval ? "Hide evaluation" : "Show evaluation"}
      aria-label={showEval ? "Hide evaluation" : "Show evaluation"}
      aria-pressed={showEval}
    >
      <Icon name={showEval ? "show" : "hide"} />
    </button>
  );
  const flipButton = (
    <button className="btn ghost icon-only" onClick={() => setOrientation((o) => (o === "white" ? "black" : "white"))} title="Flip board" aria-label="Flip board">
      <Icon name="flip" />
    </button>
  );

  // During play the board stays on your side (Flip is offered after the game). Text actions
  // (Hint, Take back) live in the panel footer; only the eval toggle and Resign stay here, on the
  // left, with Ask the coach on the right.
  const controls =
    phase === "playing" ? (
      <>
        {evalToggle}
        <button
          className={`btn small play-key play-resign ${confirmResign ? "danger" : "ghost"}`}
          onClick={resign}
          title={confirmResign ? "Tap again to resign" : "Give up this game"}
        >
          <Icon name="flag" size={16} /> {confirmResign ? "Confirm" : "Resign"}
        </button>
      </>
    ) : (
      <>
        <NavButtons ply={game.ply} max={game.sans.length} setPly={game.setPly} />
        {flipButton}
      </>
    );

  let status;
  if (phase === "over" && result) {
    status = (
      <Note tone={result.outcome === "win" ? "win" : result.outcome === "loss" ? "bad" : "neutral"} icon={result.outcome === "win" ? "trophy" : result.outcome === "loss" ? "flag" : "scale"} title={result.title}>
        <span className="small">
          {result.xp > 0 && (
            <>
              <b className="play-xp">+{result.xp} XP</b>{" "}
            </>
          )}
          Review the game to see where it was won or lost. Use the arrows to replay it.
        </span>
      </Note>
    );
  } else if (botThinking || (phase === "playing" && turn !== userColor)) {
    status = (
      <Note tone="neutral" icon="bot" title={`${bot.name} is thinking…`}>
        <span className="small muted">Wait for the reply, then it's your move.</span>
      </Note>
    );
  } else if (hintSan) {
    status = (
      <Note tone="info" icon="hint" title={`Hint: try ${hintSan}`}>
        <span className="small">The orange arrow shows the move.</span>
      </Note>
    );
  } else {
    status = (
      <Note tone={chess.inCheck() ? "bad" : "good"} icon={chess.inCheck() ? "warning" : "hand"} title={chess.inCheck() ? "Check! Save your king" : "Your move"}>
        <span className="small">Drag or tap a piece to move it. Stuck? Press Hint.</span>
      </Note>
    );
  }

  const panel = (
    <Panel
      className="play-panel"
      head={<PanelHead meta={<span className={`side-pill ${userSide}`}>You play {sideName}</span>} icon={bot.icon} title={`vs ${bot.name}`} />}
      foot={
        phase === "over" ? (
          <>
            <button className="btn primary" onClick={() => navigate("/review", { state: { pgn: pgn() } })}>
              <Icon name="review" /> Review game
            </button>
            <button className="btn" onClick={() => setPhase("setup")}>
              New game
            </button>
          </>
        ) : (
          <>
            <button className="btn" onClick={askHint} disabled={!myTurn || hintLoading} title="Show a good move">
              <Icon name="hint" /> Hint
            </button>
            <button className="btn" onClick={takeBack} disabled={game.ply < (userSide === "black" ? 2 : 1)} title="Undo your last move">
              <Icon name="takeback" /> Take back
            </button>
          </>
        )
      }
    >
      {status}
      {engineVisible && <EngineMini analysis={analysis} fen={game.fen} />}
      <MoveList sans={game.sans} current={game.ply} onSelect={phase === "over" ? game.setPly : undefined} emptyText={userSide === "white" ? "You start. Make the first move." : `${bot.name} starts.`} />
    </Panel>
  );

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      top={top}
      evalBar={engineVisible ? <EvalBar score={analysis?.lines[0]?.score} orientation={orientation} /> : undefined}
      board={
        <Board fen={game.fen} orientation={orientation} onMove={onMove} movable={myTurn ? userSide : "none"} lastMove={game.lastMove} arrows={arrows} />
      }
      controls={controls}
      panel={panel}
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          resetKey={`play-${gameNo}-${bot.id}-${userSide}`}
          getContext={() => ({
            activity: `Playing a game as ${userSide} against the ${bot.name} bot (about ${bot.rating} rating)${phase === "playing" ? ". The game is in progress, so coach ideas and plans rather than giving away the exact best move" : ". The game is over"}`,
            fen: game.fen,
            moves: game.sans.slice(0, game.ply),
            analysis: engineVisible ? analysis : null,
          })}
          suggestions={phase === "over" ? ["Where did the game turn?", "What should I learn from this game?", "What was my best move?"] : ["What's my plan here?", "Is my king safe?", "What is my opponent threatening?"]}
        />
      }
    />
  );
}

// ---------------------------------------------------------------------------

const COLOR_OPTIONS: { id: ColorChoice; label: string }[] = [
  { id: "white", label: "White" },
  { id: "random", label: "Random" },
  { id: "black", label: "Black" },
];

function BotPicker({
  bot,
  setBot,
  colorChoice,
  setColorChoice,
  showEval,
  setShowEval,
  onStart,
}: {
  bot: Bot;
  setBot: (b: Bot) => void;
  colorChoice: ColorChoice;
  setColorChoice: (c: ColorChoice) => void;
  showEval: boolean;
  setShowEval: (v: boolean) => void;
  onStart: () => void;
}) {
  return (
    <div className="page play-page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Play a bot</h1>
            <p>Pick an opponent and your colour, then press Play. You can review the game afterwards.</p>
          </div>
        </div>

        <div className="play-bots" role="radiogroup" aria-label="Opponent">
          {BOTS.map((b) => {
            const beaten = isDone(`beat:${b.id}`);
            return (
              <button key={b.id} role="radio" aria-checked={bot.id === b.id} className={`tile play-bot ${bot.id === b.id ? "active" : ""}`} onClick={() => setBot(b)} onDoubleClick={onStart}>
                <span className="play-bot-top">
                  <IconBadge name={b.icon} tone={b.tone} size={48} fill={0.82} />
                  <span className="grow">
                    <span className="play-bot-name">{b.name}</span>
                    <span className="play-bot-meta">
                      <span className={`play-level tone-${b.tone}`}>{LEVEL[b.tone]}</span>
                      <span className="muted">~{b.rating}</span>
                    </span>
                  </span>
                  {beaten && (
                    <span className="done-check" title="You've beaten this bot">
                      <Icon name="check" size={13} strokeWidth={3} />
                    </span>
                  )}
                </span>
                <span className="play-bot-blurb">{b.blurb}</span>
              </button>
            );
          })}
        </div>

        <div className="card play-start">
          <div className="play-start-group">
            <span className="play-label">You play</span>
            <div className="segmented" role="radiogroup" aria-label="Your colour">
              {COLOR_OPTIONS.map((c) => (
                <button key={c.id} role="radio" aria-checked={colorChoice === c.id} className={colorChoice === c.id ? "active" : ""} onClick={() => setColorChoice(c.id)}>
                  {c.id === "random" ? (
                    <Icon name="random" size={16} />
                  ) : (
                    <span className={`play-swatch ${c.id}`}>
                      <Icon name="king" size={13} />
                    </span>
                  )}
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <label className="toggle play-eval-toggle" title="Shows who is winning during the game">
            <input type="checkbox" checked={showEval} onChange={(e) => setShowEval(e.target.checked)} />
            <Icon name="stats" size={16} /> Show evaluation
          </label>
          <button className="btn primary big play-go" onClick={onStart}>
            <Icon name="start" /> Play {bot.name}
          </button>
        </div>
      </div>
    </div>
  );
}
