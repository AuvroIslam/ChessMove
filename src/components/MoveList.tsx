import { useEffect, useRef, type ReactElement } from "react";
import { CLASS_META, type MoveClass } from "../lib/chessUtils";
import { Icon } from "./Icon";

/** Coloured move-quality badge (book, best, ..., blunder). */
export function ClassBadge({ cls, big = false }: { cls: MoveClass; big?: boolean }) {
  const meta = CLASS_META[cls];
  return (
    <span className={`mv-badge ${big ? "big" : ""}`} style={{ background: meta.color }} title={meta.label}>
      {meta.icon ? <Icon name={meta.icon} size={big ? 16 : 11} strokeWidth={3} /> : meta.symbol}
    </span>
  );
}

const MARKED = new Set<MoveClass>(["book", "inaccuracy", "mistake", "blunder"]);

interface Props {
  sans: string[];
  /** Number of moves currently shown on the board (0 = start position). */
  current: number;
  onSelect?: (ply: number) => void;
  classes?: (MoveClass | null | undefined)[];
  startMoveNumber?: number;
  startsWithBlack?: boolean;
  emptyText?: string;
}

/** The scoresheet: a ruled No. | White | Black grid. Click a move to jump to it. */
export function MoveList({ sans, current, onSelect, classes, startMoveNumber = 1, startsWithBlack = false, emptyText = "No moves yet." }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.querySelector(".mv.active") as HTMLElement | null;
    if (el && ref.current) ref.current.scrollTop = el.offsetTop - ref.current.offsetTop - 40;
  }, [current]);

  const offset = startsWithBlack ? 1 : 0;
  const items: ReactElement[] = [];
  sans.forEach((san, i) => {
    const slot = i + offset;
    const no = startMoveNumber + Math.floor(slot / 2);
    if (slot % 2 === 0) items.push(<span className="mv-no" key={`n${i}`}>{no}.</span>);
    else if (i === 0) items.push(<span className="mv-no ellipsis" key="n0">{no}...</span>);
    const cls = classes?.[i];
    // Only the classes a learner acts on get a badge; best / excellent / good stay plain so the
    // inaccuracies, mistakes and blunders stand out when scanning the list.
    const marked = cls && MARKED.has(cls);
    items.push(
      <button
        key={i}
        className={`mv ${current === i + 1 ? "active" : ""} ${marked ? `cls-${cls}` : ""}`}
        onClick={() => onSelect?.(i + 1)}
        disabled={!onSelect}
        title={cls ? CLASS_META[cls].label : undefined}
      >
        {marked && <ClassBadge cls={cls} />}
        {san}
      </button>,
    );
  });

  return (
    <div className="move-strip" ref={ref}>
      {items.length ? items : <span className="empty">{emptyText}</span>}
    </div>
  );
}

export function NavButtons({ ply, max, setPly }: { ply: number; max: number; setPly: (n: number) => void }) {
  return (
    <>
      <button className="btn icon-only" onClick={() => setPly(0)} disabled={ply === 0} title="Start (Home)" aria-label="Go to start">
        <Icon name="first" />
      </button>
      <button className="btn icon-only" onClick={() => setPly(Math.max(0, ply - 1))} disabled={ply === 0} title="Back (←)" aria-label="Previous move">
        <Icon name="prev" />
      </button>
      <button className="btn icon-only" onClick={() => setPly(Math.min(max, ply + 1))} disabled={ply >= max} title="Forward (→)" aria-label="Next move">
        <Icon name="next" />
      </button>
      <button className="btn icon-only" onClick={() => setPly(max)} disabled={ply >= max} title="End (End)" aria-label="Go to end">
        <Icon name="last" />
      </button>
    </>
  );
}
