import "../styles/pages/home.css";
import "../styles/pages/play-review.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Chess, type Square } from "chess.js";
import type { Arrow } from "react-chessboard";
import { ARROW, Board } from "../components/Board";
import { EvalBar } from "../components/EvalBar";
import { ClassBadge, MoveList, NavButtons } from "../components/MoveList";
import { Markdown } from "../components/Panels";
import { CoachSheet, Note, Panel, PanelHead, Workspace } from "../components/Workspace";
import { Icon } from "../components/Icon";
import { ArtBoard, Mascot, Seg } from "../components/Fluid";
import { GameRows, reviewLabel } from "../components/ImportedGames";
import { LookalikeHint } from "../components/LookalikeHint";
import { BestMoveSwitch } from "../components/BestMoveSwitch";
import { useSettings } from "../lib/settings";
import { checkPlayer, fetchLinkedGames, getLinked, ImportError, linkedSites, setLinked, SITE_LABEL, useLinked, type GameSite, type ImportedGame, type Linked } from "../lib/gameImport";
import type { CoachAsk } from "../components/CoachChat";
import type { CoachContext } from "../lib/coach";
import { useAnalysis, useArrowKeys, useEngine } from "../lib/hooks";
import { CancelledError, type Analysis, type Score } from "../lib/engine";
import {
  CLASS_META,
  classify,
  formatLine,
  formatScore,
  moveAccuracy,
  scoreToCp,
  uciLineToSan,
  winLoss,
  winPercent,
  type MoveClass,
} from "../lib/chessUtils";
import { bookMoves } from "../lib/explorer";
import { complete } from "../lib/progress";
import { playMoveSound, sounds } from "../lib/sound";
import { AuthButtons } from "../components/AuthButtons";

