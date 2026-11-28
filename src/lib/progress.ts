// XP, levels and completed lessons — stored in this browser only.
import { useSyncExternalStore } from "react";

export interface Progress {
  xp: number;
  done: Record<string, number>; // id -> timestamp
  streak: number;
  lastDay: string;
}

const KEY = "chessmove.progress.v1";
const EMPTY: Progress = { xp: 0, done: {}, streak: 0, lastDay: "" };
let state: Progress = load();
const listeners = new Set<() => void>();

function load(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...EMPTY, ...JSON.parse(raw) };
  } catch {
    /* storage blocked */
  }
  return { ...EMPTY };
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function touchStreak() {
  const t = today();
  if (state.lastDay === t) return;
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  state = { ...state, streak: state.lastDay === yesterday ? state.streak + 1 : 1, lastDay: t };
}

/** Award XP for finishing something. Repeats give a small amount. Returns XP gained. */
export function complete(id: string, xp: number): number {
  touchStreak();
  const first = !state.done[id];
  const gained = first ? xp : Math.max(1, Math.round(xp / 5));
  state = { ...state, xp: state.xp + gained, done: { ...state.done, [id]: Date.now() } };
  save();
  return gained;
}

export function isDone(id: string) {
  return Boolean(state.done[id]);
}

export function levelFor(xp: number) {
  // Each level needs a bit more XP: 100, 150, 200, ...
  let level = 1;
  let need = 100;
  let rest = xp;
  while (rest >= need) {
    rest -= need;
    level++;
    need += 50;
  }
  return { level, into: rest, need };
}

const TITLES = ["Pawn", "Pawn", "Knight", "Knight", "Bishop", "Bishop", "Rook", "Rook", "Queen", "Queen", "King"];
export function titleFor(level: number) {
  return TITLES[Math.min(TITLES.length - 1, level - 1)];
}

export function useProgress(): Progress {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => state,
  );
}
