/**
 * Bot opponents for when no human is found in time (ARENA.md section 6).
 * Over the wire a bot looks exactly like a guest: "Guest" + 4 digits, guest: true. Its uid looks
 * like a Firebase uid and its name is derived from that uid the same way a guest's is, so the
 * public matches/{id} doc doesn't give it away either (ARENA.md section 10).
 */
import { randomInt } from "node:crypto";
import { guestName } from "./firebase";
import { PLO_TO_PUZZLE, RATING_FLOOR } from "./glicko2";

const UID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** A 28-character uid in the same alphabet as Firebase Auth uids. */
export function botUid(): string {
  let s = "";
  for (let i = 0; i < 28; i++) s += UID_CHARS[randomInt(UID_CHARS.length)];
  return s;
}

export interface BotProfile {
  uid: string;
  name: string;
  /** Hidden Glicko rating (shown to the player as the opponent's PLO). */
  rating: number;
  rd: number;
  vol: number;
  provisional: boolean;
  /** Today's form: the strength it actually plays at (rating + a small random shift). */
  strength: number;
  /** Personal pace: below 1 a quick player, above 1 a slow one. */
  pace: number;
}

/** Standard normal sample (Box-Muller). */
export function normal(random: () => number = Math.random): number {
  let u = 0;
  while (u === 0) u = random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/**
 * How far above the player a bot may be, by how many bot matches the player has had in a row
 * (1st, 2nd, 3rd and later). Each next bot in a row is tougher: it may be rated higher and is
 * on average higher (the middle of the range moves up with it).
 */
export const BOT_RANGES = [150, 225, 300];

/**
 * A bot near the player's rating. The first bot in a row is player + normal(0, 60), clamped to +-150;
 * the 2nd is centred 75 above and can be up to +225, the 3rd and later 150 above and up to +300.
 * `streak` is how many bot matches in a row the player had before this one.
 */
export function createBot(playerRating: number, streak = 0, random: () => number = Math.random): BotProfile {
  const range = BOT_RANGES[Math.min(Math.max(0, streak), BOT_RANGES.length - 1)];
  const centre = range - BOT_RANGES[0];
  const offset = Math.max(-BOT_RANGES[0], Math.min(range, centre + normal(random) * 60));
  const rating = Math.max(RATING_FLOOR, playerRating + offset);
  // Most guests have played a few games or none, so the deviation is usually high.
  const rd = random() < 0.65 ? 140 + random() * 160 : 70 + random() * 40;
  // Like a person, a bot has good and bad days and its own speed.
  const form = Math.max(-80, Math.min(80, normal(random) * 40));
  const pace = Math.exp(Math.max(-0.4, Math.min(0.4, normal(random) * 0.15)));
  const uid = botUid();
  return {
    uid,
    name: guestName(uid),
    rating,
    rd,
    vol: 0.06,
    provisional: rd > 110,
    strength: rating + form,
    pace,
  };
}

/** Chance that the bot solves an item: 1 / (1 + 10^((itemRating - botRating) / 400)). */
export function solveChance(itemRating: number, botRating: number): number {
  return 1 / (1 + Math.pow(10, (itemRating - botRating) / 400));
}

/** Even very easy items get a careless slip now and then. */
export const MAX_SOLVE_CHANCE = 0.96;

/** Never answers faster than this (a person needs a moment to look at the board). */
export const MIN_THINK_MS = 2200;

/**
 * Thinking time in ms for a puzzle: log-normal with a median of about 7 s for items well below
 * the bot's rating up to about 20 s for items well above it.
 */
export function thinkMs(itemRating: number, botRating: number, random: () => number = Math.random): number {
  const d = itemRating - botRating;
  const median = 7000 + 13000 / (1 + Math.exp(-d / 150));
  const ms = median * Math.exp(0.35 * normal(random));
  return Math.round(Math.max(MIN_THINK_MS + 300, Math.min(45000, ms)));
}

/**
 * Position items are one click (compare two boards), so people answer them faster than a
 * multi-move puzzle: the bot uses 60% of the puzzle time there.
 */
export const POSITION_PACE = 0.6;

/**
 * Drives one bot through a match. The match calls `onItem` whenever the bot gets a new item;
 * the bot answers through `answer(idx, correct)` after its thinking time.
 */
export class BotPlayer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stopped = false;

  constructor(
    readonly profile: BotProfile,
    private answer: (idx: number, correct: boolean) => void,
    private random: () => number = Math.random,
  ) {}

  /** Decides right/wrong and how long it takes, without scheduling (also used by tests). */
  plan(itemRating: number, kind: "puzzle" | "position" = "puzzle"): { correct: boolean; delayMs: number } {
    const p = this.profile;
    const strength = p.strength ?? p.rating;
    // PLO and item ratings are on different scales (PLO 100 plays like a 600 puzzle)
    const correct = this.random() < Math.min(MAX_SOLVE_CHANCE, solveChance(itemRating, strength + PLO_TO_PUZZLE));
    let ms = thinkMs(itemRating, strength + PLO_TO_PUZZLE, this.random) * (p.pace ?? 1);
    if (kind === "position") ms *= POSITION_PACE;
    // A miss tends to come a little sooner than a careful solve (a hasty move or a guess).
    if (!correct) ms *= 0.6 + 0.3 * this.random();
    return { correct, delayMs: Math.round(Math.max(MIN_THINK_MS, ms)) };
  }

  onItem(idx: number, itemRating: number, kind: "puzzle" | "position" = "puzzle") {
    if (this.stopped) return;
    if (this.timer) clearTimeout(this.timer);
    const { correct, delayMs } = this.plan(itemRating, kind);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (!this.stopped) this.answer(idx, correct);
    }, delayMs);
  }

  stop() {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
