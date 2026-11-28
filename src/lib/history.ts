// Your recent puzzles and positions (runs and ranked matches), so you can look at them again on the
// profile. Stored per user in Firestore at users/{uid}/history (owner-only, see firestore.rules), with a
// localStorage copy as a fallback when accounts are offline.
import { addDoc, collection, doc, getDoc, getDocs, limit as qlimit, orderBy, query } from "firebase/firestore";
import { auth, db, firebaseOnline } from "./firebase";

export interface HistoryEntry {
  id?: string;
  kind: "puzzle" | "position";
  source: "run" | "match";
  /** ms since epoch */
  at: number;
  correct: boolean;
  rating: number;
  matchId?: string;
  // puzzle
  puzzleId?: string;
  /** position before the opponent's setup move */
  fen?: string;
  setup?: string;
  /** the right moves after the setup move (solver, reply, ...) */
  line?: string[];
  /** the solver's own moves, in order (the last one is the mistake when correct is false) */
  played?: string[];
  // position ("which is better")
  left?: string;
  right?: string;
  forSide?: "white" | "black";
  picked?: "left" | "right";
  answer?: "left" | "right";
  explanation?: string;
}

const LOCAL_KEY = "chessmove.history";
const LOCAL_MAX = 60;

function readLocal(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}
function writeLocal(list: HistoryEntry[]) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, LOCAL_MAX)));
  } catch {
    /* storage full or blocked: the history is a nice-to-have */
  }
}

/** Drop empty fields (Firestore rejects undefined) and keep sizes sane. */
function clean(e: HistoryEntry): HistoryEntry {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(e)) {
    if (v === undefined || k === "id") continue;
    out[k] = Array.isArray(v) ? v.slice(0, 16) : typeof v === "string" ? v.slice(0, 400) : v;
  }
  return out as unknown as HistoryEntry;
}

/** Saves one attempt. Fire and forget: it never throws. */
export function recordHistory(entry: Omit<HistoryEntry, "at"> & { at?: number }): void {
  const e = clean({ ...entry, at: entry.at ?? Date.now() });
  const uid = auth.currentUser?.uid;
  const localId = `local-${e.at}-${Math.random().toString(36).slice(2, 7)}`;
  writeLocal([{ ...e, id: localId }, ...readLocal()]);
  if (!uid || !firebaseOnline()) return;
  addDoc(collection(db, "users", uid, "history"), e).catch(() => {
    /* offline or rejected: the local copy is still there */
  });
}

/** Most recent first. Falls back to this device's copy when Firestore can't be read. */
export async function getHistory(uid: string, max = 30): Promise<HistoryEntry[]> {
  if (firebaseOnline()) {
    try {
      const snap = await getDocs(query(collection(db, "users", uid, "history"), orderBy("at", "desc"), qlimit(max)));
      if (!snap.empty) return snap.docs.map((d) => ({ ...(d.data() as HistoryEntry), id: d.id }));
    } catch {
      /* fall through to the local copy */
    }
  }
  return uid === auth.currentUser?.uid || !firebaseOnline() ? readLocal().slice(0, max) : [];
}

export async function getHistoryEntry(id: string): Promise<HistoryEntry | null> {
  if (id.startsWith("local-")) return readLocal().find((e) => e.id === id) ?? null;
  const uid = auth.currentUser?.uid;
  if (!uid) return null;
  try {
    const d = await getDoc(doc(db, "users", uid, "history", id));
    return d.exists() ? { ...(d.data() as HistoryEntry), id: d.id } : null;
  } catch {
    return null;
  }
}