const SAMPLE_PGN = `[Event "Paris Opera (sample game)"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Date "1858.??.??"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7
8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7
14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

interface ReviewedMove {
  san: string;
  from: string;
  to: string;
  color: "w" | "b";
  fenBefore: string;
  fenAfter: string;
  cls: MoveClass;
  loss: number;
  bestUci: string | null;
  bestLine: string[];
  scoreAfter: Score;
}

interface Review {
  headers: Record<string, string>;
  startFen: string;
  moves: ReviewedMove[];
  scores: Score[]; // per position, index 0 = start
  accuracy: { w: number; b: number };
  /** the side of the player whose game this is, when known (imported games, games played here) */
  mySide?: "w" | "b";
}

const IS_ERROR = (c: MoveClass) => c === "inaccuracy" || c === "mistake" || c === "blunder";

// the hero's picture: Morphy's Opera game one move before the queen sacrifice
const HERO_FEN = "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16";

interface Pending {
  pgn: string;
  side?: "w" | "b";
  /** what's being reviewed, for the progress line: "your game vs Magnus" */
  label: string;
}

export function ReviewPage() {
  const location = useLocation();
  // a game sent here from elsewhere (a finished game on /play, a linked game on the profile)
  const sent = location.state as { pgn?: string; side?: "w" | "b"; label?: string } | null;
  const incoming = sent?.pgn;
  const linked = useLinked();
  const sites = linkedSites(linked);
  // start on a linked site (Chess.com first), with its username filled in
  const [site, setSite] = useState<GameSite>(() => (getLinked().lichess && !getLinked().chesscom ? "lichess" : "chesscom"));
  const [user, setUser] = useState(() => getLinked()[getLinked().lichess && !getLinked().chesscom ? "lichess" : "chesscom"] ?? "");
  const [games, setGames] = useState<ImportedGame[] | null>(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState("");
  const [showPaste, setShowPaste] = useState(!!incoming);
  const [pgn, setPgn] = useState(incoming ?? "");
  const [depth, setDepth] = useState(12);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [checkProgress, setCheckProgress] = useState("");
  const [pending, setPending] = useState<Pending | null>(incoming ? { pgn: incoming, side: sent?.side, label: sent?.label ?? "your game" } : null);
  const [reviewing, setReviewing] = useState("");
  const engine = useEngine();
  const runId = useRef(0);
  const fetchId = useRef(0);
  const pageRef = useRef<HTMLDivElement>(null);

  // a game picked before the engine had loaded starts as soon as it has
  useEffect(() => {
    if (!engine || !pending || progress !== null || review) return;
    setPending(null);
    void analyze(pending.pgn, pending.side, pending.label);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, pending]);

  // linked accounts: their games come in as soon as the page opens
  useEffect(() => {
    if (linkedSites(getLinked()).length && !incoming) void loadLinked(getLinked());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function loadLinked(l: Linked) {
    const id = ++fetchId.current;
    setFetching(true);
    setFetchError("");
    const { games: list, errors } = await fetchLinkedGames(l);
    if (id !== fetchId.current) return;
    setGames(list);
    setFetchError(errors.length ? errors.join(" ") : list.length ? "" : "No finished games found on your linked accounts yet.");
    setFetching(false);
  }

  /** "Get my games": check the name, link it (this device), then load every linked account */
  async function getMyGames() {
    const id = ++fetchId.current;
    setFetching(true);
    setFetchError("");
    try {
      const name = await checkPlayer(site, user);
      if (id !== fetchId.current) return;
      setLinked(site, name);
      setUser(name);
      await loadLinked(getLinked());
    } catch (e) {
      if (id !== fetchId.current) return;
      setFetchError(e instanceof ImportError ? e.message : `Something went wrong getting the games (${String(e)}). Try again.`);
      setFetching(false);
    }
  }

  function start(p: Pending) {
    setError("");
    // the progress shows in the card at the top
    pageRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    if (engine) void analyze(p.pgn, p.side, p.label);
    else setPending(p);
  }

  function pickGame(g: ImportedGame) {
    start({ pgn: g.pgn, side: g.mySide, label: reviewLabel(g) });
  }

  async function analyze(text: string, side?: "w" | "b", label = "your game") {
    if (!engine) return;
    setError("");
    const g = new Chess();
    try {
      g.loadPgn(text.trim());
    } catch (e) {
      setError(`Couldn't read that PGN (${(e as Error).message}). Check that you copied the whole game, including the moves, and try again.`);
      return;
    }
    const verbose = g.history({ verbose: true });
    if (!verbose.length) {
      setError("That PGN has no moves. Paste a game that includes its move list.");
      return;
    }
    const headers = g.getHeaders();
    const startFen = verbose[0].before;
    const fens = [startFen, ...verbose.map((m) => m.after)];
    const my = ++runId.current;
    setReview(null);
    setReviewing(label);
    setCheckProgress("");
    setProgress(0);
    const results: Analysis[] = [];
    try {
      for (let i = 0; i < fens.length; i++) {
        results.push(await engine.analyze(fens[i], { depth }));
        if (my !== runId.current) return;
        setProgress((i + 1) / fens.length);
      }
      // Second pass: shallow searches sometimes miss deep tactics (e.g. a queen sacrifice
      // that mates), so double-check every flagged move at a greater depth.
      const flagged = new Set<number>();
      const sc = (i: number) => results[i].lines[0]?.score ?? { type: "cp" as const, value: 0 };
      verbose.forEach((m, i) => {
        const cls = classify(winLoss(sc(i), sc(i + 1), m.color), m.from + m.to + (m.promotion ?? "") === results[i].bestMove);
        if (IS_ERROR(cls)) {
          flagged.add(i);
          flagged.add(i + 1);
        }
      });
      let done = 0;
      for (const i of flagged) {
        results[i] = await engine.analyze(fens[i], { depth: depth + 5 });
        if (my !== runId.current) return;
        setProgress(0.999);
        setCheckProgress(`Double-checking the critical moments… ${++done}/${flagged.size}`);
      }
    } catch (e) {
      if (!(e instanceof CancelledError)) setError(`The engine stopped before it finished (${String(e)}). Try again.`);
      if (my === runId.current) {
        setProgress(null);
        setCheckProgress("");
      }
      return;
    }
    setCheckProgress("");
    const scores = results.map((r) => r.lines[0]?.score ?? { type: "cp" as const, value: 0 });
    let inBook = true;
    const moves: ReviewedMove[] = verbose.map((m, i) => {
      const before = results[i];
      const loss = winLoss(scores[i], scores[i + 1], m.color);
      const playedUci = m.from + m.to + (m.promotion ?? "");
      let cls = classify(loss, playedUci === before.bestMove);
      if (inBook && i < 24 && bookMoves(m.before).some((b) => b.san === m.san && !b.bad) && loss < 6) cls = "book";
      else inBook = false;
      return {
        san: m.san,
        from: m.from,
        to: m.to,
        color: m.color,
        fenBefore: m.before,
        fenAfter: m.after,
        cls,
        loss,
        bestUci: before.bestMove,
        bestLine: uciLineToSan(m.before, before.lines[0]?.moves ?? [], 6),
        scoreAfter: scores[i + 1],
      };
    });
    const acc = (c: "w" | "b") => {
      const own = moves.filter((m) => m.color === c);
      return own.length ? own.reduce((s, m) => s + moveAccuracy(m.loss), 0) / own.length : 0;
    };
    const mySide = side ?? (headers.Black === "You" ? "b" : headers.White === "You" ? "w" : undefined);
    setReview({ headers, startFen, moves, scores, accuracy: { w: acc("w"), b: acc("b") }, mySide });
    setProgress(null);
    complete("review:first", 25);
    sounds.success();
  }

  if (review) return <ReviewView review={review} onBack={() => setReview(null)} />;

  const busy = progress !== null || pending !== null;
  const pct = Math.round((progress ?? 0) * 100);
  const list = games ?? [];
  const isLinked = !!linked[site] && linked[site]!.toLowerCase() === user.trim().toLowerCase();

  return (
    <div className="page rv-input-page" ref={pageRef}>
      <div className="rv-hub rise">
        <div className="hub-head">
          <Mascot size={52} />
          <div>
            <h1>Game review</h1>
            <p>Bring in your games and the engine goes through every move with you.</p>
          </div>
          <AuthButtons />
        </div>

        <section className="fcard brand rv-hero">
          <div className="rv-hero-text">
            <h2 className="rv-hero-title">Review your games, free</h2>
            <p className="rv-hero-lead">Stockfish marks every move from best to blunder, then lets you retry your mistakes. No limits.</p>
            {busy ? (
              <div className="rv-busy" role="status">
                <b>{progress === null ? "Loading the engine…" : `Reviewing ${reviewing}`}</b>
                <div className="rv-progress-bar">
                  <span style={{ width: `${pct}%` }} />
                </div>
                <span>{checkProgress || `Checking every move… ${pct}%`}</span>
              </div>
            ) : (
              <>
                <Seg
                  value={site}
                  label="Where you play"
                  className="rv-sites"
                  options={[
                    { value: "chesscom", label: "Chess.com" },
                    { value: "lichess", label: "Lichess" },
                  ]}
                  onPick={(s) => {
                    setSite(s);
                    setUser(linked[s] ?? "");
                    setFetchError("");
                  }}
                />
                <form
                  className="rv-find"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (isLinked) void loadLinked(linked);
                    else void getMyGames();
                  }}
                >
                  <input
                    className="input rv-user"
                    value={user}
                    onChange={(e) => setUser(e.target.value)}
                    placeholder={`Your ${SITE_LABEL[site]} username`}
                    aria-label={`Your ${SITE_LABEL[site]} username`}
                    autoComplete="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    maxLength={30}
                  />
                  <button className="btn primary big rv-get" disabled={!user.trim() || fetching}>
                    {fetching ? "Finding games…" : isLinked ? "Refresh" : "Get my games"}
                  </button>
                </form>
                <div className="rv-hero-foot">
                  <button type="button" className="rv-paste-link" onClick={() => setShowPaste((v) => !v)} aria-expanded={showPaste}>
                    Or paste a PGN
                  </button>
                  <label className="rv-depth" title="Deeper is more accurate but slower">
                    <Icon name="settings" size={15} />
                    <select className="select" value={depth} onChange={(e) => setDepth(Number(e.target.value))} aria-label="Analysis depth">
                      <option value={10}>Fast</option>
                      <option value={12}>Normal</option>
                      <option value={15}>Deep</option>
                    </select>
                  </label>
                </div>
              </>
            )}
          </div>
          <div className="rv-hero-art" aria-hidden="true">
            <ArtBoard fen={HERO_FEN} size={270} tilt={7} arrows={[{ from: "b3", to: "b8" }]} marks={["e8"]} drawn className="rv-hero-board">
              <span className="rv-hero-tag">!!</span>
            </ArtBoard>
          </div>
        </section>

        {fetchError && (
          <Note tone="bad" icon="warning" title="Couldn't get the games">
            <span className="small">{fetchError}</span>
          </Note>
        )}
        {!fetching &&
          sites.map((s) => (
            <LookalikeHint
              key={s}
              site={s}
              name={linked[s]}
              onUse={(n) => {
                setLinked(s, n);
                if (s === site) setUser(n);
                void loadLinked(getLinked());
              }}
            />
          ))}
        {error && !showPaste && (
          <Note tone="bad" icon="warning" title="Couldn't review this game">
            <span className="small">{error}</span>
          </Note>
        )}

        {showPaste && (
          <section className="fcard rv-paste">
            <div className="fhead">
              <h2 className="fcard-title">Paste a game</h2>
              <span className="muted small">PGN from any app</span>
            </div>
            <textarea
              className="rv-pgn"
              value={pgn}
              onChange={(e) => setPgn(e.target.value)}
              placeholder={"Paste PGN here, e.g.\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 ..."}
              spellCheck={false}
              disabled={busy}
              aria-label="Game in PGN format"
            />
            {error && (
              <Note tone="bad" icon="warning" title="Couldn't analyze this game">
                <span className="small">{error}</span>
              </Note>
            )}
            <div className="rv-input-actions">
              <button className="btn primary" onClick={() => start({ pgn, label: "your game" })} disabled={!pgn.trim() || busy}>
                <Icon name="review" /> Analyze game
              </button>
              <button className="btn ghost" onClick={() => setPgn(SAMPLE_PGN)} disabled={busy}>
                <Icon name="openings" size={16} /> Load a sample game
              </button>
            </div>
          </section>
        )}

        {(fetching || list.length > 0) && (
          <section className="rv-games-wrap">
            <div className="fhead">
              <h2 className="fcard-title">Your recent games</h2>
              <span className="rv-linked">
                {sites.map((s) => (
                  <span key={s} className="rv-linked-chip" title={`Linked ${SITE_LABEL[s]} account`}>
                    <span className={`rv-site-dot ${s}`} />
                    {linked[s]}
                  </span>
                ))}
                <Link to="/settings/accounts" className="rv-manage">
                  Manage
                </Link>
              </span>
            </div>
            <GameRows games={list} loading={fetching} onPick={pickGame} disabled={busy} showSite={sites.length > 1} />
          </section>
        )}
      </div>
    </div>
  );
}

