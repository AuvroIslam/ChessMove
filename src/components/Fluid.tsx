// Building blocks of PeakChess's "fluid" look (docs/DESIGN.md, "Fluid"): the horse mascot, tilted
// art boards whose arrows draw themselves, progress rings and numbers that count up.
// Styles: src/styles/fluid.css.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { MiniBoard } from "./MiniBoard";
import { GLINTS, HEAD, MANE, NOSTRILS, QUIFF, SHADES, SHADES_GAP } from "./icons/coach";

const reducedMotion = () =>
  typeof window !== "undefined" && (document.documentElement.dataset.motion === "reduced" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);

/* ------------------------------------------------------------------ mascot */

/** The coach: the knight in sunglasses. It floats gently; its lenses catch the light when pointed at. */
export function Mascot({ size = 48, float = true, className, style }: { size?: number; float?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <span className={`mascot ${float ? "floating" : ""} ${className ?? ""}`} style={{ width: size, height: size, ...style }} aria-hidden="true">
      <svg viewBox="0 0 48 48" width={size} height={size}>
        <g transform="translate(-5.7 1.1) scale(1.4)">
          <path d={MANE} className="m-body" />
          <path d={QUIFF} className="m-body" />
          <path d={`${HEAD} ${SHADES_GAP} ${NOSTRILS}`} fillRule="evenodd" className="m-body" />
          <path d={SHADES} className="m-shades" strokeWidth={1.1} strokeLinejoin="round" />
          <path d={GLINTS} className="m-glints" />
        </g>
      </svg>
    </span>
  );
}

/* ------------------------------------------------------------------ art boards */

/** Square name -> centre in board units (0..8), white at the bottom. */
function centre(sq: string): [number, number] {
  const f = sq.charCodeAt(0) - 97;
  const r = Number(sq[1]);
  return [f + 0.5, 8 - r + 0.5];
}

export interface ArtArrow {
  from: string;
  to: string;
  /** "best" green (default), "idea" orange */
  tone?: "best" | "idea";
}

/**
 * A real position as card art: a board bigger than its card, tilted and cut off by the card's edge.
 * Its arrows draw themselves when the card is pointed at (or at once, `drawn`). Marked squares glow.
 */
