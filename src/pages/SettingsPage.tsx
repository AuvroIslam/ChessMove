// /settings/:tab: the player's account, linked Chess.com / Lichess usernames, board look, sound
// and motion. Opened from the account menu. Everything but the name is kept on this device.
// Styles: src/styles/pages/settings.css.
import "../styles/pages/account.css";
import "../styles/pages/settings.css";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Navigate, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { checkPlayer, ImportError, setLinked, SITE_LABEL, useLinked, type GameSite } from "../lib/gameImport";
import { BOARD_THEMES, resetSettings, updateSettings, useSettings, type BoardTheme } from "../lib/settings";
import { isMuted, playMoveSound, setMuted, sounds } from "../lib/sound";
import { Icon, type IconName } from "../components/Icon";
import { LookalikeHint } from "../components/LookalikeHint";
import { MiniBoard } from "../components/MiniBoard";
import { Seg } from "../components/Fluid";
import { Avatar } from "../components/UserMenu";
import { PloChip } from "../components/PloChip";
import { NameEditor } from "./ProfilePage";

const TABS: { id: string; label: string; icon: IconName }[] = [
  { id: "profile", label: "Profile", icon: "user" },
  { id: "accounts", label: "Linked accounts", icon: "people" },
  { id: "board", label: "Board", icon: "columns" },
  { id: "sound", label: "Sound", icon: "soundOn" },
  { id: "appearance", label: "Appearance", icon: "sparkles" },
];

export function SettingsPage() {
  const { tab = "profile" } = useParams();
  const navRef = useRef<HTMLElement>(null);
  // phones: the sections are a sideways row; keep the open one in view
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>(".set-nav-link.active");
    if (nav && el && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: el.offsetLeft - 6, behavior: "smooth" });
  }, [tab]);
  if (!TABS.some((t) => t.id === tab)) return <Navigate to="/settings" replace />;
  return (
    <div className="page settings-page">
      <div className="set-inner rise">
        <h1 className="set-title">Settings</h1>
        <div className="set-layout">
          <nav className="set-nav" aria-label="Settings" ref={navRef}>
            {TABS.map((t) => (
              <NavLink key={t.id} to={`/settings/${t.id}`} className={`set-nav-link ${t.id === tab ? "active" : ""}`} replace>
                <Icon name={t.icon} size={19} />
                <span>{t.label}</span>
              </NavLink>
            ))}
          </nav>
          <section className="set-panel" key={tab}>
            {tab === "profile" && <ProfileTab />}
            {tab === "accounts" && <AccountsTab />}
            {tab === "board" && <BoardTab />}
            {tab === "sound" && <SoundTab />}
            {tab === "appearance" && <AppearanceTab />}
          </section>
        </div>
      </div>
    </div>
  );
}

function PanelHead({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="set-head">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
    </header>
  );
}

/** One setting: words on the left, the control on the right. */
function Row({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <span className="set-row-text">
        <b>{title}</b>
        {text && <span>{text}</span>}
      </span>
      <span className="set-row-control">{children}</span>
    </div>
  );
}

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`set-switch ${on ? "on" : ""}`} onClick={() => onChange(!on)} />;
}

/* ------------------------------------------------------------------ profile */

