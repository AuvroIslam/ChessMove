/**
 * Firebase Admin SDK access for the arena (ARENA.md sections 2 to 4).
 *
 * - Project id from FIREBASE_PROJECT_ID (default demo-chessmove). A "demo-" project can only
 *   talk to the Emulator Suite, so the emulator hosts default to 127.0.0.1:9099 / :8080 then.
 * - Production: set FIREBASE_PROJECT_ID and GOOGLE_APPLICATION_CREDENTIALS, no code changes.
 * - Everything here fails soft: if Firebase is unreachable the arena reports itself offline
 *   and the rest of the API keeps working.
 */
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth, type Auth, type UserRecord } from "firebase-admin/auth";
import { FieldValue, Timestamp, initializeFirestore, type DocumentData, type Firestore } from "firebase-admin/firestore";
import { DEFAULT_RATING, clean, isProvisional, rateMatch, toPlo, type Rating } from "./glicko2";
import type { ArenaMode } from "./banks";

export interface UserDoc {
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
  createdAt: Timestamp | FieldValue;
  updatedAt: Timestamp | FieldValue;
  lastMatchAt: Timestamp | null;
}

/** What the arena keeps in memory about a signed-in player. */
export interface ArenaUser {
  uid: string;
  name: string;
  guest: boolean;
  rating: Rating;
  plo: number;
  provisional: boolean;
  lastMatchAt: number | null;
}

export interface TokenInfo {
  uid: string;
  guest: boolean;
  name?: string;
  email?: string;
}

let app: App | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;
let ready = false;
let lastProbe = 0;
let probing: Promise<boolean> | null = null;

export function projectId(): string {
  return process.env.FIREBASE_PROJECT_ID?.trim() || process.env.GCLOUD_PROJECT?.trim() || "demo-chessmove";
}

export function usingEmulators(): boolean {
  return Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);
}

/**
 * On hosts where you can't upload a key file (Render, Railway, ...), put the whole service account JSON
 * in FIREBASE_SERVICE_ACCOUNT (plain JSON or base64). Otherwise GOOGLE_APPLICATION_CREDENTIALS
 * (a path to the key file) or the host's default credentials are used.
 */
function serviceAccountFromEnv(): { credential?: ReturnType<typeof cert> } {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT?.trim();
  if (!raw) return {};
  try {
    const json = raw.startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8");
    return { credential: cert(JSON.parse(json)) };
  } catch (err) {
    console.warn("[arena] FIREBASE_SERVICE_ACCOUNT is not valid service account JSON:", (err as Error).message);
    return {};
  }
}

