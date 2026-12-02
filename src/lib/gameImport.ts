// Recent games from a Chess.com or Lichess username, for /review. Both sites publish finished games
// through free public APIs that allow requests straight from the browser, so no server is needed.
//   Chess.com: https://www.chess.com/news/view/published-data-api (monthly archives)
//   Lichess:   https://lichess.org/api#tag/Games/operation/apiGamesUser (newline-delimited JSON)
import { useSyncExternalStore } from "react";

export type GameSite = "chesscom" | "lichess";
export const SITE_LABEL: Record<GameSite, string> = { chesscom: "Chess.com", lichess: "Lichess" };

export interface ImportedPlayer {
  name: string;
  rating?: number;
}

export interface ImportedGame {
  id: string;
  site: GameSite;
  pgn: string;
  white: ImportedPlayer;
  black: ImportedPlayer;
  /** the side the searched player had */
  mySide: "w" | "b";
  result: "win" | "loss" | "draw";
  /** bullet, blitz, rapid, classical, daily */
  speed: string;
  /** when the game ended, ms since 1970 */
  endedAt: number;
  opening?: string;
  /** full moves played */
  moves: number;
}

export class ImportError extends Error {}

const WANT = 20;

export async function fetchRecentGames(site: GameSite, username: string): Promise<ImportedGame[]> {
  const name = username.trim();
  if (!name) throw new ImportError("Type your username first.");
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new ImportError("That doesn't look like a username. Use letters, numbers, - and _ only.");
  return site === "chesscom" ? fromChessCom(name) : fromLichess(name);
}

async function get(url: string, site: GameSite, name: string, accept = "application/json"): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { Accept: accept } });
  } catch {
    throw new ImportError(`Couldn't reach ${SITE_LABEL[site]}. Check your connection and try again.`);
  }
  if (res.status === 404) throw new ImportError(`There's no ${SITE_LABEL[site]} player called "${name}". Check the spelling.`);
  if (res.status === 429) throw new ImportError(`${SITE_LABEL[site]} asked us to slow down. Wait a minute and try again.`);
  if (!res.ok) throw new ImportError(`${SITE_LABEL[site]} didn't answer properly (error ${res.status}). Try again in a moment.`);
  return res;
}

const DRAWS = new Set(["agreed", "repetition", "stalemate", "insufficient", "50move", "timevsinsufficient"]);

interface ChessComSide {
  username: string;
  rating: number;
  result: string;
}
interface ChessComGame {
  url: string;
  uuid?: string;
  pgn?: string;
  end_time: number;
  time_class: string;
  rules: string;
  eco?: string;
  white: ChessComSide;
  black: ChessComSide;
}

async function fromChessCom(name: string): Promise<ImportedGame[]> {
  const user = name.toLowerCase();
  const { archives } = (await (await get(`https://api.chess.com/pub/player/${user}/games/archives`, "chesscom", name)).json()) as { archives: string[] };
  const out: ImportedGame[] = [];
  // newest month first, at most three months back
  for (const month of [...(archives ?? [])].reverse().slice(0, 3)) {
    const { games } = (await (await get(month, "chesscom", name)).json()) as { games: ChessComGame[] };
    for (const g of [...(games ?? [])].reverse()) {
      if (g.rules !== "chess" || !g.pgn) continue;
      const mySide = g.black.username.toLowerCase() === user ? "b" : "w";
      const mine = mySide === "w" ? g.white : g.black;
      out.push({
        id: g.uuid ?? g.url,
        site: "chesscom",
        pgn: g.pgn,
        white: { name: g.white.username, rating: g.white.rating },
        black: { name: g.black.username, rating: g.black.rating },
        mySide,
        result: mine.result === "win" ? "win" : DRAWS.has(mine.result) ? "draw" : "loss",
        speed: g.time_class,
        endedAt: g.end_time * 1000,
        opening: openingFromEcoUrl(g.eco),
        moves: countMoves(g.pgn),
      });
      if (out.length >= WANT) return out;
    }
  }
  return out;
}

/** ".../openings/Old-Benoni-Defense...3.e4-Bg7" -> "Old Benoni Defense" */
function openingFromEcoUrl(url?: string): string | undefined {
  const slug = url?.split("/openings/")[1];
  if (!slug) return undefined;
  const words = slug.split(/\.\.\.|-\d/)[0].replace(/-/g, " ").trim();
  return words || undefined;
}

/** full moves in a PGN's move text (ignores headers and {comments}) */
function countMoves(pgn: string): number {
  const text = pgn.replace(/\[[^\]]*\]/g, "").replace(/\{[^}]*\}/g, "");
  const nums = text.match(/(\d+)\.(?!\.)/g);
  return nums ? parseInt(nums[nums.length - 1], 10) : 0;
}

