// The leaderboard cash prize: a countdown (home, leaderboard) and a one-time announcement modal.
// The deadline and the 1-hour cookie live in src/lib/prize.ts. Styles: src/styles/prize.css.
import "../styles/prize.css";
import { useEffect, useId, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { markPrizeSeen, PRIZE, prizeSeenRecently, useCountdown, type Countdown } from "../lib/prize";
import { Icon } from "./Icon";

const pad = (n: number) => String(n).padStart(2, "0");

/** Days / hours / minutes / seconds as four cells. */
function Cells({ c }: { c: Countdown }) {
  const cells: [number, string][] = [
    [c.days, c.days === 1 ? "day" : "days"],
    [c.hours, "hrs"],
    [c.minutes, "min"],
    [c.seconds, "sec"],
  ];
  return (
    <span className="prize-cells" role="timer" aria-label={`${c.days} days ${c.hours} hours ${c.minutes} minutes left`}>
      {cells.map(([v, label]) => (
        <span key={label} className="prize-cell">
          <b className="num">{pad(v)}</b>
          <span>{label}</span>
        </span>
      ))}
    </span>
  );
}

/** Compact "$10 for #1 · 8d 05:12:33" link to the leaderboard (home page, Top players card). */
export function PrizePill() {
  const c = useCountdown();
  if (c.ended) return null;
  return (
    <Link to="/leaderboard" className="prize-pill" title={`${PRIZE.amount} for #1 on the leaderboard at ${PRIZE.endsText}`}>
      <Icon name="trophy" size={15} />
      <b>{PRIZE.amount} for #1</b>
      <span className="num">
        {c.days}d {pad(c.hours)}:{pad(c.minutes)}:{pad(c.seconds)}
      </span>
    </Link>
  );
}

/** The prize card at the top of the leaderboard. */
export function PrizeCard() {
  const c = useCountdown();
  return (
    <section className="prize-card" aria-label="Leaderboard prize">
      <span className="prize-badge">
        <Icon name="trophy" size={24} />
      </span>
      <div className="prize-text">
        {c.ended ? (
          <>
            <b>The prize round has ended</b>
            <span>Thanks for playing. The {PRIZE.amount} goes to the player who was #1 at {PRIZE.endsText}.</span>
          </>
        ) : (
          <>
            <b>
              Finish #1, win <span className="prize-hl">{PRIZE.amount}</span>
            </b>
            <span>Whoever is top of the leaderboard on {PRIZE.endsText} wins it.</span>
          </>
        )}
      </div>
      {!c.ended && <Cells c={c} />}
    </section>
  );
}

/** Routes where the announcement must not interrupt (a live match, signing in). */
const QUIET = ["/arena/match", "/signin"];

/**
 * The announcement, once per browser every hour (a cookie). Shown a moment after the page opens,
 * never during a match, and not at all once the round has ended.
 */
export function PrizeModal() {
  const { pathname } = useLocation();
  const { user, isGuest, loading } = useAuth();
  const [open, setOpen] = useState(false);
  const decided = useRef(false);
  const titleId = useId();
  const c = useCountdown();
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (decided.current || c.ended || QUIET.some((p) => pathname.startsWith(p))) return;
    if (prizeSeenRecently()) {
      decided.current = true;
      return;
    }
    const t = window.setTimeout(() => {
      decided.current = true;
      markPrizeSeen();
      setOpen(true);
    }, 1200);
    return () => window.clearTimeout(t);
  }, [pathname, c.ended]);

  // close on Escape; focus the main action when it opens
  useEffect(() => {
    if (!open) return;
    dialog.current?.focus(); // focus the dialog (screen readers announce it), not a button
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // a match started underneath (e.g. from a friend link): get out of the way
  useEffect(() => {
    if (QUIET.some((p) => pathname.startsWith(p))) setOpen(false);
  }, [pathname]);

  if (!open || c.ended) return null;
  const guest = loading || isGuest || !user;
  const close = () => setOpen(false);
  return (
    <div className="prize-modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div ref={dialog} tabIndex={-1} className="prize-modal" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <button className="prize-modal-close" onClick={close} aria-label="Close">
          <Icon name="close" size={20} />
        </button>
        <span className="prize-kicker">
          <Icon name="trophy" size={16} />
          Leaderboard prize
        </span>
        <h2 id={titleId} className="prize-hero">
          <span className="prize-amount">{PRIZE.amount}</span>
          <span className="prize-for">for whoever finishes #1</span>
        </h2>
        <p>
          Top of the leaderboard on <b>{PRIZE.endsText}</b> wins it.
          {guest && " Only signed-in players are ranked, so sign in to compete."}
        </p>
        <Cells c={c} />
        <div className="prize-modal-actions">
          {guest ? (
            <Link to="/signin" state={{ from: pathname, mode: "signup" }} className="btn primary" onClick={close}>
              <Icon name="signIn" size={17} />
              Sign in to compete
            </Link>
          ) : (
            <Link to="/arena" className="btn primary" onClick={close}>
              <Icon name="swords" size={17} />
              Play ranked
            </Link>
          )}
          <Link to="/leaderboard" className="btn" onClick={close}>
            Leaderboard
          </Link>
        </div>
      </div>
    </div>
  );
}
