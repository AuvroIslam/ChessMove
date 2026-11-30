import "../styles/pages/account.css";
import "../styles/pages/history.css";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { authErrorMessage, useAuth } from "../lib/auth";
import { NAME_RULE, cleanName, getRecentMatches, matchView, watchProfile, type MatchView, type Profile } from "../lib/profiles";
import { Icon } from "../components/Icon";
import { Avatar } from "../components/UserMenu";
import { ploText } from "./LeaderboardPage";
import { HistoryList } from "../components/HistoryList";
import { LinkedGames } from "../components/ImportedGames";

/** The public profile fields this page shows (users/{uid}, docs/ARENA.md section 3). */
interface ProfileView {
  name: string;
  guest: boolean;
  plo: number;
  provisional: boolean;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  bestPuzzle: number;
  bestPosition: number;
}

function toProfileView(p: Profile | null): ProfileView | null {
  if (!p) return null;
  return {
    name: p.name,
    guest: p.guest,
    plo: p.plo,
    provisional: p.provisional,
    games: p.games,
    wins: p.wins,
    losses: p.losses,
    draws: p.draws,
    bestPuzzle: p.bestRun?.puzzle ?? 0,
    bestPosition: p.bestRun?.position ?? 0,
  };
}

export function ProfilePage() {
  const params = useParams();
  const { user, loading, available, isGuest, setName, signOut } = useAuth();
  const navigate = useNavigate();
  const uid = params.uid ?? user?.uid ?? null;
  const own = !!user && uid === user.uid;

  const [profile, setProfile] = useState<ProfileView | null | "missing" | "offline">(null);
  const [matches, setMatches] = useState<MatchView[] | null | "offline">(null);
  const [tab, setTab] = useState<"matches" | "history" | "chesscom" | "lichess">("matches");

  useEffect(() => {
    if (!uid) return;
    if (!available) {
      setProfile("offline");
      return;
    }
    setProfile(null);
    let got = false;
    // an offline watch never fails, it just waits (or answers "missing" from an empty cache)
    const timer = setTimeout(() => !got && setProfile("offline"), 8000);
    let stop: (() => void) | undefined;
    try {
      stop = watchProfile(
        uid,
        (p, info) => {
          if (!p && info.fromCache) return; // wait for the server before saying "not found"
          got = true;
          setProfile(toProfileView(p) ?? "missing");
        },
        () => setProfile("offline"),
      );
    } catch {
      setProfile("offline");
    }
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [uid, available]);

  useEffect(() => {
    if (!uid) return;
    if (!available) {
      setMatches("offline");
      return;
    }
    let live = true;
    setMatches(null);
    // getRecentMatches has its own 8 s timeout
    Promise.resolve()
      .then(() => getRecentMatches(uid, 10))
      .then((list) => live && setMatches(list.map((m) => matchView(m, uid))))
      .catch(() => live && setMatches("offline"));
    return () => {
      live = false;
    };
  }, [uid, available]);

  if (!uid) {
    return (
      <div className="page">
        <div className="page-inner acct-inner">
          <div className="card acct-empty">
            {loading ? (
              <b>Loading your profile</b>
            ) : (
              <>
                <Icon name="offline" size={26} />
                <b>Can't reach your account right now</b>
                <p className="muted small">You can still play Runs and use Learn. Try again in a moment.</p>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const p = typeof profile === "object" ? profile : null;
  const winRate = p && p.games > 0 ? Math.round((p.wins / p.games) * 100) : null;

  return (
    <div className="page prof-page">
      <div className="page-inner acct-inner">
        {profile === "missing" && (
          <div className="card acct-empty">
            <Icon name="user" size={26} />
            <b>Player not found</b>
            <p className="muted small">This profile doesn't exist, or it was removed.</p>
            <Link to="/leaderboard" className="btn">
              <Icon name="trophy" size={18} />
              Leaderboard
            </Link>
          </div>
        )}
        {profile === "offline" && (
          <div className="card acct-empty">
            <Icon name="offline" size={26} />
            <b>Can't load this profile right now</b>
            <p className="muted small">Check your connection and try again.</p>
          </div>
        )}
        {profile === null && <div className="card prof-head prof-loading" aria-label="Loading" />}

        {p && (
          <>
            <div className="prof-layout">
              <div className="prof-main">
                <section className="card prof-head">
                  <Avatar name={p.name} guest={p.guest} size={64} />
                  <div className="prof-id grow">
                    {own ? <NameEditor name={p.name} guest={p.guest} onSave={setName} /> : <h1 className="prof-name">{p.name}</h1>}
                    <span className="muted small">{p.guest ? "Guest player" : own && user?.email ? user.email : "Ranked player"}</span>
                  </div>
                  <div className="prof-plo">
                    <span className="acct-kicker">PLO</span>
                    <b className="num">{ploText(p.plo)}</b>
                  </div>
                </section>

                {/* a guest's own profile: signing in is the one next step, so it comes right after the name */}
                {own && isGuest && (
                  <section className="card prof-account">
                    <div className="grow">
                      <b>You're playing as a guest</b>
                      <p className="muted small">Sign in to keep your PLO, runs and matches on any device. Everything you have now comes with you.</p>
                    </div>
                    <Link to="/signin" state={{ from: "/profile" }} className="btn primary">
                      <Icon name="signIn" size={18} />
                      Sign in
                    </Link>
                  </section>
                )}

                <section className="prof-stats" aria-label="Stats">
                  <Stat label="Matches" value={p.games} />
                  <Stat label="Won" value={p.wins} tone="win" />
                  <Stat label="Lost" value={p.losses} tone="loss" />
                  <Stat label="Drawn" value={p.draws} />
                  <Stat label="Win rate" value={winRate === null ? "0%" : `${winRate}%`} />
                </section>

                <section className="prof-runs" aria-label="Best runs">
                  <Link to="/runs/puzzle" className="tile prof-run">
                    <Icon name="target" size={22} />
                    <span className="grow">
                      <b>Puzzle Run</b>
                      <span className="muted small">Best run</span>
                    </span>
                    <b className="prof-run-best num">{p.bestPuzzle}</b>
                  </Link>
                  <Link to="/runs/position" className="tile prof-run">
                    <Icon name="scale" size={22} />
                    <span className="grow">
                      <b>Position Run</b>
                      <span className="muted small">Best run</span>
                    </span>
                    <b className="prof-run-best num">{p.bestPosition}</b>
                  </Link>
                </section>

                {own && !isGuest && (
                  <section className="card prof-account prof-signout">
                    <div className="grow">
                      <b>Signed in</b>
                      <p className="muted small">{user?.email ?? "Your progress is saved to your account."}</p>
                    </div>
                    <button
                      className="btn"
                      onClick={async () => {
                        await signOut();
                        navigate("/");
                      }}
                    >
                      <Icon name="signOut" size={18} />
                      Sign out
                    </button>
                  </section>
                )}
              </div>

              <section className="card prof-matches">
                {own ? (
                  <div className="tabs prof-tabs" role="tablist">
                    <button role="tab" className={`tab ${tab === "matches" ? "active" : ""}`} aria-selected={tab === "matches"} onClick={() => setTab("matches")}>
                      Matches
                    </button>
                    <button role="tab" className={`tab ${tab === "history" ? "active" : ""}`} aria-selected={tab === "history"} onClick={() => setTab("history")}>
                      Puzzles
                    </button>
                    <button role="tab" className={`tab ${tab === "chesscom" ? "active" : ""}`} aria-selected={tab === "chesscom"} onClick={() => setTab("chesscom")}>
                      Chess.com
                    </button>
                    <button role="tab" className={`tab ${tab === "lichess" ? "active" : ""}`} aria-selected={tab === "lichess"} onClick={() => setTab("lichess")}>
                      Lichess
                    </button>
                  </div>
                ) : (
                  <h2 className="acct-h2">Last matches</h2>
                )}
                {own && tab === "history" && uid && <HistoryList uid={uid} />}
                {own && (tab === "chesscom" || tab === "lichess") && <LinkedGames key={tab} site={tab} />}
                {(!own || tab === "matches") && (
                <>
                {matches === null && (
                  <div className="lb-skeleton short" aria-label="Loading">
                    <span />
                    <span />
                    <span />
                  </div>
                )}
                {matches === "offline" && <p className="muted small">Can't load matches right now.</p>}
                {Array.isArray(matches) && matches.length === 0 && (
                  <p className="muted small">{own ? "No ranked matches yet. Your results show up here after your first one." : "No ranked matches yet."}</p>
                )}
                {Array.isArray(matches) && matches.length > 0 && (
                  <ul className="match-list">
                    {matches.map((m) => {
                      const delta = Math.round(m.ploDelta);
                      return (
                        <li key={m.id} className="match-row">
                          <span className={`match-result ${m.result}`}>{m.result === "win" ? "Won" : m.result === "loss" ? "Lost" : "Draw"}</span>
                          <span className="match-opp grow">
                            <b>{m.opponentName || "Opponent"}</b>
                            <span className="muted tiny">
                              <Icon name={m.mode === "puzzle" ? "target" : "scale"} size={12} /> {m.mode === "puzzle" ? "Puzzles" : "Positions"}
                              {m.createdAt && ` · ${new Date(m.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`}
                            </span>
                          </span>
                          <span className="match-score num" title={own ? "Solved: you, them" : `Solved: ${p.name}, opponent`}>
                            {m.myScore}-{m.oppScore}
                          </span>
                          {m.friendly ? (
                            <span className="match-delta match-friendly" title="Friendly match: not rated">
                              Friend
                            </span>
                          ) : (
                            <span className={`match-delta num ${delta > 0 ? "up" : delta < 0 ? "down" : ""}`}>
                              {delta > 0 ? `+${delta}` : delta < 0 ? `−${-delta}` : "0"}
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                </>
                )}
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "win" | "loss" }) {
  return (
    <div className={`prof-stat ${tone ?? ""}`}>
      <b className="num">{value}</b>
      <span>{label}</span>
    </div>
  );
}

/** Own name with a small edit button; saves through useAuth().setName. */
export function NameEditor({ name, guest, onSave }: { name: string; guest: boolean; onSave: (name: string) => Promise<unknown> | unknown }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editing) setValue(name);
  }, [name, editing]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const v = cleanName(value);
    if (!v) {
      setError(NAME_RULE);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSave(v);
      setEditing(false);
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="prof-name-row">
        <h1 className="prof-name">{name}</h1>
        <button
          className="btn ghost icon-only small"
          title={guest ? "Change your guest name" : "Change your name"}
          aria-label="Change your name"
          onClick={() => setEditing(true)}
        >
          <Icon name="edit" size={16} />
        </button>
      </div>
    );
  }
  return (
    <form className="prof-name-form" onSubmit={submit}>
      <input className="input" value={value} onChange={(e) => setValue(e.target.value)} maxLength={20} autoFocus aria-label="Your name" />
      <button className="btn small" type="submit" disabled={busy}>
        Save
      </button>
      <button className="btn ghost small" type="button" onClick={() => (setEditing(false), setError(null))}>
        Cancel
      </button>
      {error && <span className="form-error prof-name-error">{error}</span>}
    </form>
  );
}
