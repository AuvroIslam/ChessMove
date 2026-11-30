import "../styles/pages/runs.css";
import "../styles/pages/arena.css";
import { useCallback, useEffect, useState, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { SaveNudge } from "../components/SaveNudge";
import { useArena, type ArenaApi, type ArenaItem, type ArenaMode, type MatchInfo } from "../lib/arena";
import { Note, Panel } from "../components/Workspace";
import { Icon, IconBadge, type IconName } from "../components/Icon";
import { ArrowToggle } from "../components/ArrowToggle";
import { PhoneStatus, PickLayoutToggle, PlayPhone, useIsPhone, usePickLayout } from "../components/PlayPhone";
import { PuzzleBoard, solverSide, type PuzzlePhase } from "../components/PuzzleBoard";
import { TurnChip } from "../components/TurnChip";
import { PositionPick, type PickSide, type PickVerdict } from "../components/PositionPick";
import { PloChip } from "../components/PloChip";
import { recordHistory } from "../lib/history";

/** Re-renders every `ms` milliseconds (0 = never) and returns Date.now(). */
export function useNow(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!ms) return;
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* ======================================================================
   The match screen
   ====================================================================== */

export function MatchPage() {
  const arena = useArena();
  const navigate = useNavigate();
  const { status, match, end } = arena;

  // the lobby owns the search: a new search from here goes back there
  useEffect(() => {
    if (status === "queued" || status === "connecting") navigate("/arena", { replace: true });
  }, [status, navigate]);

  if (status === "ended" && end) return <EndScreen arena={arena} />;
  if ((status === "countdown" || status === "playing") && match) return <Playing key={match.matchId} arena={arena} match={match} />;

  // the match ended without a result (the connection to it was lost for good)
  const lost = status === "ended" && !end;
  return (
    <div className="center-page">
      <div className="card run-card">
        <IconBadge name={lost ? "warning" : "swords"} size={52} />
        <h1>{lost ? "We lost this match" : "No match right now"}</h1>
        <p className="muted">
          {lost
            ? "The connection to the match server dropped and the result never came. Your PLO did not change."
            : "Start a ranked match from the Arena. We will find you a player near your rating."}
        </p>
        <div className="row">
          <Link className="btn primary" to="/arena" onClick={() => lost && arena.reset()}>
            <Icon name="swords" /> {lost ? "Back to Arena" : "Go to the Arena"}
          </Link>
        </div>
      </div>
    </div>
  );
}

const keyOf = (it: ArenaItem | null) => (it ? `${it.matchId}:${it.idx}` : null);

function Playing({ arena, match }: { arena: ArenaApi; match: MatchInfo }) {
  const { status, item, score } = arena;
  const counting = status === "countdown";
  const clock = counting ? match.durationMs : arena.clockMs;
  const timeUp = status === "ended" || (!counting && clock <= 0);
  // Back online but the server didn't put us back into the match: it is gone (e.g. a server restart).
  const now = useNow(1000);
  const [backSince, setBackSince] = useState<number | null>(null);
  const back = arena.rejoining && arena.connected;
  useEffect(() => setBackSince(back ? Date.now() : null), [back]);
  const gone = backSince !== null && now - backSince > 5000;
  const locked = timeUp || arena.rejoining;
  const phone = useIsPhone();
  const [layout, setLayout] = usePickLayout();

  // Keep showing an item until its animation is over, then move to the newest one.
  const [shown, setShown] = useState<ArenaItem | null>(null);
  const [finished, setFinished] = useState<string | null>(null);
  const [phase, setPhase] = useState<PuzzlePhase | null>(null);
  const shownKey = keyOf(shown);
  useEffect(() => {
    if (!item) return;
    if (!shown || shown.matchId !== item.matchId || (finished === keyOf(shown) && keyOf(item) !== keyOf(shown))) {
      setShown(item);
      setPhase(null);
    }
  }, [item, shown, finished]);

  // PuzzleBoard waits on the promise; the provider resolves it when the matching 'verdict' arrives
  const sendMove = arena.sendMove;
  // what the player did on the current puzzle, saved to their history when it's over
  const track = useRef<{ played: string[]; line: string[] }>({ played: [], line: [] });
  useEffect(() => {
    track.current = { played: [], line: [] };
  }, [shownKey]);
  const onMove = useCallback(
    async (uci: string) => {
      const v = await sendMove(uci);
      const t = track.current;
      t.played.push(uci);
      if (v.correct) {
        t.line.push(uci);
        if (v.reply) t.line.push(v.reply);
      } else if (v.solution) t.line.push(...v.solution);
      return v;
    },
    [sendMove],
  );
  // your answers so far, newest last (green = solved, red = mistake)
  const [log, setLog] = useState<boolean[]>([]);
  const onFinished = useCallback(
    (solved: boolean) => {
      setFinished(shownKey);
      setLog((l) => [...l, solved]);
      if (shown?.kind === "puzzle")
        recordHistory({
          kind: "puzzle",
          source: "match",
          correct: solved,
          rating: shown.rating,
          matchId: shown.matchId,
          fen: shown.fen,
          setup: shown.setup,
          line: track.current.line,
          played: track.current.played,
        });
    },
    [shownKey, shown],
  );

  // position items: show the verdict for a moment, then the next one
  const [pickV, setPickV] = useState<{ key: string; v: PickVerdict } | null>(null);
  const posVerdict = pickV && pickV.key === shownKey ? pickV.v : null;
  const [picking, setPicking] = useState<string | null>(null);
  function onPick(side: PickSide) {
    const key = shownKey;
    if (!key || picking === key) return;
    setPicking(key);
    arena
      .sendPick(side)
      .then((v) => {
        const other: PickSide = side === "left" ? "right" : "left";
        const ans: PickSide = v.correct ? side : ((v.solution?.[0] as PickSide | undefined) ?? other);
        setPickV({ key, v: { picked: side, answer: ans } });
        setLog((l) => [...l, v.correct]);
        if (shown?.kind === "position")
          recordHistory({
            kind: "position",
            source: "match",
            correct: v.correct,
            rating: shown.rating,
            matchId: shown.matchId,
            left: shown.left,
            right: shown.right,
            forSide: shown.forSide,
            picked: side,
            answer: ans,
          });
        setTimeout(() => setFinished(key), 900);
      })
      .catch(() => {
        // no answer: let the player pick again
        setPicking(null);
      });
  }

  // Resign asks once more before it counts
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(false), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  const kind = shown?.kind ?? match.mode;
  const me = score?.me ?? { solved: 0, mistakes: 0 };
  const opp = score?.opponent ?? { solved: 0, mistakes: 0 };
  const countdown = Math.max(1, Math.min(3, Math.ceil(arena.countdownMs / 1000)));
  // answered the last item of the match: nothing new is coming
  const allDone = Boolean(shownKey) && finished === shownKey && keyOf(item) === shownKey;
  const solverName = shown?.kind === "puzzle" && solverSide(shown.fen, shown.setup) === "black" ? "Black" : "White";

  // What the status line says. Nothing while you're simply solving: "White to move" already shows by
  // the board (or in the question above the two boards), so it isn't repeated here.
  let st: { tone: "good" | "bad" | "neutral"; icon: IconName; title: string; sub?: string } | null = null;
  if (counting) st = { tone: "neutral", icon: "swords", title: "Get ready", sub: match.mode === "puzzle" ? "Find the best move in each puzzle. They start easy and get harder." : "Pick the better position each time. They start easy and get harder." };
  else if (timeUp) st = { tone: "neutral", icon: "flag", title: "Time is up", sub: "Counting the score…" };
  else if (gone) st = { tone: "bad", icon: "warning", title: "This match can't go on", sub: "The match server restarted and lost it. It won't count for your PLO." };
  else if (arena.rejoining) st = { tone: "bad", icon: "warning", title: "Connection lost", sub: "Getting you back into the match. Your score is safe." };
  else if (allDone) st = { tone: "neutral", icon: "flag", title: "You did them all", sub: "That was the last one. Now the clock decides." };
  else if (kind === "puzzle") {
    if (phase === "solved") st = { tone: "good", icon: "correct", title: "Solved" };
    else if (phase === "review" || phase === "failed") st = { tone: "bad", icon: "wrong", title: "Not this one", sub: "Here is the right move. The next one comes right after." };
    else if (phase === "checking") st = { tone: "neutral", icon: "hint", title: "Checking your move…" };
  } else if (posVerdict) {
    st = posVerdict.picked === posVerdict.answer ? { tone: "good", icon: "correct", title: "Correct" } : { tone: "bad", icon: "wrong", title: "Not this one", sub: "The other position was better." };
  }

  const stage =
    counting || !shown ? (
      <div className={`mt-count ${kind === "position" ? "is-pick" : ""}`}>
        {counting ? (
          <>
            <span className="mt-count-num">{countdown}</span>
            <span className="mt-count-text">Starting in</span>
          </>
        ) : (
          <span className="mt-count-text">{timeUp ? "Time is up" : "Loading the first one…"}</span>
        )}
      </div>
    ) : shown.kind === "puzzle" ? (
      <PuzzleBoard key={shownKey} fen={shown.fen} setup={shown.setup} onMove={onMove} onPhase={setPhase} onFinished={onFinished} disabled={locked} reviewStepMs={450} id="match-board" />
    ) : (
      <PositionPick
        key={shownKey}
        left={shown.left}
        right={shown.right}
        forSide={shown.forSide}
        disabled={locked}
        verdict={posVerdict}
        onPick={onPick}
        layout={phone ? layout : "row"}
      />
    );
  const resign = (
    <button
      className={`btn small ${confirm ? "danger" : "ghost"} mt-resign`}
      disabled={counting || timeUp}
      onClick={() => {
        if (confirm) arena.resign();
        else setConfirm(true);
      }}
    >
      <Icon name="flag" size={16} /> {confirm ? "Tap again to resign" : "Resign"}
    </button>
  );
  const answers =
    log.length > 0 ? (
      <div className="mt-log" aria-label={`Your answers: ${log.filter(Boolean).length} right, ${log.filter((x) => !x).length} wrong`}>
        <span className="section-label">Your answers</span>
        <div className="mt-log-dots">
          {log.slice(-30).map((ok, i) => (
            <span key={i} className={`mt-dot ${ok ? "ok" : "bad"}`} />
          ))}
        </div>
      </div>
    ) : (
      <p className="small muted mt-rule">
        {match.mode === "puzzle" ? "You both get the same puzzles." : "You both get the same positions."} Solve more than {match.opponent.name} before the clock runs out.
      </p>
    );
  const scoreboard = <Scoreboard match={match} me={me} opp={opp} clock={clock} low={!counting && clock < 20000} counting={counting} />;

  if (phone)
    return (
      <PlayPhone
        kind={kind === "position" ? "pick" : undefined}
        layout={layout}
        scoreboard
        bar={scoreboard}
        stage={stage}
        status={
          st ? (
            <PhoneStatus tone={st.tone} icon={st.icon} title={st.title} sub={st.sub} />
          ) : shown?.kind === "puzzle" ? (
            <PhoneStatus
              tone="plain"
              lead={<TurnChip side={solverName === "Black" ? "black" : "white"} />}
              action={
                <>
                  <MistakeCount n={me.mistakes} />
                  <ArrowToggle label />
                </>
              }
            />
          ) : (
            <PhoneStatus
              tone="plain"
              lead={shown?.kind === "position" && <PickLayoutToggle layout={layout} onChange={setLayout} />}
              action={
                <>
                  <MistakeCount n={me.mistakes} />
                  {shown && <ArrowToggle label />}
                </>
              }
            />
          )
        }
      >
        <div className="pm-actions">
          {shown && !counting && (
            <span className="meta">
              {shown.kind === "puzzle" ? "Puzzle" : "Position"} {shown.idx + 1}
              {shown.kind === "puzzle" ? ` · Rated ${shown.rating}` : ""}
            </span>
          )}
          <span className="grow" />
          {resign}
        </div>
        {answers}
      </PlayPhone>
    );

  return (
    <div className={`play ${kind === "position" ? "is-pick" : ""}`}>
      <section className="play-stage">
        {stage}
        {shown?.kind === "puzzle" && !counting && (
          <div className="ws-controls play-ctl">
            <TurnChip side={solverName === "Black" ? "black" : "white"} />
            <span className="meta">Puzzle {shown.idx + 1}</span>
            <span className="meta">Rated {shown.rating}</span>
            <span className="grow" />
            <MistakeCount n={me.mistakes} />
          </div>
        )}
      </section>

      <aside className="play-side">
        <Panel
          className="mt-panel"
          head={scoreboard}
          foot={
            <>
              {kind === "position" && shown && !counting && (
                <span className="mt-foot-meta">
                  <span className="meta">Position {shown.idx + 1}</span>
                  <MistakeCount n={me.mistakes} />
                </span>
              )}
              {resign}
            </>
          }
        >
          {st && (
            <Note tone={st.tone} icon={st.icon} title={st.title}>
              {st.sub && <div className="small">{st.sub}</div>}
            </Note>
          )}
          {answers}
        </Panel>
      </aside>
    </div>
  );
}

function MistakeCount({ n }: { n: number }) {
  return (
    <span className={`meta mt-mistakes ${n ? "has" : ""}`} title="Mistakes">
      <Icon name="wrong" size={15} />
      {n} {n === 1 ? "mistake" : "mistakes"}
    </span>
  );
}

function Scoreboard({
  match,
  me,
  opp,
  clock,
  low,
  counting,
}: {
  match: MatchInfo;
  me: { solved: number; mistakes: number };
  opp: { solved: number; mistakes: number };
  clock: number;
  low: boolean;
  counting: boolean;
}) {
  return (
    <div className="vs">
      <div className="vs-side">
        <span className="vs-name">You</span>
        <b className={`vs-score ${me.solved > opp.solved ? "ahead" : ""}`}>{me.solved}</b>
        <PloChip plo={match.me.plo} size="small" />
      </div>
      <div className="vs-mid">
        <div className={`vs-clock ${low ? "low" : ""} ${counting ? "idle" : ""}`} role="timer" aria-label={`Time left ${formatClock(clock)}`}>
          {formatClock(clock)}
        </div>
        {!match.rated && <span className="vs-friendly">Friendly, not rated</span>}
      </div>
      <div className="vs-side opp">
        <span className="vs-name" title={match.opponent.name}>
          {match.opponent.name}
        </span>
        <b className={`vs-score ${opp.solved > me.solved ? "ahead" : ""}`}>{opp.solved}</b>
        <PloChip plo={match.opponent.plo} size="small" />
      </div>
    </div>
  );
}

function EndScreen({ arena }: { arena: ArenaApi }) {
  const navigate = useNavigate();
  const end = arena.end!;
  const mode: ArenaMode = arena.match?.mode ?? arena.mode ?? "puzzle";
  const title = end.result === "win" ? "You won" : end.result === "loss" ? "You lost" : "It's a draw";
  const delta = Math.round(end.me.ploDelta);
  const friendly = arena.match ? !arena.match.rated : false;
  const gap = end.opponent.solved - end.me.solved;
  const lead =
    end.result === "win"
      ? "Nice work. Keep the streak going."
      : end.result === "draw"
        ? "Dead even. Play again to settle it."
        : gap < 0 || (gap === 0 && end.me.solved === 0)
          ? "This one ended early. The next match is a fresh start."
          : gap === 0
            ? "Level on score, but the tie-break went their way."
            : gap === 1
              ? "Close one. The next match is a fresh start."
              : "Not your day. The next match is a fresh start.";
  const unit = "solved";
  const mistakes = (n: number) => `${n} ${n === 1 ? "mistake" : "mistakes"}`;
  return (
    <div className="center-page">
      <div className={`card run-card mt-end ${end.result}`}>
        <IconBadge name={end.result === "win" ? "trophy" : end.result === "loss" ? "flag" : "scale"} size={52} />
        <h1>{title}</h1>
        <p className="muted">{lead}</p>
        <div className="mt-final">
          <div className="mt-final-side">
            <span className="vs-name">You</span>
            <b>{end.me.solved}</b>
            <span className="tiny muted">
              {unit}, {mistakes(end.me.mistakes)}
            </span>
          </div>
          <span className="mt-final-vs">vs</span>
          <div className="mt-final-side">
            <span className="vs-name" title={end.opponent.name}>
              {end.opponent.name}
            </span>
            <b>{end.opponent.solved}</b>
            <span className="tiny muted">
              {unit}, {mistakes(end.opponent.mistakes)}
            </span>
          </div>
        </div>
        {friendly ? (
          <p className="mt-plo">Friendly match. Your PLO stays {Math.round(end.me.plo)}.</p>
        ) : (
          <p className="mt-plo">
            PLO {Math.round(end.me.plo)}{" "}
            <span className={delta > 0 ? "up" : delta < 0 ? "down" : ""}>
              ({delta < 0 ? "-" : "+"}
              {Math.abs(delta)})
            </span>
          </p>
        )}
        {!friendly && <SaveNudge what="your PLO" back="/arena" />}
        <div className="row">
          <button
            className="btn primary"
            onClick={() => {
              arena.reset();
              if (friendly) arena.createInvite(mode);
              else arena.queue(mode);
              navigate("/arena");
            }}
          >
            <Icon name="restart" /> {friendly ? "Rematch: new invite" : "Play again"}
          </button>
          <button
            className="btn"
            onClick={() => {
              arena.reset();
              navigate("/arena");
            }}
          >
            Back to Arena
          </button>
        </div>
      </div>
    </div>
  );
}