function init(): boolean {
  if (app) return true;
  try {
    const pid = projectId();
    if (pid.startsWith("demo-")) {
      process.env.FIREBASE_AUTH_EMULATOR_HOST ||= "127.0.0.1:9099";
      process.env.FIRESTORE_EMULATOR_HOST ||= "127.0.0.1:8080";
    }
    app = getApps().find((a) => a.name === "arena") ?? initializeApp({ projectId: pid, ...serviceAccountFromEnv() }, "arena");
    db = initializeFirestore(app);
    auth = getAuth(app);
    return true;
  } catch (err) {
    console.warn("[arena] Firebase Admin could not start:", (err as Error).message);
    app = null;
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/**
 * True when Firestore answers. Cached for 10 s when up; while down it re-probes at most every
 * 3 s, so the server picks the emulators up once they finish starting.
 */
export async function firebaseAvailable(): Promise<boolean> {
  const now = Date.now();
  if (ready && now - lastProbe < 10_000) return true;
  if (!ready && now - lastProbe < 3_000) return false;
  if (probing) return probing;
  probing = (async () => {
    try {
      if (!init()) return false;
      // With emulators, check the hosts over plain HTTP first: a Firestore call against a
      // stopped emulator keeps retrying for a long time.
      if (usingEmulators() && !(await emulatorsUp())) throw new Error("emulators not reachable");
      await withTimeout(db!.collection("users").doc("_probe").get(), 6000);
      if (!ready) console.log(`[arena] Firebase ready (project ${projectId()}${usingEmulators() ? ", emulators" : ""})`);
      ready = true;
    } catch (err) {
      if (ready) console.warn("[arena] Firebase went offline:", (err as Error).message);
      ready = false;
    } finally {
      lastProbe = Date.now();
      probing = null;
    }
    return ready;
  })();
  return probing;
}

async function emulatorsUp(): Promise<boolean> {
  const hosts = [process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_AUTH_EMULATOR_HOST].filter(Boolean) as string[];
  try {
    await Promise.all(hosts.map((h) => fetch(`http://${h}/`, { signal: AbortSignal.timeout(1500) })));
    return true;
  } catch {
    return false;
  }
}

/** Marks Firebase as down after a failed call, so the next request re-probes. */
function markDown(err: unknown) {
  console.warn("[arena] Firestore call failed:", (err as Error)?.message ?? err);
  ready = false;
  lastProbe = 0;
}

/** Background probe loop for startup: logs once Firebase becomes reachable. */
export function watchFirebase(): void {
  const loop = async () => {
    const ok = await firebaseAvailable();
    if (!ok) setTimeout(loop, 3000).unref?.();
  };
  void loop();
}

/** "Guest" + 4 digits derived from the uid (FNV-1a, mod 10000). */
export function guestName(uid: string): string {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `Guest${String((h >>> 0) % 10000).padStart(4, "0")}`;
}

const NAME_RE = /^[A-Za-z0-9_ ]{3,20}$/;
const GUEST_RE = /^Guest\d{4}$/;

export function validName(name: unknown): name is string {
  return typeof name === "string" && NAME_RE.test(name) && name.trim().length >= 3;
}

function nameFromToken(info: TokenInfo): string | null {
  const tryName = (s: string | undefined) => {
    if (!s) return null;
    const n = s.replace(/[^A-Za-z0-9_ ]/g, "").replace(/\s+/g, " ").trim().slice(0, 20).trim();
    return validName(n) ? n : null;
  };
  return tryName(info.name) ?? tryName(info.email?.split("@")[0]);
}

/** The Auth lookup behind a token could not be done (Firebase unreachable), as opposed to a bad token. */
export class AuthUnavailable extends Error {}

/**
 * Checks a Firebase ID token and reads the account behind it.
 *
 * Guest status, name and email come from the Auth record, not from the token's claims: the
 * Auth emulator mints unsigned tokens, so in development anyone could edit the claims (for
 * example turn an anonymous token into a "password" one to skip the guest rules). The record
 * also tells a disabled account or one whose sessions were revoked. In production the token's
 * signature already protects the claims, so if the lookup times out there the claims are used.
 */
export async function verifyToken(token: string): Promise<TokenInfo> {
  if (!init()) throw new AuthUnavailable("offline");
  const d = await auth!.verifyIdToken(token);
  const provider = (d.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
  let rec: UserRecord | null = null;
  try {
    rec = await withTimeout(auth!.getUser(d.uid), 5000);
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    if (code === "auth/user-not-found") throw new Error("unknown account");
    if (usingEmulators()) throw new AuthUnavailable((err as Error).message);
    console.warn("[arena] Auth lookup failed, using the token claims:", (err as Error).message);
  }
  if (rec) {
    if (rec.disabled) throw new Error("account disabled");
    const validSince = rec.tokensValidAfterTime ? Math.floor(Date.parse(rec.tokensValidAfterTime) / 1000) : 0;
    if (Number.isFinite(validSince) && typeof d.auth_time === "number" && d.auth_time < validSince) throw new Error("token revoked");
  }
  // An anonymous account has no sign-in providers; a linked one has Google or password.
  const guest = rec ? rec.providerData.length === 0 : provider === "anonymous";
  const claimName = typeof d.name === "string" ? d.name : undefined;
  const name = rec ? rec.displayName || undefined : claimName;
  const email = rec ? rec.email || undefined : typeof d.email === "string" ? d.email : undefined;
  return { uid: d.uid, guest, name, email };
}

export function defaultUserDoc(name: string, guest: boolean): UserDoc {
  return {
    name,
    guest,
    plo: toPlo(DEFAULT_RATING.rating),
    rd: DEFAULT_RATING.rd,
    vol: DEFAULT_RATING.vol,
    provisional: true,
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    bestRun: { puzzle: 0, position: 0 },
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
    lastMatchAt: null,
  };
}

function toArenaUser(uid: string, d: DocumentData): ArenaUser {
  const rating = clean({ rating: d.plo, rd: d.rd, vol: d.vol });
  const last = d.lastMatchAt instanceof Timestamp ? d.lastMatchAt.toMillis() : null;
  return {
    uid,
    name: typeof d.name === "string" && d.name ? d.name : guestName(uid),
    guest: d.guest !== false,
    rating,
    plo: toPlo(rating.rating),
    provisional: isProvisional(rating.rd),
    lastMatchAt: last,
  };
}

/**
 * Reads users/{uid}, creating it with the defaults if missing. When a guest has linked a real
 * account, flips `guest` to false and swaps the Guest name for the account name.
 */
export async function loadUser(info: TokenInfo): Promise<ArenaUser> {
  if (!init()) throw new Error("offline");
  const ref = db!.collection("users").doc(info.uid);
  try {
    return await db!.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) {
        const doc = defaultUserDoc(info.guest ? guestName(info.uid) : (nameFromToken(info) ?? guestName(info.uid).replace("Guest", "Player")), info.guest);
        tx.set(ref, doc);
        return toArenaUser(info.uid, doc);
      }
      const d = snap.data()!;
      if (d.guest === true && !info.guest) {
        const patch: DocumentData = { guest: false, updatedAt: FieldValue.serverTimestamp() };
        const better = nameFromToken(info);
        if (better && (typeof d.name !== "string" || GUEST_RE.test(d.name))) patch.name = better;
        tx.update(ref, patch);
        return toArenaUser(info.uid, { ...d, ...patch });
      }
      return toArenaUser(info.uid, d);
    });
  } catch (err) {
    markDown(err);
    throw err;
  }
}

