// "What do normal players play here?" — the built-in opening book plus (optionally)
// live Lichess statistics filtered to club ratings.
import { Chess } from "chess.js";
import { OPENINGS, parseLine, type LineKind } from "../data/openings";
import { fenKey, sanToUci } from "./chessUtils";
import { apiUrl } from "./api";

export interface BookMove {
  san: string;
  weight: number;
  note?: string;
  bad?: boolean;
  kind: LineKind;
  lines: { openingId: string; lineId: string; name: string }[];
}

type Tree = Map<string, Map<string, BookMove>>;

function buildTree(filter?: string): Tree {
  const tree: Tree = new Map();
  for (const o of OPENINGS) {
    if (filter && o.id !== filter) continue;
    for (const line of o.lines) {
      const g = new Chess();
      for (const m of parseLine(line.pgn)) {
        const key = fenKey(g.fen());
        let mv;
        try {
          mv = g.move(m.san);
        } catch {
          break;
        }
        const children = tree.get(key) ?? new Map<string, BookMove>();
        tree.set(key, children);
        const existing = children.get(mv.san);
        const ref = { openingId: o.id, lineId: line.id, name: line.name };
        if (existing) {
          existing.weight = Math.max(existing.weight, line.weight);
          existing.note ??= m.note;
          if (m.bad) existing.bad = true;
          if (line.kind === "main") existing.kind = "main";
          existing.lines.push(ref);
        } else {
          children.set(mv.san, { san: mv.san, weight: line.weight, note: m.note, bad: m.bad, kind: line.kind, lines: [ref] });
        }
      }
    }
  }
  return tree;
}

const globalTree = buildTree();
const perOpening = new Map<string, Tree>();

export function bookMoves(fen: string, openingId?: string): BookMove[] {
  let tree = globalTree;
  if (openingId) {
    if (!perOpening.has(openingId)) perOpening.set(openingId, buildTree(openingId));
    tree = perOpening.get(openingId)!;
  }
  const children = tree.get(fenKey(fen));
  if (!children) return [];
  return [...children.values()].sort((a, b) => Number(Boolean(a.bad)) - Number(Boolean(b.bad)) || b.weight - a.weight);
}

/** Weighted random choice; mistakes ("bad" moves) are picked rarely, to set up traps. */
export function pickWeighted<T extends { weight: number }>(items: T[]): T | null {
  const total = items.reduce((s, i) => s + i.weight, 0);
  if (!total) return null;
  let r = Math.random() * total;
  for (const i of items) {
    r -= i.weight;
    if (r <= 0) return i;
  }
  return items[items.length - 1];
}

// ---------------------------------------------------------------------------
// Lichess explorer (via our server, which holds the token)
// ---------------------------------------------------------------------------

export const RATING_BANDS = [
  { id: "beginner", label: "Beginner (1000-1400)", ratings: "1000,1200" },
  { id: "club", label: "Club (1400-2000)", ratings: "1400,1600,1800" },
  { id: "strong", label: "Strong club (2000+)", ratings: "2000,2200" },
] as const;
export type BandId = (typeof RATING_BANDS)[number]["id"];

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
  averageRating: number;
}

export interface ExplorerResult {
  available: boolean;
  reason?: string;
  total?: number;
  opening?: { eco: string; name: string } | null;
  moves?: ExplorerMove[];
}

const cache = new Map<string, Promise<ExplorerResult>>();

export function fetchExplorer(fen: string, band: BandId): Promise<ExplorerResult> {
  const ratings = RATING_BANDS.find((b) => b.id === band)!.ratings;
  const key = `${band}|${fenKey(fen)}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(apiUrl(`/api/explorer?fen=${encodeURIComponent(fen)}&ratings=${ratings}`))
      .then((r) => (r.ok ? (r.json() as Promise<ExplorerResult>) : { available: false, reason: `http-${r.status}` }))
      // Lichess writes castling as king-takes-rook (e1h1); normalise every move to standard UCI via its SAN.
      .then((res) => (res.moves ? { ...res, moves: res.moves.map((m) => ({ ...m, uci: sanToUci(fen, m.san) ?? m.uci })) } : res))
      .catch(() => ({ available: false, reason: "network" }));
    p.then((res) => {
      if (!res.available && res.reason !== "no-token") cache.delete(key);
    });
    cache.set(key, p);
  }
  return p;
}

export function movesTotal(m: ExplorerMove) {
  return m.white + m.draws + m.black;
}
