// Shared chess-piece silhouettes for PeakChess's hand-drawn icon set (see docs/ICONS.md).
//
// Every piece is drawn on its own 48×48 local grid:
//   - centred on x = 24, standing on y = 44 (the bottom of the base slab);
//   - the ORIGIN for placement is the base-centre point (24, 44).
// All six share the same base slab (x 10–38, y 38–44); king, queen, rook, bishop and pawn also share
// the body (y 28–38) and collar band (x 15–33, y 22–28), so they read as one set. Tops reach y ≈ 4.
//
// Using a shape inside another icon:
//   <PawnShape x={30} y={40} scale={0.6} rotate={-20} />
// puts the pawn's base-centre at (30, 40), shrinks it to 60 % and tilts it 20° anticlockwise
// (rotation and scale both happen around the base-centre). The stroke is divided by `scale`
// so a shrunken piece keeps the set's line weight; pass `strokeWidth` to override.
// Keep scale >= ~0.6: below that the collar and base interiors close up at the set's line
// weight and the piece turns into a blob (pass strokeWidth={3} if you really need it smaller).
// `flip` mirrors the piece left↔right (e.g. a knight facing right).
import type { ReactNode } from "react";
import { makeIcon, STROKE_SCALE } from "./makeIcon";

export interface PieceShapeProps {
  /** Where the base-centre (24, 44) lands, in the parent's 48-grid. Default 24. */
  x?: number;
  /** Default 44. */
  y?: number;
  /** Uniform scale around the base-centre. Default 1. */
  scale?: number;
  /** Degrees, clockwise, around the base-centre. Default 0. */
  rotate?: number;
  /** Mirror horizontally. */
  flip?: boolean;
  /** Stroke width in the PARENT grid. Default: the icon's normal weight (3.5). */
  strokeWidth?: number;
}

const DEFAULT_STROKE = 2 * STROKE_SCALE;

function Placed({ x = 24, y = 44, scale = 1, rotate = 0, flip = false, strokeWidth, children }: PieceShapeProps & { children: ReactNode }) {
  const identity = x === 24 && y === 44 && scale === 1 && rotate === 0 && !flip;
  const sx = flip ? -scale : scale;
  const transform = identity ? undefined : `translate(${x} ${y}) rotate(${rotate}) scale(${sx} ${scale}) translate(-24 -44)`;
  const sw = strokeWidth ?? (scale !== 1 ? DEFAULT_STROKE : undefined);
  return (
    <g transform={transform} strokeWidth={sw !== undefined ? sw / scale : undefined}>
      {children}
    </g>
  );
}

// ---- shared parts --------------------------------------------------------------------------

/** Base slab: flat bottom, rounded shoulders rising into the body. */
const BASE = "M10 44 C10 40.5 13 38 17.5 38 H30.5 C35 38 38 40.5 38 44 Z";
/** Flared body between the base (y 38) and the collar (y 28). */
const BODY = "M18 38 C19.5 34.5 20.5 31 20.5 28 M30 38 C28.5 34.5 27.5 31 27.5 28";
/** Collar band. */
const COLLAR = <rect x={15} y={22} width={18} height={6} rx={1.5} />;

function Stand() {
  return (
    <>
      <path d={BASE} />
      <path d={BODY} />
      {COLLAR}
    </>
  );
}

const dot = (cx: number, cy: number, r: number) => <circle cx={cx} cy={cy} r={r} fill="currentColor" stroke="none" />;

// ---- pieces --------------------------------------------------------------------------------

export function PawnShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <Stand />
      <circle cx={24} cy={14.5} r={6.5} />
    </Placed>
  );
}

export function KingShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <Stand />
      {/* cup crown, wider at the top */}
      <path d="M20 22 L14.5 14.5 H33.5 L28 22" />
      {/* dome */}
      <path d="M18 14.5 C18 11.5 20.5 10.5 24 10.5 C27.5 10.5 30 11.5 30 14.5" />
      {/* cross */}
      <path d="M24 10.5 V3.5 M20.5 6.5 H27.5" />
    </Placed>
  );
}

export function QueenShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <Stand />
      {/* pointed crown */}
      <path d="M20 22 L13.5 10 L19.5 15 L24 8 L28.5 15 L34.5 10 L28 22" />
      {dot(13.5, 8, 2.6)}
      {dot(24, 5.5, 2.6)}
      {dot(34.5, 8, 2.6)}
    </Placed>
  );
}

export function RookShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <Stand />
      {/* tower + three merlons */}
      <path d="M11 13.5 V4.5 H15.7 V9 H21.7 V4.5 H26.3 V9 H32.3 V4.5 H37 V13.5 Z" />
      <path d="M17.5 13.5 L19 22 M30.5 13.5 L29 22" />
    </Placed>
  );
}

export function BishopShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <Stand />
      {/* mitre */}
      <path d="M19.5 22 C15.5 18 16.5 12.5 24 8.5 C31.5 12.5 32.5 18 28.5 22" />
      {/* slit */}
      <path d="M28.5 12.5 L23.5 17.5" />
      {/* ball top */}
      {dot(24, 4.8, 2.7)}
    </Placed>
  );
}

export function KnightShape(p: PieceShapeProps) {
  return (
    <Placed {...p}>
      <path d={BASE} />
      {/* head + neck, facing left */}
      <path d="M16 38 C15.5 32 18 28 22.5 25 L14 25.5 C11 25.7 9.5 23 11 20.5 L18.5 10 L21 4 L25.5 8.5 C30 9.5 32.5 12.5 34 16.5 L29.5 19.5 L35.5 23.5 C36 28.5 35 33 32.5 38" />
      {dot(20, 14.5, 2)}
    </Placed>
  );
}

// ---- icons ---------------------------------------------------------------------------------

export const PawnIcon = makeIcon("PawnIcon", <PawnShape />);
export const KnightIcon = makeIcon("KnightIcon", <KnightShape />);
export const BishopIcon = makeIcon("BishopIcon", <BishopShape />);
export const RookIcon = makeIcon("RookIcon", <RookShape />);
export const QueenIcon = makeIcon("QueenIcon", <QueenShape />);
export const KingIcon = makeIcon("KingIcon", <KingShape />);
