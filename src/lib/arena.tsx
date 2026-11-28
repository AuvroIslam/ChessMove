// Arena client (docs/ARENA.md section 6): one WebSocket to /ws, hello with a fresh Firebase ID token,
// auto-reconnect with backoff (re-sending hello rejoins a running match; the server keeps it 15 s),
// and the queue / match state machine from arenaState.ts.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useAuth } from "./auth";
import { arenaWsUrl } from "./api";
import {
  arenaReducer,
  backoffMs,
  clockMs as clockOf,
  countdownMs as countdownOf,
  inMatch,
  initialArenaState,
  parseServerMsg,
  type ArenaAction,
  type ArenaEnd,
  type ArenaItem,
  type ArenaMode,
  type ArenaScore,
  type ArenaState,
  type ArenaStatus,
  type ClientMsg,
  type ConnState,
  type Invite,
  type MatchInfo,
  type Me,
  type Side,
  type Verdict,
} from "./arenaState";

export type {
  ArenaEnd,
  ArenaItem,
  ArenaMode,
  ArenaScore,
  ArenaStatus,
  Invite,
  MatchInfo,
  Me as ArenaMe,
  PositionMatchItem,
  PuzzleItem,
  Side,
  Verdict,
} from "./arenaState";

/** What a move or pick resolves to (the shape PuzzleBoard's onMove expects). */
export interface VerdictResult {
  correct: boolean;
  reply?: string;
  done: boolean;
  solution?: string[];
}

export interface ArenaApi {
  status: ArenaStatus;
  mode: ArenaMode | null;
  /** current search range (PLO +/-) while queued */
  range: number;
  waitedMs: number;
  match: MatchInfo | null;
  item: ArenaItem | null;
  /** last verdict of this match (check `verdict.idx === item.idx` for the current item) */
  verdict: Verdict | null;
  score: ArenaScore | null;
  end: ArenaEnd | null;
  /** match time left in ms (full time during the countdown) */
  clockMs: number;
  /** countdown before the start, ms (0 when playing) */
  countdownMs: number;
  /** our player as the server knows them (after the socket said welcome) */
  me: Me | null;
  conn: ConnState;
  /** socket is up and the server said welcome */
  connected: boolean;
  /** lost the socket mid-match and trying to get back in */
  rejoining: boolean;
  /** last error worth showing (server error, offline accounts) */
  error: string | null;
  queue(mode: ArenaMode): void;
  cancel(): void;
  /** Sends a puzzle move. Resolves with the server's verdict; rejects if it can't be sent or no answer comes. */
  sendMove(uci: string): Promise<VerdictResult>;
  /** Sends a position pick. Resolves with the server's verdict. */
  sendPick(side: Side): Promise<VerdictResult>;
  resign(): void;
  /** Back to idle after a match ended (does nothing mid-match). */
  reset(): void;
  /** Your open friend invite (code to share), or null. */
  invite: Invite | null;
  /** Creating an invite or joining one is on its way to the server. */
  inviting: "create" | "join" | null;
  /** Why the last invite or join failed (bad code, friend not there, ...). */
  inviteError: string | null;
  /** Make an invite code for a friendly (unrated) match. */
  createInvite(mode: ArenaMode): void;
  /** Join a friend's invite by its code. */
  joinInvite(code: string): void;
  cancelInvite(): void;
}

const VERDICT_TIMEOUT_MS = 10000;
/** After welcome, how long a rejoining client waits for its match to come back. */
const REJOIN_WAIT_MS = 4000;

