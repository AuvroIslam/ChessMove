// Checks all teaching content: every opening move is legal, lesson FENs are valid,
// task solutions are legal (and Stockfish agrees they're good), and drill goals make sense.
// Usage: npm run verify-content [-- --deep]
import { createRequire } from "node:module";
import { Chess } from "chess.js";
import { OPENINGS, parseLine } from "../src/data/openings";
import { MIDDLEGAME_LESSONS, BETTER_POSITION_QUIZ } from "../src/data/middlegame";
import { ENDGAME_DRILLS } from "../src/data/endgames";

const require = createRequire(import.meta.url);
type Sf = { processCommand: (c: string) => void; terminate: () => void; listener?: (l: string) => void };
let listener: (line: string) => void = () => {};
const sf: Sf = require("stockfish")("lite-single", (line: string) => listener(line));

function send(cmd: string) {
  sf.processCommand(cmd);
}

async function ready() {
  await new Promise<void>((res) => {
    listener = (l) => l.startsWith("readyok") && res();
    send("uci");
    send("isready");
  });
}

/** Returns score from White's POV in pawns (mate = ±100 - n), plus best move (UCI) and multipv lines. */
async function evaluate(fen: string, depth = 16, multipv = 1) {
  const blackToMove = fen.split(" ")[1] === "b";
  const lines = new Map<number, { score: number; move: string }>();
  const best = await new Promise<string>((res) => {
    listener = (l) => {
      if (l.startsWith("info") && l.includes(" pv ") && !l.includes("bound")) {
        const mpv = Number(l.match(/multipv (\d+)/)?.[1] ?? 1);
        const cp = l.match(/score cp (-?\d+)/);
        const mate = l.match(/score mate (-?\d+)/);
        let s = cp ? Number(cp[1]) / 100 : Math.sign(Number(mate![1])) * (100 - Math.abs(Number(mate![1])));
        if (blackToMove) s = -s;
        lines.set(mpv, { score: s, move: l.split(" pv ")[1].split(" ")[0] });
      } else if (l.startsWith("bestmove")) res(l.split(" ")[1]);
    };
    send(`setoption name MultiPV value ${multipv}`);
    send(`position fen ${fen}`);
    send(`go depth ${depth}`);
  });
  return { best, score: lines.get(1)?.score ?? 0, lines: [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]) };
}

const problems: string[] = [];
const fmt = (n: number) => (n > 0 ? "+" : "") + n.toFixed(2);

async function main() {
  await ready();
  const deep = process.argv.includes("--deep");

  console.log("\n=== Openings ===");
  for (const o of OPENINGS) {
    for (const line of o.lines) {
      const g = new Chess();
      const moves = parseLine(line.pgn);
      let ok = true;
      for (const m of moves) {
        try {
          g.move(m.san);
        } catch {
          problems.push(`[opening ${o.id}/${line.id}] illegal move ${m.san} after ${g.history().join(" ")}`);
          ok = false;
          break;
        }
      }
      if (!ok) continue;
      const { score } = await evaluate(g.fen(), deep ? 18 : 14);
      const mate = g.isCheckmate() ? " (checkmate)" : "";
      console.log(`${o.id.padEnd(13)} ${line.kind.padEnd(11)} ${line.id.padEnd(22)} ${String(moves.length).padStart(2)} plies  eval ${fmt(score)}${mate}`);
    }
  }

  console.log("\n=== Middlegame lessons ===");
  for (const lesson of MIDDLEGAME_LESSONS) {
    for (const [i, step] of lesson.steps.entries()) {
      const tag = `[lesson ${lesson.id} step ${i + 1}]`;
      let g: Chess;
      try {
        g = new Chess(step.fen);
      } catch (e) {
        problems.push(`${tag} bad FEN: ${(e as Error).message}`);
        continue;
      }
      if (!step.task) continue;
      const { score, lines } = await evaluate(step.fen, 18, 3);
      const top = lines.map((l) => {
        const san = new Chess(step.fen).move({ from: l.move.slice(0, 2), to: l.move.slice(2, 4), promotion: l.move[4] }).san;
        return `${san} ${fmt(l.score)}`;
      });
      for (const sol of step.task.solutions) {
        try {
          const gg = new Chess(step.fen);
          gg.move(sol);
          const after = await evaluate(gg.fen(), 16);
          const sideSign = g.turn() === "w" ? 1 : -1;
          const loss = (score - after.score) * sideSign;
          const flag = loss > 0.6 ? "  <-- WEAK SOLUTION" : "";
          if (flag) problems.push(`${tag} solution ${sol} loses ${loss.toFixed(2)} vs best (${top[0]})`);
          console.log(`${tag} ${sol}: ${fmt(after.score)} | engine top: ${top.join(", ")}${flag}`);
        } catch {
          problems.push(`${tag} illegal solution ${sol}`);
        }
      }
    }
  }

  console.log("\n=== Which-is-better quiz ===");
  for (const q of BETTER_POSITION_QUIZ) {
    const a = await evaluate(q.a, 18);
    const b = await evaluate(q.b, 18);
    // better position for the side named in q.forSide
    const sign = q.forSide === "white" ? 1 : -1;
    const better = a.score * sign > b.score * sign ? "a" : "b";
    const flag = better !== q.answer ? "  <-- ANSWER DISAGREES WITH ENGINE" : "";
    if (flag) problems.push(`[quiz ${q.id}] engine says ${better} (A ${fmt(a.score)} / B ${fmt(b.score)})`);
    console.log(`${q.id.padEnd(20)} A ${fmt(a.score)}  B ${fmt(b.score)}  answer ${q.answer}${flag}`);
  }

  console.log("\n=== Endgame drills ===");
  for (const d of ENDGAME_DRILLS) {
    try {
      new Chess(d.fen);
    } catch (e) {
      problems.push(`[drill ${d.id}] bad FEN: ${(e as Error).message}`);
      continue;
    }
    if (d.goal.type === "convert") {
      const opp = d.userColor === "white" ? "b" : "w";
      const hasMaterial = new Chess(d.fen).board().flat().some((p) => p && p.color === opp && p.type !== "k");
      if (!hasMaterial) problems.push(`[drill ${d.id}] "convert" goal but the opponent already has only a king`);
    }
    const { score, lines } = await evaluate(d.fen, 22, 3);
    const userSign = d.userColor === "white" ? 1 : -1;
    const u = score * userSign;
    const ok = d.expect === "win" ? u > 2 : u > -1;
    if (!ok) problems.push(`[drill ${d.id}] expected ${d.expect} for ${d.userColor}, engine eval ${fmt(score)}`);
    const top = lines.map((l) => `${l.move} ${fmt(l.score)}`).join(", ");
    console.log(`${d.id.padEnd(18)} expect ${d.expect.padEnd(4)} eval ${fmt(score)}  top: ${top}${ok ? "" : "  <-- CHECK"}`);
  }

  sf.terminate();
  console.log(problems.length ? `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}` : "\nAll content checks passed.");
  process.exit(problems.length ? 1 : 0);
}

void main();
