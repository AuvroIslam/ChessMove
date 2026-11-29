// Pictures for the picture tiles, one idea each so no two look alike (docs/DESIGN.md, "Fluid"):
//   Puzzle Run   a jigsaw cut from a chessboard; the missing piece floats above its hole
//   Position Run a balance weighing board A against board B; it tips to the better one
//   Learn        an open book with a lesson board on its page; a page turns
// Drawn here as SVG (no chessboard library), animated in src/styles/fluid.css (".art-*").

/** a 4x4 corner of a board, at (x, y), `s` px a square */
function MiniGrid({ x, y, s, flip = false }: { x: number; y: number; s: number; flip?: boolean }) {
  const cells = [];
  for (let r = 0; r < 4; r++)
    for (let c = 0; c < 4; c++)
      cells.push(<rect key={`${r}${c}`} x={x + c * s} y={y + r * s} width={s} height={s} fill={(r + c + (flip ? 1 : 0)) % 2 ? "#739552" : "#ebecd0"} />);
  return <g>{cells}</g>;
}

/** a jigsaw piece two squares wide: a tab out of its left side and one out of its foot */
const JIG = "M0 0 H44 V44 H28.5 C29.5 50 25 54 22 54 C19 54 14.5 50 15.5 44 H0 V28.5 C-6 29.5 -10 25 -10 22 C-10 19 -6 14.5 0 15.5 Z";

/** Puzzle Run: a jigsaw cut out of a chessboard. The missing piece (a white knight on it) floats
 *  above its hole; pointed at, it drops into place and the board flashes green. */
