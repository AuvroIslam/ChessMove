// Public profiles, leaderboard, match history and run bests (Firestore schema: docs/ARENA.md section 3).
import {
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit as qLimit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type DocumentData,
  type DocumentSnapshot,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { assertOnline, auth, db, firebaseOnline, FirebaseOffline, withTimeout } from "./firebase";

export type RunType = "puzzle" | "position";
export type ArenaModeName = "puzzle" | "position";

export interface Profile {
  uid: string;
  name: string;
  guest: boolean;
  plo: number;
  rd: number;
  vol: number;
  provisional: boolean;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  bestRun: { puzzle: number; position: number };
  /** epoch ms, null until the server timestamp lands */
  createdAt: number | null;
  updatedAt: number | null;
  lastMatchAt: number | null;
}

export interface MatchRecord {
  id: string;
  mode: ArenaModeName;
  uids: [string, string];
  names: [string, string];
  score: [number, number];
  mistakes: [number, number];
  /** index into uids, null = draw */
  winner: 0 | 1 | null;
  ploBefore: [number, number];
  ploAfter: [number, number];
  createdAt: number | null;
  /** an unrated match against a friend (invite link) */
  friendly: boolean;
}

/** One match seen from one player's side, ready for a history row. */
export interface MatchView {
  id: string;
  mode: ArenaModeName;
  result: "win" | "loss" | "draw";
  opponentName: string;
  opponentUid: string;
  myScore: number;
  oppScore: number;
  myMistakes: number;
  oppMistakes: number;
  ploAfter: number;
  ploDelta: number;
  createdAt: number | null;
  friendly: boolean;
}

export const START_RATING = { plo: 1500, rd: 350, vol: 0.06 } as const;
export const PROVISIONAL_RD = 110;

const NAME_RE = /^[A-Za-z0-9_ ]{3,20}$/;

/** "Guest" + 4 digits, stable for a uid (FNV-1a 32-bit hash of the uid, mod 10000). */
export function guestName(uid: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return "Guest" + String(h % 10000).padStart(4, "0");
}

/** Trims and collapses spaces. Returns null if the result breaks the name rule. */
export function cleanName(raw: string): string | null {
  const name = raw.replace(/\s+/g, " ").trim();
  return NAME_RE.test(name) ? name : null;
}

export const NAME_RULE = "Use 3 to 20 letters, digits, spaces or _.";

/** Best effort: turn a Google display name into a valid name, or null. */
export function nameFromDisplayName(display: string | null | undefined): string | null {
  if (!display) return null;
  const ascii = display.normalize("NFKD").replace(/[^\x20-\x7e]/g, "");
  const cut = ascii.replace(/[^A-Za-z0-9_ ]/g, "").replace(/\s+/g, " ").trim().slice(0, 20).trim();
  return cleanName(cut);
}

function ms(v: unknown): number | null {
  if (v && typeof v === "object" && "toMillis" in v && typeof (v as { toMillis: unknown }).toMillis === "function") {
    return (v as { toMillis: () => number }).toMillis();
  }
  return typeof v === "number" ? v : null;
}

function num(v: unknown, d: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}

export function toProfile(uid: string, d: DocumentData): Profile {
  const rd = num(d.rd, START_RATING.rd);
  return {
    uid,
    name: typeof d.name === "string" && d.name ? d.name : guestName(uid),
    guest: d.guest !== false,
    plo: Math.round(num(d.plo, START_RATING.plo)),
    rd,
    vol: num(d.vol, START_RATING.vol),
    provisional: typeof d.provisional === "boolean" ? d.provisional : rd > PROVISIONAL_RD,
    games: num(d.games, 0),
    wins: num(d.wins, 0),
    losses: num(d.losses, 0),
    draws: num(d.draws, 0),
    bestRun: { puzzle: num(d.bestRun?.puzzle, 0), position: num(d.bestRun?.position, 0) },
    createdAt: ms(d.createdAt),
    updatedAt: ms(d.updatedAt),
    lastMatchAt: ms(d.lastMatchAt),
  };
}

function snapToProfile(s: DocumentSnapshot): Profile | null {
  return s.exists() ? toProfile(s.id, s.data()) : null;
}

/** Bots ("bot:..." uids) have no user doc. */
function isBotUid(uid: string) {
  return uid.startsWith("bot:");
}

export async function getProfile(uid: string): Promise<Profile | null> {
  if (!uid || isBotUid(uid)) return null;
  assertOnline();
  return snapToProfile(await withTimeout(getDoc(doc(db, "users", uid)), 8000, "profile"));
}

/**
 * Live profile. `cb` gets null when the doc doesn't exist; `info.fromCache` tells whether that
 * answer came from the server yet. Returns the unsubscribe function.
 */
export function watchProfile(
  uid: string,
  cb: (profile: Profile | null, info: { fromCache: boolean }) => void,
  onError?: (e: Error) => void,
): () => void {
  if (!uid || isBotUid(uid)) {
    cb(null, { fromCache: false });
    return () => {};
  }
  if (!firebaseOnline()) {
    const e = new FirebaseOffline();
    setTimeout(() => (onError ? onError(e) : console.warn("[profiles] watch", e)), 0);
    return () => {};
  }
  return onSnapshot(
    doc(db, "users", uid),
    { includeMetadataChanges: false },
    (s) => cb(snapToProfile(s), { fromCache: s.metadata.fromCache }),
    (e) => (onError ? onError(e) : console.warn("[profiles] watch", e)),
  );
}

/** Defaults for a new users/{uid} doc. Must match firestore.rules (create with default values only). */
export function defaultUserDoc(name: string, guest: boolean) {
  return {
    name,
    guest,
    plo: START_RATING.plo,
    rd: START_RATING.rd,
    vol: START_RATING.vol,
    provisional: true,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    bestRun: { puzzle: 0, position: 0 },
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastMatchAt: null,
  };
}

/** Creates users/{uid} with defaults if it is missing. Safe to call more than once. */
export async function ensureUserDoc(user: User, preferredName?: string | null): Promise<void> {
  const ref = doc(db, "users", user.uid);
  const name = user.isAnonymous
    ? guestName(user.uid)
    : (preferredName && cleanName(preferredName)) || nameFromDisplayName(user.displayName) || guestName(user.uid).replace("Guest", "Player");
  // A plain read-then-create, not a transaction: the server creates the same doc when the player
  // connects to the arena, and two competing transactions made the emulator stall the profile
  // listener for ~14 s after signing in. If the server wins the race, our create is just denied.
  const s = await withTimeout(getDoc(ref), 10000, "read profile");
  if (s.exists()) return;
  try {
    await withTimeout(setDoc(ref, defaultUserDoc(name, user.isAnonymous)), 10000, "create profile");
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code !== "permission-denied" && code !== "already-exists") throw e;
  }
}