interface LichessSide {
  user?: { name: string };
  aiLevel?: number;
  rating?: number;
}
interface LichessGame {
  id: string;
  variant: string;
  speed: string;
  status: string;
  lastMoveAt: number;
  createdAt: number;
  winner?: "white" | "black";
  players: { white: LichessSide; black: LichessSide };
  opening?: { name: string };
  moves?: string;
  pgn?: string;
}

async function fromLichess(name: string): Promise<ImportedGame[]> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(name)}?max=${WANT + 10}&pgnInJson=true&opening=true&finished=true`;
  let res: Response;
  try {
    res = await get(url, "lichess", name, "application/x-ndjson");
  } catch (e) {
    // Lichess answers 404 to game exports it won't serve (e.g. from clients it treats as scripts), not only for
    // unknown players. Only say the player doesn't exist if their profile is missing too.
    if (e instanceof ImportError && /no Lichess player/.test(e.message)) {
      await checkPlayer("lichess", name);
      throw new ImportError(`Lichess didn't send ${name}'s games just now. Try again in a minute.`);
    }
    throw e;
  }
  const text = await res.text();
  const user = name.toLowerCase();
  const who = (s: LichessSide): ImportedPlayer => ({ name: s.user?.name ?? (s.aiLevel ? `Stockfish level ${s.aiLevel}` : "Anonymous"), rating: s.rating });
  const out: ImportedGame[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let g: LichessGame;
    try {
      g = JSON.parse(line) as LichessGame;
    } catch {
      continue;
    }
    if (g.variant !== "standard" || !g.pgn || g.status === "aborted" || g.status === "noStart") continue;
    const mySide = g.players.black.user?.name.toLowerCase() === user ? "b" : "w";
    const plies = g.moves ? g.moves.trim().split(/\s+/).length : 0;
    if (plies < 2) continue;
    out.push({
      id: g.id,
      site: "lichess",
      pgn: g.pgn,
      white: who(g.players.white),
      black: who(g.players.black),
      mySide,
      result: !g.winner ? "draw" : (g.winner === "white") === (mySide === "w") ? "win" : "loss",
      speed: g.speed === "correspondence" ? "daily" : g.speed,
      endedAt: g.lastMoveAt ?? g.createdAt,
      opening: g.opening?.name,
      moves: Math.ceil(plies / 2),
    });
    if (out.length >= WANT) break;
  }
  return out;
}

/* ------------------------------------------------------------------ linked accounts
   The player's own usernames (Settings > Linked accounts, or "Get my games" on /review). Their
   games show up on /review straight away. Only public games are read: no password, no sign-in.
   Kept on this device ("chessmove.linked") and, for signed-in players, on the account too
   (lib/cloudPrefs.ts). */

export type Linked = Partial<Record<GameSite, string>>;
const LINKED_KEY = "chessmove.linked";

function loadLinked(): Linked {
  try {
    const v = JSON.parse(localStorage.getItem(LINKED_KEY) ?? "null") as Linked | null;
    if (v && typeof v === "object") return { chesscom: v.chesscom || undefined, lichess: v.lichess || undefined };
    // the first version remembered one site and username for /review
    const old = JSON.parse(localStorage.getItem("chessmove.reviewImport") ?? "null") as { site?: GameSite; user?: string } | null;
    if (old?.user && (old.site === "chesscom" || old.site === "lichess")) return { [old.site]: old.user };
  } catch {
    /* storage off */
  }
  return {};
}

let linked: Linked = typeof window === "undefined" ? {} : loadLinked();
const subs = new Set<() => void>();

export function getLinked(): Linked {
  return linked;
}

export function setLinked(site: GameSite, username: string | null) {
  linked = { ...linked, [site]: username?.trim() || undefined };
  try {
    localStorage.setItem(LINKED_KEY, JSON.stringify(linked));
    localStorage.removeItem("chessmove.reviewImport");
  } catch {
    /* storage off: kept for this visit */
  }
  subs.forEach((cb) => cb());
}

/** Replaces every link at once (the account's links, from lib/cloudPrefs.ts). */
export function replaceLinked(l: Linked) {
  const ok = (v?: string) => (v && /^[A-Za-z0-9_-]{2,30}$/.test(v) ? v : undefined);
  linked = { chesscom: ok(l.chesscom), lichess: ok(l.lichess) };
  try {
    localStorage.setItem(LINKED_KEY, JSON.stringify(linked));
  } catch {
    /* storage off */
  }
  subs.forEach((cb) => cb());
}

export function subscribeLinked(cb: () => void) {
  subs.add(cb);
  return () => {
    subs.delete(cb);
  };
}

export function useLinked(): Linked {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => {
        subs.delete(cb);
      };
    },
    getLinked,
    () => EMPTY,
  );
}
const EMPTY: Linked = {};

export const linkedSites = (l: Linked) => (Object.keys(SITE_LABEL) as GameSite[]).filter((s) => l[s]);

/** Checks the player exists and returns the name as the site spells it ("hikaru" -> "Hikaru"). */
export async function checkPlayer(site: GameSite, username: string): Promise<string> {
  const name = username.trim();
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(name)) throw new ImportError("That doesn't look like a username. Use letters, numbers, - and _ only.");
  if (site === "chesscom") {
    const p = (await (await get(`https://api.chess.com/pub/player/${name.toLowerCase()}`, site, name)).json()) as { url?: string; username?: string };
    return p.url?.split("/member/")[1] || p.username || name;
  }
  const p = (await (await get(`https://lichess.org/api/user/${encodeURIComponent(name)}`, site, name)).json()) as { username?: string; disabled?: boolean };
  if (p.disabled) throw new ImportError(`That Lichess account is closed.`);
  return p.username || name;
}