export function PuzzleArt({ className }: { className?: string }) {
  const s = 22; // a square
  const bx = 34; // the board's corner
  const by = 30;
  const hx = bx + 2 * s; // the hole: files c-d of the top two ranks
  const hy = by;
  const squares = (ox: number, oy: number) => {
    const out = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) out.push(<rect key={`${r}${c}`} x={ox + c * s} y={oy + r * s} width={s} height={s} fill={(r + c) % 2 ? "#739552" : "#ebecd0"} />);
    return out;
  };
  return (
    <svg className={`tile-art puzzle-art ${className ?? ""}`} viewBox="0 0 180 130" aria-hidden="true">
      <defs>
        <clipPath id="pa-board">
          <rect x={bx} y={by} width={4 * s} height={4 * s} rx={8} />
        </clipPath>
        <clipPath id="pa-piece">
          <path d={JIG} />
        </clipPath>
      </defs>
      {/* the board with a piece-shaped hole */}
      <g clipPath="url(#pa-board)" className="pa-board">
        {squares(bx, by)}
        <path d={JIG} transform={`translate(${hx} ${hy})`} className="pa-hole" />
      </g>
      {/* the missing piece, floating */}
      <g className="pa-float" style={{ ["--dx" as string]: "26px", ["--dy" as string]: "-20px" }}>
        <g transform={`translate(${hx} ${hy})`}>
          <g className="pa-piece">
            <g clipPath="url(#pa-piece)">{squares(-2 * s, 0)}</g>
            <path d={JIG} fill="none" stroke="#141312" strokeOpacity={0.55} strokeWidth={1.5} />
            {/* a white knight on its dark square */}
            <g transform="translate(22 0) scale(0.46)" fill="#f1efe8" stroke="#141312" strokeWidth={3.2} strokeLinejoin="round" strokeLinecap="round">
              <path d="M10 44 C10 40.5 13 38 17.5 38 H30.5 C35 38 38 40.5 38 44 Z" />
              <path d="M16 38 C15.5 32 18 28 22.5 25 L14 25.5 C11 25.7 9.5 23 11 20.5 L18.5 10 L21 4 L25.5 8.5 C30 9.5 32.5 12.5 34 16.5 L29.5 19.5 L35.5 23.5 C36 28.5 35 33 32.5 38" />
              <circle cx={20} cy={14.5} r={2} fill="#141312" stroke="none" />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

export function ScaleArt({ className }: { className?: string }) {
  return (
    <svg className={`tile-art scale-art ${className ?? ""}`} viewBox="0 0 180 130" aria-hidden="true">
      {/* the stand */}
      <rect x={60} y={118} width={60} height={9} rx={4.5} fill="#34312d" />
      <rect x={86.5} y={34} width={7} height={88} rx={3.5} fill="#4a4641" />
      {/* the beam and its two pans; the pans stay level while the beam tips */}
      <g className="sa-beam">
        <rect x={22} y={30} width={136} height={7} rx={3.5} fill="#a8a293" />
        {(
          [
            ["a", 30, false],
            ["b", 150, true],
          ] as const
        ).map(([id, hx, flip]) => (
          <g key={id} className={`sa-pan sa-${id}`} style={{ transformOrigin: `${hx}px 33px` }}>
            <line x1={hx} y1={33} x2={hx - 19} y2={78} stroke="#7a7468" strokeWidth={1.6} />
            <line x1={hx} y1={33} x2={hx + 19} y2={78} stroke="#7a7468" strokeWidth={1.6} />
            <MiniGrid x={hx - 16} y={46} s={8} flip={flip} />
            <rect x={hx - 16} y={46} width={32} height={32} rx={3} fill="none" stroke="#141312" strokeOpacity={0.35} />
            <path d={`M${hx - 24} 78 H${hx + 24} C${hx + 22} 88 ${hx - 22} 88 ${hx - 24} 78 Z`} fill="#a8a293" />
            <g transform={`translate(${hx - 11} 86)`}>
              <rect width={22} height={22} rx={6} fill="#141312" />
              <text x={11} y={16} textAnchor="middle" fontSize={15} fontWeight={800} fill="#ebecd0" fontFamily="var(--display)">
                {id.toUpperCase()}
              </text>
            </g>
          </g>
        ))}
      </g>
      <circle cx={90} cy={33} r={7} fill="#d9d5cb" />
      <circle cx={90} cy={33} r={2.6} fill="#4a4641" />
    </svg>
  );
}

export function BookArt({ className }: { className?: string }) {
  const lines = [44, 36, 46, 30, 40, 24];
  return (
    <svg className={`tile-art book-art ${className ?? ""}`} viewBox="0 0 180 130" aria-hidden="true">
      {/* cover */}
      <path d="M90 34 C68 24 38 24 12 32 L12 112 C38 104 68 104 90 116 C112 104 142 104 168 112 L168 32 C142 24 112 24 90 34 Z" fill="#2a4d22" />
      {/* left page: a lesson board with its idea */}
      <path d="M90 32 C70 22 42 22 18 28 L18 106 C42 100 70 100 90 110 Z" fill="#ebecd0" />
      <g transform="rotate(-4 50 62)">
        <MiniGrid x={30} y={42} s={10} />
        <path className="ba-arrow" d="M35 77 L62 50" stroke="rgba(255,170,0,0.95)" strokeWidth={4} strokeLinecap="round" pathLength={1} />
        <path className="ba-head" d="M66 46 L55 49 L63 57 Z" fill="rgba(255,170,0,0.95)" />
      </g>
      {/* right page: the words */}
      <path d="M90 32 C110 22 138 22 162 28 L162 106 C138 100 110 100 90 110 Z" fill="#e2e3c4" />
      {lines.map((w, i) => (
        <rect key={i} className="ba-line" style={{ ["--i" as string]: i }} x={102} y={40 + i * 10} width={w} height={4.5} rx={2.25} fill="#a9ab8e" />
      ))}
      {/* the page that turns */}
      <path className="ba-page" d="M90 32 C110 22 138 22 162 28 L162 106 C138 100 110 100 90 110 Z" fill="#f1f2dc" />
      {/* bookmark */}
      <path d="M144 26 V48 L150 43 L156 48 V25" fill="#ff5a47" />
      <line x1={90} y1={32} x2={90} y2={110} stroke="#141312" strokeOpacity={0.18} strokeWidth={1.5} />
    </svg>
  );
}