/** Fresh copy of a user (null if the doc is gone or Firestore is down). */
export async function getUser(uid: string): Promise<ArenaUser | null> {
  if (!init()) return null;
  try {
    const snap = await withTimeout(db!.collection("users").doc(uid).get(), 5000);
    return snap.exists ? toArenaUser(uid, snap.data()!) : null;
  } catch (err) {
    markDown(err);
    return null;
  }
}

export interface MatchSide {
  uid: string;
  name: string;
  bot: boolean;
  /** Used for bots (no user doc) and as a fallback if the write fails. */
  rating: Rating;
  lastMatchAt: number | null;
  /** A bot's hidden traits, kept in matchMeta only. */
  botTraits?: { strength: number; pace: number };
}

/** How fast one player answered, for cheat review (matchMeta only). */
export interface AnswerTiming {
  answers: number;
  medianMs: number | null;
  fastestMs: number | null;
}

export interface MatchRecord {
  matchId: string;
  mode: ArenaMode;
  sides: [MatchSide, MatchSide];
  score: [number, number];
  mistakes: [number, number];
  winner: 0 | 1 | null;
  /** End time (ms). */
  at: number;
  reason?: string;
  timing?: [AnswerTiming, AnswerTiming];
  /** false for a friendly match: saved for history, but no rating or win/loss change. */
  rated?: boolean;
}

export interface MatchSettlement {
  ploBefore: [number, number];
  ploAfter: [number, number];
  provisional: [boolean, boolean];
  saved: boolean;
  /** Share of the normal rating change that was applied (anti-farming, ARENA.md section 10). */
  ratingFactor?: number;
}

