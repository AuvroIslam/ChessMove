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
 * "Which is better" on a phone, three layouts:
 *   row:   side by side (small, both in view)
 *   stack: one under the other, each as wide as the phone (the page scrolls between them)
 *   fit:   one under the other, sized so both fit on the screen
 * Stacked by default; the choice is remembered on this device.
 */
export type PickLayout = "row" | "stack" | "fit";
const PICK_KEY = "chessmove.pick.layout";
const LAYOUTS: { id: PickLayout; icon: IconName; label: string }[] = [
  { id: "row", icon: "columns", label: "Side by side" },
  { id: "stack", icon: "rows", label: "One under the other, big" },
  { id: "fit", icon: "fit", label: "One under the other, both on screen" },
];
export function usePickLayout(): [PickLayout, (l: PickLayout) => void] {
  const [layout, setLayoutState] = useState<PickLayout>(() => {
    try {
      const v = localStorage.getItem(PICK_KEY);
      return v === "row" || v === "fit" ? v : "stack";
    } catch {
      return "stack";
    }
  });
  const setLayout = (l: PickLayout) => {
    setLayoutState(l);
    try {
      localStorage.setItem(PICK_KEY, l);
    } catch {
      /* storage blocked: the choice lasts until reload */
    }
  };
  return [layout, setLayout];
}

/** Three small toggle buttons, one per layout (no menu). */
export function PickLayoutToggle({ layout, onChange }: { layout: PickLayout; onChange: (l: PickLayout) => void }) {
  return (
    <div className="pp-layouts" role="group" aria-label="Board layout">
      {LAYOUTS.map((l) => (
        <button key={l.id} className={`pp-layout ${layout === l.id ? "active" : ""}`} aria-pressed={layout === l.id} aria-label={l.label} title={l.label} onClick={() => onChange(l.id)}>
          <Icon name={l.icon} size={18} />
        </button>
      ))}
    </div>
  );
}

/** `scoreboard`: the bar is a match's You / clock / opponent board, spread across the width */
export function PlayPhone({
  kind,
  layout,
  bar,
  stage,
  status,
  children,
  scoreboard = false,
}: {
  kind?: "pick" | "match";
  layout?: PickLayout;
  bar: ReactNode;
  stage: ReactNode;
  status?: ReactNode;
  children?: ReactNode;
  scoreboard?: boolean;
}) {
  const pick = kind === "pick";
  const cls = pick && layout === "stack" ? "is-stacked" : pick && layout === "fit" ? "is-stacked is-fit" : "";
  return (
    <div className={`pm ${pick ? "is-pick" : ""} ${cls}`}>
      <div className={`pm-bar ${kind === "match" || scoreboard ? "is-match" : ""}`}>{bar}</div>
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
      <span className="pm-stat pm-lives">
        {lives}
        <span>Lives</span>
      </span>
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
