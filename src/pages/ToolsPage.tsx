// /tools: everything you use on your own with the engine: bots, free practice, game review, analysis.
// Styles: src/styles/pages/learn.css ("tools"), hub head in home.css.
import "../styles/pages/home.css";
import "../styles/pages/learn.css";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "../components/Icon";
import { Mascot } from "../components/Fluid";
import { AuthButtons } from "../components/AuthButtons";

const TOOLS: { to: string; icon: IconName; title: string; meta: string; text: string }[] = [
  { to: "/play", icon: "bot", title: "Play a bot", meta: "8 bots, 400 to 3000", text: "Play a full game at your level, then review it move by move." },
  { to: "/practice", icon: "practice", title: "Free practice", meta: "Any position", text: "Set up or paste a position and play it out against Stockfish." },
  { to: "/review", icon: "review", title: "Review", meta: "Your games", text: "Paste a game and see your mistakes and what to play instead." },
  { to: "/analysis", icon: "analysis", title: "Analysis", meta: "With Stockfish", text: "Try ideas on a board with the engine and the coach." },
];

export function ToolsPage() {
  return (
    <div className="page tools-page">
      <div className="learn-inner rise">
        <div className="hub-head">
          <Mascot size={52} />
          <div>
            <h1>Tools</h1>
            <p>Play, practise and look at any position with Stockfish.</p>
          </div>
          <AuthButtons />
        </div>
        <div className="tools-grid">
          {TOOLS.map((t) => (
            <Link key={t.to} to={t.to} className="tool-card press">
              <span className="tool-card-icon">
                <Icon name={t.icon} size={34} />
              </span>
              <span className="grow">
                <b>{t.title}</b>
                <span className="tool-card-meta">{t.meta}</span>
                <span className="tool-card-text">{t.text}</span>
              </span>
              <Icon name="next" size={20} className="tool-go" />
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