const PLURAL = { inaccuracy: "inaccuracies", mistake: "mistakes", blunder: "blunders" } as const;

// ---------------------------------------------------------------------------

function EvalGraph({ scores, current, onSelect, moves }: { scores: Score[]; current: number; onSelect: (i: number) => void; moves: ReviewedMove[] }) {
  const W = 600;
  const H = 110;
  const n = scores.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (s: Score) => H - (winPercent(s) / 100) * H;
  const pts = scores.map((s, i) => `${x(i)},${y(s)}`).join(" ");
  return (
    <svg
      className="rv-graph"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label="Evaluation graph. Click to jump to a move."
      onClick={(e) => {
        const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
        onSelect(Math.round(((e.clientX - r.left) / r.width) * (n - 1)));
      }}
    >
      <rect x={0} y={0} width={W} height={H} className="rv-graph-bg" />
      <polygon points={`0,${H} ${pts} ${W},${H}`} className="rv-graph-white" />
      <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="rv-graph-mid" />
      {moves.map((m, i) =>
        m.cls === "blunder" || m.cls === "mistake" ? (
          <circle key={i} cx={x(i + 1)} cy={y(scores[i + 1])} r={4.5} fill={CLASS_META[m.cls].color} stroke="#222" strokeWidth={1} />
        ) : null,
      )}
      <line x1={x(current)} x2={x(current)} y1={0} y2={H} className="rv-graph-cursor" />
    </svg>
  );
}