/** Window for the repeat-opponent rule. */
export const REPEAT_WINDOW_MS = 24 * 60 * 60 * 1000;

/**
 * Anti-farming: how much of the normal rating change counts, given how many rated matches the
 * same two people already played against each other in the last 24 hours. The 1st and 2nd
 * count in full, the 3rd and 4th half, from the 5th on nothing (still saved as games).
 */
export function repeatFactor(previous: number): number {
  if (previous >= 4) return 0;
  if (previous >= 2) return 0.5;
  return 1;
}

function settle(
  rec: MatchRecord,
  pre: [Rating & { lastMatchAt: number | null }, Rating & { lastMatchAt: number | null }],
  factor = 1,
) {
  const scoreA = rec.winner === 0 ? 1 : rec.winner === 1 ? 0 : 0.5;
  const full = rateMatch(pre[0], pre[1], scoreA, rec.at);
  if (factor >= 1) return { scoreA, after: full };
  const mix = (a: Rating, b: Rating): Rating => ({
    rating: a.rating + factor * (b.rating - a.rating),
    rd: a.rd + factor * (b.rd - a.rd),
    vol: a.vol + factor * (b.vol - a.vol),
  });
  const after: [Rating, Rating] = [mix(clean(pre[0]), full[0]), mix(clean(pre[1]), full[1])];
  return { scoreA, after };
}

/** Rated matches between these two humans in the window before `at` (0 if the lookup fails). */
async function previousMeetings(a: string, b: string, at: number): Promise<number> {
  try {
    const snap = await withTimeout(
      db!
        .collection("matches")
        .where("uids", "array-contains", a)
        .where("createdAt", ">=", Timestamp.fromMillis(at - REPEAT_WINDOW_MS))
        .orderBy("createdAt", "desc")
        .limit(50)
        .get(),
      5000,
    );
    return snap.docs.filter((d) => {
      const u = d.data().uids;
      return Array.isArray(u) && u.includes(b) && !d.data().friendly && d.data().createdAt?.toMillis?.() < at;
    }).length;
  } catch (err) {
    console.warn("[arena] repeat-opponent lookup failed:", (err as Error).message);
    return 0;
  }
}

/**
 * Rates the match (Glicko-2, one period each) and writes matches/{id} plus both human user
 * docs in one transaction. Bot ratings are updated in memory only (for the result screen).
 * If Firestore fails, the ratings are still computed from the in-memory values so the players
 * get a result; `saved` is false then.
 */
