// "Show this line on the board": a temporary overlay of a move sequence on the main board.
// The real game is never touched — closing the preview puts the board back exactly as it was.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Chess } from "chess.js";

export interface PreviewLine {
  title: string;
  /** Position the line starts from. */
  startFen: string;
  /** Legal SAN moves from startFen. */
  sans: string[];
  source: "coach" | "engine";
}

interface PreviewStep {
  fen: string;
  from?: string;
  to?: string;
}

/** Replays SAN moves from a position; keeps only the legal prefix. */
export function buildLine(title: string, startFen: string, rawSans: string[], source: PreviewLine["source"]): PreviewLine | null {
  let g: Chess;
  try {
    g = new Chess(startFen);
  } catch {
    return null;
  }
  const sans: string[] = [];
  for (const raw of rawSans) {
    const token = raw.replace(/^\d+\.(\.\.)?/, "").replace(/[!?]+$/, "").trim();
    if (!token || /^\d+\.+$/.test(token)) continue;
    try {
      sans.push(g.move(token).san);
    } catch {
      break; // stop at the first illegal move
    }
  }
  return sans.length ? { title, startFen, sans, source } : null;
}

const LINE_RE = /^\s*LINE:\s*(.+?)\s*\|\s*(.+?)\s*$/;

/**
 * Splits a coach answer into the prose to show and the LINE: entries the coach added
 * (format: "LINE: <title> | <SAN moves>"). Only complete lines are parsed, so this is
 * safe to call while the answer is still streaming.
 */
export function parseCoachLines(text: string, fen: string, streaming: boolean): { body: string; lines: PreviewLine[] } {
  const rows = text.split("\n");
  const keep: string[] = [];
  const lines: PreviewLine[] = [];
  rows.forEach((row, i) => {
    const complete = !streaming || i < rows.length - 1;
    const m = row.match(LINE_RE);
    if (m) {
      if (complete) {
        const line = buildLine(m[1].replace(/\*\*/g, ""), fen, m[2].split(/\s+/), "coach");
        if (line) lines.push(line);
      }
      return; // never show the raw LINE: text
    }
    // hide a LINE: row that is still being streamed
    if (streaming && i === rows.length - 1 && /^\s*L(I(N(E(:.*)?)?)?)?$/.test(row)) return;
    keep.push(row);
  });
  return { body: keep.join("\n").trim(), lines };
}

interface LinePreviewApi {
  line: PreviewLine | null;
  /** Number of line moves currently played on the preview board (0 = start position). */
  index: number;
  playing: boolean;
  show: (line: PreviewLine) => void;
  close: () => void;
  setIndex: (n: number) => void;
  setPlaying: (p: boolean) => void;
  steps: PreviewStep[];
}

const LinePreviewContext = createContext<LinePreviewApi | null>(null);

export function LinePreviewProvider({ children }: { children: ReactNode }) {
  const [line, setLine] = useState<PreviewLine | null>(null);
  const [index, setIndexRaw] = useState(0);
  const [playing, setPlaying] = useState(false);
  const timer = useRef<number | null>(null);

  const steps = useMemo<PreviewStep[]>(() => {
    if (!line) return [];
    const g = new Chess(line.startFen);
    const out: PreviewStep[] = [{ fen: g.fen() }];
    for (const san of line.sans) {
      const m = g.move(san);
      out.push({ fen: g.fen(), from: m.from, to: m.to });
    }
    return out;
  }, [line]);

  const setIndex = useCallback(
    (n: number) => {
      setIndexRaw(Math.max(0, Math.min(steps.length - 1, n)));
    },
    [steps.length],
  );

  const show = useCallback((l: PreviewLine) => {
    setLine(l);
    setIndexRaw(0);
    setPlaying(true);
  }, []);

  const close = useCallback(() => {
    setLine(null);
    setIndexRaw(0);
    setPlaying(false);
  }, []);

  // Auto-play: one move every 0.9s until the end of the line.
  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (!line || !playing) return;
    if (index >= steps.length - 1) {
      setPlaying(false);
      return;
    }
    timer.current = window.setTimeout(() => setIndexRaw((i) => i + 1), index === 0 ? 450 : 900);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [line, playing, index, steps.length]);

  // Esc closes the preview; ← / → step through it (captured so the game underneath doesn't move).
  useEffect(() => {
    if (!line) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        e.stopImmediatePropagation();
        setPlaying(false);
        setIndexRaw((i) => Math.max(0, Math.min(steps.length - 1, i + (e.key === "ArrowLeft" ? -1 : 1))));
      } else return;
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [line, close, steps.length]);

  const api = useMemo(() => ({ line, index, playing, show, close, setIndex, setPlaying, steps }), [line, index, playing, show, close, setIndex, steps]);
  return <LinePreviewContext.Provider value={api}>{children}</LinePreviewContext.Provider>;
}

/** The preview API, or null when the component isn't inside a board page. */
export function useLinePreview() {
  return useContext(LinePreviewContext);
}

/** What the main board should display while a preview is open (null = show the real game). */
export function usePreviewBoard() {
  const p = useContext(LinePreviewContext);
  if (!p || !p.line || !p.steps.length) return null;
  const step = p.steps[p.index];
  const next = p.steps[p.index + 1];
  return {
    fen: step.fen,
    lastMove: step.from && step.to ? ([step.from, step.to] as [string, string]) : null,
    nextMove: next?.from && next?.to ? ([next.from, next.to] as [string, string]) : null,
  };
}
