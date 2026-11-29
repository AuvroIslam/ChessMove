import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import { existsSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { attachArena } from "./arena/ws";
import { projectId, usingEmulators } from "./arena/firebase";

try {
  process.loadEnvFile();
} catch {
  // no .env file — that's fine, everything is optional
}

const PORT = Number(process.env.PORT ?? 8787);
const LICHESS_TOKEN = process.env.LICHESS_TOKEN?.trim() || "";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// The SDK resolves credentials itself (ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or an
// `ant auth login` profile). We only flag "coach available" optimistically and report
// a clear error if the first call fails authentication.
const anthropic = new Anthropic();
/** The coach model. Override with COACH_MODEL in .env (e.g. claude-opus-5-5 for the most capable, slower coach). */
const COACH_MODEL = process.env.COACH_MODEL?.trim() || "claude-haiku-5-5";
let coachAuthFailed = false;

const app = express();
app.use(express.json({ limit: "200kb" }));

// When the site is hosted elsewhere (e.g. Vercel), allow it to call /api from the browser.
// The site's own domains are always allowed; ALLOWED_ORIGINS (comma-separated) adds more,
// e.g. https://chessmove-iota.vercel.app
const SITE_ORIGINS = ["https://peakchess.tech", "https://www.peakchess.tech"];
const allowedOrigins = [
  ...SITE_ORIGINS,
  ...(process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean),
];
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
  }
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ coach: !coachAuthFailed, explorer: Boolean(LICHESS_TOKEN) });
});

// ---------------------------------------------------------------------------
// AI Coach
// ---------------------------------------------------------------------------

const COACH_SYSTEM = `You are "Coach", the friendly chess teacher inside PeakChess, a site where club-level players (roughly 600 to 1800 rating) learn openings, middlegames and endgames.

How you work:
- Every user message starts with a [POSITION DATA] block produced by the app: the FEN, a text diagram, the moves played, the side to move, and usually Stockfish analysis (evaluation + best lines in SAN), popular moves played by club players, a positional breakdown, and engine checks of specific moves the student mentioned. Treat the engine numbers and lines as ground truth. Never invent variations that contradict them, and never claim a move is legal or good unless the data supports it.
- If the student asks about a move that has no engine check in the data, reason carefully from the diagram, say you are less certain, and suggest they play it on the board so the engine can check it.
- Sometimes the [POSITION DATA] is not the student's board but the position at the END of a line you showed earlier (the Context line says so). That happens when the student says "then", "what next?" or presses "What next?". Answer from that position: say what the opponent is likely to do and what the student should play after it. Never repeat the moves of the earlier line, and start any new LINE from this position.
- Evaluations are from White's point of view in pawns (+1.0 ≈ White is a pawn better). "M3" means forced mate in 3.

How you teach:
- Answer the question in your first sentence, then give the reason. Explain ideas and plans in plain words; prefer "why" over long variations.
- Relate advice to what club players actually face: common replies, typical mistakes, traps, and simple plans. Skip deep grandmaster theory.
- When comparing moves, say what each move wants to do and what it allows.
- Be encouraging and concrete. Keep answers short: 2 to 5 sentences, or up to 4 short bullets. Use **bold** for key moves. No headings, no closing summary.
- Stay on chess. If asked something unrelated, briefly steer back to the position.

How you write (follow this strictly):
- Talk like a friendly human club coach sitting next to the student. Plain words, short sentences, contractions are fine.
- Never use em dashes or en dashes. Use a period, a comma, a colon or parentheses instead.
- No "not just X but Y" or "it's not about X, it's about Y" phrasing.
- No filler words like crucial, delve, navigate, landscape, elevate, robust or "the beauty of".
- No headers and no bullet-point lectures. Only use bullets when listing moves or options.
- Be concrete about the board ("your bishop on c4 hits f7") instead of abstract.

Showing lines on the board:
- The app can play a sequence of moves on the student's board. Whenever a concrete sequence makes your point (the engine's best line, why the student's idea fails, a trap to watch for), put it at the very END of your answer, each on its own line, in exactly this format (at most 2 such lines):
LINE: <title, at most 6 words> | <moves in SAN separated by spaces>
- The moves must start from the position in the [POSITION DATA] FEN, with the side to move playing first. No move numbers, no comments inside the move list, 2 to 8 moves.
- Prefer moves taken from the engine lines and engine checks in the data. Only include a move if you are sure it is legal; the app checks every move and stops at the first illegal one.
- Don't repeat the same moves in your prose. Refer to the line by its title instead (the student will press a button to see it).`;

type ChatTurn = { role: "user" | "assistant"; content: string };

function sanitizeMessages(raw: unknown): ChatTurn[] | null {
  if (!Array.isArray(raw)) return null;
  const turns: ChatTurn[] = [];
  for (const m of raw.slice(-20)) {
    if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
    const content = m.content.slice(0, 12000);
    if (!content.trim()) continue;
    // Merge consecutive same-role turns so the API's alternation rule holds.
    const last = turns[turns.length - 1];
    if (last && last.role === m.role) last.content += "\n\n" + content;
    else turns.push({ role: m.role, content });
  }
  while (turns.length && turns[0].role !== "user") turns.shift();
  if (!turns.length || turns[turns.length - 1].role !== "user") return null;
  return turns;
}

