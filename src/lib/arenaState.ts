// Pure state logic for the Arena client (docs/ARENA.md section 6). No React, no Firebase, no DOM,
// so scripts/test-arena-client.ts can drive it in Node. The provider lives in arena.tsx.

export type ArenaMode = "puzzle" | "position";
export type ArenaStatus = "idle" | "connecting" | "queued" | "countdown" | "playing" | "ended";
export type ConnState = "closed" | "connecting" | "open" | "ready";
export type Side = "left" | "right";

/** Countdown before the match clock starts (the server sends `matched` this long before `startsAt`). */
export const COUNTDOWN_MS = 3000;
/** How long after the clock runs out we wait for `end` before giving up on the match. */
export const END_GRACE_MS = 20000;
export const START_RANGE = 75;

export interface Me {
  uid: string;
  name: string;
  plo: number;
  provisional: boolean;
  guest: boolean;
}

export interface PlayerTag {
  name: string;
  plo: number;
  provisional: boolean;
}

export interface MatchInfo {
  matchId: string;
  mode: ArenaMode;
  startsAt: number;
  durationMs: number;
  me: PlayerTag;
  opponent: PlayerTag & { guest: boolean };
  /** server clock minus local clock, in ms */
  offsetMs: number;
  /** false for a friendly match from an invite: no PLO change */
  rated: boolean;
}

/** An open friend invite (you are the host). */
export interface Invite {
  code: string;
  mode: ArenaMode;
  expiresAt: number;
}

export interface PuzzleItem {
  matchId: string;
  idx: number;
  kind: "puzzle";
  fen: string;
  setup: string;
  rating: number;
}

export interface PositionMatchItem {
  matchId: string;
  idx: number;
  kind: "position";
  left: string;
  right: string;
  forSide: "white" | "black";
  rating: number;
}

export type ArenaItem = PuzzleItem | PositionMatchItem;

export interface Verdict {
  matchId: string;
  idx: number;
  correct: boolean;
  reply?: string;
  done: boolean;
  solution?: string[];
}

export interface ScoreLine {
  solved: number;
  mistakes: number;
}

export interface ArenaScore {
  me: ScoreLine;
  opponent: ScoreLine;
}

export interface ArenaEnd {
  matchId: string;
  result: "win" | "loss" | "draw";
  me: ScoreLine & { plo: number; ploDelta: number };
  opponent: ScoreLine & { name: string; plo: number };
}

export type ServerMsg =
  | { t: "welcome"; me: Me }
  | { t: "queued"; mode: ArenaMode; range: number; waitedMs: number }
  | {
      t: "matched";
      matchId: string;
      mode: ArenaMode;
      startsAt: number;
      durationMs: number;
      me: PlayerTag;
      opponent: PlayerTag & { guest: boolean };
      /** optional: server clock when sent. Makes the offset exact (also on a rejoin). */
      serverNow?: number;
      /** false for a friendly match */
      rated?: boolean;
    }
  | { t: "friend-room"; code: string; mode: ArenaMode; expiresAt: number }
  | { t: "friend-expired"; code: string }
  | ({ t: "item" } & ArenaItem)
  | ({ t: "verdict" } & Verdict)
  | { t: "score"; matchId: string; me: ScoreLine; opponent: ScoreLine }
  | ({ t: "end" } & ArenaEnd)
  | { t: "error"; message: string };

export type ClientMsg =
  | { t: "hello"; token: string }
  | { t: "queue"; mode: ArenaMode }
  | { t: "cancel" }
  | { t: "move"; matchId: string; idx: number; uci: string }
  | { t: "pick"; matchId: string; idx: number; side: Side }
  | { t: "resign"; matchId: string }
  | { t: "friend-create"; mode: ArenaMode }
  | { t: "friend-join"; code: string }
  | { t: "friend-cancel" };

export interface ArenaState {
  conn: ConnState;
  me: Me | null;
  status: ArenaStatus;
  mode: ArenaMode | null;
  range: number;
  waitedMs: number;
  match: MatchInfo | null;
  item: ArenaItem | null;
  /** last verdict of this match; compare `verdict.idx` with `item.idx` */
  verdict: Verdict | null;
  score: ArenaScore | null;
  end: ArenaEnd | null;
  error: string | null;
  /** the mode the player wants to queue for; (re)sent after every welcome until matched or cancelled */
  wantQueue: ArenaMode | null;
  /** lost the socket during a match and waiting to get back in */
  rejoining: boolean;
  /** your open friend invite */
  invite: Invite | null;
  /** an invite to create, or a code to join, sent once the socket is ready */
  wantInvite: { create: ArenaMode } | { join: string } | null;
  /** why the last invite or join didn't work (shown on its own, not as "arena offline") */
  inviteError: string | null;
}