export function ArtBoard({
  fen,
  size = 240,
  tilt = -8,
  arrows = [],
  marks = [],
  spots = [],
  drawn = false,
  view,
  className,
  style,
  children,
}: {
  fen: string;
  /** width in px (of the window when `view` is set) */
  size?: number;
  tilt?: number;
  arrows?: ArtArrow[];
  /** red squares: what's attacked */
  marks?: string[];
  /** green squares: where a piece is heading */
  spots?: string[];
  drawn?: boolean;
  /** show only this window of the board, corner squares top-left and bottom-right, e.g. ["b7", "g3"] */
  view?: [string, string];
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  // a window onto the board: the squares that tell the story, big enough to read
  let frame: CSSProperties = { width: size, height: size };
  let inner: CSSProperties | undefined;
  if (view) {
    const [tl, br] = view;
    const f0 = tl.charCodeAt(0) - 97;
    const f1 = br.charCodeAt(0) - 97;
    const r0 = Number(tl[1]);
    const r1 = Number(br[1]);
    const sq = size / (f1 - f0 + 1);
    frame = { width: size, height: sq * (r0 - r1 + 1) };
    inner = { position: "absolute", width: sq * 8, height: sq * 8, left: -f0 * sq, top: -(8 - r0) * sq };
  }
  const board = (
    <>
      <MiniBoard fen={fen} art />
      {(arrows.length > 0 || marks.length > 0 || spots.length > 0) && (
        <svg className="art-overlay" viewBox="0 0 8 8" preserveAspectRatio="none">
          {marks.map((m) => {
            const [x, y] = centre(m);
            return <rect key={m} className="art-mark" x={x - 0.5} y={y - 0.5} width={1} height={1} />;
          })}
          {spots.map((m) => {
            const [x, y] = centre(m);
            return <rect key={m} className="art-spot" x={x - 0.5} y={y - 0.5} width={1} height={1} />;
          })}
          {arrows.map((a, i) => {
            const [x1, y1] = centre(a.from);
            const [x2, y2] = centre(a.to);
            const len = Math.hypot(x2 - x1, y2 - y1);
            const ux = (x2 - x1) / len;
            const uy = (y2 - y1) / len;
            // the shaft stops at the head's base; the head is a triangle at the target square
            const hx = x2 - ux * 0.42;
            const hy = y2 - uy * 0.42;
            const px = -uy * 0.24;
            const py = ux * 0.24;
            return (
              <g key={i} className={`art-arrow ${a.tone ?? "best"}`} style={{ ["--len" as string]: len, ["--i" as string]: i }}>
                <line x1={x1} y1={y1} x2={hx} y2={hy} pathLength={1} />
                <polygon points={`${x2 - ux * 0.08},${y2 - uy * 0.08} ${hx + px},${hy + py} ${hx - px},${hy - py}`} />
              </g>
            );
          })}
        </svg>
      )}
    </>
  );
  return (
    <div
      className={`art-board ${drawn ? "drawn" : ""} ${view ? "windowed" : ""} ${className ?? ""}`}
      style={{ ...frame, ["--tilt" as string]: `${tilt}deg`, ...style }}
      aria-hidden="true"
    >
      {view ? (
        <div className="art-window">
          <div className="art-inner" style={inner}>
            {board}
          </div>
        </div>
      ) : (
        board
      )}
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ numbers */

/** Counts from 0 up to `value` once it first shows (about 0.7 s), then follows it. */
export function useCountUp(value: number, ms = 700): number {
  const [shown, setShown] = useState(() => (reducedMotion() ? value : 0));
  const from = useRef(shown);
  useEffect(() => {
    if (reducedMotion()) return setShown(value);
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms);
      const eased = 1 - Math.pow(1 - k, 3);
      const v = Math.round(a + (value - a) * eased);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export function CountUp({ value, className }: { value: number; className?: string }) {
  const v = useCountUp(value);
  return <span className={`num ${className ?? ""}`}>{v}</span>;
}

/** A progress ring (0..1) with something in the middle. The fill sweeps in when it first shows. */
export function Ring({ value, size = 56, stroke = 5, children, tone = "green" }: { value: number; size?: number; stroke?: number; children?: ReactNode; tone?: "green" | "gold" }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <span className={`ring ${tone}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        <circle
          className="ring-fill"
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          strokeDasharray={c}
          style={{ ["--off" as string]: c * (1 - v), ["--c" as string]: c }}
        />
        {v > 0 && <circle className="ring-dot" cx={size / 2 + r * Math.sin(v * 2 * Math.PI)} cy={size / 2 - r * Math.cos(v * 2 * Math.PI)} r={stroke * 0.75} />}
      </svg>
      <span className="ring-mid">{children}</span>
    </span>
  );
}

/** "Good morning" / "Good afternoon" / "Good evening" by the player's clock. */
export function greeting(d = new Date()): string {
  const h = d.getHours();
  if (h < 5) return "Up late";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/* ------------------------------------------------------------------ segmented switch */

/** A choice of two or three with a thumb that slides to the picked one (".seg" in fluid.css). */
export function Seg<T extends string>({
  value,
  options,
  onPick,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onPick: (v: T) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ x: number; w: number } | null>(null);
  const index = options.findIndex((o) => o.value === value);
  useLayoutEffect(() => {
    const el = ref.current?.querySelectorAll<HTMLElement>("button")[index];
    if (!el) return;
    const place = () => setThumb({ x: el.offsetLeft - 4, w: el.offsetWidth });
    place();
    const ro = new ResizeObserver(place);
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, [index]);
  return (
    <div className={`seg ${className ?? ""}`} role="radiogroup" aria-label={label} ref={ref}>
      {thumb && <span className="seg-thumb" style={{ width: thumb.w, transform: `translateX(${thumb.x}px)` }} aria-hidden />}
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onPick(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
