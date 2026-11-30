// Checks the firestore.rules for users/{uid}/private/prefs (lib/cloudPrefs.ts) on the emulators.
// Run: npm run test:prefs
import { initializeApp, deleteApp } from "firebase/app";
import { connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInAnonymously, signOut } from "firebase/auth";
import { connectFirestoreEmulator, doc, getDoc, getFirestore, serverTimestamp, setDoc } from "firebase/firestore";

const app = initializeApp({ projectId: "demo-chessmove", apiKey: "demo-key" });
const auth = getAuth(app);
connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
const db = getFirestore(app);
connectFirestoreEmulator(db, "127.0.0.1", 8080);

let failed = 0;
async function expect(label: string, run: () => Promise<unknown>, allowed: boolean) {
  let ok: boolean;
  try {
    await run();
    ok = true;
  } catch {
    ok = false;
  }
  const pass = ok === allowed;
  if (!pass) failed++;
  console.log(`${pass ? "ok  " : "FAIL"}  ${label} (${ok ? "allowed" : "denied"})`);
}

const good = () => ({
  linked: { chesscom: "Hikaru", lichess: "penguingim1" },
  settings: { board: "brown", coordinates: true, moveDots: false, lastMove: true, animation: "fast", volume: 0.5, motion: "full" },
  updatedAt: serverTimestamp(),
});
const prefs = (uid: string) => doc(db, "users", uid, "private", "prefs");
const stamp = Date.now();

// a guest
const guest = (await signInAnonymously(auth)).user.uid;
await expect("guest saves its prefs", () => setDoc(prefs(guest), good()), false);
await signOut(auth);

// player A
const a = (await createUserWithEmailAndPassword(auth, `a${stamp}@test.dev`, "secret123")).user.uid;
await expect("player saves valid prefs", () => setDoc(prefs(a), good()), true);
await expect("player reads own prefs", () => getDoc(prefs(a)), true);
await expect("player saves with one site only", () => setDoc(prefs(a), { ...good(), linked: { chesscom: "Hikaru" } }), true);
await expect("player saves with nothing linked", () => setDoc(prefs(a), { ...good(), linked: {} }), true);
await expect("bad username", () => setDoc(prefs(a), { ...good(), linked: { chesscom: "a b!" } }), false);
await expect("unknown site", () => setDoc(prefs(a), { ...good(), linked: { fide: "abc" } }), false);
await expect("extra field", () => setDoc(prefs(a), { ...good(), plo: 3000 }), false);
await expect("unknown board colours", () => setDoc(prefs(a), { ...good(), settings: { ...good().settings, board: "red" } }), false);
await expect("volume out of range", () => setDoc(prefs(a), { ...good(), settings: { ...good().settings, volume: 2 } }), false);
await expect("client-made timestamp", () => setDoc(prefs(a), { ...good(), updatedAt: new Date() }), false);
await expect("another doc in private/", () => setDoc(doc(db, "users", a, "private", "other"), good()), false);
await signOut(auth);

// player B, looking at A's prefs
const b = (await createUserWithEmailAndPassword(auth, `b${stamp}@test.dev`, "secret123")).user.uid;
await expect("other player reads them", () => getDoc(prefs(a)), false);
await expect("other player writes them", () => setDoc(prefs(a), good()), false);
await expect("other player saves own", () => setDoc(prefs(b), good()), true);
await signOut(auth);
await expect("signed out reads them", () => getDoc(prefs(a)), false);

await deleteApp(app);
console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
