// Tool / concept icons for ChessMove's hand-drawn set (see docs/ICONS.md).
// Each icon is a tiny chess scene drawn on the 48×48 grid with the factory's bold outline.
// Chess pieces come from ./pieces so they match the rest of the set.
import { makeIcon } from "./makeIcon";
import { PawnShape } from "./pieces";

const dot = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

/** Same transform the piece shapes use: base-centre (24,44) → (x,y), scaled around it. */
const place = (x: number, y: number, s: number) => `translate(${x} ${y}) scale(${s}) translate(-24 -44)`;

/** Filled pawn silhouette in the pawn's local grid (used to knock the back pawn out in "people"). */
const PAWN_SILHOUETTE =
  "M10 44 C10 40.5 13 38 17.5 38 L20.5 28 H15 V22 H33 V28 H27.5 L30.5 38 C35 38 38 40.5 38 44 Z M17.5 14.5 A6.5 6.5 0 1 1 30.5 14.5 A6.5 6.5 0 1 1 17.5 14.5 Z";

// ---- play: a two-faced chess clock, one button just slapped down --------------------------------
// ---- review: magnifier over a "?!" annotation ------------------------------------------------
export const ReviewIcon = makeIcon(
  "ReviewIcon",
  <>
    <circle cx={20} cy={20} r={14} />
    <path d="M30 30 L42 42" />
    <g strokeWidth={3}>
      <path d="M13.5 15.5 C13.5 11.5 20.5 11.5 20.5 15.5 C20.5 18.5 17 19 17 22.5" />
      <path d="M25.5 12.5 V21.5" />
    </g>
    {dot(17, 27, 1.9)}
    {dot(25.5, 27, 1.9)}
  </>,
);

// ---- analysis: corner of a board with a curved move arrow --------------------------------------
const ANALYSIS_ARROW = "M9.75 38.25 Q20 20 40 8";
export const AnalysisIcon = makeIcon(
  "AnalysisIcon",
  <>
    <defs>
      <mask id="cm-analysis-knockout" maskUnits="userSpaceOnUse" x={0} y={0} width={48} height={48}>
        <rect width={48} height={48} fill="white" stroke="none" />
        <path d={ANALYSIS_ARROW} fill="none" stroke="black" strokeWidth={9} />
      </mask>
    </defs>
    {/* 3x3 corner of a board; the arrow runs up the light diagonal, cut out of the board */}
    <g mask="url(#cm-analysis-knockout)">
      <rect x={5} y={14.5} width={28.5} height={28.5} rx={1.5} strokeWidth={3} />
      <path fill="currentColor" stroke="none" d="M14.5 14.5 h9.5 v9.5 h-9.5 Z M5 24 h9.5 v9.5 h-9.5 Z M24 24 h9.5 v9.5 h-9.5 Z M14.5 33.5 h9.5 v9.5 h-9.5 Z" />
    </g>
    <path d={ANALYSIS_ARROW} />
    <path d="M34.2 6.5 L40 8 L38.5 13.8" />
  </>,
);

// ---- engine: a fish (Stockfish) ----------------------------------------------------------------
export const EngineIcon = makeIcon(
  "EngineIcon",
  <>
    <path d="M5 24 C10 10 26 9 33 24 C26 39 10 38 5 24 Z" />
    <path d="M33 24 L43 14 Q40 24 43 34 Z" />
    <path d="M21 16.5 Q24 24 21 31.5" />
    {dot(13, 21.5, 2.2)}
  </>,
);

// ---- bot: a knight with an antenna sending a signal -------------------------------------------
// ---- people: two pawns, one behind the other (club players) ------------------------------------
export const PeopleIcon = makeIcon(
  "PeopleIcon",
  <>
    <defs>
      <mask id="cm-people-knockout" maskUnits="userSpaceOnUse" x={0} y={0} width={48} height={48}>
        <rect width={48} height={48} fill="white" stroke="none" />
        <path d={PAWN_SILHOUETTE} transform={place(17, 44, 0.78)} fill="black" stroke="black" strokeWidth={10 / 0.78} />
      </mask>
    </defs>
    <g mask="url(#cm-people-knockout)">
      <PawnShape x={32} y={41} scale={0.7} />
    </g>
    <PawnShape x={17} y={44} scale={0.78} />
  </>,
);

// ---- hint: a lightbulb that is a pawn — glass head with a filament, collar, body and base -------
export const HintIcon = makeIcon(
  "HintIcon",
  <>
    <circle cx={24} cy={17} r={9.5} />
    <path d="M20.5 21 V18.5 L24 15 L27.5 18.5 V21" strokeWidth={2.6} />
    <rect x={16.5} y={27.5} width={15} height={5} rx={1.5} />
    <path d="M19.5 38.5 C20.5 36.5 21 34.5 21 32.5 M28.5 38.5 C27.5 36.5 27 34.5 27 32.5" />
    <path d="M11 44 C11 41 13.5 38.5 17.5 38.5 H30.5 C34.5 38.5 37 41 37 44 Z" />
    {/* rays */}
    <path d="M9 17 H5 M39 17 H43 M13 7 L10.5 4.5 M35 7 L37.5 4.5" />
  </>,
);

// ---- trophy: a cup standing on a pawn's stand --------------------------------------------------
export const TrophyIcon = makeIcon(
  "TrophyIcon",
  <>
    <path d="M12 5 H36 V11 C36 18.5 31 22 24 22 C17 22 12 18.5 12 11 Z" />
    <path d="M12 8 H8.5 C5.5 8 5 11 6 13.5 C7 16 9.5 17.5 13 18 M36 8 H39.5 C42.5 8 43 11 42 13.5 C41 16 38.5 17.5 35 18" />
    <rect x={17} y={22} width={14} height={5.5} rx={1.5} />
    <path d="M20 27.5 C21 31 21.5 34 20 37.5 M28 27.5 C27 31 26.5 34 28 37.5" />
    <path d="M11 44 C11 40.5 14 38 18.5 38 H29.5 C34 38 37 40.5 37 44 Z" />
  </>,
);

// ---- crown: a royal crown with jewels on the band ---------------------------------------------
export const CrownIcon = makeIcon(
  "CrownIcon",
  <>
    <path d="M9 33 L5.5 15 L16 24 L24 10 L32 24 L42.5 15 L39 33" />
    <rect x={8} y={33} width={32} height={9} rx={2} />
    {dot(5.5, 12, 2.6)}
    {dot(24, 7, 2.6)}
    {dot(42.5, 12, 2.6)}
    {dot(16, 37.5, 1.8)}
    {dot(24, 37.5, 1.8)}
    {dot(32, 37.5, 1.8)}
  </>,
);

// ---- target: the goal square — a move-dot on a square, a dotted move path landing on it -------
export const TargetIcon = makeIcon(
  "TargetIcon",
  <>
    <rect x={14} y={14} width={29} height={29} rx={3} />
    {dot(28.5, 28.5, 5)}
    <path d="M5 30 C5 14 14 6 28 7" strokeDasharray="0.1 6.5" />
  </>,
);