/** Writes users/{uid}.name (and updatedAt). Throws with a friendly message when the name is invalid. */
export async function writeName(uid: string, raw: string): Promise<string> {
  const name = cleanName(raw);
  if (!name) throw new Error(NAME_RULE);
  await withTimeout(updateDoc(doc(db, "users", uid), { name, updatedAt: serverTimestamp() }), 8000, "save name");
  return name;
}

/**
 * After a guest links Google or email: mark the doc as registered and set the name.
 * Needs firestore.rules to allow guest true -> false when the token is no longer anonymous.
 */
export async function markRegistered(uid: string, name: string | null): Promise<void> {
  const data: Record<string, unknown> = { guest: false, updatedAt: serverTimestamp() };
  if (name) data.name = name;
  await withTimeout(updateDoc(doc(db, "users", uid), data), 8000, "update profile");
}

/** Top registered players by PLO (guests are not ranked). */
export async function getLeaderboard(limit = 100): Promise<Profile[]> {
  assertOnline();
  const q = query(collection(db, "users"), where("guest", "==", false), orderBy("plo", "desc"), qLimit(limit));
  const snap = await withTimeout(getDocs(q), 8000, "leaderboard");
  return snap.docs.map((d) => toProfile(d.id, d.data()));
}

/** 1-based rank of a registered player with this PLO (players above + 1). Uses the leaderboard index. */
export async function getRank(plo: number): Promise<number> {
  assertOnline();
  const q = query(collection(db, "users"), where("guest", "==", false), where("plo", ">", plo));
  const snap = await withTimeout(getCountFromServer(q), 8000, "rank");
  return snap.data().count + 1;
}

