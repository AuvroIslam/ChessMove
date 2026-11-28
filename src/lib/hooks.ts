import { useEffect, useRef, useState } from "react";
import { CancelledError, Engine, type Analysis } from "./engine";
import { fetchExplorer, type BandId, type ExplorerResult } from "./explorer";
import { apiUrl } from "./api";

/** One Stockfish worker per call site, terminated on unmount. */
export function useEngine(): Engine | null {
  const [engine, setEngine] = useState<Engine | null>(null);
  useEffect(() => {
    const e = new Engine();
    setEngine(e);
    return () => e.terminate();
  }, []);
  return engine;
}

/** Live, streaming analysis of a position (supersedes previous searches). */
export function useAnalysis(engine: Engine | null, fen: string, opts: { enabled?: boolean; multipv?: number; depth?: number } = {}) {
  const { enabled = true, multipv = 3, depth = 18 } = opts;
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [thinking, setThinking] = useState(false);
  useEffect(() => {
    setAnalysis(null);
    if (!engine || !enabled) {
      setThinking(false);
      return;
    }
    let alive = true;
    let lastPush = 0;
    const timer = setTimeout(() => {
      setThinking(true);
      engine
        .analyze(fen, { depth, multipv, supersede: true }, (a) => {
          const now = performance.now();
          if (alive && a.depth >= 6 && now - lastPush > 120) {
            lastPush = now;
            setAnalysis(a);
          }
        })
        .then((a) => {
          if (alive) {
            setAnalysis(a);
            setThinking(false);
          }
        })
        .catch((e) => {
          if (!(e instanceof CancelledError)) console.error(e);
        });
    }, 120);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [engine, fen, enabled, multipv, depth]);
  return { analysis, thinking };
}

export function useExplorer(fen: string, band: BandId, enabled = true) {
  const [result, setResult] = useState<ExplorerResult | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    fetchExplorer(fen, band).then((r) => {
      if (alive) {
        setResult(r);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [fen, band, enabled]);
  return { result, loading };
}

export interface Health {
  coach: boolean;
  explorer: boolean;
}
let healthPromise: Promise<Health> | null = null;
export function useHealth(): Health | null {
  const [h, setH] = useState<Health | null>(null);
  useEffect(() => {
    healthPromise ??= fetch(apiUrl("/api/health"))
      .then((r) => r.json() as Promise<Health>)
      .catch(() => ({ coach: false, explorer: false }));
    healthPromise.then(setH);
  }, []);
  return h;
}

/** Calls fn on ←/→ (and Home/End) unless the user is typing. */
export function useArrowKeys(handlers: { left?: () => void; right?: () => void; home?: () => void; end?: () => void }) {
  const ref = useRef(handlers);
  ref.current = handlers;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const h = ref.current;
      if (e.key === "ArrowLeft" && h.left) (e.preventDefault(), h.left());
      else if (e.key === "ArrowRight" && h.right) (e.preventDefault(), h.right());
      else if (e.key === "Home" && h.home) (e.preventDefault(), h.home());
      else if (e.key === "End" && h.end) (e.preventDefault(), h.end());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
