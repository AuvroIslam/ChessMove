// Client side of the AI coach: builds the [POSITION DATA] block, streams replies
// from /api/coach, and produces an engine-based fallback answer when the AI is offline.
import { Chess } from "chess.js";
import type { Analysis, Score } from "./engine";
import { boardAscii, describeScore, formatLine, formatScore, uciLineToSan } from "./chessUtils";
import { analyzePosition, reportToText } from "./positional";
import type { BookMove, ExplorerResult } from "./explorer";
import { movesTotal } from "./explorer";
import { apiUrl } from "./api";

export interface CoachContext {
  /** What the student is doing, e.g. "Practising the Italian Game as White". */
  activity: string;
  fen: string;
  /** SAN moves from the starting position (or from startFen) to this position. */
  moves?: string[];
  startFen?: string;
  analysis?: Analysis | null;
  book?: BookMove[];
  explorer?: ExplorerResult | null;
  /** Lesson text or anything else the coach should know. */
  notes?: string;
}

export interface MoveCheck {
  san: string;
  score: Score;
  reply: string[]; // best continuation after the move, SAN
}

export function buildContextText(ctx: CoachContext, checks: MoveCheck[] = []): string {
  const g = new Chess(ctx.fen);
  const lines: string[] = ["[POSITION DATA]", `Activity: ${ctx.activity}`, `FEN: ${ctx.fen}`, `Side to move: ${g.turn() === "w" ? "White" : "Black"}`];
  if (ctx.moves?.length) lines.push(`Moves so far: ${formatLine(ctx.startFen ?? new Chess().fen(), ctx.moves)}`);
  lines.push("Board (uppercase = White, lowercase = Black, White at the bottom):", boardAscii(ctx.fen));
  if (g.isCheckmate()) lines.push("The game is over: checkmate.");
  else if (g.isDraw()) lines.push("The game is drawn.");

  const a = ctx.analysis;
  if (a && a.lines.length) {
    lines.push(`Stockfish (depth ${a.depth}): ${formatScore(a.lines[0].score)} (${describeScore(a.lines[0].score)}).`);
    lines.push("Best lines:");
    for (const l of a.lines.slice(0, 3)) {
      lines.push(`  ${formatScore(l.score)}: ${formatLine(ctx.fen, uciLineToSan(ctx.fen, l.moves, 8))}`);
    }
  }
  if (ctx.explorer?.available && ctx.explorer.moves?.length) {
    const total = ctx.explorer.total || 1;
    const top = ctx.explorer.moves.slice(0, 5).map((m) => `${m.san} (${Math.round((movesTotal(m) / total) * 100)}%)`);
    lines.push(`Most popular moves among club players (Lichess): ${top.join(", ")}`);
    if (ctx.explorer.opening) lines.push(`Opening: ${ctx.explorer.opening.eco} ${ctx.explorer.opening.name}`);
  }
  if (ctx.book?.length) {
    lines.push(
      `Moves in PeakChess's club repertoire here: ${ctx.book
        .map((b) => `${b.san}${b.bad ? " (a known mistake/trap)" : ""}${b.kind === "main" ? " (main line)" : ""}`)
        .join(", ")}`,
    );
  }
  for (const c of checks) {
    lines.push(`Engine check of ${c.san}: after it the eval is ${formatScore(c.score)}; best continuation ${c.reply.join(" ") || "(none)"}.`);
  }
  try {
    lines.push("Positional breakdown (heuristic):", reportToText(analyzePosition(ctx.fen)));
  } catch {
    /* ignore */
  }
  if (ctx.notes) lines.push(`Context: ${ctx.notes}`);
  lines.push("[/POSITION DATA]");
  return lines.join("\n");
}

export type ChatTurn = { role: "user" | "assistant"; content: string };

/** Streams a coach reply. Resolves with an error message if the coach is unavailable. */
export async function streamCoach(
  messages: ChatTurn[],
  onText: (t: string) => void,
  signal?: AbortSignal,
): Promise<{ error?: string; offline?: boolean }> {
  let res: Response;
  try {
    res = await fetch(apiUrl("/api/coach"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages }),
      signal,
    });
  } catch {
    return { error: "Can't reach the PeakChess server. Check your connection and ask again.", offline: true };
  }
  if (!res.ok || !res.body) return { error: `The coach couldn't answer (error ${res.status}). Ask again in a moment.`, offline: res.status >= 500 };
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf("\n\n")) >= 0) {
      const chunk = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 2);
      if (!chunk.startsWith("data:")) continue;
      try {
        const evt = JSON.parse(chunk.slice(5));
        if (evt.text) onText(evt.text);
        if (evt.error) return { error: evt.error, offline: evt.offline };
      } catch {
        /* partial */
      }
    }
  }
  return {};
}

/** A rule-based answer built from the engine + heuristics, used when the AI coach is offline. */
export function offlineAnswer(ctx: CoachContext, checks: MoveCheck[]): string {
  const out: string[] = [];
  const a = ctx.analysis;
  if (a && a.lines.length) {
    const best = a.lines[0];
    const san = uciLineToSan(ctx.fen, best.moves, 6);
    out.push(`**${describeScore(best.score)}** (${formatScore(best.score)}).`);
    if (san.length) out.push(`The engine's top idea is **${san[0]}**, for example: ${formatLine(ctx.fen, san)}.`);
    if (a.lines.length > 1) {
      const alts = a.lines.slice(1, 3).map((l) => `${uciLineToSan(ctx.fen, l.moves, 1)[0]} (${formatScore(l.score)})`);
      out.push(`Other good moves: ${alts.join(", ")}.`);
    }
  } else {
    out.push("Let the engine finish thinking, then ask again for concrete moves.");
  }
  for (const c of checks) {
    out.push(`After **${c.san}** the evaluation is ${formatScore(c.score)}${c.reply.length ? `; the best answer is ${c.reply[0]}` : ""}.`);
  }
  if (ctx.book?.length) {
    const main = ctx.book.find((b) => b.kind === "main" && !b.bad) ?? ctx.book[0];
    out.push(`In our repertoire the usual move here is **${main.san}**.${main.note ? ` ${main.note}` : ""}`);
  }
  try {
    const r = analyzePosition(ctx.fen);
    out.push("What stands out positionally:\n" + r.highlights.map((h) => `- ${h}`).join("\n"));
  } catch {
    /* ignore */
  }
  out.push("\n_(The AI coach is offline, so this answer comes from the engine and PeakChess's position checker. Add an ANTHROPIC_API_KEY to enable full explanations.)_");
  return out.join("\n\n");
}
