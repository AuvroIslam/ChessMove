// Factory for PeakChess's hand-drawn icon set.
//
// Style spec (keep every icon consistent — see docs/ICONS.md):
// - 48×48 grid, 3px safe margin, drawn as OUTLINES: stroke="currentColor", fill="none".
// - Bold, even line weight (default stroke 3.5 on the 48 grid ≈ 1.75px at 24px).
// - Round caps and joins. No gradients, no shading, no tiny details that vanish at 18px.
// - Solid fill (fill="currentColor", stroke="none") only for very small accents: eyes, dots.
// - Chess pieces always use the shared shapes from ./pieces so they look identical everywhere.
// - "Action marks": short dashes (2–3) around a moving or impacted object, like a comic panel.
import type { ReactNode } from "react";

export interface CustomIconProps {
  size?: number;
  /** Same scale as Lucide (2 = normal). Converted to the 48px grid. */
  strokeWidth?: number;
  className?: string;
  "aria-hidden"?: boolean;
  "aria-label"?: string;
}

/** Lucide's 2px on a 24px grid is a bit heavier than our look; 2 → 3.5 on the 48px grid. */
export const STROKE_SCALE = 1.75;

export function makeIcon(displayName: string, body: ReactNode) {
  function CustomIcon({ size = 24, strokeWidth = 2, className, ...aria }: CustomIconProps) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        stroke="currentColor"
        strokeWidth={strokeWidth * STROKE_SCALE}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        {...aria}
      >
        {body}
      </svg>
    );
  }
  CustomIcon.displayName = displayName;
  return CustomIcon;
}
