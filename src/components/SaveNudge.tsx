// A reminder on result screens (ranked match, puzzle run, position run) for players without an
// account: what they just earned lives on this device only until they sign up.
// Styles: src/styles/fluid.css (".save-nudge").
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";
import { Icon } from "./Icon";

/** `back`: where to return after signing in (default: this page) */
export function SaveNudge({ what, back }: { what: string; back?: string }) {
  const { user, isGuest, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading || (user && !isGuest)) return null;
  return (
    <div className="save-nudge">
      <span className="save-nudge-icon">
        <Icon name="shield" size={22} />
      </span>
      <span className="save-nudge-text">
        <b>Save your progress</b>
        <span>You're playing as a guest, so {what} stays on this device only. Create a free account to keep it everywhere and get on the leaderboard.</span>
      </span>
      <span className="save-nudge-actions">
        <Link to="/signin" state={{ from: back ?? pathname, mode: "signup" }} className="btn primary small">
          Sign up
        </Link>
        <Link to="/signin" state={{ from: back ?? pathname }} className="save-nudge-login">
          Log in
        </Link>
      </span>
    </div>
  );
}
