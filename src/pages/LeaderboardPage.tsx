import "../styles/pages/account.css";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { getLeaderboard, type Profile } from "../lib/profiles";
import { Icon } from "../components/Icon";
import { Avatar } from "../components/UserMenu";
import { PrizeCard } from "../components/Prize";

/** One leaderboard row (a users/{uid} doc). */
export type LeaderRow = Pick<Profile, "uid" | "name" | "plo" | "provisional" | "games">;

/** "1534" or "1534?" while the rating is still settling. */
export function ploText(plo: number) {
  return `${Math.round(plo)}`;
}

type Load<T> = { state: "loading" } | { state: "ready"; data: T } | { state: "offline" };

/** Loads the top `limit` players; `retry` loads again. */
export function useLeaderboard(limit: number) {
  const { available } = useAuth();
  const [load, setLoad] = useState<Load<LeaderRow[]>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!available) {
      setLoad({ state: "offline" });
      return;
    }
    let live = true;
    setLoad({ state: "loading" });
    // getLeaderboard has its own 8 s timeout, so this always settles
    Promise.resolve()
      .then(() => getLeaderboard(limit))
      .then((rows) => live && setLoad({ state: "ready", data: rows }))
      .catch(() => live && setLoad({ state: "offline" }));
    return () => {
      live = false;
    };
  }, [limit, attempt, available]);
  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { load, retry };
}

export function LeaderboardPage() {
  const { user, profile, isGuest, available } = useAuth();
  const { load, retry } = useLeaderboard(100);
  const myUid = user?.uid;
  const rows = load.state === "ready" ? load.data : [];
  const myIndex = myUid ? rows.findIndex((r) => r.uid === myUid) : -1;

  return (
    <div className="page lb-page">
      <div className="page-inner acct-inner rise">
        <div className="page-head">
          <div>
            <h1>Leaderboard</h1>
            <p>The top 100 players by PLO. Win ranked matches to climb.</p>
          </div>
          {!isGuest && profile && load.state === "ready" && (
            <span className="hub-progress">
              {myIndex >= 0 ? (
                <>
                  You are <b>#{myIndex + 1}</b>
                </>
              ) : (
                <>
                  Your PLO <b>{ploText(profile.plo)}</b>
                </>
              )}
            </span>
          )}
        </div>

        <PrizeCard />

        {isGuest && available && (
          <div className="card lb-guest">
            <Icon name="medal" size={22} className="lb-guest-icon" />
            <div className="grow">
              <b>Sign in to get on the leaderboard</b>
              <p className="muted small">Guests can play ranked too. Sign in and your PLO comes with you.</p>
            </div>
            <Link to="/signin" state={{ from: "/leaderboard" }} className="btn primary">
              <Icon name="signIn" size={18} />
              Sign in
            </Link>
          </div>
        )}

        <div className="card lb-card">
          {load.state === "loading" && <LeaderSkeleton rows={8} />}
          {load.state === "offline" && (
            <div className="acct-empty">
              <Icon name="offline" size={26} />
              <b>Can't load the leaderboard right now</b>
              <p className="muted small">Check your connection and try again.</p>
              <button className="btn" onClick={retry}>
                <Icon name="restart" size={16} />
                Try again
              </button>
            </div>
          )}
          {load.state === "ready" && rows.length === 0 && (
            <div className="acct-empty">
              <Icon name="trophy" size={28} />
              <b>No one is ranked yet</b>
              <p className="muted small">Win a ranked match and your name goes at the top.</p>
              <Link to="/arena" className="btn">
                <Icon name="swords" size={18} />
                Go to the Arena
              </Link>
            </div>
          )}
          {load.state === "ready" && rows.length > 0 && (
            <>
            {rows.length >= 3 && <Podium rows={rows.slice(0, 3)} myUid={myUid} />}
            <ol className="lb-list" aria-label="Top players">
              <li className="lb-row lb-head" aria-hidden="true">
                <span className="lb-rank">#</span>
                <span className="lb-player">Player</span>
                <span className="lb-plo">PLO</span>
                <span className="lb-games">Games</span>
              </li>
              {rows.map((r, i) => (
                <LeaderLine key={r.uid || i} row={r} rank={i + 1} me={r.uid === myUid} />
              ))}
            </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/** The top three on steps: second, first, third. The steps rise when the page opens. */
function Podium({ rows, myUid }: { rows: LeaderRow[]; myUid?: string }) {
  const order = [1, 0, 2];
  return (
    <div className="lb-podium" aria-hidden="true">
      {order.map((i) => {
        const r = rows[i];
        return (
          <Link key={r.uid || i} to={r.uid ? `/profile/${r.uid}` : "/leaderboard"} className={`lb-step step-${i + 1} ${r.uid === myUid ? "me" : ""}`}>
            <span className="lb-step-who">
              {i === 0 && <Icon name="crown" size={26} className="lb-crown" />}
              <Avatar name={r.name} size={i === 0 ? 52 : 44} />
              <b className="lb-step-name">{r.name}</b>
              <span className="lb-step-plo num">{ploText(r.plo)}</span>
            </span>
            <span className="lb-step-block">
              <span className="num">{i + 1}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export function LeaderLine({ row, rank, me, compact }: { row: LeaderRow; rank: number; me?: boolean; compact?: boolean }) {
  return (
    <li className={`lb-row ${me ? "me" : ""} ${rank <= 3 ? "top" : ""}`}>
      <span className="lb-rank num">{rank}</span>
      <Link to={row.uid ? `/profile/${row.uid}` : "/leaderboard"} className="lb-player">
        <Avatar name={row.name} size={compact ? 26 : 30} />
        <span className="lb-name">{row.name}</span>
        {me && <span className="lb-you">You</span>}
      </Link>
      <span className="lb-plo num">
        {ploText(row.plo)}
      </span>
      {!compact && <span className="lb-games num">{row.games}</span>}
    </li>
  );
}

export function LeaderSkeleton({ rows }: { rows: number }) {
  return (
    <div className="lb-skeleton" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}
