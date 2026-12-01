/**
 * Arena WebSocket endpoint `/ws` (ARENA.md section 6, "Messages").
 * attachArena(server) hooks into the HTTP server created in server/index.ts.
 */
import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { randomInt } from "node:crypto";
import { WebSocket, WebSocketServer } from "ws";
import { bankFor, buildSequence, getPositionBank, getPuzzleBank, loadBanks, POSITION_LADDER, PUZZLE_LADDER, type ArenaMode, type Bank } from "./banks";
import { createBot } from "./bot";
import { AuthUnavailable, firebaseAvailable, getUser, loadUser, verifyToken, watchFirebase, type ArenaUser } from "./firebase";
import { Match, type Item, type Participant, type Send } from "./match";
import { PLO_TO_PUZZLE } from "./glicko2";
import { Matchmaker, type QueueEntry } from "./matchmaker";

const OFFLINE = "Ranked play is offline right now.";
const OTHER_TAB_MATCH = "Your match moved to your other tab.";
const OTHER_TAB_QUEUE = "You're searching in your other tab now.";
/** Friend invites: how long a code stays valid, and its alphabet (no 0/O, 1/I/L). */
const INVITE_MS = 15 * 60_000;
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
/** How long a result waits for a player who was offline when the match ended. */
const PENDING_END_MS = 10 * 60_000;

// Abuse limits (ARENA.md section 10). A normal client sends a hello per (re)connect, a queue per
// click and one move or pick every second or two, so these never touch real play.
/** Messages per second per socket: above SOFT they are dropped, above HARD the socket is closed. */
export const FLOOD_SOFT = 40;
export const FLOOD_HARD = 120;
/** At most this many hellos per socket per minute (each one costs an Auth and a Firestore call). */
export const HELLO_PER_MIN = 6;
/** Queue requests per socket in any 10 s (each one reads the player's doc). */
export const QUEUE_PER_10S = 8;
/** A socket that hasn't signed in by then is closed. */
export const AUTH_DEADLINE_MS = 30_000;
/** Open sockets per player, and in total. */
export const SOCKETS_PER_UID = 6;
export const MAX_SOCKETS = 5000;

interface Conn {
  ws: WebSocket;
  send: Send;
  uid: string | null;
  user: ArenaUser | null;
  alive: boolean;
  /** Simple flood guard: messages in the current second. */
  burst: number;
  burstAt: number;
  /** Hello and queue throttles. */
  helloBusy: boolean;
  helloTimes: number[];
  queueBusy: boolean;
  queueTimes: number[];
  /** A queue request that came in while another was still being handled (the latest wins). */
  queueNext: ArenaMode | null;
}

export interface ArenaHandle {
  wss: WebSocketServer;
  matchmaker: Matchmaker<Conn>;
  matches: Map<string, Match>;
  close(): void;
}

const isMode = (m: unknown): m is ArenaMode => m === "puzzle" || m === "position";

function participant(u: ArenaUser): Participant {
  return {
    uid: u.uid,
    name: u.name,
    guest: u.guest,
    rating: u.rating,
    plo: u.plo,
    provisional: u.provisional,
    lastMatchAt: u.lastMatchAt,
  };
}

