/**
 * Rating-based matchmaking (ARENA.md section 6, "Queue").
 *
 * Each searching player has a range of PLO +- (75 + 25 per second waited), capped at +- 400.
 * Two players match when each one is inside the other's range. After BOT_AFTER_MS without a
 * human opponent (plus a random 0 to BOT_JITTER_MS, so the moment a match is found doesn't
 * tell a bot from a person) the player gets a bot.
 */
import type { ArenaMode } from "./banks";

export const RANGE_START = 75;
export const RANGE_PER_SEC = 25;
export const RANGE_MAX = 400;
export const BOT_AFTER_MS = 8000;
/** Extra random wait before the bot, so "matched at exactly 8 s" never means "bot". */
export const BOT_JITTER_MS = 3000;
const TICK_MS = 250;

export interface QueueEntry<P> {
  uid: string;
  mode: ArenaMode;
  rating: number;
  joinedAt: number;
  /** When this player gets a bot if no human turned up. */
  botAt: number;
  /** Whole seconds already reported to the player with onSearching. */
  reported: number;
  player: P;
}

export interface MatchmakerHooks<P> {
  /** Two humans paired (both already removed from the queue). */
  onPair(mode: ArenaMode, a: QueueEntry<P>, b: QueueEntry<P>): void;
  /** No human found in time (entry already removed from the queue). */
  onBot(mode: ArenaMode, entry: QueueEntry<P>): void;
  /** Sent once per full second while searching. */
  onSearching(entry: QueueEntry<P>, range: number, waitedMs: number): void;
}

export function searchRange(waitedMs: number): number {
  return Math.min(RANGE_MAX, Math.round(RANGE_START + (RANGE_PER_SEC * Math.max(0, waitedMs)) / 1000));
}

export class Matchmaker<P> {
  private queues: Record<ArenaMode, Map<string, QueueEntry<P>>> = { puzzle: new Map(), position: new Map() };
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private hooks: MatchmakerHooks<P>,
    private opts: { botAfterMs?: number; botJitterMs?: number; now?: () => number; random?: () => number } = {},
  ) {}

  private now() {
    return this.opts.now ? this.opts.now() : Date.now();
  }

  /** Adds (or re-adds) a player. A player is only ever in one queue. */
  enqueue(uid: string, mode: ArenaMode, rating: number, player: P): QueueEntry<P> {
    this.remove(uid);
    const now = this.now();
    const jitter = (this.opts.botJitterMs ?? BOT_JITTER_MS) * (this.opts.random ?? Math.random)();
    const botAt = now + (this.opts.botAfterMs ?? BOT_AFTER_MS) + jitter;
    const entry: QueueEntry<P> = { uid, mode, rating, joinedAt: now, botAt, reported: -1, player };
    this.queues[mode].set(uid, entry);
    this.start();
    this.tick();
    return entry;
  }

  remove(uid: string): QueueEntry<P> | null {
    for (const q of Object.values(this.queues)) {
      const e = q.get(uid);
      if (e) {
        q.delete(uid);
        return e;
      }
    }
    return null;
  }

  get(uid: string): QueueEntry<P> | null {
    return this.queues.puzzle.get(uid) ?? this.queues.position.get(uid) ?? null;
  }

  size(): number {
    return this.queues.puzzle.size + this.queues.position.size;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private start() {
    if (!this.timer) {
      this.timer = setInterval(() => this.tick(), TICK_MS);
      this.timer.unref?.();
    }
  }

  tick() {
    const now = this.now();
    for (const mode of ["puzzle", "position"] as ArenaMode[]) {
      const q = this.queues[mode];
      // Pair humans: oldest first, each with the closest mutually acceptable opponent.
      const entries = [...q.values()].sort((a, b) => a.joinedAt - b.joinedAt);
      const taken = new Set<string>();
      for (const a of entries) {
        if (taken.has(a.uid)) continue;
        const rangeA = searchRange(now - a.joinedAt);
        let best: QueueEntry<P> | null = null;
        let bestGap = Infinity;
        for (const b of entries) {
          if (b === a || taken.has(b.uid)) continue;
          const gap = Math.abs(a.rating - b.rating);
          if (gap <= rangeA && gap <= searchRange(now - b.joinedAt) && gap < bestGap) {
            best = b;
            bestGap = gap;
          }
        }
        if (best) {
          taken.add(a.uid).add(best.uid);
          q.delete(a.uid);
          q.delete(best.uid);
          this.safe(() => this.hooks.onPair(mode, a, best!));
        }
      }
      // Bot fallback and the once-a-second search updates.
      for (const e of [...q.values()]) {
        const waited = now - e.joinedAt;
        if (now >= e.botAt) {
          q.delete(e.uid);
          this.safe(() => this.hooks.onBot(mode, e));
          continue;
        }
        const sec = Math.floor(waited / 1000);
        if (sec > e.reported) {
          e.reported = sec;
          this.safe(() => this.hooks.onSearching(e, searchRange(waited), waited));
        }
      }
    }
    if (this.size() === 0) this.stop();
  }

  private safe(fn: () => void) {
    try {
      fn();
    } catch (err) {
      console.error("[arena] matchmaker hook failed:", err);
    }
  }
}
