import "../styles/pages/learn.css";
import { Link } from "react-router-dom";
import { OPENINGS } from "../data/openings";
import { MIDDLEGAME_LESSONS } from "../data/middlegame";
import { ENDGAME_DRILLS } from "../data/endgames";
import { levelFor, titleFor, useProgress, type Progress } from "../lib/progress";
import { Icon, IconBadge, type IconName } from "../components/Icon";

const LINE_COUNT = OPENINGS.reduce((n, o) => n + o.lines.length, 0);

interface LearnTile {
  to: string;
  icon: IconName;
  title: string;
  meta: string;
  text: string;
  /** progress id prefix and the ids that count, e.g. "opening:italian" */
  done?: [number, number];
}

function doneOf(progress: Progress, keys: string[]) {
  return keys.filter((k) => progress.done[k]).length;
}

/** /learn: the learning sections, now secondary to puzzles. XP and levels live here. */
export function LearnPage() {
  const progress = useProgress();
  const { level, into, need } = levelFor(progress.xp);

  const courses: LearnTile[] = [
    {
      to: "/openings",
      icon: "openings",
      title: "Openings",
      meta: `${OPENINGS.length} openings, ${LINE_COUNT} lines`,
      text: "Learn the lines club players really play, then drill them.",
      done: [doneOf(progress, OPENINGS.map((o) => `opening:${o.id}`)), OPENINGS.length],
    },
    {
      to: "/middlegame",
      icon: "middlegame",
      title: "Middlegame",
      meta: `${MIDDLEGAME_LESSONS.length} lessons and a quiz`,
      text: "Learn to spot who's better and why, then make a plan.",
      done: [doneOf(progress, MIDDLEGAME_LESSONS.map((l) => `lesson:${l.id}`)), MIDDLEGAME_LESSONS.length],
    },
    {
      to: "/endgames",
      icon: "endgames",
      title: "Endgames",
      meta: `${ENDGAME_DRILLS.length} drills`,
      text: "Play the must-know endgames against Stockfish until you win them every time.",
      done: [doneOf(progress, ENDGAME_DRILLS.map((d) => `drill:${d.id}`)), ENDGAME_DRILLS.length],
    },
  ];
  const tools: LearnTile[] = [
    { to: "/play", icon: "bot", title: "Play a bot", meta: "8 bots, 400 to 3000", text: "Play a full game at your level." },
    { to: "/practice", icon: "practice", title: "Free practice", meta: "Any position", text: "Set up a position and play it out." },
    { to: "/review", icon: "review", title: "Review", meta: "Your games", text: "Find the mistakes in a game you played." },
    { to: "/analysis", icon: "analysis", title: "Analysis", meta: "With Stockfish", text: "Try ideas on a board with the engine." },
  ];

  return (
    <div className="page">
      <div className="page-inner learn-inner">
        <div className="page-head">
          <div>
            <h1>Learn</h1>
            <p>Lessons and drills to get stronger between matches.</p>
          </div>
          <div className="learn-level" title={`${progress.xp} XP. Finish lessons and drills to level up.`}>
            <span className="hub-progress">
              <b>Level {level}</b> {titleFor(level)}
            </span>
            <span className="learn-xp" aria-label={`${into} of ${need} XP to the next level`}>
              <span style={{ width: `${(into / need) * 100}%` }} />
            </span>
            {progress.streak > 1 && (
              <span className="learn-streak">
                <Icon name="flame" size={14} /> {progress.streak}-day streak
              </span>
            )}
          </div>
        </div>

        <h2 className="section-label learn-label">Courses</h2>
        <div className="learn-grid courses">
          {courses.map((t) => (
            <Tile key={t.to} tile={t} />
          ))}
        </div>

        <h2 className="section-label learn-label">Tools</h2>
        <div className="learn-grid tools">
          {tools.map((t) => (
            <Tile key={t.to} tile={t} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Tile({ tile: t }: { tile: LearnTile }) {
  return (
    <Link to={t.to} className="tile learn-tile">
      <div className="learn-tile-head">
        <IconBadge name={t.icon} size={42} />
        <div className="grow">
          <h3>{t.title}</h3>
          <span className="meta">{t.meta}</span>
        </div>
        {t.done && t.done[0] > 0 && (
          <span className="learn-done" title={`${t.done[0]} of ${t.done[1]} finished`}>
            {t.done[0]}/{t.done[1]}
          </span>
        )}
      </div>
      <p className="small">{t.text}</p>
    </Link>
  );
}
