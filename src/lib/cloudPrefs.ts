// Linked accounts and /settings follow a signed-in player to every device.
//
// One private Firestore doc per player, users/{uid}/private/prefs (firestore.rules: only the owner
// reads it; only a real, non-guest account writes it):
//   { linked: { chesscom?, lichess? }, settings: {...}, updatedAt }
//
// Signing in (any device):
//   - the account has prefs     -> they replace this browser's (the account is the source of truth,
//                                  so unlinking on one device stays unlinked on the others)
//   - the account has none yet  -> this browser's links and settings are saved to it (a guest who
//                                  signs up keeps what they set up)
// While signed in, every change is saved to the account a moment later.
// Guests keep everything in this browser only (lib/gameImport.ts, lib/settings.ts).
import { onIdTokenChanged } from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";
import { getLinked, replaceLinked, subscribeLinked, type Linked } from "./gameImport";
import { getSettings, replaceSettings, subscribeSettings, type Settings } from "./settings";

let uid: string | null = null;
/** true while the account's prefs are being applied here, so applying them doesn't save them back */
let applying = false;
/** false until this account's prefs have been read, so nothing is saved over them before that */
let loaded = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let started = false;

const prefsRef = (id: string) => doc(db, "users", id, "private", "prefs");

/** Firestore rejects undefined fields: keep only the sites that are linked. */
function linkedForSave(l: Linked) {
  const out: { chesscom?: string; lichess?: string } = {};
  if (l.chesscom) out.chesscom = l.chesscom;
  if (l.lichess) out.lichess = l.lichess;
  return out;
}

async function save(id: string) {
  try {
    await setDoc(prefsRef(id), { linked: linkedForSave(getLinked()), settings: getSettings(), updatedAt: serverTimestamp() });
  } catch (e) {
    console.warn("[prefs] could not save to the account", e);
  }
}

function saveSoon() {
  if (!uid || !loaded || applying) return;
  const id = uid;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (uid === id) void save(id);
  }, 700);
}

async function load(id: string) {
  try {
    const snap = await getDoc(prefsRef(id));
    if (uid !== id) return; // signed out or switched while this was loading
    if (snap.exists()) {
      const d = snap.data() as { linked?: Linked; settings?: Partial<Settings> };
      applying = true;
      try {
        replaceLinked(d.linked ?? {});
        if (d.settings) replaceSettings(d.settings);
      } finally {
        applying = false;
      }
      loaded = true;
    } else {
      loaded = true;
      await save(id);
    }
  } catch (e) {
    // offline or blocked: keep using this browser's copy; changes are saved once a read works
    console.warn("[prefs] could not load from the account", e);
  }
}

/** Call once at startup (main.tsx). */
export function startCloudPrefs() {
  if (started) return;
  started = true;
  subscribeLinked(saveSoon);
  subscribeSettings(saveSoon);
  // the token changes on sign-in, sign-out, and when a guest becomes a real account (same uid)
  onIdTokenChanged(auth, (u) => {
    const next = u && !u.isAnonymous ? u.uid : null;
    if (next === uid) return;
    uid = next;
    loaded = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (next) void load(next);
  });
}
