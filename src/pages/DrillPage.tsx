import "../styles/pages/endgames.css";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { ENDGAME_DRILLS, type EndgameDrill } from "../data/endgames";
import { ARROW, Board } from "../components/Board";
import { MoveList } from "../components/MoveList";
import { Markdown } from "../components/Panels";
import type { CoachAsk } from "../components/CoachChat";
import { Icon, type IconName } from "../components/Icon";
import { CoachButton, CoachSheet, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import { useEngine } from "../lib/hooks";
import { useGame } from "../lib/useGame";
import { CancelledError, type Score } from "../lib/engine";
import { describeScore, formatScore } from "../lib/chessUtils";
import { complete } from "../lib/progress";
import { sounds } from "../lib/sound";

export function DrillPage() {
  const { id } = useParams();
  const drill = ENDGAME_DRILLS.find((d) => d.id === id);
  if (!drill) {
    return (
      <div className="center-page">
        <div className="card result-card">
          <Icon name="warning" size={32} />
          <h2>Drill not found</h2>
          <p className="muted">We couldn't find this drill. It may have been renamed or removed, so pick one from the list.</p>
          <Link className="btn primary" to="/endgames">
            <Icon name="back" /> All endgames
          </Link>
        </div>
      </div>
    );
  }
  return <Drill key={drill.id} drill={drill} />;
}

type Status = "playing" | "won" | "failed";

/** True when `color` has nothing left but its king. */
function onlyKingLeft(g: Chess, color: "w" | "b") {
  return g.board().every((row) => row.every((p) => !p || p.color !== color || p.type === "k"));
}

function userPov(score: Score, color: "w" | "b") {
  const sign = color === "w" ? 1 : -1;
  if (score.type === "mate") return { mateForUser: score.value * sign > 0, mateAgainst: score.value * sign < 0, cp: 0 };
  return { mateForUser: false, mateAgainst: false, cp: score.value * sign };
}

/** "Key ideas" starts open the first time a drill is visited, closed after that. */
const ideasKey = (id: string) => `chessmove.eg-ideas-seen.${id}`;
function firstVisit(id: string): boolean {
  try {
    return localStorage.getItem(ideasKey(id)) !== "1";
  } catch {
    return true;
  }
}

function Drill({ drill }: { drill: EndgameDrill }) {
  const navigate = useNavigate();
  const game = useGame(drill.fen);
  const opponent = useEngine();
  const checker = useEngine();
  const userColor = drill.userColor === "white" ? "w" : "b";
  const colorName = drill.userColor === "white" ? "White" : "Black";
  const startMessage = `You play ${colorName}. Make your move on the board and Stockfish replies straight away.`;

  const [status, setStatus] = useState<Status>("playing");
  const [message, setMessage] = useState<string>(startMessage);
  const [busy, setBusy] = useState(false);
  const [userMoves, setUserMoves] = useState(0);
  /** Best move suggested by Hint, tied to the position it was computed for. */
  const [hint, setHint] = useState<{ fen: string; uci: string } | null>(null);
  const [hintBusy, setHintBusy] = useState(false);
  const [lastEval, setLastEval] = useState<Score | null>(null);
  const [xp, setXp] = useState<number | null>(null);
  const [ideasOpen, setIdeasOpen] = useState(() => firstVisit(drill.id));
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);
  const token = useRef(0);
  const turn = game.fen.split(" ")[1];

  useEffect(() => {
    try {
      localStorage.setItem(ideasKey(drill.id), "1");
    } catch {
      /* storage unavailable: ideas just open by default */
    }
  }, [drill.id]);

  // If the drill starts with the opponent to move, Stockfish plays first.
  useEffect(() => {
    if (turn !== userColor && status === "playing" && game.ply === 0 && opponent) {
      setBusy(true);
      void engineReply(game.fen, token.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opponent]);

  function win(text: string) {
    setStatus("won");
    setMessage(text);
    setXp(complete(`drill:${drill.id}`, 30 + drill.difficulty * 15));
    sounds.success();
  }
  function fail(text: string) {
    setStatus("failed");
    setMessage(text);
    sounds.wrong();
  }

  async function engineReply(fen: string, my: number) {
    if (!opponent) {
      if (my === token.current) setBusy(false);
      return;
    }
    try {
      const a = await opponent.analyze(fen, { movetime: 450, depth: 20 });
      if (my !== token.current || !a.bestMove) return;
      const played = game.playUci(a.bestMove);
      if (!played) return;
      const g = new Chess(played.fen);
      if (g.isCheckmate()) return fail("You've been checkmated.");
      if (g.isDraw()) {
        if (drill.expect === "draw") return win("Draw! You held the position.");
        return fail("The game ended in a draw, so the win slipped away.");
      }
    } catch (e) {
      if (!(e instanceof CancelledError)) console.error(e);
    } finally {
      if (my === token.current) setBusy(false);
    }
  }

  async function afterUserMove(fen: string, to: string, promotion: string | undefined, my: number) {
    const g = new Chess(fen);
    const moves = userMoves + 1;
    setUserMoves(moves);
    // Delivering mate always completes the drill (in a "hold" drill it's more than enough).
    if (g.isCheckmate()) return win("Checkmate! Well played.");
    if (g.isStalemate()) {
      return drill.expect === "draw"
        ? win("Stalemate is a draw. You held it!")
        : fail("Stalemate! The enemy king has no legal moves but isn't in check, so it's a draw. Always leave the king a square.");
    }
    if (g.isDraw()) return drill.expect === "draw" ? win("Draw! You held it.") : fail("The game is drawn, so the win slipped away.");
    if (drill.goal.type === "promote" && promotion) {
      const capturable = g.moves({ verbose: true }).some((m) => m.to === to);
      if (!capturable) return win("You made a new queen and it's safe. Nice work!");
    }
    if (drill.goal.type === "convert" && onlyKingLeft(g, userColor === "w" ? "b" : "w")) {
      return win("Only the king is left. The rest is a basic mate, so this one's done. Nice work!");
    }
    if (drill.goal.type === "hold" && moves >= drill.goal.moves) return win(`You held the position for ${moves} moves. Well defended!`);

    // Has the position changed from winning/drawn to something worse?
    setBusy(true);
    if (checker) {
      try {
        const a = await checker.analyze(fen, { depth: 14 });
        if (my !== token.current) return;
        const s = a.lines[0]?.score;
        if (s) {
          setLastEval(s);
          const p = userPov(s, userColor);
          if (drill.expect === "win" && !p.mateForUser && p.cp < 150) {
            setBusy(false);
            return fail(`That move lets the win slip away (engine: ${formatScore(s)}). Try again with a different idea, or use a hint.`);
          }
          if (drill.expect === "draw" && (p.mateAgainst || p.cp < -300)) {
            setBusy(false);
            return fail(`After that move the position is lost (engine: ${formatScore(s)}). Try again and check the key ideas.`);
          }
        }
      } catch (e) {
        if (!(e instanceof CancelledError)) console.error(e);
      }
    }
    if (my !== token.current) return;
    if (drill.goal.type === "hold") setMessage("Good defence. Keep holding.");
    else if (drill.goal.type === "promote" || drill.goal.type === "convert") setMessage("Good. Keep going.");
    else setMessage("Keep squeezing!");
    void engineReply(fen, my);
  }

  function onMove(from: Square, to: Square, promotion?: string): boolean {
    if (status !== "playing" || busy || turn !== userColor) return false;
    const played = game.apply({ from, to, promotion });
    if (!played) return false;
    setHint(null);
    void afterUserMove(played.fen, to, promotion, token.current);
    return true;
  }

  function retry() {
    token.current++;
    opponent?.cancelAll();
    checker?.cancelAll();
    game.reset(drill.fen);
    setStatus("playing");
    setMessage(startMessage);
    setBusy(false);
    setUserMoves(0);
    setHint(null);
    setHintBusy(false);
    setLastEval(null);
    // Drills that start with the opponent to move: let Stockfish open again.
    if (drill.fen.split(" ")[1] !== userColor) {
      setBusy(true);
      void engineReply(drill.fen, token.current);
    }
  }

  async function showHint() {
    if (!checker || status !== "playing") return;
    const my = token.current;
    const fen = game.fen;
    setHintBusy(true);
    try {
      const a = await checker.analyze(fen, { depth: 18 });
      if (my === token.current && a.bestMove) setHint({ fen, uci: a.bestMove });
    } catch {
      /* cancelled or failed: no hint */
    } finally {
      if (my === token.current) setHintBusy(false);
    }
  }

  function openCoach(question?: string) {
    if (question) setAutoAsk({ id: Date.now(), text: question });
    setCoachOpen(true);
  }

  const activeHint = hint && hint.fen === game.fen ? hint.uci : null;
  const arrows: Arrow[] = activeHint ? [{ startSquare: activeHint.slice(0, 2), endSquare: activeHint.slice(2, 4), color: ARROW.idea }] : [];
  const idx = ENDGAME_DRILLS.findIndex((d) => d.id === drill.id);
  const nextDrill = ENDGAME_DRILLS[idx + 1];
  const canAct = status === "playing" && !busy && turn === userColor;

  // ---- status box
  let tone: "good" | "bad" | "win" | "info" | "neutral" = "info";
  let icon: IconName = "hand";
  let title: string;
  if (status === "won") {
    tone = "win";
    icon = "trophy";
    title = `Drill complete! +${xp ?? 0} XP`;
  } else if (status === "failed") {
    tone = "bad";
    icon = "wrong";
    title = "Not this time";
  } else if (drill.goal.type === "hold" && userMoves > 0) {
    tone = "good";
    icon = "shield";
    title = `Holding ${userMoves}/${drill.goal.moves} moves`;
  } else if (busy || turn !== userColor) {
    tone = "neutral";
    icon = "bot";
    title = "Stockfish is thinking…";
  } else {
    tone = "good";
    title = "Your move";
  }

  // ---- panel footer: at most three buttons, one primary
  let foot;
  if (status === "won") {
    foot = (
      <>
        {nextDrill ? (
          <button className="btn primary" onClick={() => navigate(`/endgames/${nextDrill.id}`)}>
            Next drill <Icon name="forward" />
          </button>
        ) : (
          <Link className="btn primary" to="/endgames">
            <Icon name="endgames" /> All endgames
          </Link>
        )}
        <button className="btn" onClick={retry}>
          <Icon name="restart" /> Play again
        </button>
      </>
    );
  } else if (status === "failed") {
    foot = (
      <>
        <button className="btn primary" onClick={retry}>
          <Icon name="restart" /> Try again
        </button>
        <CoachButton label="Why did it fail?" onClick={() => openCoach("Why did my last move fail? What should I have played instead?")} />
      </>
    );
  } else {
    foot = (
      <>
        <button className="btn" onClick={showHint} disabled={!canAct || hintBusy}>
          <Icon name="hint" /> Hint
        </button>
        <button className="btn" onClick={retry}>
          <Icon name="restart" /> Retry
        </button>
      </>
    );
  }

  return (
    <Workspace
      onCoach={() => openCoach()}
      board={
        <Board
          fen={game.fen}
          orientation={drill.userColor}
          onMove={onMove}
          movable={canAct ? drill.userColor : "none"}
          lastMove={game.lastMove}
          arrows={arrows}
        />
      }
      controls={
        <>
          <span className="eg-ctl-status muted small">
            {busy ? (
              <>
                <Icon name="engine" size={15} /> Stockfish is thinking…
              </>
            ) : hintBusy ? (
              <>
                <Icon name="hint" size={15} /> Finding a hint…
              </>
            ) : null}
          </span>
        </>
      }
      panel={
        <Panel
          className="eg-drill-panel"
          head={
            <PanelHead
              kicker={{ to: "/endgames", label: "Endgames" }}
              icon={drill.icon}
              title={drill.title}
              sub={
                <>
                  <b className="eg-goal-label">Goal:</b> {drill.goalText}
                </>
              }
            />
          }
          foot={foot}
        >
          <Note tone={tone} icon={icon} title={title}>
            <Markdown text={message} />
            {status === "playing" && activeHint && <div className="small eg-note-extra">Hint: follow the orange arrow.</div>}
            {status === "playing" && lastEval && <div className="muted small eg-note-extra">
                Engine after your last move: {describeScore(lastEval)} ({formatScore(lastEval)})
              </div>}
          </Note>

          <details className="eg-ideas disclosure" open={ideasOpen} onToggle={(e) => setIdeasOpen(e.currentTarget.open)}>
            <summary>
              <Icon name="openings" size={16} />
              <span className="grow">Key ideas</span>
            </summary>
            <div className="eg-ideas-body">
              <Markdown text={drill.intro} />
              <ul>
                {drill.keyIdeas.map((k) => (
                  <li key={k}>{k}</li>
                ))}
              </ul>
              {drill.source && (
                <p className="eg-source muted small">
                  Source:{" "}
                  <a href={drill.source.url} target="_blank" rel="noreferrer">
                    {drill.source.name}
                  </a>
                </p>
              )}
            </div>
          </details>

          <MoveList sans={game.sans} current={game.ply} startsWithBlack={drill.fen.split(" ")[1] === "b"} emptyText="No moves yet. Make the first move on the board." />
        </Panel>
      }
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          resetKey={drill.id}
          autoAsk={autoAsk}
          getContext={() => ({
            activity: `Endgame drill "${drill.title}". The student plays ${drill.userColor} against Stockfish. Goal: ${drill.goalText}`,
            fen: game.fen,
            startFen: drill.fen,
            moves: game.sans,
            notes: `${drill.intro} Key ideas: ${drill.keyIdeas.join(" ")}`,
          })}
          suggestions={["What's the winning method here?", "What should I do next?", "Why did my last move fail?"]}
        />
      }
    />
  );
}
