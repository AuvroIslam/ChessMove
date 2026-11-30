// Player preferences from /settings: board look, sound and motion. Kept on this device
// (localStorage "chessmove.settings"); every board and the sound effects read them live.
// Linked Chess.com / Lichess usernames live in lib/gameImport.ts.
import { useSyncExternalStore } from "react";

export const BOARD_THEMES = {
  green: { name: "Green", light: "#ebecd0", dark: "#739552" },
  brown: { name: "Wood", light: "#f0d9b5", dark: "#b58863" },
  blue: { name: "Blue", light: "#dee3e6", dark: "#8ca2ad" },
  slate: { name: "Slate", light: "#d9d9d4", dark: "#6f7378" },
  purple: { name: "Purple", light: "#e8e3f0", dark: "#8877b7" },
} as const;
export type BoardTheme = keyof typeof BOARD_THEMES;

export interface Settings {
  board: BoardTheme;
  /** a-h and 1-8 on the board's edge */
  coordinates: boolean;
  /** dots on the squares a picked-up piece can go to */
  moveDots: boolean;
  /** yellow on the last move's squares */
  lastMove: boolean;
  /** how pieces slide */
  animation: "normal" | "fast" | "off";
  /** sound effects, 0 (silent) to 1 */
  volume: number;
  /** "reduced": no floating, sliding or counting up anywhere */
  motion: "full" | "reduced";
}

const DEFAULTS: Settings = {
  board: "green",
  coordinates: true,
  moveDots: true,
  lastMove: true,
  animation: "normal",
  volume: 0.8,
  motion: "full",
};

const KEY = "chessmove.settings";

function load(): Settings {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Settings>;
    const s = { ...DEFAULTS, ...raw };
    if (!(s.board in BOARD_THEMES)) s.board = DEFAULTS.board;
    s.volume = Math.min(1, Math.max(0, Number(s.volume) || 0));
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

let current: Settings = typeof window === "undefined" ? { ...DEFAULTS } : load();
const subs = new Set<() => void>();

function applyToPage() {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.motion = current.motion;
}
applyToPage();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage off: still applies for this visit */
  }
  applyToPage();
  subs.forEach((cb) => cb());
}

export function resetSettings() {
  updateSettings({ ...DEFAULTS });
}

function subscribe(cb: () => void) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribe, getSettings, () => DEFAULTS);
}

export function boardColors(s: Settings = current) {
  return BOARD_THEMES[s.board];
}

export const ANIMATION_MS = { normal: 180, fast: 80, off: 0 } as const;