export function attachArena(server: Server, opts: { path?: string } = {}): ArenaHandle {
  const path = opts.path ?? "/ws";
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });
  const conns = new Map<string, Conn>(); // uid -> the connection that acts for that player
  const matches = new Map<string, Match>();
  const matchOf = new Map<string, Match>(); // uid -> live match
  const sockets = new Map<WebSocket, Conn>(); // every open socket
  const pendingEnds = new Map<string, { msg: Record<string, unknown>; at: number }>(); // uid -> missed result

  loadBanks();
  watchFirebase();

  const liveMatch = (uid: string) => {
    const m = matchOf.get(uid);
    return m && !m.isOver ? m : null;
  };

  /** Friend invites by code; one open invite per player. */
  const rooms = new Map<string, { code: string; mode: ArenaMode; hostUid: string; at: number; timer: NodeJS.Timeout }>();
  const roomOf = new Map<string, string>(); // host uid -> code
  const closeRoom = (code: string) => {
    const r = rooms.get(code);
    if (!r) return;
    clearTimeout(r.timer);
    rooms.delete(code);
    if (roomOf.get(r.hostUid) === code) roomOf.delete(r.hostUid);
  };

  /**
   * Bot matches in a row per player: each next bot is tougher (BOT_RANGES in bot.ts). A match against
   * a person, or half an hour without a bot match, starts the count again. Kept in memory only.
   */
  const botStreak = new Map<string, { n: number; at: number }>();
  const BOT_STREAK_RESET_MS = 30 * 60 * 1000;
  const nextBotStreak = (uid: string): number => {
    const now = Date.now();
    for (const [k, v] of botStreak) if (now - v.at > BOT_STREAK_RESET_MS) botStreak.delete(k);
    const n = botStreak.get(uid)?.n ?? 0;
    botStreak.set(uid, { n: n + 1, at: now });
    return n;
  };

  const startMatch = (mode: ArenaMode, players: [Participant, Participant], conns2: (Conn | null)[], rated = true) => {
    const bank = bankFor(mode) as Bank<Item & { id: string }>;
    // the weaker player's level on the item rating scale (PLO 100 plays like a 600 puzzle)
    const skill = Math.min(players[0].plo, players[1].plo) + PLO_TO_PUZZLE;
    const items = buildSequence(bank, skill, undefined, undefined, mode === "puzzle" ? PUZZLE_LADDER : POSITION_LADDER);
    const match = new Match({
      mode,
      players,
      items,
      rated,
      onEnded: (m, summary) => {
        matches.delete(m.id);
        for (const p of m.participants) if (matchOf.get(p.uid) === m) matchOf.delete(p.uid);
        const now = Date.now();
        for (const [uid, e] of pendingEnds) if (now - e.at > PENDING_END_MS) pendingEnds.delete(uid);
        for (const u of summary.unsent) pendingEnds.set(u.uid, { msg: u.msg, at: now });
        // Keep the cached rating in step with what was just saved.
        m.participants.forEach((p, i) => {
          const c = conns.get(p.uid);
          if (c?.user && !p.bot) {
            c.user.plo = summary.settlement.ploAfter[i];
            c.user.rating = { ...c.user.rating, rating: summary.settlement.ploAfter[i] };
          }
        });
        console.log(
          `[arena] match ${m.id} (${mode}) ended by ${summary.reason}: ${m.participants[0].name} ${summary.score[0]} - ${summary.score[1]} ${m.participants[1].name}` +
            `${summary.settlement.saved ? "" : " (not saved)"}`,
        );
      },
    });
    matches.set(match.id, match);
    players.forEach((p, i) => {
      if (p.bot) return;
      matchOf.set(p.uid, match);
      pendingEnds.delete(p.uid);
      const c = conns2[i];
      if (c) {
        // The tab that asked to play gets the match.
        const prev = conns.get(p.uid);
        conns.set(p.uid, c);
        if (prev && prev !== c) prev.send({ t: "error", message: OTHER_TAB_MATCH });
        match.attach(p.uid, c.send);
      }
    });
    console.log(
      `[arena] match ${match.id} (${mode}${rated ? "" : ", friendly"}): ${players[0].name} ${players[0].plo} vs ${players[1].name} ${players[1].plo}${players.some((p) => p.bot) ? " [bot]" : ""}`,
    );
  };

  const matchmaker = new Matchmaker<Conn>({
    onSearching(e: QueueEntry<Conn>, range, waitedMs) {
      e.player.send({ t: "queued", mode: e.mode, range, waitedMs });
    },
    onPair(mode, a, b) {
      if (!a.player.user || !b.player.user) return;
      botStreak.delete(a.uid);
      botStreak.delete(b.uid);
      startMatch(mode, [participant(a.player.user), participant(b.player.user)], [a.player, b.player]);
    },
    onBot(mode, e) {
      const u = e.player.user;
      if (!u) return;
      const bot = createBot(u.rating.rating, nextBotStreak(e.uid));
      const botP: Participant = {
        uid: bot.uid,
        name: bot.name,
        guest: true,
        rating: { rating: bot.rating, rd: bot.rd, vol: bot.vol },
        plo: Math.round(bot.rating),
        provisional: bot.provisional,
        lastMatchAt: null,
        bot,
      };
      startMatch(mode, [participant(u), botP], [e.player, null]);
    },
  });

  /**
   * Makes `c` the connection that acts for its player (latest tab wins). A live match moves to
   * it, and the tab that had it is told.
   */
  const claim = (c: Conn, force = false) => {
    if (!c.uid) return;
    const prev = conns.get(c.uid);
    if (prev === c && !force) return;
    conns.set(c.uid, c);
    const m = liveMatch(c.uid);
    if (m) {
      m.attach(c.uid, c.send);
      if (prev && prev !== c) prev.send({ t: "error", message: OTHER_TAB_MATCH });
    }
  };

  async function onHello(c: Conn, token: unknown) {
    if (typeof token !== "string" || token.length < 10 || token.length > 8000) {
      c.send({ t: "error", message: "Please sign in again." });
      return;
    }
    const now = Date.now();
    c.helloTimes = c.helloTimes.filter((t) => now - t < 60_000);
    if (c.helloBusy || c.helloTimes.length >= HELLO_PER_MIN) {
      if (!c.helloBusy) c.send({ t: "error", message: "Too many sign-ins. Wait a minute and reload." });
      return;
    }
    c.helloTimes.push(now);
    c.helloBusy = true;
    try {
      await hello(c, token);
    } finally {
      c.helloBusy = false;
    }
  }

  async function hello(c: Conn, token: string) {
    if (!(await firebaseAvailable())) {
      c.send({ t: "error", message: OFFLINE });
      return;
    }
    let info;
    try {
      info = await verifyToken(token);
    } catch (err) {
      const offline = err instanceof AuthUnavailable;
      c.send({ t: "error", message: offline ? OFFLINE : "Your sign-in has expired. Reload the page and try again." });
      return;
    }
    let open = 0;
    for (const o of sockets.values()) if (o !== c && o.uid === info.uid) open++;
    if (open >= SOCKETS_PER_UID) {
      c.send({ t: "error", message: "You have too many tabs open. Close some and reload." });
      return;
    }
    let user: ArenaUser;
    try {
      user = await loadUser(info);
    } catch {
      c.send({ t: "error", message: OFFLINE });
      return;
    }
    if (c.ws.readyState !== WebSocket.OPEN) return;
    if (c.uid && c.uid !== user.uid) {
      // Same socket, different account (sign out and in): drop the old player's queue spot.
      const old = matchmaker.get(c.uid);
      if (old?.player === c) matchmaker.remove(c.uid);
      if (conns.get(c.uid) === c) {
        conns.delete(c.uid);
        // The old player's live match no longer has a socket: the usual 15 s rule applies.
        liveMatch(c.uid)?.detach(c.uid, c.send);
      }
    }
    c.uid = user.uid;
    c.user = user;
    c.send({ t: "welcome", me: { uid: user.uid, name: user.name, plo: user.plo, provisional: user.provisional, guest: user.guest } });
    claim(c, true);
    // A match that ended while this player was away: hand over the result now.
    const missed = pendingEnds.get(user.uid);
    if (missed && !liveMatch(user.uid)) {
      pendingEnds.delete(user.uid);
      if (Date.now() - missed.at <= PENDING_END_MS) c.send(missed.msg);
    }
  }

  async function onQueue(c: Conn, mode: unknown) {
    const now = Date.now();
    c.queueTimes = c.queueTimes.filter((t) => now - t < 10_000);
    if (c.queueTimes.length >= QUEUE_PER_10S) {
      c.send({ t: "error", message: "Slow down a moment, then press Play again." });
      return;
    }
    c.queueTimes.push(now);
    if (c.queueBusy) {
      // Handled right after the one in flight, so a quick mode switch isn't lost.
      if (isMode(mode)) c.queueNext = mode;
      return;
    }
    c.queueBusy = true;
    try {
      await queue(c, mode);
      while (c.queueNext) {
        const next = c.queueNext;
        c.queueNext = null;
        await queue(c, next);
      }
    } finally {
      c.queueBusy = false;
    }
  }

  async function queue(c: Conn, mode: unknown) {
    if (!c.uid || !c.user) {
      c.send({ t: "error", message: "Still connecting. Try again in a second." });
      return;
    }
    if (!isMode(mode)) return;
    claim(c);
    if (liveMatch(c.uid)) {
      c.send({ t: "error", message: "You're already in a match." });
      return;
    }
    if (!(await firebaseAvailable())) {
      c.send({ t: "error", message: OFFLINE });
      return;
    }
    const bank = mode === "puzzle" ? getPuzzleBank() : getPositionBank();
    if (bank.items.length < 10) {
      c.send({ t: "error", message: mode === "puzzle" ? "Puzzle matches aren't ready yet. Try again soon." : "Position matches aren't ready yet. Try again soon." });
      return;
    }
    // Use the latest saved rating (it may have changed in another tab).
    const fresh = await getUser(c.uid);
    if (fresh) c.user = { ...fresh, name: fresh.name || c.user.name };
    if (c.ws.readyState !== WebSocket.OPEN || conns.get(c.uid) !== c || liveMatch(c.uid)) return;
    // One search per player: a search from another tab gives way to this one.
    const old = matchmaker.get(c.uid);
    if (old && old.player !== c) old.player.send({ t: "error", message: OTHER_TAB_QUEUE });
    pendingEnds.delete(c.uid);
    const invite = roomOf.get(c.uid); // ranked play replaces an open friend invite
    if (invite) closeRoom(invite);
    matchmaker.enqueue(c.uid, mode, c.user.rating.rating, c);
  }

  /** Checks shared by queueing and friend invites; sends the error itself. */
  async function canPlay(c: Conn, mode: ArenaMode): Promise<boolean> {
    if (!c.uid || !c.user) {
      c.send({ t: "error", message: "Still connecting. Try again in a second." });
      return false;
    }
    if (liveMatch(c.uid)) {
      c.send({ t: "error", message: "You're already in a match." });
      return false;
    }
    if (!(await firebaseAvailable())) {
      c.send({ t: "error", message: OFFLINE });
      return false;
    }
    if (bankFor(mode).items.length < 10) {
      c.send({ t: "error", message: "That match type isn't ready yet. Try again soon." });
      return false;
    }
    return true;
  }

  /** Host: make an invite code for a friendly (unrated) match. */
  async function onFriendCreate(c: Conn, mode: unknown) {
    if (!isMode(mode)) return;
    claim(c);
    if (!(await canPlay(c, mode))) return;
    const uid = c.uid!;
    if (matchmaker.get(uid)) matchmaker.remove(uid);
    const old = roomOf.get(uid);
    if (old) closeRoom(old);
    let code = newCode();
    while (rooms.has(code)) code = newCode();
    const timer = setTimeout(() => {
      if (!rooms.has(code)) return;
      closeRoom(code);
      conns.get(uid)?.send({ t: "friend-expired", code });
    }, INVITE_MS);
    timer.unref?.();
    rooms.set(code, { code, mode, hostUid: uid, at: Date.now(), timer });
    roomOf.set(uid, code);
    c.send({ t: "friend-room", code, mode, expiresAt: Date.now() + INVITE_MS });
  }

  /** Guest: join a friend's invite; the match starts for both. */
  async function onFriendJoin(c: Conn, rawCode: unknown) {
    const code = String(rawCode ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
    const room = rooms.get(code);
    if (!room) {
      c.send({ t: "error", message: "That invite code doesn't exist or has expired. Ask your friend for a new one." });
      return;
    }
    claim(c);
    if (!(await canPlay(c, room.mode))) return;
    const uid = c.uid!;
    if (room.hostUid === uid) {
      c.send({ t: "error", message: "That's your own invite. Send the link to a friend." });
      return;
    }
    const host = conns.get(room.hostUid);
    if (!host || host.ws.readyState !== WebSocket.OPEN || !host.user) {
      c.send({ t: "error", message: "Your friend isn't on the invite page right now. Ask them to open it again." });
      return;
    }
    if (liveMatch(room.hostUid)) {
      c.send({ t: "error", message: "Your friend is already in a match." });
      return;
    }
    if (!rooms.has(code)) return; // someone else joined first
    closeRoom(code);
    const old = roomOf.get(uid);
    if (old) closeRoom(old);
    for (const id of [uid, room.hostUid]) if (matchmaker.get(id)) matchmaker.remove(id);
    const [hu, gu] = await Promise.all([getUser(room.hostUid), getUser(uid)]);
    if (hu) host.user = { ...hu, name: hu.name || host.user.name };
    if (gu && c.user) c.user = { ...gu, name: gu.name || c.user.name };
    if (!host.user || !c.user) return;
    startMatch(room.mode, [participant(host.user), participant(c.user)], [host, c], false);
  }

  function onMessage(c: Conn, raw: string) {
    if (c.ws.readyState !== WebSocket.OPEN) return; // closing (for example after a flood)
    const now = Date.now();
    if (now - c.burstAt > 1000) {
      c.burstAt = now;
      c.burst = 0;
    }
    if (++c.burst > FLOOD_SOFT) {
      if (c.burst > FLOOD_HARD) {
        console.warn(`[arena] closing a flooding socket${c.uid ? ` (${c.uid})` : ""}`);
        c.ws.close(1008, "Too many messages");
      }
      return;
    }
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    switch (msg.t) {
      case "hello":
        void onHello(c, msg.token);
        return;
      case "queue":
        void onQueue(c, msg.mode);
        return;
      case "cancel":
        c.queueNext = null;
        if (c.uid && matchmaker.get(c.uid)?.player === c) matchmaker.remove(c.uid);
        return;
      case "friend-create":
        void onFriendCreate(c, msg.mode);
        return;
      case "friend-join":
        void onFriendJoin(c, msg.code);
        return;
      case "friend-cancel":
        if (c.uid) {
          const code = roomOf.get(c.uid);
          if (code) closeRoom(code);
        }
        return;
    }
    if (!c.uid) {
      c.send({ t: "error", message: "Still connecting. Try again in a second." });
      return;
    }
    const m = liveMatch(c.uid);
    if (!m || m.id !== msg.matchId) return;
    claim(c);
    const idx = Number(msg.idx);
    switch (msg.t) {
      case "move":
        m.move(c.uid, idx, String(msg.uci ?? ""));
        return;
      case "pick":
        m.pick(c.uid, idx, String(msg.side ?? ""));
        return;
      case "resign":
        m.resign(c.uid);
        return;
    }
  }

  wss.on("connection", (ws: WebSocket) => {
    const c: Conn = {
      ws,
      uid: null,
      user: null,
      alive: true,
      burst: 0,
      burstAt: 0,
      helloBusy: false,
      helloTimes: [],
      queueBusy: false,
      queueTimes: [],
      queueNext: null,
      send: (msg) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
      },
    };
    sockets.set(ws, c);
    const deadline = setTimeout(() => {
      if (!c.uid) ws.close(1008, "Sign in first");
    }, AUTH_DEADLINE_MS);
    deadline.unref?.();
    ws.on("pong", () => (c.alive = true));
    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      onMessage(c, data.toString());
    });
    ws.on("close", () => {
      clearTimeout(deadline);
      sockets.delete(ws);
      if (!c.uid) return;
      const uid = c.uid;
      const q = matchmaker.get(uid);
      if (q?.player === c) matchmaker.remove(uid);
      if (conns.get(uid) !== c) return;
      conns.delete(uid);
      const m = liveMatch(uid);
      if (!m) return;
      // Another open tab of the same player takes the match over instead of a disconnect.
      for (const other of sockets.values()) {
        if (other.uid === uid && other.ws.readyState === WebSocket.OPEN) {
          claim(other);
          return;
        }
      }
      m.detach(uid, c.send);
    });
    ws.on("error", () => {});
  });

  const heartbeat = setInterval(() => {
    for (const [ws, c] of sockets) {
      if (!c.alive) {
        ws.terminate();
        continue;
      }
      c.alive = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
  }, 25_000);
  heartbeat.unref?.();

  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = req.url ?? "";
    if (url !== path && !url.startsWith(path + "?")) {
      socket.destroy();
      return;
    }
    if (sockets.size >= MAX_SOCKETS) {
      socket.end(["HTTP/1.1 503 Service Unavailable", "Connection: close", "", ""].join(String.fromCharCode(13, 10)));
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  };
  server.on("upgrade", onUpgrade);

  return {
    wss,
    matchmaker,
    matches,
    close() {
      clearInterval(heartbeat);
      for (const code of [...rooms.keys()]) closeRoom(code);
      matchmaker.stop();
      for (const m of matches.values()) m.dispose();
      matches.clear();
      server.off("upgrade", onUpgrade);
      for (const ws of wss.clients) ws.terminate();
      wss.close();
    },
  };
}