function pair<T>(v: unknown, d: T): [T, T] {
  return Array.isArray(v) && v.length === 2 ? [v[0] as T, v[1] as T] : [d, d];
}

export function toMatch(id: string, d: DocumentData): MatchRecord {
  return {
    id,
    mode: d.mode === "position" ? "position" : "puzzle",
    uids: pair(d.uids, ""),
    names: pair(d.names, ""),
    score: pair(d.score, 0),
    mistakes: pair(d.mistakes, 0),
    winner: d.winner === 0 || d.winner === 1 ? d.winner : null,
    ploBefore: pair(d.ploBefore, START_RATING.plo),
    ploAfter: pair(d.ploAfter, START_RATING.plo),
    createdAt: ms(d.createdAt),
    friendly: d.friendly === true,
  };
}

/** Last matches of a player, newest first. */
export async function getRecentMatches(uid: string, limit = 10): Promise<MatchRecord[]> {
  if (!uid || isBotUid(uid)) return [];
  assertOnline();
  const q = query(collection(db, "matches"), where("uids", "array-contains", uid), orderBy("createdAt", "desc"), qLimit(limit));
  const snap = await withTimeout(getDocs(q), 8000, "matches");
  return snap.docs.map((d) => toMatch(d.id, d.data()));
}

/** A match seen from `uid`'s side. */
export function matchView(m: MatchRecord, uid: string): MatchView {
  const me = m.uids[1] === uid ? 1 : 0;
  const op = me === 0 ? 1 : 0;
  return {
    id: m.id,
    mode: m.mode,
    result: m.winner === null ? "draw" : m.winner === me ? "win" : "loss",
    opponentName: m.names[op],
    opponentUid: m.uids[op],
    myScore: m.score[me],
    oppScore: m.score[op],
    myMistakes: m.mistakes[me],
    oppMistakes: m.mistakes[op],
    ploAfter: m.ploAfter[me],
    ploDelta: m.ploAfter[me] - m.ploBefore[me],
    createdAt: m.createdAt,
    friendly: m.friendly,
  };
}

// ---- run bests ----

const RUN_KEY = "chessmove.runBest.v1";
/** Highest best run firestore.rules accepts (docs/ARENA.md section 10). */
export const RUN_BEST_MAX = 500;

function readLocalBests(): Record<RunType, number> {
  try {
    const raw = localStorage.getItem(RUN_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      return { puzzle: num(v?.puzzle, 0), position: num(v?.position, 0) };
    }
  } catch {
    /* storage blocked */
  }
  return { puzzle: 0, position: 0 };
}

/** This browser's best run (kept even when accounts are offline). */
export function getLocalRunBest(type: RunType): number {
  return readLocalBests()[type];
}

/**
 * Saves a finished run. Raises (never lowers) users/{uid}.bestRun[type] and the local best.
 * `newBest` is true when this run beat the previous best (account best if online, else local).
 */
export async function saveRunBest(type: RunType, solved: number): Promise<{ best: number; newBest: boolean }> {
  const n = Math.min(RUN_BEST_MAX, Math.max(0, Math.floor(Number.isFinite(solved) ? solved : 0)));
  const local = readLocalBests();
  const prevLocal = local[type];
  if (n > prevLocal) {
    local[type] = n;
    try {
      localStorage.setItem(RUN_KEY, JSON.stringify(local));
    } catch {
      /* storage blocked */
    }
  }
  const user = auth.currentUser;
  if (!user || !firebaseOnline()) return { best: Math.max(n, prevLocal), newBest: n > prevLocal };
  const ref = doc(db, "users", user.uid);
  try {
    const prev = await withTimeout(
      runTransaction(db, async (tx) => {
        const s = await tx.get(ref);
        if (!s.exists()) return null;
        const cur = num(s.data().bestRun?.[type], 0);
        if (n > cur) tx.update(ref, { [`bestRun.${type}`]: n, updatedAt: serverTimestamp() });
        return cur;
      }),
      10000,
      "save run",
    );
    if (prev === null) return { best: Math.max(n, prevLocal), newBest: n > prevLocal };
    return { best: Math.max(n, prev), newBest: n > prev };
  } catch (e) {
    console.warn("[profiles] saveRunBest", e);
    return { best: Math.max(n, prevLocal), newBest: n > prevLocal };
  }
}
