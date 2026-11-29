// Learning / concept icons for PeakChess's hand-drawn set (see docs/ICONS.md).
// Each icon is a tiny chess scene on the 48 grid, built from the shared piece shapes in ./pieces.
import { makeIcon, STROKE_SCALE } from "./makeIcon";
import { BishopShape, KingShape, KnightShape, PawnShape } from "./pieces";

/** Pieces shrunk to ~0.55–0.75 get a slightly lighter outline so the collar and base stay open. */
const PW = 3;

// ---- the hand ----------------------------------------------------------------------------------
// One pointing hand for the whole set, drawn pointing UP on its own 48 grid with the fingertip
// (top of the index finger) at (18.5, 6): index finger, two curled-finger knuckles, palm, thumb on the left.
const HAND_TIP_X = 18.5;
const HAND_TIP_Y = 6;
const HAND_INDEX = "M15 31 V9.5 A3.5 3.5 0 0 1 22 9.5 V25";
const HAND_KNUCKLES = "M22 22 A3.5 3.5 0 0 1 29 22 V27 M29 24.5 A3.5 3.5 0 0 1 36 24.5";
const HAND_PALM = "M36 24.5 V32 C36 39 32 43.5 26 43.5 H22 C18.5 43.5 16 42 14 39 L8 30.5 A2.8 2.8 0 0 1 12.4 27 L15 31";
/** Mitten outline (knuckles merged into one shoulder) for hands drawn small, where the knuckles would clog. */
const MITTEN =
  "M15 31 V9.5 A3.5 3.5 0 0 1 22 9.5 V20 C22 18.5 23.5 17.5 25.5 17.5 H30 C33.5 17.5 36 20 36 23.5 V32 C36 39 32 43.5 26 43.5 H22 C18.5 43.5 16 42 14 39 L8 30.5 A2.8 2.8 0 0 1 12.4 27 L15 31";

export interface HandProps {
  /** Where the fingertip goes in the parent grid. */
  x: number;
  y: number;
  /** Degrees clockwise; 0 = pointing up. */
  rotate?: number;
  scale?: number;
  /** Mirror left↔right (thumb on the other side). */
  flip?: boolean;
  /** Use the simplified mitten silhouette. */
  mitten?: boolean;
}

/** Places the shared hand (exported as HandShape for other scenes); keeps the set's line weight at any scale. */
export function HandShape({ x, y, rotate = 0, scale = 1, flip = false, mitten = false }: HandProps) {
  const sx = flip ? -scale : scale;
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${sx} ${scale}) translate(${-HAND_TIP_X} ${-HAND_TIP_Y})`}
      strokeWidth={(2 * STROKE_SCALE) / scale}
    >
      {mitten ? (
        <path d={MITTEN} />
      ) : (
        <>
          <path d={HAND_INDEX} />
          <path d={HAND_KNUCKLES} />
          <path d={HAND_PALM} />
        </>
      )}
    </g>
  );
}

// ---- icons -------------------------------------------------------------------------------------

/** home: a rook tower turned into a house, arched door in the wall. */
export const HomeIcon = makeIcon(
  "HomeIcon",
  <>
    <path d="M8 16 V5 H14 V10 H21 V5 H27 V10 H34 V5 H40 V16 Z" />
    <path d="M12 16 V38 M36 16 V38" />
    <path d="M6 43 C6 40 8 38 11 38 H37 C40 38 42 40 42 43 Z" />
    <path d="M19.5 38 V30.5 A4.5 4.5 0 0 1 28.5 30.5 V38" />
  </>,
);

/** middlegame: bishop and knight lean in at each other, impact marks where they meet. */
export const MiddlegameIcon = makeIcon(
  "MiddlegameIcon",
  <>
    <BishopShape x={13.5} y={43} scale={0.7} rotate={6} strokeWidth={PW} />
    <KnightShape x={34.5} y={43} scale={0.7} rotate={-6} strokeWidth={PW} />
    <path d="M24 5 V10 M17.5 7 L19.5 10.5 M30.5 7 L28.5 10.5" />
  </>,
);

/** practice: drill it again — a pawn inside a looping repeat arrow. */
export const PracticeIcon = makeIcon(
  "PracticeIcon",
  <>
    <path d="M35.57 11.71 A18 18 0 1 1 17.26 8.81" />
    <path d="M30.5 10.3 L35.57 11.71 L34.2 16.6" />
    <PawnShape x={24} y={39} scale={0.58} strokeWidth={PW} />
  </>,
);

/** hand: "your move" — the shared hand raised, finger tapping, tap marks above the fingertip. */
export const HandIcon = makeIcon(
  "HandIcon",
  <>
    <HandShape x={21.2} y={13} scale={0.8} />
    <path d="M21.2 3.5 V7 M13.5 6.5 L16 9 M28.9 6.5 L26.4 9" />
  </>,
);

/** scale: a balance beam on a fulcrum with a pawn standing on each end. */
export const ScaleIcon = makeIcon(
  "ScaleIcon",
  <>
    <PawnShape x={12} y={33} scale={0.56} strokeWidth={PW} />
    <PawnShape x={36} y={33} scale={0.56} strokeWidth={PW} />
    <path d="M4 33 H44" />
    <path d="M24 33 L18 43 H30 Z" />
  </>,
);

/** swords: attack — a pawn rams the king (as in the reference), impact marks at the hit. */
export const SwordsIcon = makeIcon(
  "SwordsIcon",
  <>
    <PawnShape x={13} y={44} scale={0.66} rotate={28} strokeWidth={PW} />
    <KingShape x={35} y={44} scale={0.74} rotate={14} strokeWidth={PW} />
    <path d="M26 8 V12.5 M19.5 10.5 L22.5 14 M15.5 16.5 L19.5 18" />
  </>,
);

/** shield: a shield whose top edge is a rook's battlement, with a gate. */
export const ShieldIcon = makeIcon(
  "ShieldIcon",
  <>
    <path d="M8 15 V5 H14 V10 H21 V5 H27 V10 H34 V5 H40 V15 C40 29 33.5 38 24 43.5 C14.5 38 8 29 8 15 Z" />
    <path d="M20.5 30 V22.5 A3.5 3.5 0 0 1 27.5 22.5 V30" />
  </>,
);

/** zap: breakthrough — a pawn bursts up through the rank; the floor cracks up and burst marks fly. */
export const ZapIcon = makeIcon(
  "ZapIcon",
  <>
    <PawnShape x={24} y={41} scale={0.68} strokeWidth={PW} />
    <path d="M5 41 H10.5 L13 37.5 M43 41 H37.5 L35 37.5" />
    <path d="M8.5 31 L11 28 M39.5 31 L37 28 M24 5 V9.5 M15.5 8.5 L18 12 M32.5 8.5 L30 12" />
  </>,
);

/** flag: resignation — a white flag planted beside a tipped-over king. */
export const FlagIcon = makeIcon(
  "FlagIcon",
  <>
    <KingShape x={16} y={36} scale={0.64} rotate={90} strokeWidth={PW} />
    <path d="M8 44 V5" />
    <path d="M8 6.5 C14 3.5 19 9.5 27 6.5 V21 C19 24 14 18 8 21" />
  </>,
);
