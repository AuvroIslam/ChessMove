// Accounts (docs/ARENA.md section 2). Everyone always has a uid: with no user the app signs in
// anonymously (a guest). Signing in from a guest links the anonymous account so PLO and history
// carry over. If the account already exists, we sign into it instead and report `switched: true`.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  linkWithCredential,
  linkWithPopup,
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as fbSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { auth, firebaseReachable, setFirebaseOnline } from "./firebase";
import {
  NAME_RULE,
  cleanName,
  ensureUserDoc,
  markRegistered,
  nameFromDisplayName,
  watchProfile,
  writeName,
  type Profile,
} from "./profiles";

export type { Profile } from "./profiles";

/** Result of a sign-in. `switched` = signed into an existing account, so the guest's progress stays behind. */
export interface AuthOutcome {
  switched: boolean;
}

export interface AuthApi {
  user: User | null;
  profile: Profile | null;
  /** true until we know who the user is (and their profile, or that it can't load) */
  loading: boolean;
  /** false when Firebase can't be reached: show "Accounts are offline" and keep the rest working */
  available: boolean;
  isGuest: boolean;
  signInGoogle(): Promise<AuthOutcome>;
  signInEmail(email: string, password: string): Promise<AuthOutcome>;
  signUpEmail(name: string, email: string, password: string): Promise<AuthOutcome>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
  setName(name: string): Promise<void>;
  getIdToken(): Promise<string | null>;
}

/** Error with a friendly message and the Firebase error code (if any). */
export class AuthFailure extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "AuthFailure";
  }
}

const MESSAGES: Record<string, string> = {
  "auth/popup-closed-by-user": "The Google window was closed before you picked an account.",
  "auth/cancelled-popup-request": "The Google window was closed before you picked an account.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site and try again.",
  "auth/invalid-email": "That email doesn't look right.",
  "auth/missing-email": "Enter your email.",
  "auth/missing-password": "Enter your password.",
  "auth/weak-password": "Use a password with at least 6 characters.",
  "auth/invalid-credential": "That email and password don't match.",
  "auth/invalid-login-credentials": "That email and password don't match.",
  "auth/wrong-password": "That email and password don't match.",
  "auth/user-not-found": "No account uses that email. Create one instead.",
  "auth/email-already-in-use": "That email already has an account. Sign in instead.",
  "auth/account-exists-with-different-credential": "That email already has an account with a password. Sign in with email instead.",
  "auth/credential-already-in-use": "That account is already in use. Sign in to it instead.",
  "auth/too-many-requests": "Too many tries. Wait a minute and try again.",
  "auth/network-request-failed": "Can't reach the sign-in service. Check your connection and try again.",
  "auth/operation-not-allowed": "This way of signing in is turned off right now.",
  "auth/user-disabled": "This account has been turned off.",
  offline: "Accounts are offline right now. You can still play as a guest.",
  name: NAME_RULE,
};

function codeOf(e: unknown): string {
  return e && typeof e === "object" && "code" in e && typeof (e as { code: unknown }).code === "string"
    ? (e as { code: string }).code
    : "";
}

/** A friendly message for any sign-in error. */
export function authErrorMessage(e: unknown): string {
  if (e instanceof AuthFailure) return e.message;
  return MESSAGES[codeOf(e)] ?? "Something went wrong. Try again.";
}

function fail(e: unknown): AuthFailure {
  if (e instanceof AuthFailure) return e;
  const code = codeOf(e) || "unknown";
  if (!MESSAGES[code]) console.warn("[auth]", e);
  return new AuthFailure(code, authErrorMessage(e));
}

// One anonymous sign-in at a time (StrictMode and sign-out can both ask for it).
let anonPending: Promise<unknown> | null = null;
function signInGuest(): Promise<unknown> {
  if (!anonPending) {
    anonPending = signInAnonymously(auth).finally(() => {
      anonPending = null;
    });
  }
  return anonPending;
}