interface Pending {
  matchId: string;
  idx: number;
  resolve: (v: VerdictResult) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function wsUrl(): string {
  return arenaWsUrl();
}

const ArenaCtx = createContext<ArenaApi | null>(null);

export function ArenaProvider({ children }: { children: ReactNode }) {
  const { user, getIdToken, available, loading } = useAuth();
  const uid = user?.uid ?? null;

  const stateRef = useRef<ArenaState>(initialArenaState);
  const [state, setState] = useState<ArenaState>(initialArenaState);
  const [now, setNow] = useState(() => Date.now());

  const wsRef = useRef<WebSocket | null>(null);
  const genRef = useRef(0); // bumps on every new socket; stale sockets' events are ignored
  const attemptsRef = useRef(0);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingRef = useRef<Pending[]>([]);
  const uidRef = useRef<string | null>(uid);
  const tokenFnRef = useRef(getIdToken);
  tokenFnRef.current = getIdToken;

  const apply = useCallback((a: ArenaAction) => {
    const next = arenaReducer(stateRef.current, a);
    if (next !== stateRef.current) {
      stateRef.current = next;
      setState(next);
    }
  }, []);

  const send = useCallback((msg: ClientMsg): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }, []);

  const settlePending = useCallback((pred: (p: Pending) => boolean, v: VerdictResult | Error) => {
    const keep: Pending[] = [];
    for (const p of pendingRef.current) {
      if (!pred(p)) {
        keep.push(p);
        continue;
      }
      clearTimeout(p.timer);
      if (v instanceof Error) p.reject(v);
      else p.resolve(v);
    }
    pendingRef.current = keep;
  }, []);

  /** Does the socket need to stay up (queued, waiting to queue, or in a match)? */
  const needed = () => {
    const s = stateRef.current;
    return !!s.wantQueue || !!s.wantInvite || !!s.invite || inMatch(s);
  };

  const connectRef = useRef<() => void>(() => {});

  const scheduleReconnect = useCallback(() => {
    if (retryRef.current) return;
    const delay = backoffMs(attemptsRef.current++);
    retryRef.current = setTimeout(() => {
      retryRef.current = null;
      connectRef.current();
    }, delay);
  }, []);

  const connect = useCallback(async () => {
    const cur = wsRef.current;
    if (cur && (cur.readyState === WebSocket.CONNECTING || cur.readyState === WebSocket.OPEN)) return;
    if (!uidRef.current) return;
    const gen = ++genRef.current;
    apply({ type: "conn", conn: "connecting" });
    const token = await tokenFnRef.current();
    if (gen !== genRef.current) return;
    if (!token) {
      apply({ type: "conn", conn: "closed" });
      apply({ type: "error", message: "Can't reach your account right now, so ranked games are paused." });
      if (needed()) scheduleReconnect();
      return;
    }
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl());
    } catch (e) {
      console.warn("[arena] socket", e);
      apply({ type: "conn", conn: "closed" });
      if (needed()) scheduleReconnect();
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      if (gen !== genRef.current) return;
      apply({ type: "conn", conn: "open" });
      ws.send(JSON.stringify({ t: "hello", token } satisfies ClientMsg));
    };

    ws.onmessage = (ev) => {
      if (gen !== genRef.current) return;
      const msg = parseServerMsg(ev.data);
      if (!msg) return;
      const before = stateRef.current;
      apply({ type: "server", msg, now: Date.now() });
      const s = stateRef.current;
      switch (msg.t) {
        case "matched":
          setNow(Date.now());
          break;
        case "welcome":
          attemptsRef.current = 0;
          // Rejoining: a live match comes back right after welcome ("matched"), or its result
          // ("end"). If neither does, the server no longer has it (it restarted), so let it go
          // instead of waiting for the clock to run out.
          if (s.rejoining && s.match) {
            const matchId = s.match.matchId;
            setTimeout(() => {
              if (gen === genRef.current) apply({ type: "gone", matchId });
            }, REJOIN_WAIT_MS);
          }
          // (Re)join the queue the player asked for. A running match comes back on its own.
          if (s.wantQueue && !inMatch(s)) send({ t: "queue", mode: s.wantQueue });
          if (s.wantInvite && !inMatch(s)) {
            if ("create" in s.wantInvite) send({ t: "friend-create", mode: s.wantInvite.create });
            else send({ t: "friend-join", code: s.wantInvite.join });
          }
          break;
        case "queued":
          // The server still has us queued but the player cancelled meanwhile.
          if (!before.wantQueue && !inMatch(before)) send({ t: "cancel" });
          break;
        case "verdict":
          settlePending((p) => p.matchId === msg.matchId && p.idx === msg.idx, {
            correct: msg.correct,
            reply: msg.reply,
            done: msg.done,
            solution: msg.solution,
          });
          break;
        case "item":
          // A new item means anything still waiting on an older one is over.
          settlePending((p) => p.matchId === msg.matchId && p.idx < msg.idx, { correct: false, done: true });
          break;
        case "end":
          settlePending(() => true, { correct: false, done: true });
          break;
      }
    };

