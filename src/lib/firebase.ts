// Firebase app, Auth and Firestore. Configured only through VITE_ env vars (docs/ARENA.md section 2),
// so a real project can be plugged in later without code changes. Dev uses the Emulator Suite.
import { getApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";

const env = (import.meta.env ?? {}) as ImportMetaEnv;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || "demo-key",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "demo-chessmove.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "demo-chessmove",
  appId: env.VITE_FIREBASE_APP_ID || "demo-app",
};

/**
 * Emulators are used when VITE_USE_EMULATORS is "true". When the variable is missing entirely,
 * a "demo-" project id (which can only ever run on the emulators) turns them on too.
 */
export const usingEmulators =
  env.VITE_USE_EMULATORS != null && env.VITE_USE_EMULATORS !== ""
    ? env.VITE_USE_EMULATORS === "true"
    : firebaseConfig.projectId.startsWith("demo-");

function emulatorHost(): string {
  if (env.VITE_EMULATOR_HOST) return env.VITE_EMULATOR_HOST;
  const h = typeof location !== "undefined" ? location.hostname : "";
  // The emulators listen on 127.0.0.1; "localhost" can resolve to ::1 and miss them.
  return !h || h === "localhost" ? "127.0.0.1" : h;
}

export const EMULATOR_HOST = emulatorHost();
const AUTH_EMULATOR_PORT = Number(env.VITE_AUTH_EMULATOR_PORT) || 9099;
export const FIRESTORE_EMULATOR_PORT = Number(env.VITE_FIRESTORE_EMULATOR_PORT) || 8080;
export const AUTH_EMULATOR_URL = `http://${EMULATOR_HOST}:${AUTH_EMULATOR_PORT}`;

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Connecting twice throws, and Vite HMR re-runs this module with the same Auth/Firestore instances.
const g = globalThis as { __chessmoveEmulators?: boolean };
if (usingEmulators && !g.__chessmoveEmulators) {
  g.__chessmoveEmulators = true;
  try {
    connectAuthEmulator(auth, AUTH_EMULATOR_URL, { disableWarnings: true });
  } catch (e) {
    console.warn("[firebase] auth emulator", e);
  }
  try {
    connectFirestoreEmulator(db, EMULATOR_HOST, FIRESTORE_EMULATOR_PORT);
  } catch (e) {
    console.warn("[firebase] firestore emulator", e);
  }
}

/**
 * Quick reachability check. On the emulators it pings the Auth emulator (a refused connection fails
 * fast). For a real project it always says yes; failures then show up on the first sign-in call.
 */
export async function firebaseReachable(timeoutMs = 2500): Promise<boolean> {
  if (!usingEmulators) return true;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    await fetch(`${AUTH_EMULATOR_URL}/`, { mode: "no-cors", signal: ctl.signal, cache: "no-store" });
    setFirebaseOnline(true);
    return true;
  } catch {
    setFirebaseOnline(false);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

// null = not known yet. Set by the reachability check and by AuthProvider.
let online: boolean | null = null;
export function setFirebaseOnline(v: boolean) {
  online = v;
}
/** false only when we know Firebase can't be reached (Firestore calls then fail fast, no retry spam). */
export function firebaseOnline(): boolean {
  return online !== false;
}

export class FirebaseOffline extends Error {
  code = "offline";
  constructor() {
    super("Accounts are offline right now.");
    this.name = "FirebaseOffline";
  }
}

/** Throws FirebaseOffline when Firebase is known to be unreachable. */
export function assertOnline(): void {
  if (online === false) throw new FirebaseOffline();
}

/** Rejects after `ms` so a call against an unreachable backend never hangs a page forever. */
export function withTimeout<T>(p: Promise<T>, ms = 8000, what = "request"): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out: ${what}`)), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
