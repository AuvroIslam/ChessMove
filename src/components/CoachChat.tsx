import { useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import { Engine } from "../lib/engine";
import { findLegalSanMentions, formatLine, uciLineToSan } from "../lib/chessUtils";
import { buildContextText, offlineAnswer, streamCoach, type ChatTurn, type CoachContext, type MoveCheck } from "../lib/coach";
import { Markdown } from "./Panels";
import { Icon } from "./Icon";
import { buildLine, parseCoachLines, useLinePreview, type PreviewLine } from "../lib/linePreview";

interface Message {
  role: "user" | "assistant";
  text: string;
  /** Full text sent to the API for user turns (includes position data). */
  apiText?: string;
  fen?: string;
  error?: boolean;
  /** Assistant turns: still streaming (LINE: rows are only parsed once complete). */
  streaming?: boolean;
  /** Assistant turns: what is happening before the first words arrive. */
  status?: string;
  /** Assistant turns: lines the engine produced for moves the student mentioned. */
  engineLines?: PreviewLine[];
  /** User turns asked about the position at the end of an earlier line: that line's title. */
  after?: string;
}

const sameLine = (a: PreviewLine | null | undefined, b: PreviewLine) => Boolean(a && a.startFen === b.startFen && a.sans.join(" ") === b.sans.join(" "));

/** The position at the end of a line. */
function lineEndFen(l: PreviewLine): string {
  const g = new Chess(l.startFen);
  for (const san of l.sans) g.move(san);
  return g.fen();
}

/** Short follow-ups that mean "carry on from the end of that line": "then", "what next?", "and after that?"... */
const FOLLOW_UP =
  /^(?:ok(?:ay)?[,.]?\s+|so\s+|and\s+)?(?:then|then what|what then|and then(?: what)?|next|what(?:'s| is)? next|what next|now what|what now|after that|and after(?: that)?|what after that|continue|go on|keep going|more|what should i do (?:next|then|after that)|what do i do (?:next|then|after that)|and)\s*[?.!]*$/i;
export const isFollowUp = (text: string) => FOLLOW_UP.test(text.trim());

/** "Show on board" buttons for the lines attached to an answer, each with "What next?" to continue from its end. */
function LineButtons({ lines, onContinue }: { lines: PreviewLine[]; onContinue?: (l: PreviewLine) => void }) {
  const preview = useLinePreview();
  if (!preview || !lines.length) return null;
  return (
    <div className="coach-lines">
      {lines.map((l, i) => (
        <div key={i} className="coach-line-row">
          <button className={`coach-line-btn ${sameLine(preview.line, l) ? "active" : ""}`} onClick={() => preview.show(l)} title="Play this line on the board">
            <Icon name="start" size={16} />
            <span className="cl-title">{l.title}</span>
            <span className="cl-moves">{l.sans.join(" ")}</span>
          </button>
          {onContinue && (
            <button className="btn small coach-line-next" onClick={() => onContinue(l)} title="Ask the coach what to do from the end of this line">
              What next?
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** A question sent from outside the chat (e.g. a "Why?" button). `context` overrides parts of getContext() for this question only. */
export interface CoachAsk {
  id: number;
  text: string;
  context?: Partial<CoachContext>;
}

export interface CoachChatProps {
  /** Called at send time so the coach always sees the latest position. */
  getContext: () => CoachContext;
  suggestions?: string[];
  greeting?: string;
  /** Change this to clear the conversation (e.g. a new lesson). */
  resetKey?: string;
  /** Set to send a question from outside. Queued if the coach is still answering. */
  autoAsk?: CoachAsk | null;
}

export function CoachChat({ getContext, suggestions = [], greeting, resetKey, autoAsk }: CoachChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const engineRef = useRef<Engine | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastAuto = useRef<number | null>(null);
  const queued = useRef<CoachAsk | null>(null);
  const preview = useLinePreview();

  // Start Stockfish as soon as the chat exists, so checking a mentioned move doesn't wait for it to boot.
  useEffect(() => {
    engineRef.current = new Engine();
    return () => {
      engineRef.current?.terminate();
      engineRef.current = null;
    };
  }, []);
  useEffect(() => {
    abortRef.current?.abort();
    queued.current = null;
    setMessages([]);
    setBusy(false);
  }, [resetKey]);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages]);
  useEffect(() => {
    if (!autoAsk || autoAsk.id === lastAuto.current) return;
    lastAuto.current = autoAsk.id;
    if (busy) queued.current = autoAsk;
    else void send(autoAsk.text, autoAsk.context);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAsk]);
  useEffect(() => {
    if (!busy && queued.current) {
      const q = queued.current;
      queued.current = null;
      void send(q.text, q.context);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy]);

  /** Engine checks for moves named in the question. Reuses the page's analysis when it already covers the move. */
  async function checkMentionedMoves(text: string, ctx: CoachContext): Promise<MoveCheck[]> {
    const fen = ctx.fen;
    const sans = findLegalSanMentions(text, fen);
    if (!sans.length) return [];
    const out: MoveCheck[] = [];
    for (const san of sans) {
      const known = ctx.analysis?.fen === fen ? ctx.analysis.lines.find((l) => uciLineToSan(fen, l.moves, 1)[0] === san) : undefined;
      if (known) {
        out.push({ san, score: known.score, reply: uciLineToSan(fen, known.moves, 7).slice(1) });
        continue;
      }
      const g = new Chess(fen);
      g.move(san);
      engineRef.current ??= new Engine();
      try {
        // capped so the coach isn't kept waiting: whichever comes first, depth 12 or 0.4 s
        const a = await engineRef.current.analyze(g.fen(), { depth: 12, movetime: 400 });
        const line = a.lines[0];
        if (line) out.push({ san, score: line.score, reply: uciLineToSan(g.fen(), line.moves, 6) });
      } catch {
        /* cancelled */
      }
    }
    return out;
  }

  /** The line a follow-up like "then" refers to: the one on the board if it came from the last answer, else its first line. */
  function lastAnswerLine(): PreviewLine | null {
    const last = [...messages].reverse().find((m) => m.role === "assistant" && !m.error && !m.streaming);
    if (!last?.fen) return null;
    const lines = [...parseCoachLines(last.text, last.fen, false).lines, ...(last.engineLines ?? [])];
    return lines.find((l) => sameLine(preview?.line, l)) ?? lines[0] ?? null;
  }

  async function send(raw: string, override?: Partial<CoachContext>, basis?: PreviewLine | null) {
    const question = raw.trim();
    if (!question || busy) return;
    setInput("");
    setBusy(true);
    let ctx: CoachContext = { ...getContext(), ...override };
    const earlier = messages.filter((m) => !m.error);

    // "then" / "what next?" / the "What next?" button: answer from the END of the line, not from the board.
    const after = basis ?? (isFollowUp(question) ? lastAnswerLine() : null);
    if (after && after.sans.length) {
      setMessages([
        ...earlier,
        { role: "user", text: question, after: after.title },
        { role: "assistant", text: "", streaming: true, status: `Looking at the position after "${after.title}"…` },
      ]);
      const endFen = lineEndFen(after);
      engineRef.current ??= new Engine();
      let analysis = null;
      try {
        analysis = await engineRef.current.analyze(endFen, { multipv: 3, depth: 14, movetime: 1200 });
      } catch {
        /* cancelled: the coach still gets the board and the breakdown */
      }
      ctx = {
        activity: ctx.activity,
        fen: endFen,
        analysis,
        notes: [
          `This is NOT the student's board. It is the position at the END of the line "${after.title}" (${formatLine(after.startFen, after.sans)}) that was shown earlier.`,
          "The student wants to know what happens next from here. Continue from this position and do not repeat any move of that line.",
          ctx.notes,
        ]
          .filter(Boolean)
          .join(" "),
      };
    }

    const mentioned = findLegalSanMentions(question, ctx.fen);
    // show the question right away, with a status while the engine and the coach work
    setMessages([
      ...earlier,
      { role: "user", text: question, fen: ctx.fen, after: after?.title },
      { role: "assistant", text: "", fen: ctx.fen, streaming: true, status: mentioned.length ? `Checking ${mentioned.join(", ")} with the engine…` : "Coach is thinking…" },
    ]);
    const checks = await checkMentionedMoves(question, ctx);
    const engineLines = checks.map((c) => buildLine(`After ${c.san}`, ctx.fen, [c.san, ...c.reply], "engine")).filter((l): l is PreviewLine => Boolean(l));
    const apiText = `${buildContextText(ctx, checks)}\n\nStudent: ${question}`;
    const userMsg: Message = { role: "user", text: question, apiText, fen: ctx.fen, after: after?.title };
    const history = [...earlier, userMsg];
    setMessages([...history, { role: "assistant", text: "", fen: ctx.fen, streaming: true, status: "Coach is thinking…", engineLines }]);

    // Older turns keep only a short reference to their position to save tokens.
    const api: ChatTurn[] = history.map((m, i) => {
      if (m.role === "assistant") return { role: "assistant", content: m.text };
      if (i === history.length - 1) return { role: "user", content: m.apiText ?? m.text };
      return { role: "user", content: `[Earlier position: ${m.fen}]\n${m.text}` };
    });

    const update = (text: string, error = false, streaming = true) =>
      setMessages((ms) => {
        const copy = ms.slice();
        copy[copy.length - 1] = { role: "assistant", text, error, fen: ctx.fen, engineLines, streaming };
        return copy;
      });

    if (offline) {
      update(offlineAnswer(ctx, checks), false, false);
      setBusy(false);
      return;
    }
    const ac = new AbortController();
    abortRef.current = ac;
    let acc = "";
    const res = await streamCoach(
      api,
      (t) => {
        acc += t;
        update(acc);
      },
      ac.signal,
    );
    if (res.error) {
      if (res.offline) {
        setOffline(true);
        update(offlineAnswer(ctx, checks), false, false);
      } else update(res.error, true, false);
    } else update(acc, false, false);
    setBusy(false);
  }

  return (
    <div className="coach">
      <div className="coach-messages" ref={scrollRef}>
        <div className="msg assistant">
          <span className="icon-badge tone-gold" style={{ width: 30, height: 30 }}>
            <Icon name="coach" size={24} />
          </span>
          <div className="bubble">
            <Markdown
              text={
                greeting ??
                "Ask me about this position: why a move is good, what the plan is, or what happens if they play Nf6. I check every move you mention with the engine."
              }
            />
          </div>
        </div>
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === "assistant" && (
              <span className="icon-badge tone-gold" style={{ width: 30, height: 30 }}>
                <Icon name="coach" size={24} />
              </span>
            )}
            <div className={`bubble ${m.error ? "error" : ""}`}>
              {m.role === "assistant" ? (
                <AssistantBody
                  m={m}
                  onContinue={i === messages.length - 1 && !busy ? (l) => void send("What should I do next from here?", undefined, l) : undefined}
                />
              ) : (
                <>
                  {m.after && <span className="msg-after">After: {m.after}</span>}
                  <Markdown text={m.text} />
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {suggestions.length > 0 && messages.length === 0 && (
        <div className="suggestions">
          {suggestions.map((s) => (
            <button key={s} className="chip" disabled={busy} onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="coach-input"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <input className="input" value={input} onChange={(e) => setInput(e.target.value)} placeholder='Ask a question, like "What if Black plays Nf6?"' disabled={busy} />
        <button className="btn primary icon-only" disabled={busy || !input.trim()} aria-label="Send">
          <Icon name="send" />
        </button>
      </form>
      {offline && <div className="muted tiny">The AI coach can't be reached right now, so answers come from the engine.</div>}
    </div>
  );
}

/** An answer: the prose, then "Show on board" buttons for the coach's lines and the engine's lines. */
function AssistantBody({ m, onContinue }: { m: Message; onContinue?: (l: PreviewLine) => void }) {
  const { body, lines } = m.fen && !m.error ? parseCoachLines(m.text, m.fen, Boolean(m.streaming)) : { body: m.text, lines: [] as PreviewLine[] };
  const engine = (m.engineLines ?? []).filter((e) => !lines.some((l) => sameLine(l, e)));
  return (
    <>
      {body ? (
        <Markdown text={body} />
      ) : (
        <span className="coach-status">
          <span className="typing">
            <i />
            <i />
            <i />
          </span>
          {m.status && <span className="muted small">{m.status}</span>}
        </span>
      )}
      {!m.streaming && <LineButtons lines={[...lines, ...engine]} onContinue={onContinue} />}
    </>
  );
}
