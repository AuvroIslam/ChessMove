import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useAuth } from "./lib/auth";
import { Icon, type IconName } from "./components/Icon";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { PloChip } from "./components/PloChip";
import { UserMenu } from "./components/UserMenu";
import { HomePage } from "./pages/HomePage";
import { RunsPage } from "./pages/RunsPage";
import { ArenaPage } from "./pages/ArenaPage";
import { MatchPage } from "./pages/MatchPage";
import { PuzzleRunPage } from "./pages/PuzzleRunPage";
import { PositionRunPage } from "./pages/PositionRunPage";
import { LeaderboardPage } from "./pages/LeaderboardPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SignInPage } from "./pages/SignInPage";
import { LearnPage } from "./pages/LearnPage";
import { OpeningsPage } from "./pages/OpeningsPage";
import { OpeningTrainer } from "./pages/OpeningTrainer";
import { MiddlegamePage } from "./pages/MiddlegamePage";
import { LessonPage } from "./pages/LessonPage";
import { QuizPage } from "./pages/QuizPage";
import { EndgamesPage } from "./pages/EndgamesPage";
import { DrillPage } from "./pages/DrillPage";
import { PlayPage } from "./pages/PlayPage";
import { ReviewPage } from "./pages/ReviewPage";
import { AnalysisPage } from "./pages/AnalysisPage";
import { FreePracticePage } from "./pages/FreePracticePage";
import { HistoryPage } from "./pages/HistoryPage";
import { RouteMeta } from "./lib/seo";

interface NavItem {
  to: string;
  label: string;
  /** label in the phone bottom bar */
  short: string;
  icon: IconName;
  /** extra path prefixes that light this item up (the learning pages all belong to Learn) */
  also?: string[];
}

const LEARN_PATHS = ["/learn", "/openings", "/middlegame", "/endgames", "/practice", "/play", "/review", "/analysis"];

const ARENA: NavItem = { to: "/arena", label: "Arena", short: "Arena", icon: "swords" };
const RUNS: NavItem = { to: "/runs", label: "Runs", short: "Runs", icon: "heart" };
const RANKS: NavItem = { to: "/leaderboard", label: "Leaderboard", short: "Ranks", icon: "trophy", also: ["/profile"] };
const LEARN: NavItem = { to: "/learn", label: "Learn", short: "Learn", icon: "learn", also: LEARN_PATHS };
const HOME: NavItem = { to: "/", label: "Home", short: "Home", icon: "home" };

/** Desktop top bar. Puzzles first, the learning sections live under Learn. */
const TOP_NAV: NavItem[] = [ARENA, RUNS, RANKS, LEARN];
/** Phone bottom bar. */
const BOTTOM_NAV: NavItem[] = [HOME, ARENA, RUNS, RANKS, LEARN];

function isActive(item: NavItem, path: string) {
  const prefixes = [item.to, ...(item.also ?? [])];
  if (item.to === "/") return path === "/";
  return prefixes.some((p) => path === p || path.startsWith(p + "/"));
}

export function App() {
  const location = useLocation();
  const { profile } = useAuth();
  const path = location.pathname;

  return (
    <div className="app">
      <RouteMeta />
      <header className="topbar">
        <NavLink to="/" className="logo" aria-label="PeakChess home">
          <span className="logo-mark">
            <Icon name="coach" size={27} />
          </span>
          <span className="logo-text">PeakChess</span>
        </NavLink>
        <nav className="nav" aria-label="Main">
          {TOP_NAV.map((n) => (
            <NavLink key={n.to} to={n.to} className={`nav-link ${isActive(n, path) ? "active" : ""}`} title={n.label}>
              <Icon name={n.icon} />
              <span>{n.label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="topbar-right">
          {profile && <PloChip plo={profile.plo} />}
          <UserMenu />
        </div>
      </header>

      <main className="main">
        <ErrorBoundary key={path}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            {/* puzzles: ranked arena, solo runs, ranks and accounts */}
            <Route path="/arena" element={<ArenaPage />} />
            <Route path="/arena/match" element={<MatchPage />} />
            <Route path="/runs" element={<RunsPage />} />
            <Route path="/runs/puzzle" element={<PuzzleRunPage />} />
            <Route path="/runs/position" element={<PositionRunPage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/profile/:uid" element={<ProfilePage />} />
            <Route path="/signin" element={<SignInPage />} />
            <Route path="/history/:id" element={<HistoryPage />} />
            {/* learning (secondary, under Learn); the old URLs keep working */}
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/openings" element={<OpeningsPage />} />
            <Route path="/openings/:id" element={<OpeningTrainer />} />
            <Route path="/middlegame" element={<MiddlegamePage />} />
            <Route path="/middlegame/quiz" element={<QuizPage />} />
            <Route path="/middlegame/:id" element={<LessonPage />} />
            <Route path="/endgames" element={<EndgamesPage />} />
            <Route path="/endgames/:id" element={<DrillPage />} />
            <Route path="/practice" element={<FreePracticePage />} />
            <Route path="/play" element={<PlayPage />} />
            <Route path="/review" element={<ReviewPage />} />
            <Route path="/analysis" element={<AnalysisPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </ErrorBoundary>
      </main>

      <nav className="bottombar" aria-label="Main">
        {BOTTOM_NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={isActive(n, path) ? "active" : ""}>
            <Icon name={n.icon} size={22} />
            {n.short}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