export type ArenaAction =
  | { type: "server"; msg: ServerMsg; now: number }
  | { type: "conn"; conn: ConnState }
  | { type: "queue"; mode: ArenaMode }
  | { type: "cancel" }
  | { type: "tick"; now: number }
  | { type: "error"; message: string | null }
  /** back online, but the server no longer has our match (it restarted): give it up */
  | { type: "gone"; matchId: string }
  | { type: "invite"; want: { create: ArenaMode } | { join: string } }
  | { type: "invite-cancel" }
  | { type: "reset" };

export const initialArenaState: ArenaState = {
  conn: "closed",
  me: null,
  status: "idle",
  mode: null,
  range: START_RANGE,
  waitedMs: 0,
  match: null,
  item: null,
  verdict: null,
  score: null,
  end: null,
  error: null,
  wantQueue: null,
  rejoining: false,
  invite: null,
  wantInvite: null,
  inviteError: null,
};

const ZERO_SCORE: ArenaScore = { me: { solved: 0, mistakes: 0 }, opponent: { solved: 0, mistakes: 0 } };

export function inMatch(s: ArenaState): boolean {
  return s.status === "countdown" || s.status === "playing";
}

function sameMatch(s: ArenaState, matchId: string): boolean {
  return !!s.match && s.match.matchId === matchId;
}

/** Server clock offset for a `matched` message. */
export function matchOffset(s: ArenaState, msg: Extract<ServerMsg, { t: "matched" }>, now: number): number {
  if (typeof msg.serverNow === "number") return msg.serverNow - now;
  if (sameMatch(s, msg.matchId)) return s.match!.offsetMs;
  // A fresh match from the queue is sent COUNTDOWN_MS before startsAt.
  if (s.wantQueue || s.wantInvite || s.invite || s.status === "queued" || s.status === "connecting") return msg.startsAt - COUNTDOWN_MS - now;
  // A rejoin after a reload: we can't measure, so trust the local clock.
  return 0;
}

export function serverNow(s: ArenaState, now: number): number {
  return now + (s.match?.offsetMs ?? 0);
}

/** Match clock: time left in ms (full duration during the countdown). */
export function clockMs(s: ArenaState, now: number): number {
  if (!s.match || s.status === "ended") return 0;
  const t = serverNow(s, now);
  const left = s.match.startsAt + s.match.durationMs - t;
  return Math.max(0, Math.min(s.match.durationMs, left));
}

/** Countdown before the start: ms left (0 once playing). */
export function countdownMs(s: ArenaState, now: number): number {
  if (!s.match || s.status !== "countdown") return 0;
  return Math.max(0, Math.min(COUNTDOWN_MS, s.match.startsAt - serverNow(s, now)));
}

function onServer(s: ArenaState, msg: ServerMsg, now: number): ArenaState {
  switch (msg.t) {
    case "welcome":
      return { ...s, conn: "ready", me: msg.me, error: null };

    case "queued":
      // Ignore stale queue updates once we left the queue or got a match.
      if (!s.wantQueue || inMatch(s)) return s;
      return { ...s, status: "queued", mode: msg.mode, range: msg.range, waitedMs: msg.waitedMs };

    case "matched": {
      const same = sameMatch(s, msg.matchId);
      const offsetMs = matchOffset(s, msg, now);
      const match: MatchInfo = {
        matchId: msg.matchId,
        mode: msg.mode,
        startsAt: msg.startsAt,
        durationMs: msg.durationMs,
        me: msg.me,
        opponent: msg.opponent,
        offsetMs,
        rated: msg.rated !== false,
      };
      return {
        ...s,
        status: now + offsetMs < msg.startsAt ? "countdown" : "playing",
        mode: msg.mode,
        match,
        item: same ? s.item : null,
        verdict: same ? s.verdict : null,
        score: same && s.score ? s.score : ZERO_SCORE,
        end: null,
        error: null,
        wantQueue: null,
        rejoining: false,
        invite: null,
        wantInvite: null,
        inviteError: null,
      };
    }

    case "friend-room":
      return { ...s, invite: { code: msg.code, mode: msg.mode, expiresAt: msg.expiresAt }, wantInvite: null, error: null, inviteError: null };

    case "friend-expired":
      if (s.invite?.code !== msg.code) return s;
      return { ...s, invite: null, inviteError: "Your invite expired. Make a new one when your friend is ready." };

    case "item": {
      if (!sameMatch(s, msg.matchId) || s.status === "ended") return s;
      const { t: _t, ...item } = msg;
      void _t;
      return { ...s, item: item as ArenaItem, status: "playing", rejoining: false };
    }

    case "verdict": {
      if (!sameMatch(s, msg.matchId) || s.status === "ended") return s;
      const { t: _t, ...verdict } = msg;
      void _t;
      return { ...s, verdict };
    }

    case "score":
      if (!sameMatch(s, msg.matchId)) return s;
      return { ...s, score: { me: msg.me, opponent: msg.opponent } };

    case "end": {
      if (s.match && s.match.matchId !== msg.matchId) return s;
      const { t: _t, ...end } = msg;
      void _t;
      return {
        ...s,
        status: "ended",
        end,
        score: { me: { solved: end.me.solved, mistakes: end.me.mistakes }, opponent: { solved: end.opponent.solved, mistakes: end.opponent.mistakes } },
        wantQueue: null,
        rejoining: false,
        me: s.me ? { ...s.me, plo: end.me.plo } : s.me,
      };
    }

    case "error":
      // a failed join or invite: show it as such, and stop trying to send it again
      if (s.wantInvite) return { ...s, inviteError: msg.message, wantInvite: null };
      return { ...s, error: msg.message };
  }
  return s;
}

