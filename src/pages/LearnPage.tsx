import "../styles/pages/learn.css";
import "../styles/pages/home.css";
import { Link } from "react-router-dom";
import { OPENINGS } from "../data/openings";
import { MIDDLEGAME_LESSONS } from "../data/middlegame";
import { ENDGAME_DRILLS } from "../data/endgames";
import { levelFor, titleFor, useProgress, type Progress } from "../lib/progress";
import { Icon, type IconName } from "../components/Icon";
import { ArtBoard, Mascot, Ring, type ArtArrow } from "../components/Fluid";
import { AuthButtons } from "../components/AuthButtons";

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

  // what each course is about, as a window onto a real position
  const art: Record<string, { fen: string; view: [string, string]; arrows: ArtArrow[]; marks?: string[]; spots?: string[] }> = {
    // the Italian: the bishop on c4 eyes f7, Black's weak spot
    "/openings": {
      fen: "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3",
      view: ["b7", "g4"],
      arrows: [{ from: "c4", to: "f7", tone: "idea" }],
      marks: ["f7"],
    },
    // a plan: the knight heads for the d5 hole, where no pawn can chase it
    "/middlegame": {
      fen: "r2q1rk1/pp2bppp/3p1n2/4p3/4P3/2N5/PPP2PPP/R2Q1RK1 w - - 0 1",
      view: ["b6", "g3"],
      arrows: [{ from: "c3", to: "d5" }],
      spots: ["d5"],
    },
    // king and pawn: the king walks in front, the pawn runs to e8
    "/endgames": {
      fen: "8/5k2/8/3KP3/8/8/8/8 w - - 0 1",
      view: ["b8", "g5"],
      arrows: [
        { from: "d5", to: "d6" },
        { from: "e5", to: "e8", tone: "idea" },
      ],
      spots: ["e8"],
    },
  };


  return (
    <div className="page learn-page">
      <div className="learn-inner rise">
        <div className="hub-head">
          <Mascot size={52} />
          <div className="grow">
            <h1>Learn</h1>
            <p>Lessons and drills to get stronger between matches.</p>
          </div>
          <AuthButtons />
        </div>

        <div className="fcard cream learn-level" title={`${progress.xp} XP. Finish lessons and drills to level up.`}>
          <Ring value={into / need} size={72} stroke={6} tone="gold">
            <span className="learn-level-num">{level}</span>
          </Ring>
          <div className="grow">
            <h2 className="fcard-title">
              Level {level} <span className="learn-level-title">{titleFor(level)}</span>
            </h2>
            <span className="learn-xp" aria-label={`${into} of ${need} XP to the next level`}>
              <span style={{ width: `${(into / need) * 100}%` }} />
            </span>
            <p className="fcard-sub">
              {need - into} XP to level {level + 1}. Finish lessons and drills to earn it.
            </p>
          </div>
          {progress.streak > 0 && (
            <span className="learn-streak" title={`${progress.streak}-day streak`}>
              <Icon name="flame" size={18} />
              <b className="num">{progress.streak}</b>
              <span>day{progress.streak === 1 ? "" : "s"}</span>
            </span>
          )}
        </div>

        <h2 className="learn-label">Courses</h2>
        <div className="learn-courses">
          {courses.map((t) => (
            <Link key={t.to} to={t.to} className="art-tile press course-tile">
              <div className="course-top">
                <span className="course-badge">
                  <Icon name={t.icon} size={22} />
                </span>
                {t.done && t.done[0] > 0 && (
                  <span className="learn-done" title={`${t.done[0]} of ${t.done[1]} finished`}>
                    {t.done[0]}/{t.done[1]}
                  </span>
                )}
              </div>
              <h3>{t.title}</h3>
              <span className="art-sub">{t.meta}</span>
              <p className="course-text">{t.text}</p>
              <div className="art-stage">
                <ArtBoard {...art[t.to]} size={252} tilt={-3} drawn />
              </div>
            </Link>
          ))}
        </div>

      </div>
    </div>
  );
}
