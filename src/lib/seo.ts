// Search engines and link previews: one title, description and canonical URL per page.
// index.html carries the home page's tags for crawlers that don't run JavaScript; <RouteMeta>
// (App.tsx) updates them as the player moves around. public/sitemap.xml lists the pages to index
// (regenerate it with `npm run sitemap` after adding lessons).
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { OPENINGS } from "../data/openings";
import { MIDDLEGAME_LESSONS } from "../data/middlegame";
import { ENDGAME_DRILLS } from "../data/endgames";

export const SITE_URL = "https://peakchess.tech";
export const SITE_NAME = "PeakChess";
export const TAGLINE = "Puzzle. Rank. Learn. Reach your peak.";

const HOME_TITLE = `${SITE_NAME}: Ranked Chess Puzzles, Battles and Lessons`;
const HOME_DESC =
  "PeakChess (Peak Chess) is a free chess puzzle arena. Solve rated puzzles, battle players one on one, climb the leaderboard, and learn openings, middlegames and endgames with an AI coach.";

interface Meta {
  title: string;
  description: string;
  /** private or per-player pages stay out of search results */
  noindex?: boolean;
}

const PAGES: Record<string, Meta> = {
  "/": { title: HOME_TITLE, description: HOME_DESC },
  "/arena": {
    title: "Peak Chess Puzzle Battles: Ranked One on One",
    description: "Peak Chess arena: play ranked one-on-one chess puzzle and position battles against real players, or invite a friend with a link. Win to raise your PLO rating.",
  },
  "/runs": {
    title: "Peak Chess Puzzle Runs: Solve Until You Miss Three",
    description: "Peak Chess puzzle runs: endless chess puzzles that get harder as you go. Three lives, a best score to beat, and a coach that explains every miss.",
  },
  "/runs/puzzle": { title: "Puzzle Run", description: HOME_DESC, noindex: true },
  "/runs/position": { title: "Position Run", description: HOME_DESC, noindex: true },
  "/leaderboard": {
    title: "Peak Chess Puzzle Leaderboard",
    description: "The top Peak Chess players by PLO rating and best puzzle run scores. See where you stand and climb the ranks.",
  },
  "/learn": {
    title: "Peak Chess Learn: Openings, Middlegames and Endgames",
    description: "Learn chess on Peak Chess with free lessons for club players: opening lines with the ideas behind them, middlegame plans and endgame drills, with an AI coach.",
  },
  "/openings": {
    title: "Peak Chess Openings: Opening Trainer",
    description: "Learn the main chess openings on Peak Chess move by move, with the plans behind each line, then drill them until they stick.",
  },
  "/middlegame": {
    title: "Peak Chess Middlegame Lessons and Plans",
    description: "Peak Chess middlegame lessons: learn how to evaluate a position, find a plan and spot tactics with short interactive middlegame lessons.",
  },
  "/middlegame/quiz": {
    title: "Which Position Is Better? Chess Quiz",
    description: "Two positions, one question: which side would you rather play? Train your positional judgement with instant feedback.",
  },
  "/endgames": {
    title: "Peak Chess Endgame Drills",
    description: "Peak Chess endgames: practise the endgames every player must know, from basic checkmates to king and pawn endings, against the engine.",
  },
  "/tools": {
    title: "Chess Tools: Bots, Practice, Review and Analysis",
    description: "Play a bot at your level, practise any position, review your games and analyse with Stockfish, all free on PeakChess.",
  },
  "/practice": {
    title: "Practise Any Chess Position",
    description: "Paste a FEN or PGN and play it out against the engine, with hints and a coach when you get stuck.",
  },
  "/play": { title: "Play Chess Against the Computer", description: "Play a full game against the engine at your level, then review it move by move." },
  "/review": { title: "Chess Game Review", description: "Paste a game and see the best moves, your mistakes and what you should have played instead." },
  "/analysis": { title: "Chess Analysis Board", description: "A free analysis board with engine lines, arrows and an AI coach to explain the position." },
  "/signin": { title: "Sign In", description: HOME_DESC, noindex: true },
  "/settings": { title: "Settings", description: HOME_DESC, noindex: true },
};

function metaFor(path: string): Meta {
  const exact = PAGES[path];
  if (exact) return exact;
  const [, section, id] = path.split("/");
  if (section === "settings") return PAGES["/settings"];
  if (section === "openings" && id) {
    const o = OPENINGS.find((x) => x.id === id);
    if (o) return { title: `${o.name}: Peak Chess Opening Trainer`, description: `Learn the ${o.name} move by move, with the plans and ideas behind each line, then drill it on Peak Chess.` };
  }
  if (section === "middlegame" && id) {
    const l = MIDDLEGAME_LESSONS.find((x) => x.id === id);
    if (l) return { title: `${l.title}: Middlegame Lesson`, description: `${l.title}. A short interactive chess lesson with positions to solve, on Peak Chess.` };
  }
  if (section === "endgames" && id) {
    const d = ENDGAME_DRILLS.find((x) => x.id === id);
    if (d) return { title: `${d.title}: Endgame Drill`, description: `Learn and drill the ${d.title.toLowerCase()} against the engine until you can do it every time, on Peak Chess.` };
  }
  // profiles, match screens, game history and unknown paths
  return { title: SITE_NAME, description: HOME_DESC, noindex: true };
}

function setTag(selector: string, make: () => HTMLElement, attr: string, value: string) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = make();
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}
const meta = (key: "name" | "property", k: string) => () => {
  const m = document.createElement("meta");
  m.setAttribute(key, k);
  return m;
};

/** Keeps <title>, the description, the canonical link and the share tags in step with the page. */
export function RouteMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const m = metaFor(pathname);
    const title = m.title === HOME_TITLE || m.title === SITE_NAME ? m.title : `${m.title} | ${SITE_NAME}`;
    const url = `${SITE_URL}${pathname === "/" ? "/" : pathname.replace(/\/+$/, "")}`;
    document.title = title;
    setTag('meta[name="description"]', meta("name", "description"), "content", m.description);
    setTag('meta[name="robots"]', meta("name", "robots"), "content", m.noindex ? "noindex, follow" : "index, follow");
    setTag('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }), "href", url);
    setTag('meta[property="og:title"]', meta("property", "og:title"), "content", title);
    setTag('meta[property="og:description"]', meta("property", "og:description"), "content", m.description);
    setTag('meta[property="og:url"]', meta("property", "og:url"), "content", url);
    setTag('meta[name="twitter:title"]', meta("name", "twitter:title"), "content", title);
    setTag('meta[name="twitter:description"]', meta("name", "twitter:description"), "content", m.description);
  }, [pathname]);
  return null;
}

/** Every public page, for the sitemap. */
export function publicPaths(): string[] {
  return [
    ...Object.entries(PAGES)
      .filter(([, m]) => !m.noindex)
      .map(([p]) => p),
    ...OPENINGS.map((o) => `/openings/${o.id}`),
    ...MIDDLEGAME_LESSONS.map((l) => `/middlegame/${l.id}`),
    ...ENDGAME_DRILLS.map((d) => `/endgames/${d.id}`),
  ];
}
