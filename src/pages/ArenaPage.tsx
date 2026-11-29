import "../styles/pages/runs.css";
import "../styles/pages/arena.css";
import { useEffect, useRef, useState, type FormEvent } from "react";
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

  // Invite links: /arena?join=CODE joins a friend's match, /arena?invite=1 makes a new invite.
  const joinParam = (params.get("join") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  const inviteParam = params.get("invite") === "1";
  const linkHandled = useRef(false);
  useEffect(() => {
    if (linkHandled.current || auth.loading || !auth.user) return;
    if (joinParam.length === 6) {
      linkHandled.current = true;
      arena.joinInvite(joinParam);
      navigate("/arena", { replace: true });
    } else if (inviteParam) {
      linkHandled.current = true;
      arena.createInvite(mode);
      navigate("/arena", { replace: true });
    }
  }, [joinParam, inviteParam, auth.loading, auth.user, arena, mode, navigate]);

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
  const searching = !arena.invite && !arena.inviting && (status === "queued" || (status === "connecting" && !offline));
  const invite = arena.invite;
  const joining = arena.inviting === "join";
  const creating = arena.inviting === "create";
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
          {invite || creating ? (
            <InviteCard arena={arena} now={now} />
          ) : joining ? (
            <div className="arena-search">
              <span className="arena-pulse calm" aria-hidden>
                <Icon name="people" size={40} />
              </span>
              <h2>Joining your friend's match</h2>
              <p className="muted">The match starts as soon as you're in.</p>
              <button className="btn" onClick={() => arena.cancelInvite()}>
                <Icon name="close" /> Cancel
              </button>
            </div>
          ) : searching ? (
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
                    {searchMode === "puzzle" ? "Puzzle match" : "Position match"} near {plo ?? 100}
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
              ) : arena.inviteError ? (
                <Note tone="bad" icon="people" title="Couldn't start the friend match">
                  <div className="small">{arena.inviteError}</div>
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
              <FriendRow mode={mode} disabled={!ready || accountsDown} onInvite={() => arena.createInvite(mode)} onJoin={(code) => arena.joinInvite(code)} />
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

/** "Play a friend" + join with a code, under the ranked Play button. */
function FriendRow({ mode, disabled, onInvite, onJoin }: { mode: ArenaMode; disabled: boolean; onInvite: () => void; onJoin: (code: string) => void }) {
  return (
    <div className="arena-friend">
      <button className="btn" disabled={disabled} onClick={onInvite}>
        <Icon name="people" /> Play a friend
      </button>
      <JoinForm disabled={disabled} onJoin={onJoin} />
      <p className="arena-note tiny muted">Friend matches use the same {mode === "puzzle" ? "puzzles" : "positions"} and clock, but don't change your PLO.</p>
    </div>
  );
}

/** The friend's-code box: type or paste the 6 characters, then Join. */
function JoinForm({ disabled = false, onJoin }: { disabled?: boolean; onJoin: (code: string) => void }) {
  const [code, setCode] = useState("");
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (clean.length === 6) onJoin(clean);
  }
  return (
    <form className="arena-join" onSubmit={submit}>
      <input
        className="input"
        value={code}
        // a pasted invite link works too: keep only the code after join=
        onChange={(e) => setCode(e.target.value.replace(/^.*join=/i, ""))}
        placeholder="Friend's code"
        aria-label="Friend's invite code"
        maxLength={80}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
      />
      <button className="btn" disabled={disabled || clean.length !== 6}>
        Join
      </button>
    </form>
  );
}

/** Your open invite: the code, a link to share, and the wait for your friend. */
function InviteCard({ arena, now }: { arena: ReturnType<typeof useArena>; now: number }) {
  const inv = arena.invite;
  const [copied, setCopied] = useState(false);
  const link = inv ? `${location.origin}/arena?join=${inv.code}` : "";
  const left = inv ? Math.max(0, inv.expiresAt - now) : 0;
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked: the link is still shown to copy by hand */
    }
  }
  async function share() {
    try {
      await navigator.share({ title: "ChessMove", text: `Play me on ChessMove. Code ${inv?.code}`, url: link });
    } catch {
      /* cancelled */
    }
  }
  return (
    <div className="arena-invite">
      <span className="arena-pulse calm" aria-hidden>
        <Icon name="people" size={40} />
      </span>
      <h2>{inv ? "Waiting for your friend" : "Making your invite"}</h2>
      {inv ? (
        <>
          <p className="muted">
            Send them this link or the code. {inv.mode === "puzzle" ? "Puzzle" : "Position"} match, not rated.
          </p>
          <div className="invite-code" aria-label={`Invite code ${inv.code.split("").join(" ")}`}>
            {inv.code}
          </div>
          <div className="invite-link">
            <span className="invite-url" title={link}>
              {link.replace(/^https?:\/\//, "")}
            </span>
            <button className="btn primary" onClick={copy}>
              <Icon name={copied ? "check" : "copy"} /> {copied ? "Copied" : "Copy link"}
            </button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button className="btn" onClick={share}>
                <Icon name="send" /> Share
              </button>
            )}
          </div>
          <span className="arena-wait">Code works for {formatClock(left)}</span>
        </>
      ) : (
        <p className="muted">One moment.</p>
      )}
      <div className="invite-join">
        <span className="small muted">Got a code from a friend instead?</span>
        <JoinForm
          onJoin={(code) => {
            // drop our own invite first, then join theirs
            arena.cancelInvite();
            arena.joinInvite(code);
          }}
        />
      </div>
      <button className="btn ghost" onClick={() => arena.cancelInvite()}>
        <Icon name="close" /> Cancel invite
      </button>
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
