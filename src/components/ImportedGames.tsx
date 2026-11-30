// Games from the player's linked Chess.com / Lichess accounts (lib/gameImport.ts):
//   GameRows     the list of game cards (used on /review and the profile)
//   LinkedGames  the profile's Chess.com and Lichess tabs: the games, or a box to link the account
// Styles: src/styles/pages/play-review.css (".rv-game*", ".rv-linked*").
import "../styles/pages/play-review.css";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { checkPlayer, fetchRecentGames, ImportError, setLinked, SITE_LABEL, useLinked, type GameSite, type ImportedGame } from "../lib/gameImport";
import { Icon, type IconName } from "./Icon";

const SPEED_ICON: Record<string, IconName> = { bullet: "zap", blitz: "flame", rapid: "timer", classical: "timer", daily: "mail" };
const RESULT_LABEL = { win: "Won", loss: "Lost", draw: "Draw" } as const;

/** "Today", "Yesterday", "3 days ago", then "12 Nov" */
export function whenPlayed(ms: number): string {
  const day = (t: number) => Math.floor((t - new Date(t).getTimezoneOffset() * 60000) / 86400000);
  const ago = day(Date.now()) - day(ms);
  if (ago <= 0) return "Today";
  if (ago === 1) return "Yesterday";
  if (ago < 7) return `${ago} days ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** what the review page shows while it works: "your game vs Magnus" */
export const reviewLabel = (g: ImportedGame) => `your game vs ${(g.mySide === "w" ? g.black : g.white).name}`;

export function GameRows({
  games,
  loading = false,
  onPick,
  disabled = false,
  showSite = false,
  oneColumn = false,
}: {
  games: ImportedGame[];
  loading?: boolean;
  onPick: (g: ImportedGame) => void;
  disabled?: boolean;
  /** say which site each game is from (when both are linked) */
  showSite?: boolean;
  oneColumn?: boolean;
}) {
  return (
    <div className={`rv-games ${oneColumn ? "one-col" : ""}`}>
      {loading && !games.length
        ? Array.from({ length: oneColumn ? 4 : 6 }, (_, i) => <div key={i} className="rv-game skeleton" aria-hidden="true" />)
        : games.map((g) => {
            const opp = g.mySide === "w" ? g.black : g.white;
            return (
              <button key={g.id} className="rv-game press" onClick={() => onPick(g)} disabled={disabled}>
                <span className={`rv-result ${g.result}`}>{RESULT_LABEL[g.result]}</span>
                <span className="rv-game-main">
                  <b className="rv-game-opp">
                    <span className="rv-opp-name">vs {opp.name}</span>
                    {opp.rating ? <span className="rv-elo">{opp.rating}</span> : null}
                  </b>
                  <span className="rv-game-meta">
                    <span className={`side-dot ${g.mySide === "w" ? "white" : "black"}`} title={g.mySide === "w" ? "You had White" : "You had Black"} />
                    <Icon name={SPEED_ICON[g.speed] ?? "timer"} size={14} />
                    <span className="rv-speed">{g.speed}</span>
                    {showSite && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className={`rv-site ${g.site}`}>{SITE_LABEL[g.site]}</span>
                      </>
                    )}
                    <span aria-hidden="true">·</span>
                    {whenPlayed(g.endedAt)}
                    <span aria-hidden="true">·</span>
                    {g.moves} moves
                  </span>
                  {g.opening && <span className="rv-game-open">{g.opening}</span>}
                </span>
                <span className="rv-game-go">
                  <span>Review</span>
                  <Icon name="next" size={18} />
                </span>
              </button>
            );
          })}
    </div>
  );
}

/** A profile tab for one site: the linked account's recent games (a click reviews one), or a box
 *  to link the account right here. The ✕ on the name unlinks it. */
export function LinkedGames({ site }: { site: GameSite }) {
  const linked = useLinked();
  const name = linked[site];
  const navigate = useNavigate();
  const [result, setResult] = useState<{ games: ImportedGame[]; error?: string } | null>(null);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = SITE_LABEL[site];

  useEffect(() => {
    if (!name) return;
    let live = true;
    setResult(null);
    fetchRecentGames(site, name)
      .then((games) => live && setResult({ games }))
      .catch((e) => live && setResult({ games: [], error: e instanceof ImportError ? e.message : `Couldn't get the games (${String(e)}).` }));
    return () => {
      live = false;
    };
  }, [site, name]);

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setLinked(site, await checkPlayer(site, value));
      setValue("");
    } catch (err) {
      setError(err instanceof ImportError ? err.message : `Couldn't check that name (${String(err)}).`);
    } finally {
      setBusy(false);
    }
  }

  if (!name)
    return (
      <div className="linked-empty">
        <span className={`linked-empty-icon ${site}`}>
          <span className={`rv-site-dot ${site}`} />
        </span>
        <b>See your {label} games here</b>
        <p className="muted small">Type your {label} username. Your recent games show up here, ready to review move by move. No password needed.</p>
        <form className="linked-connect" onSubmit={connect}>
          <input
            className="input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={`Your ${label} username`}
            aria-label={`Your ${label} username`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
          />
          <button className="btn primary" disabled={!value.trim() || busy}>
            {busy ? "Checking…" : "Connect"}
          </button>
        </form>
        {error && <span className="small form-error">{error}</span>}
      </div>
    );

  return (
    <div className="linked-games">
      <div className="rv-linked">
        <span className="rv-linked-chip" title={`Your linked ${label} account`}>
          <span className={`rv-site-dot ${site}`} />
          {name}
          <button className="rv-unlink" onClick={() => setLinked(site, null)} aria-label={`Unlink ${label} account ${name}`} title={`Unlink ${name}`}>
            <Icon name="close" size={14} />
          </button>
        </span>
        <Link to="/settings/accounts" className="rv-manage">
          Settings
        </Link>
      </div>
      {result?.error && <p className="small form-error">{result.error}</p>}
      {result && !result.games.length && !result.error && <p className="muted small">No finished {label} games yet.</p>}
      <GameRows
        games={result?.games ?? []}
        loading={!result}
        oneColumn
        onPick={(g) => navigate("/review", { state: { pgn: g.pgn, side: g.mySide, label: reviewLabel(g) } })}
      />
    </div>
  );
}