function ProfileTab() {
  const { user, profile, loading, isGuest, setName, signOut } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const guest = isGuest || !user;
  if (loading || !profile) return <PanelHead title="Profile">Loading your profile…</PanelHead>;
  return (
    <>
      <PanelHead title="Profile">{guest ? "You're playing as a guest." : "Your name is what other players see in matches and on the leaderboard."}</PanelHead>
      <div className="set-card set-profile">
        <Avatar name={profile.name} guest={guest} size={64} />
        <div className="grow">
          <NameEditor name={profile.name} guest={guest} onSave={setName} />
          <span className="set-sub">{guest ? "Guest" : (user?.email ?? "Signed in")}</span>
        </div>
        <PloChip plo={profile.plo} />
      </div>
      {guest ? (
        <div className="set-card set-guest">
          <span className="set-row-text">
            <b>Save your progress</b>
            <span>Your PLO, run bests and lessons are kept on this device only. Create a free account to keep them everywhere and get on the leaderboard.</span>
          </span>
          <span className="set-actions">
            <Link to="/signin" state={{ from: "/settings/profile", mode: "signup" }} className="btn primary">
              Sign up
            </Link>
            <Link to="/signin" state={{ from: "/settings/profile" }} className="btn">
              Log in
            </Link>
          </span>
        </div>
      ) : null}
      <div className="set-card">
        <Row title="Your profile page" text="Rating, results and recent matches.">
          <Link to="/profile" className="btn small">
            Open <Icon name="next" size={15} />
          </Link>
        </Row>
        {!guest && (
          <Row title="Sign out" text="You can sign back in any time.">
            <button
              className="btn small"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await signOut();
                  navigate("/");
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Icon name="signOut" size={15} /> Sign out
            </button>
          </Row>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ linked accounts */

function AccountsTab() {
  return (
    <>
      <PanelHead title="Linked accounts">
        Your public games from these sites show up in Review, ready to go through. PeakChess only reads them: no password needed. Saved on this device.
      </PanelHead>
      <SiteCard site="chesscom" />
      <SiteCard site="lichess" />
    </>
  );
}

function SiteCard({ site }: { site: GameSite }) {
  const linked = useLinked();
  const name = linked[site];
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const label = SITE_LABEL[site];

  async function connect(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      setLinked(site, await checkPlayer(site, value));
      setValue("");
    } catch (err) {
      setError(err instanceof ImportError ? err.message : `Couldn't check that name (${String(err)}).`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={`set-card set-site ${site}`}>
      <div className="set-site-head">
        <span className={`set-site-dot ${name ? "on" : ""}`} />
        <span className="grow">
          <b>{label}</b>
          <span className="set-sub">{name ? <>Connected as <strong>{name}</strong></> : "Not connected"}</span>
        </span>
        {name && (
          <span className="set-actions">
            <Link to="/review" className="btn small primary">
              My games
            </Link>
            <button className="btn small" onClick={() => setLinked(site, null)}>
              Disconnect
            </button>
          </span>
        )}
      </div>
      <LookalikeHint site={site} name={name} onUse={(n) => setLinked(site, n)} />
      {!name && (
        <form className="set-site-form" onSubmit={connect}>
          <input
            className="input"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={`Your ${label} username`}
            aria-label={`Your ${label} username`}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={30}
          />
          <button className="btn" disabled={!value.trim() || busy}>
            {busy ? "Checking…" : "Connect"}
          </button>
        </form>
      )}
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}

/* ------------------------------------------------------------------ board */

const PREVIEW_FEN = "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4";

function BoardTab() {
  const s = useSettings();
  return (
    <>
      <PanelHead title="Board">How the board looks and moves on every page.</PanelHead>
      <div className="set-card set-board">
        <MiniBoard fen={PREVIEW_FEN} size={200} className="set-board-preview" />
        <div className="set-themes" role="radiogroup" aria-label="Board colours">
          {(Object.keys(BOARD_THEMES) as BoardTheme[]).map((k) => {
            const t = BOARD_THEMES[k];
            return (
              <button key={k} role="radio" aria-checked={s.board === k} className={`set-theme press ${s.board === k ? "on" : ""}`} onClick={() => updateSettings({ board: k })}>
                <span className="set-swatch" style={{ ["--l" as string]: t.light, ["--d" as string]: t.dark }} />
                {t.name}
              </button>
            );
          })}
        </div>
      </div>
      <div className="set-card">
        <Row title="Coordinates" text="Letters and numbers on the board's edge.">
          <Switch on={s.coordinates} onChange={(v) => updateSettings({ coordinates: v })} label="Coordinates" />
        </Row>
        <Row title="Move dots" text="Show where a picked-up piece can go.">
          <Switch on={s.moveDots} onChange={(v) => updateSettings({ moveDots: v })} label="Move dots" />
        </Row>
        <Row title="Highlight the last move" text="Colour the squares the last move went from and to.">
          <Switch on={s.lastMove} onChange={(v) => updateSettings({ lastMove: v })} label="Highlight the last move" />
        </Row>
        <Row title="Show the best move" text="In practice and game review, always show the engine's best move.">
          <Switch on={s.showBest} onChange={(v) => updateSettings({ showBest: v })} label="Show the best move" />
        </Row>
        <Row title="Piece animation">
          <Seg
            value={s.animation}
            label="Piece animation"
            className="set-seg"
            options={[
              { value: "normal", label: "Normal" },
              { value: "fast", label: "Fast" },
              { value: "off", label: "Off" },
            ]}
            onPick={(v) => updateSettings({ animation: v })}
          />
        </Row>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ sound */

function SoundTab() {
  const s = useSettings();
  const [muted, setMutedState] = useState(isMuted());
  return (
    <>
      <PanelHead title="Sound">Move sounds, right and wrong answers, and match alerts.</PanelHead>
      <div className="set-card">
        <Row title="Sounds" text={muted ? "Off everywhere." : "On."}>
          <Switch
            on={!muted}
            onChange={(on) => {
              setMuted(!on);
              setMutedState(!on);
              if (on) sounds.notify();
            }}
            label="Sounds"
          />
        </Row>
        <Row title="Volume" text={`${Math.round(s.volume * 100)}%`}>
          <input
            type="range"
            className="set-range"
            min={0}
            max={100}
            step={5}
            value={Math.round(s.volume * 100)}
            disabled={muted}
            onChange={(e) => updateSettings({ volume: Number(e.target.value) / 100 })}
            onPointerUp={() => playMoveSound("e4")}
            onKeyUp={() => playMoveSound("e4")}
            aria-label="Volume"
            style={{ ["--fill" as string]: `${Math.round(s.volume * 100)}%` }}
          />
        </Row>
        <Row title="Try it" text="A move, a capture and a solved puzzle.">
          <button
            className="btn small"
            disabled={muted}
            onClick={() => {
              playMoveSound("e4");
              setTimeout(() => playMoveSound("exd5"), 350);
              setTimeout(() => sounds.success(), 800);
            }}
          >
            <Icon name="soundOn" size={15} /> Play
          </button>
        </Row>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ appearance */

function AppearanceTab() {
  const s = useSettings();
  return (
    <>
      <PanelHead title="Appearance">How PeakChess moves around you.</PanelHead>
      <div className="set-card">
        <Row title="Motion" text={s.motion === "reduced" ? "No floating, sliding or counting up." : "Cards rise in, the coach floats, numbers count up."}>
          <Seg
            value={s.motion}
            label="Motion"
            className="set-seg"
            options={[
              { value: "full", label: "Full" },
              { value: "reduced", label: "Reduced" },
            ]}
            onPick={(v) => updateSettings({ motion: v })}
          />
        </Row>
      </div>
      <div className="set-card">
        <Row title="Reset settings" text="Board, sound and motion back to how they started. Linked accounts stay.">
          <button className="btn small" onClick={resetSettings}>
            <Icon name="restart" size={15} /> Reset
          </button>
        </Row>
      </div>
    </>
  );
}
