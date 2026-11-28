import "../styles/pages/middlegame.css";
import { Link } from "react-router-dom";
import { MIDDLEGAME_LESSONS } from "../data/middlegame";
import { isDone, useProgress } from "../lib/progress";
import { Icon, IconBadge } from "../components/Icon";

function DoneCheck() {
  return (
    <span className="done-check" title="Completed" aria-label="Completed">
      <Icon name="check" size={13} strokeWidth={3} />
    </span>
  );
}

export function MiddlegamePage() {
  useProgress(); // re-render when progress changes
  const doneCount = MIDDLEGAME_LESSONS.filter((l) => isDone(`lesson:${l.id}`)).length;

  return (
    <div className="page mg-page">
      <div className="page-inner">
        <div className="page-head">
          <div>
            <h1>Middlegame</h1>
            <p>The opening's over and you need a plan. Learn to tell who's better and why, then turn that into moves.</p>
          </div>
          <span className="hub-progress">
            <b>
              {doneCount}/{MIDDLEGAME_LESSONS.length}
            </b>{" "}
            lessons done
          </span>
        </div>

        <div className="mg-features">
          <Link to="/middlegame/quiz" className="tile mg-feature">
            <IconBadge name="scale" size={46} />
            <div className="grow">
              <h3 className="mg-tile-title">
                <span className="grow">Which position is better?</span>
                {isDone("quiz:better") && <DoneCheck />}
              </h3>
              <p className="muted small">Quiz: pick the better of two positions from real games, then see why.</p>
              <div className="meta-row">
                <span className="meta">
                  <Icon name="help" size={12} /> 550+ questions
                </span>
              </div>
            </div>
          </Link>
          <Link to="/analysis" className="tile mg-feature">
            <IconBadge name="analysis" size={46} />
            <div className="grow">
              <h3 className="mg-tile-title">Position lab</h3>
              <p className="muted small">Set up any position and see who is better: material, king safety, activity, pawns and center.</p>
              <div className="meta-row">
                <span className="meta">
                  <Icon name="engine" size={12} /> Engine and coach
                </span>
              </div>
            </div>
          </Link>
        </div>

        <h2 className="mg-section">Lessons</h2>
        <div className="mg-grid">
          {MIDDLEGAME_LESSONS.map((l, i) => {
            const done = isDone(`lesson:${l.id}`);
            const exercises = l.steps.filter((s) => s.task || s.choice).length;
            return (
              <Link key={l.id} to={`/middlegame/${l.id}`} className={`tile mg-lesson-tile ${done ? "is-done" : ""}`}>
                <div className="row">
                  <IconBadge name={l.icon} size={38} />
                  <span className="grow mg-num">Lesson {i + 1}</span>
                  {done && <DoneCheck />}
                </div>
                <h3 className="mg-tile-title">{l.title}</h3>
                <p className="muted small mg-summary">{l.summary}</p>
                <div className="meta-row mg-meta">
                  <span className="meta">{l.level}</span>
                  <span className="meta">{l.steps.length} steps</span>
                  {exercises > 0 && (
                    <span className="meta">
                      <Icon name="target" size={12} /> {exercises} {exercises === 1 ? "exercise" : "exercises"}
                    </span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </div>
  );
}
