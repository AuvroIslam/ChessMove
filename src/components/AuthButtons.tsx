// Sign up and Log in, top right of every main page, for players without an account. Phones show a
// Sign in button in the top bar instead (App.tsx), so this hides there. Styles: fluid.css (".head-auth").
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../lib/auth";

export function AuthButtons() {
  const { user, isGuest, loading } = useAuth();
  const { pathname } = useLocation();
  if (loading || (user && !isGuest)) return null;
  return (
    <span className="head-auth">
      <Link to="/signin" state={{ from: pathname, mode: "signup" }} className="btn primary press">
        Sign up
      </Link>
      <Link to="/signin" state={{ from: pathname }} className="btn press head-login">
        Log in
      </Link>
    </span>
  );
}