export async function recordMatch(rec: MatchRecord): Promise<MatchSettlement> {
  const fallbackPre = rec.sides.map((s) => ({ ...s.rating, lastMatchAt: s.lastMatchAt })) as [
    Rating & { lastMatchAt: number | null },
    Rating & { lastMatchAt: number | null },
  ];
  const fallback = (): MatchSettlement => {
    const { after } = settle(rec, fallbackPre);
    return {
      ploBefore: [toPlo(fallbackPre[0].rating), toPlo(fallbackPre[1].rating)],
      ploAfter: [toPlo(after[0].rating), toPlo(after[1].rating)],
      provisional: [isProvisional(after[0].rd), isProvisional(after[1].rd)],
      saved: false,
    };
  };
  if (!init()) return fallback();

  const friendly = rec.rated === false;
  const humans = rec.sides.every((s) => !s.bot);
  const previous = humans && !friendly ? await previousMeetings(rec.sides[0].uid, rec.sides[1].uid, rec.at) : 0;
  const factor = friendly ? 0 : repeatFactor(previous);

  try {
    return await db!.runTransaction(async (tx) => {
      const refs = rec.sides.map((s) => (s.bot ? null : db!.collection("users").doc(s.uid)));
      const snaps = await Promise.all(refs.map((r) => (r ? tx.get(r) : Promise.resolve(null))));
      const docs = rec.sides.map((s, i): DocumentData => {
        const snap = snaps[i];
        if (snap?.exists) return snap.data()!;
        return { ...defaultUserDoc(s.bot ? s.name : guestName(s.uid), true), plo: s.rating.rating, rd: s.rating.rd, vol: s.rating.vol };
      });
      const pre = rec.sides.map((s, i) => {
        if (s.bot) return { ...s.rating, lastMatchAt: s.lastMatchAt };
        const u = toArenaUser(s.uid, docs[i]);
        return { ...u.rating, lastMatchAt: u.lastMatchAt };
      }) as [Rating & { lastMatchAt: number | null }, Rating & { lastMatchAt: number | null }];
      const { after } = settle(rec, pre, factor);
      const ploBefore: [number, number] = [toPlo(pre[0].rating), toPlo(pre[1].rating)];
      const ploAfter: [number, number] = [toPlo(after[0].rating), toPlo(after[1].rating)];
      const at = Timestamp.fromMillis(rec.at);

      rec.sides.forEach((_s, i) => {
        const ref = refs[i];
        if (!ref || friendly) return; // friendly: the profile's rating and record stay as they are
        const won = rec.winner === i;
        const lost = rec.winner !== null && rec.winner !== i;
        const patch: DocumentData = {
          plo: ploAfter[i],
          rd: Math.round(after[i].rd * 100) / 100,
          vol: Math.round(after[i].vol * 1e6) / 1e6,
          provisional: isProvisional(after[i].rd),
          games: (Number(docs[i].games) || 0) + 1,
          wins: (Number(docs[i].wins) || 0) + (won ? 1 : 0),
          losses: (Number(docs[i].losses) || 0) + (lost ? 1 : 0),
          draws: (Number(docs[i].draws) || 0) + (rec.winner === null ? 1 : 0),
          lastMatchAt: at,
          updatedAt: FieldValue.serverTimestamp(),
        };
        if (snaps[i]?.exists) tx.update(ref, patch);
        else tx.set(ref, { ...docs[i], ...patch });
      });

      // The public doc never says whether a side was a bot (ARENA.md section 10).
      const matchRef = db!.collection("matches").doc(rec.matchId);
      tx.set(matchRef, {
        mode: rec.mode,
        uids: [rec.sides[0].uid, rec.sides[1].uid],
        names: [rec.sides[0].name, rec.sides[1].name],
        score: rec.score,
        mistakes: rec.mistakes,
        winner: rec.winner,
        ploBefore,
        ploAfter,
        createdAt: at,
        ...(friendly ? { friendly: true } : {}),
      });
      // Server-only notes: the bot flag, the repeat-opponent rule and answer times.
      const botSide = rec.sides.findIndex((s) => s.bot);
      tx.set(db!.collection("matchMeta").doc(rec.matchId), {
        mode: rec.mode,
        uids: [rec.sides[0].uid, rec.sides[1].uid],
        bot: botSide >= 0,
        botSide: botSide >= 0 ? botSide : null,
        botRating: botSide >= 0 ? Math.round(rec.sides[botSide].rating.rating) : null,
        botTraits: botSide >= 0 ? (rec.sides[botSide].botTraits ?? null) : null,
        previousMeetings: previous,
        ratingFactor: factor,
        reason: rec.reason ?? null,
        timing: rec.timing ?? null,
        createdAt: at,
      });
      return {
        ploBefore,
        ploAfter,
        provisional: [isProvisional(after[0].rd), isProvisional(after[1].rd)] as [boolean, boolean],
        saved: true,
        ratingFactor: factor,
      };
    });
  } catch (err) {
    markDown(err);
    console.error(`[arena] could not save match ${rec.matchId}; ratings not stored`);
    return fallback();
  }
}

/** Admin handle for tests and tools. */
export function adminDb(): Firestore | null {
  return init() ? db : null;
}
