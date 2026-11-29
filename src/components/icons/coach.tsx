// The coach: a light knight's head wearing BLACK sunglasses (after the user's reference), in the same solid
// style as the robot bots (./robots.tsx): filled silhouette, details cut out with fillRule="evenodd".
// Head only (no piece base) so the face and shades read at button and avatar sizes.
import { makeIcon } from "./makeIcon";

const F = { fill: "currentColor", stroke: "none" } as const;

/** Front-facing horse head: tall ears, a narrow brow, and a long muzzle that widens at the nose. */
export const HEAD =
  "M24 7.6 C25.6 7.6 27.2 8 28.5 8.8 L31.2 1.6 C33.6 4.4 34.6 8 34.4 11.4 L34.2 17 C34 19.6 31.6 20.6 31 23 C30.8 24.4 31.8 25.6 31.8 27.4 C31.8 30 28.6 31.2 24 31.2 C19.4 31.2 16.2 30 16.2 27.4 C16.2 25.6 17.2 24.4 17 23 C16.4 20.6 14 19.6 13.8 17 L13.6 11.4 C13.4 8 14.4 4.4 16.8 1.6 L19.5 8.8 C20.8 8 22.4 7.6 24 7.6 Z";
/** A swept-up quiff between the ears (joins the head). */
export const QUIFF = "M19.8 9 C20.4 5.8 23.4 3.6 27.8 4.4 C25.9 5.2 25 6.4 25.2 7.9 Z";
/** The gap around the shades (a hole in the head; the shades overhang the face on both sides). */
export const SHADES_GAP =
  "M13.4 10.5 H34.6 V18.2 C33.6 19.6 32.8 20.3 32 20.3 C28.2 20.3 25.5 18.6 24.6 15.9 H23.4 C22.5 18.6 19.8 20.3 16 20.3 C15.2 20.3 14.4 19.6 13.4 18.2 Z";
/** Wide nostrils, cut out of the muzzle. */
export const NOSTRILS = "M19.1 27 a1.6 1.3 0 1 0 3.2 0 a1.6 1.3 0 1 0 -3.2 0 Z M25.7 27 a1.6 1.3 0 1 0 3.2 0 a1.6 1.3 0 1 0 -3.2 0 Z";
/** Wrap-around shades wider than the face. */
export const SHADES =
  "M10 11.6 H38 V13.4 C37.6 17 35.6 19.2 32 19.2 C28.6 19.2 26.2 17.6 25.4 14.6 H22.6 C21.8 17.6 19.4 19.2 16 19.2 C12.4 19.2 10.4 17 10 13.4 Z";
/** A diagonal glint on each lens. */
export const GLINTS = "M13.2 17.4 L16.6 13.4 H18.2 L14.8 17.4 Z M29 17.4 L32.4 13.4 H34 L30.6 17.4 Z";
/** The shades are always black (with a light rim and glints), so they read as sunglasses on the light knight
 *  whatever colour the icon is drawn in. */
const BLACK = "#141312";
/** The mane, flowing out from under the shades on the left. */
export const MANE =
  "M13.6 21.2 C11.2 22.4 8.2 23.6 6.4 27.2 C8.4 26.8 9.8 27.2 10.6 28.4 C9.6 29.4 9 30.4 8.8 31.6 C11.4 30.6 13.8 29.8 15 28.6 C14.6 26 15 23.6 13.6 21.2 Z";

/** Head only, scaled up to fill the icon: at button and avatar sizes (16-24px) the face and shades are what
 *  make it read as "the coach", so the piece base is left off. */
export const CoachIcon = makeIcon(
  "CoachIcon",
  <g transform="translate(-5.7 1.1) scale(1.4)">
    <path d={MANE} {...F} />
    <path d={QUIFF} {...F} />
    <path d={`${HEAD} ${SHADES_GAP} ${NOSTRILS}`} fillRule="evenodd" {...F} />
    <path d={SHADES} fill={BLACK} stroke="currentColor" strokeWidth={1.1} strokeLinejoin="round" />
    <path d={GLINTS} {...F} />
  </g>,
);