function ReviewView({ review, onBack }: { review: Review; onBack: () => void }) {
  const [ply, setPlyRaw] = useState(0);
  const [orientation, setOrientation] = useState<"white" | "black">(review.mySide === "b" ? "black" : "white");
  const [retry, setRetryRaw] = useState<{ fen: string; result?: string; ok?: boolean; from?: string; to?: string } | null>(null);
  const { showBest } = useSettings();
  /** "What if": the player's own moves from game position `ply` (a side line; the game is untouched). */
  const [whatIf, setWhatIf] = useState<{ ply: number; moves: { san: string; from: string; to: string; fen: string }[] } | null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [autoAsk, setAutoAsk] = useState<CoachAsk | null>(null);
  const checker = useEngine();
  /** Bumped whenever a retry starts or ends, so a slow engine check can't revive an old retry. */
  const retryId = useRef(0);
  const setRetry = (r: typeof retry) => {
    retryId.current++;
    setRetryRaw(r);
    if (r) setWhatIf(null);
  };
  const max = review.moves.length;
  const setPly = (n: number) => {
    setRetry(null);
    setWhatIf(null);
    setPlyRaw(Math.max(0, Math.min(max, n)));
  };
  useArrowKeys({ left: () => setPly(ply - 1), right: () => setPly(ply + 1), home: () => setPly(0), end: () => setPly(max) });

  const move = ply > 0 ? review.moves[ply - 1] : null;
  const gameFen = ply === 0 ? review.startFen : review.moves[ply - 1].fenAfter;
  const whatIfFen = whatIf ? (whatIf.moves.at(-1)?.fen ?? gameFen) : null;
  const fen = retry ? retry.fen : (whatIfFen ?? gameFen);
  // the engine follows a what-if line live
  const { analysis: wiRaw, thinking: wiThinking } = useAnalysis(checker, whatIfFen ?? gameFen, { enabled: Boolean(whatIf), multipv: 1, depth: 16 });
  const wi = whatIf && wiRaw && wiRaw.fen === whatIfFen ? wiRaw : null;
  const wiBestUci = wi?.lines[0]?.moves[0] ?? wi?.bestMove ?? null;
  const wiBestSan = wiBestUci && whatIfFen ? uciLineToSan(whatIfFen, [wiBestUci])[0] : undefined;
  const score = retry ? null : whatIf ? (wi?.lines[0]?.score ?? null) : review.scores[ply];
  // the engine's best move in the game position on the board (what to play next)
  const nextBest = !whatIf && !retry && ply < max ? review.moves[ply] : null;
  const nextBestSan = nextBest?.bestLine[0];
  const classes = review.moves.map((m) => m.cls);

  const counts = useMemo(() => {
    const c: Record<"w" | "b", Partial<Record<MoveClass, number>>> = { w: {}, b: {} };
    for (const m of review.moves) c[m.color][m.cls] = (c[m.color][m.cls] ?? 0) + 1;
    return c;
  }, [review]);
  const mistakeCount = review.moves.filter((m) => IS_ERROR(m.cls)).length;
  const nextMistakeIdx = review.moves.findIndex((m, idx) => idx >= ply && IS_ERROR(m.cls));

  const arrows: Arrow[] = [];
  const arrow = (u: string | null | undefined) => {
    if (u) arrows.push({ startSquare: u.slice(0, 2), endSquare: u.slice(2, 4), color: ARROW.best });
  };
  if (whatIf) {
    if (showBest) arrow(wiBestUci);
  } else if (!retry) {
    // switch on: the best move here (what to play next); off: after a mistake, what should have been played
    if (showBest) arrow(nextBest?.bestUci);
    else if (move && move.cls !== "best" && move.cls !== "book") arrow(move.bestUci);
  }

  /** A move on the board outside a retry starts or extends a what-if line from the shown position. */
  function onWhatIfMove(from: Square, to: Square, promotion?: string) {
    const g = new Chess(fen);
    let san: string;
    try {
      san = g.move({ from, to, promotion }).san;
    } catch {
      return false;
    }
    playMoveSound(san);
    const entry = { san, from, to, fen: g.fen() };
    setWhatIf((w) => (w ? { ...w, moves: [...w.moves, entry] } : { ply, moves: [entry] }));
    return true;
  }
  function undoWhatIf() {
    setWhatIf((w) => (w && w.moves.length > 1 ? { ...w, moves: w.moves.slice(0, -1) } : null));
  }

  function nextMistake() {
    if (nextMistakeIdx >= 0) setPly(nextMistakeIdx + 1);
  }

  /** Checks a retry move. Returns false (board snaps back) if it isn't legal or a retry isn't waiting. */
  function onRetryMove(from: Square, to: Square, promotion?: string) {
    if (!retry || !move || retry.from) return false;
    const g = new Chess(retry.fen);
    let san: string;
    try {
      san = g.move({ from, to, promotion }).san;
    } catch {
      return false;
    }
    playMoveSound(san);
    const fenAfter = g.fen();
    const placed = { fen: fenAfter, from, to };
    setRetry({ ...placed, result: "Checking your move…" });
    const id = retryId.current;
    const failed = () => {
      if (id === retryId.current) setRetryRaw({ ...placed, ok: false, result: "Couldn't check that move right now. Press Try again." });
    };
    if (!checker) {
      failed();
      return true;
    }
    checker
      .analyze(fenAfter, { depth: 13 })
      .then((a) => {
        if (id !== retryId.current) return; // the user moved on
        const after = a.lines[0]?.score ?? { type: "cp" as const, value: 0 };
        const loss = winLoss(review.scores[ply - 1], after, move.color);
        const ok = loss < 6 || scoreToCp(after) * (move.color === "w" ? 1 : -1) >= scoreToCp(review.scores[ply - 1]) * (move.color === "w" ? 1 : -1) - 40;
        if (ok) sounds.success();
        else sounds.wrong();
        setRetryRaw({
          ...placed,
          ok,
          result: ok
            ? `**${san}** keeps the position at ${formatScore(after)}, instead of ${formatScore(move.scoreAfter)} after ${move.san}. Well found.`
            : `**${san}** gives ${formatScore(after)}, which is still not the best. The engine wanted **${move.bestLine[0] ?? "?"}**.`,
        });
      })
      .catch(failed);
    return true;
  }

  const meta = move ? CLASS_META[move.cls] : null;
  const name = (c: "w" | "b") => (c === "w" ? review.headers.White : review.headers.Black) || (c === "w" ? "White" : "Black");
  const moveNo = move ? `${Math.ceil(ply / 2)}${move.color === "w" ? "." : "..."}` : "";
  const sideToMove = move?.color === "w" ? "White" : "Black";

  function coachContext(): CoachContext {
    return {
      activity: `Reviewing a finished game (${name("w")} vs ${name("b")}) to find mistakes`,
      fen: move ? move.fenBefore : review.startFen,
      startFen: review.startFen,
      moves: review.moves.slice(0, Math.max(0, ply - 1)).map((m) => m.san),
      notes: move
        ? `The position shown is BEFORE ${moveNo} ${move.san}. That move was classified "${CLASS_META[move.cls].label}" (win chance lost: ${move.loss.toFixed(1)}%). Eval after it: ${formatScore(move.scoreAfter)} (before: ${formatScore(review.scores[ply - 1])}). Engine's best move instead: ${move.bestLine[0] ?? "n/a"}, line: ${formatLine(move.fenBefore, move.bestLine)}.`
        : "Start of the game.",
    };
  }

  function askWhy() {
    if (!move || !meta) return;
    setAutoAsk({
      id: Date.now(),
      text: `Explain ${moveNo} ${move.san} (${meta.label}). ${move.cls !== "best" && move.cls !== "book" && move.bestLine[0] ? `Why is ${move.bestLine[0]} better?` : "What's the idea behind it?"}`,
      // pin the question to this move, even if the user steps on before the coach answers
      context: coachContext(),
    });
    setCoachOpen(true);
  }

  const retryWaiting = retry && retry.ok === undefined && !retry.from;
  const article = (c: MoveClass) => (c === "inaccuracy" || c === "excellent" ? "an" : "a");

  const head = (
    <PanelHead
      icon="review"
      title="Game review"
      right={
        <button className="btn ghost small" onClick={onBack} title="Analyze another game">
          <Icon name="restart" size={15} /> New review
        </button>
      }
    >
      <div className="rv-players">
        {(["w", "b"] as const).map((c) => (
          <div className="rv-player" key={c}>
            <span className="rv-player-name" title={name(c)}>
              <span className={`side-dot ${c === "w" ? "white" : "black"}`} /> {name(c)}
              {review.mySide === c && <span className="rv-you">You</span>}
            </span>
            <span className="rv-accuracy" title="How close to the engine's moves this player played (100 = perfect)">
              Accuracy <b>{review.accuracy[c].toFixed(1)}</b>
            </span>
          </div>
        ))}
      </div>
    </PanelHead>
  );

  const whatIfText = whatIf
    ? (() => {
        const first = new Chess(gameFen);
        let n = Number(first.fen().split(" ")[5]);
        let white = first.turn() === "w";
        return whatIf.moves
          .map((m, i) => {
            const label = white ? `${n}. ${m.san}` : i === 0 ? `${n}... ${m.san}` : m.san;
            if (!white) n++;
            white = !white;
            return label;
          })
          .join(" ");
      })()
    : "";

  const body = (
    <>
      <BestMoveSwitch
        detail={
          whatIf ? (
            wiBestSan ? (
              <>
                Best here: <b>{wiBestSan}</b>
              </>
            ) : wiThinking ? (
              "Thinking…"
            ) : null
          ) : nextBestSan ? (
            <>
              Best here: <b>{nextBestSan}</b>
            </>
          ) : null
        }
      />
      {whatIf && (
        <Note tone="info" icon="review" title="What if…">
          <div className="small">
            <b>{whatIfText}</b>
            <span className="muted"> {wi ? `· ${formatScore(wi.lines[0]?.score)}` : wiThinking ? "· engine thinking…" : ""}</span>
          </div>
          <div className="small muted" style={{ marginTop: 4 }}>
            Your own line from this position. Keep playing moves for either side; the game itself is unchanged.
          </div>
          <div className="row wrap" style={{ marginTop: 8 }}>
            <button className="btn small" onClick={undoWhatIf}>
              <Icon name="takeback" size={15} /> Undo
            </button>
            <button className="btn small" onClick={() => setWhatIf(null)}>
              <Icon name="back" size={15} /> Back to the game
            </button>
          </div>
        </Note>
      )}
      {move && meta ? (
        <div className="rv-move" style={{ borderLeftColor: meta.color }}>
          <div className="rv-move-head">
            <ClassBadge cls={move.cls} big />
            <span className="grow">
              <b>
                {moveNo} {move.san}
              </b>{" "}
              is {move.cls === "book" ? "a book move" : <>
                {article(move.cls)} <b style={{ color: meta.color }}>{meta.label.toLowerCase()}</b>
              </>}
            </span>
            <span className="rv-score">{formatScore(move.scoreAfter)}</span>
          </div>
          {move.cls !== "best" && move.cls !== "book" && move.bestLine.length > 0 && (
            <div className="rv-best small">
              <span className="grow">
                Best was <b>{move.bestLine[0]}</b> <span className="muted">{formatLine(move.fenBefore, move.bestLine)}</span>
              </span>
            </div>
          )}
          <div className="row wrap">
            {IS_ERROR(move.cls) && !retry && (
              <button className="btn small" onClick={() => setRetry({ fen: move.fenBefore })}>
                <Icon name="restart" size={15} /> Retry this move
              </button>
            )}
            {retry && (
              <button className="btn small" onClick={() => setRetry(null)}>
                <Icon name="back" size={15} /> Show game move
              </button>
            )}
            <button className="btn small" onClick={askWhy}>
              <Icon name="help" size={15} /> Why?
            </button>
          </div>
        </div>
      ) : (
        <Note tone="info" icon="review" title={`${name("w")} vs ${name("b")}`}>
          <span className="small">
            {mistakeCount
              ? `Found ${mistakeCount} ${mistakeCount === 1 ? "mistake" : "mistakes"}. Press "Next mistake" below to jump to the first one, or step through with the arrows.`
              : "No real mistakes found. Step through the game with the arrows."}{" "}
            Play your own moves on the board any time to see what would have happened.
          </span>
        </Note>
      )}

      {retryWaiting && (
        <Note tone="info" icon="hand" title={`Find a better move for ${sideToMove}`}>
          <span className="small">Make your move on the board.</span>
        </Note>
      )}
      {retry?.result && (
        <Note tone={retry.ok ? "good" : retry.ok === false ? "bad" : "neutral"} icon={retry.ok ? "correct" : retry.ok === false ? "wrong" : "engine"}>
          <Markdown text={retry.result} />
          {retry.ok === false && (
            <div className="row">
              <button className="btn small" onClick={() => setRetry({ fen: move!.fenBefore })}>
                <Icon name="restart" size={15} /> Try again
              </button>
            </div>
          )}
          {retry.ok && nextMistakeIdx >= 0 && (
            <div className="row">
              <button className="btn small" onClick={nextMistake}>
                <Icon name="target" size={15} /> Next mistake
              </button>
            </div>
          )}
        </Note>
      )}

      <EvalGraph scores={review.scores} current={ply} onSelect={setPly} moves={review.moves} />
      <div className="rv-counts">
        {(["w", "b"] as const).map((c) => (
          <div key={c} className="rv-count-row">
            <span className={`side-dot ${c === "w" ? "white" : "black"}`} />
            {(["inaccuracy", "mistake", "blunder"] as const).map((k) => (
              <span key={k} className="rv-count">
                <ClassBadge cls={k} /> {counts[c][k] ?? 0} {(counts[c][k] ?? 0) === 1 ? CLASS_META[k].label.toLowerCase() : PLURAL[k]}
              </span>
            ))}
          </div>
        ))}
      </div>
      <MoveList sans={review.moves.map((m) => m.san)} current={ply} onSelect={setPly} classes={classes} />

      <details className="rv-summary disclosure">
        <summary>
          <Icon name="stats" size={16} /> All move counts
        </summary>
        <table>
          <thead>
            <tr>
              <th />
              <th title={name("w")}>
                <span className="side-pill white">White</span>
              </th>
              <th title={name("b")}>
                <span className="side-pill black">Black</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(CLASS_META) as MoveClass[]).map((c) => (
              <tr key={c}>
                <td>
                  <span className="row" style={{ gap: 6 }}>
                    <ClassBadge cls={c} /> {CLASS_META[c].label}
                  </span>
                </td>
                <td>{counts.w[c] ?? 0}</td>
                <td>{counts.b[c] ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </>
  );

  return (
    <Workspace
      onCoach={() => setCoachOpen(true)}
      evalBar={<EvalBar score={score} orientation={orientation} />}
      board={
        <Board
          fen={fen}
          orientation={orientation}
          lastMove={
            retry
              ? retry.from
                ? [retry.from, retry.to!]
                : null
              : whatIf
                ? [whatIf.moves[whatIf.moves.length - 1].from, whatIf.moves[whatIf.moves.length - 1].to]
                : move
                  ? [move.from, move.to]
                  : null
          }
          arrows={arrows}
          movable={retryWaiting ? (move?.color === "w" ? "white" : "black") : retry ? "none" : new Chess(fen).turn() === "w" ? "white" : "black"}
          onMove={retry ? onRetryMove : onWhatIfMove}
          highlights={move && !retry && !whatIf && meta && move.cls !== "book" ? { [move.to]: { boxShadow: `inset 0 0 0 4px ${meta.color}` } } : undefined}
        />
      }
      controls={
        <>
          <NavButtons ply={ply} max={max} setPly={setPly} />
          <span className="grow" />
          <button className="btn ghost icon-only" onClick={() => setOrientation(orientation === "white" ? "black" : "white")} title="Flip board" aria-label="Flip board">
            <Icon name="flip" />
          </button>
        </>
      }
      panel={
        <Panel
          className="rv-panel"
          head={head}
          foot={
            <>
              <button className="btn primary" onClick={nextMistake} disabled={nextMistakeIdx < 0} title={nextMistakeIdx < 0 ? "No more mistakes after this move" : "Jump to the next mistake"}>
                <Icon name="target" /> Next mistake
              </button>
            </>
          }
        >
          {body}
        </Panel>
      }
      coach={
        <CoachSheet
          open={coachOpen}
          onClose={() => setCoachOpen(false)}
          resetKey="review"
          autoAsk={autoAsk}
          getContext={coachContext}
          suggestions={["What was the turning point of this game?", "Explain this move", "What should I learn from this game?"]}
        />
      }
    />
  );
}