    ws.onclose = () => {
      if (gen !== genRef.current) return;
      wsRef.current = null;
      apply({ type: "conn", conn: "closed" });
      if (needed()) scheduleReconnect();
    };

    ws.onerror = () => {
      /* onclose follows */
    };
  }, [apply, scheduleReconnect, send, settlePending]);
  connectRef.current = connect;

  const closeSocket = useCallback(() => {
    genRef.current++;
    if (retryRef.current) {
      clearTimeout(retryRef.current);
      retryRef.current = null;
    }
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
  }, []);

  // Connect once we know the user (so a reload mid-match rejoins it). A new uid means a new socket.
  const prevUidRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = prevUidRef.current;
    prevUidRef.current = uid;
    uidRef.current = uid;
    if (prev && prev !== uid) {
      // Signed out or into another account: the old socket and its match belong to someone else.
      closeSocket();
      settlePending(() => true, new Error("Signed in as someone else"));
      stateRef.current = { ...initialArenaState, wantQueue: stateRef.current.wantQueue, status: stateRef.current.wantQueue ? "connecting" : "idle", mode: stateRef.current.mode };
      setState(stateRef.current);
    }
    if (!uid) {
      closeSocket();
      apply({ type: "conn", conn: "closed" });
      return;
    }
    attemptsRef.current = 0;
    connect();
  }, [uid, apply, closeSocket, connect, settlePending]);

  // Unmount: close everything.
  useEffect(
    () => () => {
      closeSocket();
      settlePending(() => true, new Error("Arena closed"));
    },
    [closeSocket, settlePending],
  );

  // Back online: retry right away instead of waiting for the backoff.
  useEffect(() => {
    const onOnline = () => {
      if (!needed()) return;
      if (retryRef.current) {
        clearTimeout(retryRef.current);
        retryRef.current = null;
      }
      attemptsRef.current = 0;
      connectRef.current();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Clock: tick while a match runs.
  const ticking = state.status === "countdown" || state.status === "playing";
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      apply({ type: "tick", now: t });
    }, 200);
    return () => clearInterval(id);
  }, [ticking, apply]);

  const queue = useCallback(
    (mode: ArenaMode) => {
      if (inMatch(stateRef.current)) return;
      if (!available && !loading) {
        apply({ type: "error", message: "Accounts are offline right now, so ranked games can't start." });
        return;
      }
      apply({ type: "queue", mode });
      const s = stateRef.current;
      if (s.conn === "ready") send({ t: "queue", mode });
      else {
        attemptsRef.current = 0;
        if (retryRef.current) {
          clearTimeout(retryRef.current);
          retryRef.current = null;
        }
        connectRef.current();
      }
    },
    [apply, send, available, loading],
  );

  const cancel = useCallback(() => {
    const s = stateRef.current;
    if (s.status !== "queued" && s.status !== "connecting") return;
    apply({ type: "cancel" });
    send({ t: "cancel" });
  }, [apply, send]);

  const submit = useCallback(
    (kind: ArenaItem["kind"], build: (matchId: string, idx: number) => ClientMsg): Promise<VerdictResult> => {
      const s = stateRef.current;
      if (s.status !== "playing" || !s.match || !s.item || s.item.kind !== kind) {
        return Promise.reject(new Error("Nothing to answer right now"));
      }
      const { matchId, idx } = s.item;
      if (!send(build(matchId, idx))) return Promise.reject(new Error("Not connected"));
      return new Promise<VerdictResult>((resolve, reject) => {
        const p: Pending = {
          matchId,
          idx,
          resolve,
          reject,
          timer: setTimeout(() => {
            pendingRef.current = pendingRef.current.filter((x) => x !== p);
            reject(new Error("No answer from the server"));
          }, VERDICT_TIMEOUT_MS),
        };
        pendingRef.current.push(p);
      });
    },
    [send],
  );

  const sendMove = useCallback(
    (uci: string) => submit("puzzle", (matchId, idx) => ({ t: "move", matchId, idx, uci })),
    [submit],
  );
  const sendPick = useCallback(
    (side: Side) => submit("position", (matchId, idx) => ({ t: "pick", matchId, idx, side })),
    [submit],
  );

  const resign = useCallback(() => {
    const s = stateRef.current;
    if (!s.match || !inMatch(s)) return;
    send({ t: "resign", matchId: s.match.matchId });
  }, [send]);

  const reset = useCallback(() => apply({ type: "reset" }), [apply]);

  /** Shared by createInvite and joinInvite: record the wish, then send it now or after connecting. */
  const invite = useCallback(
    (want: { create: ArenaMode } | { join: string }) => {
      if (inMatch(stateRef.current)) return;
      if (!available && !loading) {
        apply({ type: "error", message: "Accounts are offline right now, so matches can't start." });
        return;
      }
      if (stateRef.current.status === "queued") send({ t: "cancel" });
      apply({ type: "invite", want });
      if (stateRef.current.conn === "ready") {
        if ("create" in want) send({ t: "friend-create", mode: want.create });
        else send({ t: "friend-join", code: want.join });
      } else {
        attemptsRef.current = 0;
        if (retryRef.current) {
          clearTimeout(retryRef.current);
          retryRef.current = null;
        }
        connectRef.current();
      }
    },
    [apply, send, available, loading],
  );
  const createInvite = useCallback((mode: ArenaMode) => invite({ create: mode }), [invite]);
  const joinInvite = useCallback((code: string) => invite({ join: code.trim().toUpperCase() }), [invite]);
  const cancelInvite = useCallback(() => {
    apply({ type: "invite-cancel" });
    send({ t: "friend-cancel" });
  }, [apply, send]);

  const value = useMemo<ArenaApi>(
    () => ({
      status: state.status,
      mode: state.mode,
      range: state.range,
      waitedMs: state.waitedMs,
      match: state.match,
      item: state.item,
      verdict: state.verdict,
      score: state.score,
      end: state.end,
      clockMs: clockOf(state, now),
      countdownMs: countdownOf(state, now),
      me: state.me,
      conn: state.conn,
      connected: state.conn === "ready",
      rejoining: state.rejoining,
      error: state.error,
      queue,
      cancel,
      sendMove,
      sendPick,
      resign,
      reset,
      invite: state.invite,
      inviting: state.wantInvite ? ("create" in state.wantInvite ? "create" : "join") : null,
      inviteError: state.inviteError,
      createInvite,
      joinInvite,
      cancelInvite,
    }),
    [state, now, queue, cancel, sendMove, sendPick, resign, reset, createInvite, joinInvite, cancelInvite],
  );

  return <ArenaCtx.Provider value={value}>{children}</ArenaCtx.Provider>;
}

export function useArena(): ArenaApi {
  const v = useContext(ArenaCtx);
  if (!v) throw new Error("useArena must be used inside <ArenaProvider>");
  return v;
}
