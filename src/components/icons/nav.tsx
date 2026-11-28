// Navigation icons, redrawn for instant recognition at 18–24px (user feedback: the earlier
// "scene" icons for Openings, Endgames and Play were hard to read). One familiar idea each,
// drawn in the set's style (see docs/ICONS.md).
import { makeIcon } from "./makeIcon";
import { KingShape } from "./pieces";

/** Openings: an opening book — open pages with a board diagram and a printed pawn. */
export const OpeningsIcon = makeIcon(
  "OpeningsIcon",
  <>
    <path d="M24 13 C19 9 11 8 4 10 V40 C11 38 19 39 24 43" />
    <path d="M24 13 C29 9 37 8 44 10 V40 C37 38 29 39 24 43" />
    <path d="M24 13 V43" />
    <path d="M9 17 h5 v5 h-5z M14 22 h5 v5 h-5z" fill="currentColor" stroke="none" />
    <circle cx={34} cy={17.5} r={3.4} />
    <path d="M31.4 22.5 L29.8 30 H38.2 L36.6 22.5" />
    <path d="M28 33.5 H40" />
  </>,
);

/** Endgames: the king tipped over on the board — checkmate, the end of the game.
 *  It drops onto the board with a small bounce (once when it appears, again on hover; see .ico-fall in core.css)
 *  so it reads as a king that has just fallen. */
export const EndgamesIcon = makeIcon(
  "EndgamesIcon",
  <>
    <g className="ico-fall">
      <g className="ico-fall-hover">
        <KingShape x={4} y={29} scale={1.0} rotate={86} />
      </g>
    </g>
    <path d="M2 45.5 H46" />
  </>,
);
