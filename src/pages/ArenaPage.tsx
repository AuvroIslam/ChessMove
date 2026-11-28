import "../styles/pages/runs.css";
import "../styles/pages/arena.css";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ModeSwitch, Note, type ModeOption } from "../components/Workspace";
import { Icon } from "../components/Icon";
import { PloChip } from "../components/PloChip";
import type { ArenaMode } from "../lib/arena";
import { useArena } from "../lib/arena";
import { useAuth } from "../lib/auth";
import { formatClock, useNow } from "./MatchPage";

const MODES: ModeOption<ArenaMode>[] = [
  { id: "puzzle", label: "Puzzles", icon: "target", hint: "Find the best move. Most solved wins." },
  { id: "position", label: "Positions", icon: "scale", hint: "Pick the better position. Most right wins." },
];
const MODE_KEY = "chessmove.arena.mode";

function readMode(): ArenaMode {
  try {
    return localStorage.getItem(MODE_KEY) === "position" ? "position" : "puzzle";
  } catch {
    return "puzzle";
  }
}

export function ArenaPage() {
  const arena = useArena();
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setModeState] = useState<ArenaMode>(() => {
    const m = params.get("mode");
    return m === "position" || m === "puzzle" ? m : readMode();
  });
  const setMode = (m: ArenaMode) => {
    setModeState(m);
    try {
      localStorage.setItem(MODE_KEY, m);
    } catch {
      /* not remembered, still works */
    }
  };

  const { status } = arena;
  const now = useNow(500);

  // a match was found: go to the board
  useEffect(() => {
    if (status === "countdown" || status === "playing") navigate(`/arena/match`);
  }, [status, navigate]);

  // The socket opens on its own once the account is known. Not up after a few seconds, or
  // "connecting" for too long, means the arena can't be reached.
  const mountedAt = useRef(Date.now());
  const connectingSince = useRef<number | null>(null);
  if (status === "connecting") connectingSince.current ??= Date.now();
  else connectingSince.current = null;
  const stuck = connectingSince.current !== null && now - connectingSince.current > 8000;
  const down = !arena.connected && !auth.loading && now - mountedAt.current > 6000;
  const accountsDown = !auth.available;
  const offline = Boolean(arena.error) || stuck || (down && status === "idle") || accountsDown;

  const profile = auth.profile;
  const plo = profile?.plo ?? arena.match?.me.plo ?? null;
  const provisional = profile?.provisional ?? true;
  const ready = !auth.loading && Boolean(auth.user);
  const searching = status === "queued" || (status === "connecting" && !offline);
  const searchMode = arena.mode ?? mode;
  // A result the server kept for us while we were gone (e.g. the 15 s disconnect loss): we never
  // saw that match in this tab, so show the outcome here.
  const missed = status === "ended" && arena.end && !arena.match ? arena.end : null;

  return (
    <div className="page arena-page">
      <div className="arena">
        <div className="page-head">
          <div>
            <h1>Arena</h1>
            <p>Ranked 1 vs 1. Three minutes, the same {mode === "puzzle" ? "puzzles" : "positions"} for both, most {mode === "puzzle" ? "solved" : "right"} wins.</p>
          </div>
          {plo !== null && <PloChip plo={plo} provisional={provisional} size="big" />}
        </div>

        <section className="card arena-card" aria-live="polite">
          {searching ? (
            <div className="arena-search">
              <span className={`arena-pulse ${status === "connecting" ? "calm" : ""}`} aria-hidden>
                <Icon name="knight" size={44} />
              </span>
              {status === "connecting" ? (
                <>
                  <h2>Connecting to the arena</h2>
                  <p className="muted">This takes a second or two.</p>
                </>
              ) : (
                <>
                  <h2>Looking for a player</h2>
                  <p className="muted">
                    {searchMode === "puzzle" ? "Puzzle match" : "Position match"} near {plo ?? 1500}
                    {arena.range ? ` (±${Math.round(arena.range)})` : ""}
                  </p>
                  <span className="arena-wait">Waited {formatClock(arena.waitedMs || 0)}</span>
                </>
              )}
              <button className="btn" onClick={() => arena.cancel()}>
                <Icon name="close" /> Cancel
              </button>
            </div>
          ) : (
            <>
              <ModeSwitch modes={MODES} value={mode} onChange={setMode} />
              <ul className="arena-facts">
                <li>
                  <Icon name="zap" /> 3 minutes on the clock. {mode === "puzzle" ? "Puzzles" : "Positions"} start easy and get harder.
                </li>
                <li>
                  <Icon name="people" /> You face a player near your rating.
                </li>
                <li>
                  <Icon name="trophy" /> Win to raise your PLO. A wrong answer costs time, not the match.
                </li>
              </ul>
              {offline ? (
                <Note tone="bad" icon="warning" title={accountsDown ? "Accounts are offline" : "The arena is offline right now"}>
                  <div className="small">
                    {accountsDown ? "We can't reach the account server, so ranked games are paused." : (arena.error ?? "We can't reach the match server.")} Try again in a minute, or warm up with a Run.
                  </div>
                </Note>
              ) : !ready ? (
                <Note tone="neutral" icon="people" title={auth.loading ? "Getting your account ready" : "You are not signed in yet"}>
                  <div className="small">{auth.loading ? "One moment, then you can play." : "Reload the page to play as a guest, or sign in."}</div>
                </Note>
              ) : missed ? (
                <Note tone={missed.result === "win" ? "good" : missed.result === "loss" ? "bad" : "neutral"} icon="flag" title="Your last match ended while you were away">
                  <div className="small">
                    {missed.result === "win" ? "You won" : missed.result === "loss" ? "You lost" : "It was a draw"} {missed.me.solved}-{missed.opponent.solved} against {missed.opponent.name}. PLO {Math.round(missed.me.plo)} ({missed.me.ploDelta < 0 ? "-" : "+"}
                    {Math.abs(Math.round(missed.me.ploDelta))}).
                  </div>
                </Note>
              ) : null}
              <div className="arena-play">
                <button className="btn primary big block arena-play-btn" disabled={!ready || accountsDown} onClick={() => arena.queue(mode)}>
                  <Icon name="swords" size={22} /> {offline && ready && !accountsDown ? "Try again" : "Play"}
                </button>
              </div>
              {auth.isGuest && ready && (
                <p className="arena-note tiny muted">
                  You are playing as a guest. <Link to="/signin">Sign in</Link> to keep your PLO and get on the leaderboard.
                </p>
              )}
            </>
          )}
        </section>

        <aside className="arena-side">
          <h3 className="section-label">Practice, not rated</h3>
          <RunTile to="/runs/puzzle" icon="target" title="Puzzle Run" text="3 lives. How far can you go?" best={profile?.bestRun?.puzzle} />
          <RunTile to="/runs/position" icon="scale" title="Position Run" text="3 lives. Spot the better side." best={profile?.bestRun?.position} />
          <h3 className="section-label arena-ranks">Rankings</h3>
          <Link to="/leaderboard" className="tile arena-tile arena-ranks">
            <span className="icon-badge" style={{ width: 36, height: 36 }}>
              <Icon name="crown" size={20} />
            </span>
            <span className="grow">
              <h3>Leaderboard</h3>
              <p>The top players by PLO</p>
            </span>
          </Link>
        </aside>
      </div>
    </div>
  );
}

function RunTile({ to, icon, title, text, best }: { to: string; icon: "target" | "scale"; title: string; text: string; best?: number }) {
  return (
    <Link to={to} className="tile arena-tile">
      <span className="icon-badge" style={{ width: 36, height: 36 }}>
        <Icon name={icon} size={20} />
      </span>
      <span className="grow">
        <h3>{title}</h3>
        <p>{text}</p>
      </span>
      <span className="arena-tile-best">
        Best
        <b>{best ?? 0}</b>
      </span>
    </Link>
  );
}