const AuthCtx = createContext<AuthApi | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [available, setAvailable] = useState(true);
  // The User object is mutated in place on linking/token refresh; bump this to re-render.
  const [tick, setTick] = useState(0);
  const pendingName = useRef<string | null>(null);

  // Boot: check Firebase is reachable, then follow the signed-in user (signing in as guest if none).
  useEffect(() => {
    let cancelled = false;
    let unsub: (() => void) | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;

    const goOffline = () => {
      setFirebaseOnline(false);
      setAvailable(false);
      setUser(null);
      setProfile(null);
      setAuthReady(true);
    };

    const boot = async () => {
      if (!(await firebaseReachable())) {
        if (cancelled) return;
        goOffline();
        // Try again later, so starting the emulators mid-session brings accounts back.
        retry = setTimeout(boot, 15000);
        return;
      }
      if (cancelled) return;
      unsub = onIdTokenChanged(auth, (u) => {
        if (u) {
          setFirebaseOnline(true);
          setAvailable(true);
          setUser(u);
          setTick((t) => t + 1);
          setAuthReady(true);
          return;
        }
        setUser(null);
        signInGuest().catch((e) => {
          console.warn("[auth] guest sign-in failed", e);
          if (!cancelled) goOffline();
        });
      });
    };
    boot();
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      unsub?.();
    };
  }, []);

  // Follow users/{uid}; create it with defaults the first time.
  const uid = user?.uid ?? null;
  useEffect(() => {
    setProfile(null);
    if (!uid) {
      setProfileReady(false);
      return;
    }
    setProfileReady(false);
    let creating = false;
    const giveUp = setTimeout(() => setProfileReady(true), 6000);
    const unsub = watchProfile(
      uid,
      (p, info) => {
        setProfile(p);
        if (p || !info.fromCache) setProfileReady(true);
        const u = auth.currentUser;
        if (!p && !info.fromCache && !creating && u && u.uid === uid) {
          creating = true;
          ensureUserDoc(u, pendingName.current)
            .catch((e) => console.warn("[auth] create profile", e))
            .finally(() => {
              creating = false;
            });
        }
      },
      (e) => {
        console.warn("[auth] profile", e);
        setProfileReady(true);
      },
    );
    return () => {
      clearTimeout(giveUp);
      unsub();
    };
  }, [uid]);

  const requireOnline = useCallback(() => {
    if (!available) throw new AuthFailure("offline", MESSAGES.offline);
  }, [available]);

  /** After a guest becomes a registered account (same uid). */
  const afterLink = useCallback(async (u: User, name: string | null) => {
    if (name && name !== u.displayName) {
      await updateProfile(u, { displayName: name }).catch((e) => console.warn("[auth] displayName", e));
    }
    // Fresh token so the server sees the new sign-in provider.
    await u.getIdToken(true).catch(() => undefined);
    await ensureUserDoc(u, name).catch(() => undefined);
    await markRegistered(u.uid, name).catch((e) => console.warn("[auth] mark registered", e));
    setTick((t) => t + 1);
  }, []);

  const signInGoogle = useCallback(async (): Promise<AuthOutcome> => {
    requireOnline();
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const cur = auth.currentUser;
    try {
      if (cur?.isAnonymous) {
        try {
          const r = await linkWithPopup(cur, provider);
          await afterLink(r.user, nameFromDisplayName(r.user.displayName));
          return { switched: false };
        } catch (e) {
          const code = codeOf(e);
          if (code === "auth/credential-already-in-use" || code === "auth/email-already-in-use") {
            const cred = GoogleAuthProvider.credentialFromError(e as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]);
            if (cred) {
              await signInWithCredential(auth, cred);
              return { switched: true };
            }
          }
          throw e;
        }
      }
      await signInWithPopup(auth, provider);
      return { switched: false };
    } catch (e) {
      throw fail(e);
    }
  }, [afterLink, requireOnline]);

  const signInEmail = useCallback(
    async (email: string, password: string): Promise<AuthOutcome> => {
      requireOnline();
      const wasGuest = !!auth.currentUser?.isAnonymous;
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
        return { switched: wasGuest };
      } catch (e) {
        throw fail(e);
      }
    },
    [requireOnline],
  );

  const signUpEmail = useCallback(
    async (rawName: string, email: string, password: string): Promise<AuthOutcome> => {
      requireOnline();
      const name = cleanName(rawName);
      if (!name) throw new AuthFailure("name", NAME_RULE);
      const mail = email.trim();
      const cur = auth.currentUser;
      try {
        if (cur?.isAnonymous) {
          try {
            const r = await linkWithCredential(cur, EmailAuthProvider.credential(mail, password));
            await afterLink(r.user, name);
            return { switched: false };
          } catch (e) {
            if (codeOf(e) !== "auth/email-already-in-use") throw e;
            // The account exists: if the password matches, just sign in to it.
            try {
              await signInWithEmailAndPassword(auth, mail, password);
            } catch {
              throw new AuthFailure("auth/email-already-in-use", MESSAGES["auth/email-already-in-use"]);
            }
            return { switched: true };
          }
        }
        pendingName.current = name;
        const r = await createUserWithEmailAndPassword(auth, mail, password);
        await updateProfile(r.user, { displayName: name }).catch(() => undefined);
        await ensureUserDoc(r.user, name).catch(() => undefined);
        await writeName(r.user.uid, name).catch(() => undefined);
        return { switched: false };
      } catch (e) {
        throw fail(e);
      } finally {
        pendingName.current = null;
      }
    },
    [afterLink, requireOnline],
  );

  const resetPassword = useCallback(
    async (email: string) => {
      requireOnline();
      try {
        await sendPasswordResetEmail(auth, email.trim());
      } catch (e) {
        throw fail(e);
      }
    },
    [requireOnline],
  );

  const signOut = useCallback(async () => {
    if (!available) return;
    try {
      await fbSignOut(auth);
      await signInGuest();
    } catch (e) {
      throw fail(e);
    }
  }, [available]);

  const setName = useCallback(
    async (raw: string) => {
      requireOnline();
      const u = auth.currentUser;
      if (!u) throw new AuthFailure("offline", MESSAGES.offline);
      const name = cleanName(raw);
      if (!name) throw new AuthFailure("name", NAME_RULE);
      try {
        await writeName(u.uid, name);
        if (!u.isAnonymous) await updateProfile(u, { displayName: name }).catch(() => undefined);
      } catch (e) {
        throw codeOf(e) ? fail(e) : new AuthFailure("unknown", "Couldn't save your name. Try again.");
      }
    },
    [requireOnline],
  );

  const getIdToken = useCallback(async (): Promise<string | null> => {
    const u = auth.currentUser;
    if (!u) return null;
    try {
      return await u.getIdToken();
    } catch (e) {
      console.warn("[auth] token", e);
      return null;
    }
  }, []);

  const isGuest = user ? user.isAnonymous : true;
  const loading = !authReady || (!!user && !profileReady);

  const value = useMemo<AuthApi>(
    () => ({
      user,
      profile,
      loading,
      available,
      isGuest,
      signInGoogle,
      signInEmail,
      signUpEmail,
      resetPassword,
      signOut,
      setName,
      getIdToken,
    }),
    // tick: the User object changes in place (linking), so re-publish on bumps
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, profile, loading, available, isGuest, tick, signInGoogle, signInEmail, signUpEmail, resetPassword, signOut, setName, getIdToken],
  );

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthApi {
  const v = useContext(AuthCtx);
  if (!v) throw new Error("useAuth must be used inside <AuthProvider>");
  return v;
}
