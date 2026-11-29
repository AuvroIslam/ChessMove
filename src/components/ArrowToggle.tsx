import { Icon } from "./Icon";
import { useArrowMode } from "../lib/arrowMode";

/** Arrow mode on/off (phones). On: tap a square, then another, to draw an arrow instead of moving. */
export function ArrowToggle({ label = false, className }: { label?: boolean; className?: string }) {
  const [on, toggle] = useArrowMode();
  const text = on ? "Arrows on: tap two squares to draw. Tap to go back to moving" : "Draw arrows";
  return (
    <button className={`btn ${label ? "small" : "ghost icon-only"} arrow-toggle ${on ? "on" : ""} ${className ?? ""}`} onClick={toggle} aria-pressed={on} aria-label={text} title={text}>
      <Icon name="drawArrow" size={label ? 18 : 20} />
      {label && <span>Arrows</span>}
    </button>
  );
}
