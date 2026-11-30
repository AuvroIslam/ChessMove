// The header's user button: avatar initials (a person icon for guests) plus the name on wide screens.
// It opens a small menu with Profile, Sign in or Sign out, and the sound switch. Styles: src/styles/core.css (".user-*").
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { isMuted, setMuted } from "../lib/sound";
import { Icon } from "./Icon";

/** "Ada Lovelace" -> "AL", "magnus" -> "M", "Guest1234" -> "G". */
export function initialsOf(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/[\s_]+/).filter(Boolean);
  if (!words.length) return "?";
  const first = words[0][0] ?? "";
  const second = words.length > 1 ? (words[1][0] ?? "") : "";
  return (first + second).toUpperCase();
}

/** Round avatar with the player's initials. Guests get a person icon instead. */
export function Avatar({ name, guest, size = 32, className }: { name?: string | null; guest?: boolean; size?: number; className?: string }) {
  return (
    <span className={`avatar ${guest ? "guest" : ""} ${className ?? ""}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {guest || !name ? <Icon name="user" size={Math.round(size * 0.55)} /> : initialsOf(name)}
    </span>
  );
}

export function UserMenu({ placement = "down" }: { placement?: "down" | "up" } = {}) {
  const { user, profile, loading, isGuest, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [muted, setMutedState] = useState(isMuted());
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // close on navigation, outside click and Escape
  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const name = profile?.name ?? (loading ? "" : "Guest");
  const guest = isGuest || !user;

  async function doSignOut() {
    setBusy(true);
    try {
      await signOut();
      navigate("/");
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className={`user-wrap ${placement}`} ref={wrap}>
      <button
        className={`user-btn ${open ? "open" : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={guest ? "Account menu. Playing as guest" : `Account menu for ${name}`}
        title={guest ? "Playing as guest" : name}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar name={name} guest={guest} size={32} />
        {name && <span className="user-btn-name">{name}</span>}
      </button>
      {open && (
        <div className="user-menu" role="menu">
          <div className="user-menu-head">
            <Avatar name={name} guest={guest} size={40} />
            <div className="grow">
              <b className="user-menu-name">{name || "Loading"}</b>
              <span className="user-menu-sub">{guest ? "Playing as guest" : (user?.email ?? "Signed in")}</span>
            </div>
          </div>
          {guest && <p className="user-menu-note">Sign in to keep your PLO and runs on any device, and to get on the leaderboard.</p>}
          <Link to="/profile" className="user-menu-item" role="menuitem">
            <Icon name="user" /> Profile
          </Link>
          <Link to="/settings" className="user-menu-item" role="menuitem">
            <Icon name="settings" /> Settings
          </Link>
          {guest ? (
            <Link to="/signin" state={{ from: location.pathname }} className="user-menu-item" role="menuitem">
              <Icon name="signIn" /> Sign in
            </Link>
          ) : (
            <button className="user-menu-item" role="menuitem" disabled={busy} onClick={doSignOut}>
              <Icon name="signOut" /> Sign out
            </button>
          )}
          <button
            className="user-menu-item"
            role="menuitemcheckbox"
            aria-checked={!muted}
            onClick={() => {
              setMuted(!muted);
              setMutedState(!muted);
            }}
          >
            <Icon name={muted ? "soundOff" : "soundOn"} /> {muted ? "Sounds off" : "Sounds on"}
          </button>
        </div>
      )}
    </div>
  );
}
