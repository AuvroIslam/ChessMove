// Layout building blocks shared by every "board + panel" page.
//
//   <Workspace
//     top={<PlayerTag/>}               optional thin row above the board
//     evalBar={<EvalBar .../>}         optional
//     board={<Board .../>}
//     controls={<NavButtons/> ...}     ONE row of buttons under the board
//     panel={<Panel head={...} foot={...}>body</Panel>}
//     coach={<CoachSheet .../>}        optional — slides over the panel
//   />
//
// The board is sized by CSS (var(--board)) so the page never scrolls;
// only the panel body scrolls if its content is long.
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { LinePreviewProvider, useLinePreview } from "../lib/linePreview";
import { LinePreviewBar } from "./LinePreviewBar";
import { Icon, type IconName } from "./Icon";
import { CoachChat, type CoachChatProps } from "./CoachChat";
import { ArrowToggle } from "./ArrowToggle";
import { useIsPhone } from "./PlayPhone";

type WorkspaceProps = {
  top?: ReactNode;
  evalBar?: ReactNode;
  board: ReactNode;
  controls?: ReactNode;
  panel: ReactNode;
  coach?: ReactNode;
  /** Opens the coach. When given, "Ask the coach" sits at the right end of the row under the board,
   *  in the same place on every board page, tab and step. */
  onCoach?: () => void;
  /** phones: the arrow-mode switch in the row under the board (off for boards that aren't <Board>) */
  drawArrows?: boolean;
};

export function Workspace(props: WorkspaceProps) {
  // The line preview ("show this line on the board") is shared by the board, the panel and the coach.
  return (
    <LinePreviewProvider>
      <WorkspaceLayout {...props} />
    </LinePreviewProvider>
  );
}