app.post("/api/coach", async (req, res) => {
  const messages = sanitizeMessages(req.body?.messages);
  if (!messages) {
    res.status(400).json({ error: "Invalid conversation" });
    return;
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();
  const send = (obj: unknown) => res.write(`data: ${JSON.stringify(obj)}\n\n`);

  let aborted = false;
  // Claude Haiku 5.5: chosen for speed and cost (the user preferred a fast coach over Opus).
  // Thinking is adaptive (on by default); low effort keeps it short so the first words come quickly.
  // Haiku 5.5 has no server-side refusal fallback, so a refusal is handled below via stop_reason.
  const stream = anthropic.messages.stream({
    model: COACH_MODEL,
    max_tokens: 16000,
    output_config: { effort: "low" },
    system: [{ type: "text", text: COACH_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages,
  });
  res.on("close", () => {
    if (!res.writableEnded) {
      aborted = true;
      stream.abort();
    }
  });

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        send({ text: event.delta.text });
      }
    }
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      send({ text: "\n\n_I can't help with that one. Let's get back to the position._" });
    }
    send({ done: true });
  } catch (err) {
    if (aborted) return;
    let message = "The coach is unavailable right now.";
    if (err instanceof Anthropic.AuthenticationError) {
      coachAuthFailed = true;
      message = "The AI coach isn't configured: set ANTHROPIC_API_KEY in .env and restart the server.";
    } else if (err instanceof Anthropic.RateLimitError) {
      message = "The coach is getting a lot of questions right now. Try again in a moment.";
    } else if (err instanceof Anthropic.APIError) {
      message = `Coach error (${err.status ?? "network"}). Please try again.`;
      console.error("[coach]", err.status, err.message);
    } else if (err instanceof Anthropic.AnthropicError) {
      // Raised before any request is sent — e.g. no credentials configured at all.
      coachAuthFailed = true;
      message = "The AI coach isn't configured: set ANTHROPIC_API_KEY in .env and restart the server.";
      console.warn("[coach] not configured:", err.message.split("\n")[0]);
    } else {
      console.error("[coach]", err);
    }
    send({ error: message, offline: coachAuthFailed });
  }
  res.end();
});

// ---------------------------------------------------------------------------
// Lichess opening explorer proxy (needs a free personal token)
// ---------------------------------------------------------------------------

const explorerCache = new Map<string, { at: number; body: unknown }>();
const CACHE_MS = 1000 * 60 * 60 * 12;

app.get("/api/explorer", async (req, res) => {
  if (!LICHESS_TOKEN) {
    res.json({ available: false, reason: "no-token" });
    return;
  }
  const fen = String(req.query.fen ?? "");
  const ratings = String(req.query.ratings ?? "1400,1600,1800");
  if (!/^[pnbrqkPNBRQK1-8/]+ [wb] [KQkq-]+ [a-h1-8-]+ \d+ \d+$/.test(fen) || !/^[\d,]+$/.test(ratings)) {
    res.status(400).json({ available: false, reason: "bad-request" });
    return;
  }
  const key = `${ratings}|${fen}`;
  const hit = explorerCache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) {
    res.json(hit.body);
    return;
  }
  const url = new URL("https://explorer.lichess.ovh/lichess");
  url.searchParams.set("variant", "standard");
  url.searchParams.set("speeds", "blitz,rapid,classical");
  url.searchParams.set("ratings", ratings);
  url.searchParams.set("moves", "12");
  url.searchParams.set("topGames", "0");
  url.searchParams.set("recentGames", "0");
  url.searchParams.set("fen", fen);
  try {
    const r = await fetch(url, {
      headers: { Authorization: `Bearer ${LICHESS_TOKEN}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) {
      res.json({ available: false, reason: r.status === 429 ? "rate-limited" : `http-${r.status}` });
      return;
    }
    const data = (await r.json()) as {
      white: number;
      draws: number;
      black: number;
      moves: { uci: string; san: string; white: number; draws: number; black: number; averageRating: number }[];
      opening: { eco: string; name: string } | null;
    };
    const body = {
      available: true,
      total: data.white + data.draws + data.black,
      opening: data.opening,
      moves: data.moves.map((m) => ({
        uci: m.uci,
        san: m.san,
        white: m.white,
        draws: m.draws,
        black: m.black,
        averageRating: m.averageRating,
      })),
    };
    explorerCache.set(key, { at: Date.now(), body });
    if (explorerCache.size > 5000) explorerCache.delete(explorerCache.keys().next().value!);
    res.json(body);
  } catch {
    res.json({ available: false, reason: "network" });
  }
});

// ---------------------------------------------------------------------------
// Production: serve the built site
// ---------------------------------------------------------------------------

const dist = join(root, "dist");
if (existsSync(dist)) {
  app.use(
    express.static(dist, {
      setHeaders: (res, path) => {
        if (path.endsWith(".wasm")) res.setHeader("Content-Type", "application/wasm");
      },
    }),
  );
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(join(dist, "index.html")));
}

// ---------------------------------------------------------------------------
// HTTP server + arena WebSocket (/ws)
// ---------------------------------------------------------------------------

// A failed background call (for example Firebase without credentials) must not take the
// whole API down.
process.on("unhandledRejection", (err) => {
  console.error("[api] unhandled rejection:", (err as Error)?.message ?? err);
});

const server = createServer(app);
attachArena(server);

server.listen(PORT, () => {
  console.log(`PeakChess API listening on http://localhost:${PORT}`);
  console.log(`  arena:    ws://localhost:${PORT}/ws (Firebase project ${projectId()}${usingEmulators() ? ", emulators" : ""})`);
  console.log(`  coach:    ${COACH_MODEL} (needs ANTHROPIC_API_KEY or an ant auth profile)`);
  console.log(`  explorer: ${LICHESS_TOKEN ? "Lichess (token set)" : "built-in book only (set LICHESS_TOKEN for live club stats)"}`);
});