export function arenaReducer(s: ArenaState, a: ArenaAction): ArenaState {
  switch (a.type) {
    case "server":
      return onServer(s, a.msg, a.now);

    case "conn": {
      if (a.conn === s.conn) return s;
      if (a.conn !== "closed") return { ...s, conn: a.conn };
      // Socket lost: a queued player goes back to "connecting" and re-queues after the next welcome;
      // a player in a match keeps the match and waits to rejoin (the server holds it for 15 s).
      if (s.status === "queued") return { ...s, conn: "closed", status: "connecting" };
      if (inMatch(s)) return { ...s, conn: "closed", rejoining: true };
      return { ...s, conn: "closed" };
    }

    case "queue":
      if (inMatch(s)) return s;
      return {
        ...s,
        status: s.conn === "ready" ? "queued" : "connecting",
        mode: a.mode,
        wantQueue: a.mode,
        range: START_RANGE,
        waitedMs: 0,
        match: null,
        item: null,
        verdict: null,
        score: null,
        end: null,
        error: null,
        rejoining: false,
      };

    case "cancel":
      if (s.status !== "queued" && s.status !== "connecting") return s;
      return { ...s, status: "idle", wantQueue: null, range: START_RANGE, waitedMs: 0 };

    case "tick": {
      if (!s.match) return s;
      const t = serverNow(s, a.now);
      if (s.status === "countdown" && t >= s.match.startsAt) return { ...s, status: "playing" };
      if (s.status === "playing" && t > s.match.startsAt + s.match.durationMs + END_GRACE_MS) {
        return { ...s, status: "ended", end: null, rejoining: false, error: "We lost the connection to this match." };
      }
      return s;
    }

    case "error":
      return s.error === a.message ? s : { ...s, error: a.message };

    case "gone":
      if (!inMatch(s) || !s.rejoining || !sameMatch(s, a.matchId)) return s;
      return { ...s, status: "ended", end: null, rejoining: false, error: "The match server lost this match." };

    case "invite":
      if (inMatch(s)) return s;
      return {
        ...s,
        wantInvite: a.want,
        invite: null,
        error: null,
        inviteError: null,
        wantQueue: null,
        status: s.status === "queued" || s.status === "connecting" || s.status === "ended" ? "idle" : s.status,
        end: s.status === "ended" ? null : s.end,
      };

    case "invite-cancel":
      return { ...s, invite: null, wantInvite: null, inviteError: null };

    case "reset":
      if (inMatch(s)) return s;
      return { ...initialArenaState, conn: s.conn, me: s.me };
  }
  return s;
}

/** Parses a server frame, or null if it isn't one we know. */
export function parseServerMsg(raw: unknown): ServerMsg | null {
  if (typeof raw !== "string") return null;
  try {
    const v = JSON.parse(raw);
    if (v && typeof v === "object" && typeof v.t === "string") return v as ServerMsg;
  } catch {
    /* not JSON */
  }
  return null;
}

/** Reconnect delay for attempt n (0-based): 0.5 s, 1 s, 2 s, 4 s, ... capped at 10 s, with jitter. */
export function backoffMs(n: number, rand = Math.random()): number {
  const base = Math.min(10000, 500 * 2 ** Math.min(n, 5));
  return Math.round(base * (0.8 + 0.4 * rand));
}