function WorkspaceLayout({ top, evalBar, board, controls, panel, coach, onCoach, drawArrows = true }: WorkspaceProps) {
  const previewing = Boolean(useLinePreview()?.line);
  const phone = useIsPhone();
  // A crowded row (e.g. Analysis on a phone) drops the coach label and keeps the icon, so nothing is cut off.
  const rowRef = useRef<HTMLDivElement>(null);
  const [coachCompact, setCoachCompact] = useState(false);
  useLayoutEffect(() => {
    const row = rowRef.current;
    if (!row || !onCoach) return;
    const fit = () => {
      row.classList.remove("coach-compact");
      const over = row.scrollWidth > row.clientWidth + 1;
      row.classList.toggle("coach-compact", over);
      setCoachCompact(over);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(row);
    return () => ro.disconnect();
  }, [onCoach, controls, previewing, phone]);
  return (
    <div className={`ws ${top ? "has-top" : ""} ${previewing ? "previewing" : ""}`}>
      <section className="ws-board">
        {top && <div className="ws-top">{top}</div>}
        <div className="ws-board-row">
          {/* an empty slot of the same width keeps the board in place when there is no bar */}
          {evalBar ?? <div className="eval-slot" aria-hidden />}
          {board}
        </div>
        <div className={`ws-controls ${coachCompact ? "coach-compact" : ""}`} ref={rowRef}>
          {previewing ? (
            <LinePreviewBar />
          ) : (
            <>
              {controls}
              {phone && drawArrows && <ArrowToggle className="ws-arrows" />}
              {onCoach && (
                <button className="btn ws-coach" onClick={onCoach} title="Ask the coach about this position" aria-label="Ask the coach">
                  <Icon name="coach" size={24} />
                  <span className="ws-coach-long">Ask the coach</span>
                  <span className="ws-coach-short">Coach</span>
                </button>
              )}
            </>
          )}
        </div>
      </section>
      <aside className="ws-panel">
        {panel}
        {coach}
      </aside>
    </div>
  );
}

/** Side panel: fixed head, scrollable body, fixed foot with the main actions. */
export function Panel({ head, foot, children, className }: { head?: ReactNode; foot?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={`panel ${className ?? ""}`}>
      {head && <div className="panel-head">{head}</div>}
      <div className="panel-body">{children}</div>
      {foot && <div className="panel-foot">{foot}</div>}
    </div>
  );
}

/** Small "← Openings" style back link shown above a panel title. */
export function Kicker({ to, label, onClick }: { to?: string; label: string; onClick?: () => void }) {
  const content = (
    <>
      <Icon name="back" size={14} /> {label}
    </>
  );
  if (to)
    return (
      <Link className="panel-kicker" to={to} onClick={onClick}>
        {content}
      </Link>
    );
  return (
    <button className="panel-kicker btn ghost small" onClick={onClick} style={{ padding: 0, minHeight: 0 }}>
      {content}
    </button>
  );
}

/**
 * The one panel header used on every board page:
 *   row 1: back link (kicker) on the left, `meta` (e.g. the side switch) on the right
 *   row 2: icon (28px dark badge) + title, `right` (e.g. a select) after it
 *   row 3: optional one-line subtitle (`sub`)
 */
export function PanelHead({
  kicker,
  icon,
  title,
  meta,
  right,
  sub,
  children,
}: {
  kicker?: { to?: string; label: string; onClick?: () => void };
  icon?: IconName;
  title: ReactNode;
  meta?: ReactNode;
  right?: ReactNode;
  sub?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <>
      {(kicker || meta) && (
        <div className="ph-top">
          {kicker ? <Kicker {...kicker} /> : <span />}
          {meta}
        </div>
      )}
      <div className="ph-title">
        {icon && (
          <span className="icon-badge" style={{ width: 28, height: 28 }}>
            <Icon name={icon} size={17} />
          </span>
        )}
        <h2>{title}</h2>
        {right && <div className="ph-right">{right}</div>}
      </div>
      {sub && <p className="ph-sub">{sub}</p>}
      {children}
    </>
  );
}

/** "Your move" / "Opponent is thinking…": the one status line every game-like mode shows. */
export function TurnStatus({ yours, title, sub }: { yours: boolean; title?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="turn-status">
      <Note tone={yours ? "good" : "neutral"} icon={yours ? "hand" : "bot"} title={title ?? (yours ? "Your move" : "Opponent is thinking…")}>
        {sub && <div className="turn-sub">{sub}</div>}
      </Note>
    </div>
  );
}

export interface ModeOption<T extends string> {
  id: T;
  label: string;
  icon: IconName;
  /** One short sentence explaining what this mode is for. */
  hint: string;
}

/** Segmented control + a one-line explanation of the selected mode. */
export function ModeSwitch<T extends string>({ modes, value, onChange }: { modes: ModeOption<T>[]; value: T; onChange: (m: T) => void }) {
  const current = modes.find((m) => m.id === value);
  return (
    <div className="mode-switch">
      <div className="segmented" role="tablist">
        {modes.map((m) => (
          <button key={m.id} role="tab" aria-selected={m.id === value} className={m.id === value ? "active" : ""} onClick={() => onChange(m.id)}>
            <Icon name={m.icon} size={16} />
            {m.label}
          </button>
        ))}
      </div>
      {current && <p className="mode-hint">{current.hint}</p>}
    </div>
  );
}

/** A status / feedback box. The tone sets the margin glyph: good "!", win "!!", bad "?", info "Δ", neutral (no glyph, keeps its icon). */
export function Note({ tone = "info", icon, title, children }: { tone?: "good" | "bad" | "win" | "info" | "neutral"; icon?: IconName; title?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`note ${tone}`}>
      {title && (
        <div className="note-title">
          {icon && <Icon name={icon} size={17} />}
          {title}
        </div>
      )}
      {children}
    </div>
  );
}

/**
 * The AI coach as a sheet that slides over the side panel (desktop) or up from the
 * bottom (mobile). It stays mounted while closed so the conversation is kept.
 */
export function CoachSheet({ open, onClose, ...chat }: CoachChatProps & { open: boolean; onClose: () => void }) {
  return (
    <div className={`coach-sheet ${open ? "open" : ""}`} aria-hidden={!open}>
      <div className="coach-sheet-head">
        <span className="icon-badge tone-gold" style={{ width: 32, height: 32 }}>
          <Icon name="coach" size={18} />
        </span>
        <h3 className="grow">Coach</h3>
        <button className="btn ghost icon-only small" onClick={onClose} aria-label="Close coach">
          <Icon name="close" />
        </button>
      </div>
      <CoachChat {...chat} />
    </div>
  );
}

/**
 * The standard coach button used in panel footers. It is always secondary (grey): green is
 * reserved for the page's one next step. The short label keeps three footer buttons on a phone row.
 */
export function CoachButton({ onClick, label = "Coach", primary = false, className }: { onClick: () => void; label?: string; primary?: boolean; className?: string }) {
  return (
    <button className={`btn ${primary ? "primary" : ""} ${className ?? ""}`} onClick={onClick} title="Ask the coach about this position">
      <Icon name="coach" /> {label}
    </button>
  );
}
