// Robot chess pieces for the bots: solid glyphs (a filled head with a light visor and two eyes,
// after the user's robot reference) shaped like chess pieces, so a bot reads as "a computer
// opponent" and its piece shows its level. These are the only filled icons in the set — bots
// stand apart from the outline UI icons on purpose.
import { makeIcon } from "./makeIcon";

const F = { fill: "currentColor", stroke: "none" } as const;

/** A rounded visor cut-out (used with fillRule="evenodd" so it becomes a hole), centred at (cx, cy). */
function visor(cx: number, cy: number, w = 18, h = 8.5) {
  const x = cx - w / 2;
  const y = cy - h / 2;
  const r = h / 2;
  return `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
}

type Mood = "round" | "cute" | "angry" | "wink" | "happy" | "calm" | "sharp" | "shades" | "menace";

/** The face inside the visor: each bot gets its own eyes, so the eight bots don't look alike. */
function Eyes({ cx, cy, gap = 8, r = 1.9, mood = "round" }: { cx: number; cy: number; gap?: number; r?: number; mood?: Mood }) {
  const L = cx - gap / 2;
  const R = cx + gap / 2;
  const S = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round" } as const;
  switch (mood) {
    case "cute": // big shiny eyes with a highlight: the naive beginner
      return (
        <>
          {[L, R].map((x) => (
            <path key={x} d={`M${x} ${cy} m-2.7 0 a2.7 2.7 0 1 0 5.4 0 a2.7 2.7 0 1 0 -5.4 0 Z M${x + 0.9} ${cy - 1} m-0.95 0 a0.95 0.95 0 1 0 1.9 0 a0.95 0.95 0 1 0 -1.9 0 Z`} fillRule="evenodd" {...F} />
          ))}
        </>
      );
    case "angry": // slanted lids, low toward the middle
      return (
        <>
          <path d={`M${L - 2.5} ${cy - 2.3} L${L + 2.5} ${cy - 0.3} V${cy + 0.4} A2.5 2.5 0 0 1 ${L - 2.5} ${cy + 0.4} Z`} {...F} />
          <path d={`M${R + 2.5} ${cy - 2.3} L${R - 2.5} ${cy - 0.3} V${cy + 0.4} A2.5 2.5 0 0 0 ${R + 2.5} ${cy + 0.4} Z`} {...F} />
        </>
      );
    case "wink":
      return (
        <>
          <circle cx={L} cy={cy} r={r + 0.3} {...F} />
          <path d={`M${R - 2} ${cy + 0.6} Q${R} ${cy - 1.9} ${R + 2} ${cy + 0.6}`} {...S} />
        </>
      );
    case "happy": // ^ ^
      return (
        <>
          {[L, R].map((x) => (
            <path key={x} d={`M${x - 2.3} ${cy + 1.1} Q${x} ${cy - 2.4} ${x + 2.3} ${cy + 1.1}`} {...S} />
          ))}
        </>
      );
    case "calm": // level, focused bars
      return (
        <>
          {[L, R].map((x) => (
            <rect key={x} x={x - 2.5} y={cy - 1.1} width={5} height={2.2} rx={1.1} {...F} />
          ))}
        </>
      );
    case "sharp": // diamonds
      return (
        <>
          {[L, R].map((x) => (
            <path key={x} d={`M${x} ${cy - 2.8} L${x + 2.1} ${cy} L${x} ${cy + 2.8} L${x - 2.1} ${cy} Z`} {...F} />
          ))}
        </>
      );
    case "shades": // sunglasses across the visor
      return (
        <path
          d={`M${cx - 8} ${cy - 2} H${cx - 0.8} V${cy - 0.2} A3.6 3.6 0 0 1 ${cx - 4.4} ${cy + 2.6} H${cx - 5.4} A2.6 2.6 0 0 1 ${cx - 8} ${cy} Z M${cx + 8} ${cy - 2} H${cx + 0.8} V${cy - 0.2} A3.6 3.6 0 0 0 ${cx + 4.4} ${cy + 2.6} H${cx + 5.4} A2.6 2.6 0 0 0 ${cx + 8} ${cy} Z M${cx - 1} ${cy - 2} h2 v1.3 h-2 Z`}
          {...F}
        />
      );
    case "menace": // one heavy-lidded eye
      return <path d={`M${cx + 3} ${cy - 2} L${cx - 3} ${cy - 0.6} V${cy + 0.2} A3 3 0 0 0 ${cx + 3} ${cy + 0.2} Z`} {...F} />; // lid low toward the snout
    default:
      return (
        <>
          <circle cx={L} cy={cy} r={r} {...F} />
          <circle cx={R} cy={cy} r={r} {...F} />
        </>
      );
  }
}

/** Shared lower body of every robot piece: collar, flared body, base. */
export const LOWER =
  "M13 31.5 h22 a1.5 1.5 0 0 1 1.5 1.5 v1 a1.5 1.5 0 0 1 -1.5 1.5 h-22 a1.5 1.5 0 0 1 -1.5 -1.5 v-1 a1.5 1.5 0 0 1 1.5 -1.5 Z M15.5 36.5 H32.5 L34.5 40.5 H13.5 Z M10 41.5 h28 a2 2 0 0 1 2 2 v0.5 a2 2 0 0 1 -2 2 h-28 a2 2 0 0 1 -2 -2 v-0.5 a2 2 0 0 1 2 -2 Z";

/** The bot icon: a robot head shaped like a king (cross on top). */
export const BotKingIcon = makeIcon(
  "BotKingIcon",
  <>
    <path d="M22.4 2 h3.2 v3.2 h3.4 v3.2 h-3.4 v3.6 h-3.2 v-3.6 h-3.4 v-3.2 h3.4 Z" {...F} />
    <path d={`M24 12 C33.5 12 38 18.5 38 24.5 C38 29 35 30.5 24 30.5 C13 30.5 10 29 10 24.5 C10 18.5 14.5 12 24 12 Z ${visor(24, 21.5)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={21.5} />
    <path d={LOWER} {...F} />
  </>,
);

/** Castle Carl: the king with calm, focused eyes. */
export const BotKingCalmIcon = makeIcon(
  "BotKingCalmIcon",
  <>
    <path d="M22.4 2 h3.2 v3.2 h3.4 v3.2 h-3.4 v3.6 h-3.2 v-3.6 h-3.4 v-3.2 h3.4 Z" {...F} />
    <path d={`M24 12 C33.5 12 38 18.5 38 24.5 C38 29 35 30.5 24 30.5 C13 30.5 10 29 10 24.5 C10 18.5 14.5 12 24 12 Z ${visor(24, 21.5)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={21.5} mood="calm" />
    <path d={LOWER} {...F} />
  </>,
);

export const BotPawnIcon = makeIcon(
  "BotPawnIcon",
  <>
    <path d={`M24 8 C32 8 36 13.5 36 19.5 C36 24 33.5 30.5 24 30.5 C14.5 30.5 12 24 12 19.5 C12 13.5 16 8 24 8 Z ${visor(24, 19, 16, 8)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={19} gap={7} mood="cute" />
    <path d={LOWER} {...F} />
  </>,
);

export const BotRookIcon = makeIcon(
  "BotRookIcon",
  <>
    <path d={`M10 6 h5.5 v4.5 h4 V6 h9 v4.5 h4 V6 H38 v10 c0 6 -1 10.5 -4 14.5 H14 C11 26.5 10 22 10 16 Z ${visor(24, 19.5)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={19.5} mood="angry" />
    <path d={LOWER} {...F} />
  </>,
);

export const BotBishopIcon = makeIcon(
  "BotBishopIcon",
  <>
    <circle cx={24} cy={4.5} r={3} {...F} />
    <path d={`M24 9 C31 13 36 17.5 36 23 C36 27.5 33 30.5 24 30.5 C15 30.5 12 27.5 12 23 C12 17.5 17 13 24 9 Z ${visor(24, 22, 16, 8)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={22} gap={7} mood="happy" />
    <path d={LOWER} {...F} />
  </>,
);

export const BotQueenIcon = makeIcon(
  "BotQueenIcon",
  <>
    <circle cx={10} cy={6.5} r={2.6} {...F} />
    <circle cx={24} cy={3.5} r={2.6} {...F} />
    <circle cx={38} cy={6.5} r={2.6} {...F} />
    <path d={`M10 9.5 L16.5 15 L24 6.5 L31.5 15 L38 9.5 L36 30.5 H12 Z ${visor(24, 22.5)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={22.5} mood="sharp" />
    <path d={LOWER} {...F} />
  </>,
);

export const BotKnightIcon = makeIcon(
  "BotKnightIcon",
  <>
    <path
      d={`M15 30.5 C13.5 26 14 21 17.5 17.5 L10.5 21.5 C8 22.5 6 21 6.5 18.5 L8.5 13 C11 8.5 15.5 5.5 21 5 L23 2.5 L25.5 5.5 C33.5 7 38.5 13.5 38 22 L37.5 30.5 Z ${visor(26.5, 15, 13, 7.5)}`}
      fillRule="evenodd"
      {...F}
    />
    <Eyes cx={26.5} cy={15} gap={6} r={1.7} mood="wink" />
    <path d={LOWER} {...F} />
  </>,
);

/** Grandmaster-level bot: a crown with the robot face. */
export const BotCrownIcon = makeIcon(
  "BotCrownIcon",
  <>
    <path d={`M5 14 L14 22 L24 8 L34 22 L43 14 L40 36 H8 Z ${visor(24, 28, 18, 8)}`} fillRule="evenodd" {...F} />
    <Eyes cx={24} cy={28} mood="shades" />
    <circle cx={5} cy={11.5} r={2.6} {...F} />
    <circle cx={24} cy={5} r={2.6} {...F} />
    <circle cx={43} cy={11.5} r={2.6} {...F} />
    <rect x={8} y={39} width={32} height={5} rx={2} {...F} />
  </>,
);

/** Stockfish: the fish with the robot visor. */
export const BotFishIcon = makeIcon(
  "BotFishIcon",
  <>
    <path
      d={`M4 24 C9 13 19 10 27 12.5 C32 14 35.5 18 37 21.5 L45 14.5 L43 24 L45 33.5 L37 26.5 C35.5 30 32 34 27 35.5 C19 38 9 35 4 24 Z ${visor(18, 22.5, 13, 7.5)}`}
      fillRule="evenodd"
      {...F}
    />
    <Eyes cx={18} cy={22.5} gap={6} r={1.7} mood="menace" />
  </>,
);
