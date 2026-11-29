import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

/* Phone layout for the play screens (Runs and the Arena match). Most players are on a phone, so
   the screen is built around the board: a slim bar on top (lives, score), the board as big as the
   width allows, one status line right under it, and everything else below, where the page scrolls. */

const PHONE = "(max-width: 900px)";
function subscribe(cb: () => void) {
  const m = window.matchMedia(PHONE);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
/** True on phone-sized screens (the same breakpoint as the CSS). */
export function useIsPhone(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

/**
 * "Which is better" on a phone: the two boards one under the other (big, the page scrolls) or side
 * by side (small, both in view). Stacked by default; the choice is remembered on this device.
 */
const PICK_KEY = "chessmove.pick.layout";
export function usePickLayout(): [boolean, () => void] {
  const [stacked, setStacked] = useState(() => {
    try {
      return localStorage.getItem(PICK_KEY) !== "row";
    } catch {
      return true;
    }
  });
  const toggle = () =>
    setStacked((s) => {
      try {
        localStorage.setItem(PICK_KEY, s ? "row" : "stack");
      } catch {
        /* storage blocked: the choice lasts until reload */
      }
      return !s;
    });
  return [stacked, toggle];
}

export function PickLayoutToggle({ stacked, onToggle }: { stacked: boolean; onToggle: () => void }) {
  const label = stacked ? "Show the boards side by side" : "Show the boards one under the other";
  return (
    <button className="btn ghost icon-only small pp-layout" onClick={onToggle} aria-label={label} title={label}>
      <Icon name={stacked ? "columns" : "rows"} size={18} />
    </button>
  );
}

export function PlayPhone({ kind, stacked, bar, stage, status, children }: { kind?: "pick" | "match"; stacked?: boolean; bar: ReactNode; stage: ReactNode; status?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`pm ${kind === "pick" ? "is-pick" : ""} ${kind === "pick" && stacked ? "is-stacked" : ""}`}>
      <div className={`pm-bar ${kind === "match" ? "is-match" : ""}`}>{bar}</div>
      <div className="pm-stage">{stage}</div>
      {status && <div className="pm-status-slot">{status}</div>}
      {children && <div className="pm-more">{children}</div>}
    </div>
  );
}

/** The slim bar of a solo run: name and item, then the score and the lives. */
export function RunBar({ title, sub, stats, lives }: { title: string; sub?: ReactNode; stats: { label: string; value: ReactNode; good?: boolean }[]; lives: ReactNode }) {
  return (
    <>
      <span className="pm-title">
        <b>{title}</b>
        {sub && <span>{sub}</span>}
      </span>
      {stats.map((s) => (
        <span key={s.label} className={`pm-stat ${s.good ? "good" : ""}`}>
          <b>{s.value}</b>
          <span>{s.label}</span>
        </span>
      ))}
      {lives}
    </>
  );
}

/** The one line under the board: whose move (while playing) or the verdict, plus the next step. */
export function PhoneStatus({ tone = "neutral", icon, title, sub, lead, action }: { tone?: "good" | "bad" | "neutral" | "plain"; icon?: IconName; title?: ReactNode; sub?: ReactNode; lead?: ReactNode; action?: ReactNode }) {
  return (
    <div className={`pm-status ${tone}`}>
      {lead}
      {icon && <Icon name={icon} size={20} className="pm-status-icon" />}
      <span className="pm-status-text">
        {title && <b>{title}</b>}
        {sub && <span>{sub}</span>}
      </span>
      {action}
    </div>
  );
}