/** Recent games from every linked account, newest first. A site that fails is reported, not fatal. */
export async function fetchLinkedGames(l: Linked): Promise<{ games: ImportedGame[]; errors: string[] }> {
  const sites = linkedSites(l);
  const results = await Promise.allSettled(sites.map((s) => fetchRecentGames(s, l[s]!)));
  const games: ImportedGame[] = [];
  const errors: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") games.push(...r.value);
    else errors.push(r.reason instanceof ImportError ? r.reason.message : `${SITE_LABEL[sites[i]]}: ${String(r.reason)}`);
  });
  games.sort((a, b) => b.endedAt - a.endedAt);
  return { games: games.slice(0, WANT), errors };
}

/* ---------------------------------------------------------------- lookalike usernames */

/** Characters people mix up when typing a username (0 and O, 1 and l and I). Names are case-insensitive. */
const LOOKALIKE: Record<string, string[]> = { o: ["0"], "0": ["o"], l: ["1", "i"], i: ["1", "l"], "1": ["l", "i"] };
const MAX_LOOKALIKES = 6;
/** An account counts as quiet if it has not been online for this long. */
const QUIET_MS = 30 * 24 * 3600 * 1000;

function lookalikesOf(name: string): string[] {
  const s = name.toLowerCase();
  const out = new Set<string>();
  // every 0/O swapped at once (the usual mistake), then one character at a time
  if (/[o0]/.test(s)) out.add(s.replace(/[o0]/g, (c) => (c === "o" ? "0" : "o")));
  [...s].forEach((c, i) => (LOOKALIKE[c] ?? []).forEach((r) => out.add(s.slice(0, i) + r + s.slice(i + 1))));
  out.delete(s);
  return [...out].slice(0, MAX_LOOKALIKES);
}

/** When the player was last online, in ms, or null if there is no such player. */
async function lastOnline(site: GameSite, name: string): Promise<{ name: string; at: number } | null> {
  try {
    if (site === "chesscom") {
      const res = await fetch(`https://api.chess.com/pub/player/${name.toLowerCase()}`, { headers: { Accept: "application/json" } });
      if (!res.ok) return null;
      const p = (await res.json()) as { url?: string; username?: string; last_online?: number };
      return { name: p.url?.split("/member/")[1] || p.username || name, at: (p.last_online ?? 0) * 1000 };
    }
    const res = await fetch(`https://lichess.org/api/user/${encodeURIComponent(name)}`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const p = (await res.json()) as { username?: string; seenAt?: number; disabled?: boolean };
    return p.disabled ? null : { name: p.username || name, at: p.seenAt ?? 0 };
  } catch {
    return null;
  }
}

export interface Lookalike {
  site: GameSite;
  /** the name that was typed and when it was last online */
  typed: string;
  typedAt: number;
  /** the active lookalike */
  name: string;
  at: number;
}

const lookalikeCache = new Map<string, Promise<Lookalike | null>>();

/**
 * If `name` has been quiet for a month and a lookalike name (0/O, 1/l/I) has been online more
 * recently, returns that one: "OITIJYA" when the player meant "0itijya". Null otherwise.
 */
export function findLookalike(site: GameSite, name: string): Promise<Lookalike | null> {
  const key = `${site}:${name.toLowerCase()}`;
  let p = lookalikeCache.get(key);
  if (!p) {
    p = (async () => {
      const typed = await lastOnline(site, name);
      if (typed && Date.now() - typed.at < QUIET_MS) return null;
      const found = (await Promise.all(lookalikesOf(name).map((n) => lastOnline(site, n)))).filter((x): x is { name: string; at: number } => !!x);
      const best = found.sort((a, b) => b.at - a.at)[0];
      if (!best || best.at <= (typed?.at ?? 0) + QUIET_MS) return null;
      return { site, typed: typed?.name ?? name, typedAt: typed?.at ?? 0, name: best.name, at: best.at };
    })();
    lookalikeCache.set(key, p);
  }
  return p;
}
