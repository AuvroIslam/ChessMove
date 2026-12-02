import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Sidebar, isActive, type NavItem } from "./components/Sidebar";
import { APP_DOWNLOAD, IS_IOS, onAppLink } from "./lib/androidApp";
import { AppModal } from "./components/AppModal";
import { useAuth } from "./lib/auth";
import { Icon } from "./components/Icon";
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
import { SettingsPage } from "./pages/SettingsPage";
import { SignInPage } from "./pages/SignInPage";
import { LearnPage } from "./pages/LearnPage";
import { ToolsPage } from "./pages/ToolsPage";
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
import { PrizeModal } from "./components/Prize";

const LEARN_PATHS = ["/learn", "/openings", "/middlegame", "/endgames"];
const TOOL_PATHS = ["/tools", "/play", "/practice", "/review", "/analysis"];

const HOME: NavItem = { to: "/", label: "Home", short: "Home", icon: "home" };
const ARENA: NavItem = { to: "/arena", label: "Arena", short: "Arena", icon: "swords" };
const RUNS: NavItem = { to: "/runs", label: "Runs", short: "Runs", icon: "runs" };
const LEARN: NavItem = { to: "/learn", label: "Learn", short: "Learn", icon: "learn", also: LEARN_PATHS };
const TOOLS: NavItem = { to: "/tools", label: "Tools", short: "Tools", icon: "engine", also: TOOL_PATHS };

/** Desktop sidebar and the phone bottom bar: the same five places, then the Android app download.
 *  The leaderboard is reached from Home ("See all") and the arena. */
const NAV: NavItem[] = [HOME, ARENA, RUNS, LEARN, TOOLS];

export function App() {
  const location = useLocation();
  const { profile, user, isGuest, loading } = useAuth();
  const guest = !loading && (isGuest || !user);
  const path = location.pathname;

  return (
    <div className="app">
      <RouteMeta />
      {/* desktop */}
      <Sidebar items={NAV} />
      {/* phones */}
      <header className="topbar">
        <NavLink to="/" className="logo" aria-label="PeakChess home">
          <span className="logo-mark">
            <Icon name="coach" size={27} />
          </span>
          <span className="logo-text">PeakChess</span>
        </NavLink>
        <div className={`topbar-right ${guest ? "guest" : ""}`}>
          {profile && <PloChip plo={profile.plo} />}
          {guest && (
            <Link to="/signin" state={{ from: path }} className="btn primary small topbar-signin">
              Sign in
            </Link>
          )}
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
            <Route path="/settings/:tab?" element={<SettingsPage />} />
            <Route path="/signin" element={<SignInPage />} />
            <Route path="/history/:id" element={<HistoryPage />} />
            {/* learning (secondary, under Learn); the old URLs keep working */}
            <Route path="/learn" element={<LearnPage />} />
            <Route path="/tools" element={<ToolsPage />} />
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
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} className={isActive(n, path) ? "active" : ""}>
            <Icon name={n.icon} size={22} />
            {n.short}
          </NavLink>
        ))}
        {!IS_IOS && (
          <a href={APP_DOWNLOAD} className="bottom-app" title="Get the Android app" onClick={onAppLink}>
            <Icon name="download" size={22} />
            App
          </a>
        )}
      </nav>
      <PrizeModal />
      <AppModal />
    </div>
  );
}
