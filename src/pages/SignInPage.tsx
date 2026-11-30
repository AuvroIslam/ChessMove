import "../styles/pages/account.css";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { authErrorMessage, useAuth, type AuthOutcome } from "../lib/auth";
import { NAME_RULE, cleanName } from "../lib/profiles";
import { Icon } from "../components/Icon";

type Mode = "signin" | "signup" | "reset";

export function SignInPage() {
  const { user, profile, isGuest, loading, available, signInGoogle, signInEmail, signUpEmail, resetPassword, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  const backTo = from && from !== "/signin" ? from : "/";

  const [mode, setMode] = useState<Mode>((location.state as { mode?: Mode } | null)?.mode === "signup" ? "signup" : "signin");
  const [name, setNameValue] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  // signed into an account that already existed: the guest progress stayed behind, so say so first
  const [switched, setSwitched] = useState(false);

  function finish(outcome: AuthOutcome | void) {
    if (outcome && outcome.switched) setSwitched(true);
    else navigate(backTo);
  }

  function switchMode(m: Mode) {
    setMode(m);
    setError(null);
    setInfo(null);
  }

  async function google() {
    setBusy("google");
    setError(null);
    try {
      finish(await signInGoogle());
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    const mail = email.trim();
    if (!mail) return setError("Type your email address.");
    if (mode === "reset") {
      setBusy("email");
      try {
        await resetPassword(mail);
        setInfo("Check your inbox. We sent a link to set a new password.");
      } catch (err) {
        setError(authErrorMessage(err));
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!password) return setError("Type your password.");
    const goodName = cleanName(name);
    if (mode === "signup" && !goodName) return setError(NAME_RULE);
    if (mode === "signup" && password.length < 6) return setError("Pick a longer password. It needs at least 6 characters.");
    setBusy("email");
    try {
      finish(mode === "signup" ? await signUpEmail(goodName ?? name, mail, password) : await signInEmail(mail, password));
    } catch (err) {
      setError(authErrorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  if (switched) {
    return (
      <div className="page signin-page">
        <div className="signin-wrap">
          <div className="card signin-card">
            <h1 className="signin-title">Welcome back</h1>
            <p className="muted">
              You're signed in as <b className="signin-who">{profile?.name ?? user?.email ?? "you"}</b>. This account already existed, so your games as a guest
              stay with the guest.
            </p>
            <Link to={backTo} className="btn primary block">
              <Icon name="forward" size={18} />
              Continue
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // already signed in with a real account
  if (!loading && user && !isGuest) {
    return (
      <div className="page signin-page">
        <div className="signin-wrap">
          <div className="card signin-card">
            <h1 className="signin-title">You're signed in</h1>
            <p className="muted">
              Signed in as <b className="signin-who">{profile?.name ?? user.email ?? "you"}</b>.
            </p>
            <div className="signin-done">
              <Link to="/" className="btn primary block">
                <Icon name="home" size={18} />
                Go to Home
              </Link>
              <button className="btn ghost block" onClick={() => signOut()}>
                <Icon name="signOut" size={18} />
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const disabled = busy !== null;
  return (
    <div className="page signin-page">
      <div className="signin-wrap">
        <div className="card signin-card">
          <h1 className="signin-title">{mode === "signup" ? "Create your account" : mode === "reset" ? "Reset your password" : "Sign in"}</h1>
          {available ? (
            <p className="muted signin-lead">
              {mode === "reset"
                ? "Type your email and we'll send you a link to set a new password."
                : "Keep your PLO and runs on every device, and get on the leaderboard."}
            </p>
          ) : (
            <p className="signin-msg bad" role="status">
              <Icon name="offline" size={16} />
              Accounts are offline right now. You can still play as a guest.
            </p>
          )}

          {mode !== "reset" && (
            <>
              <button className="btn block signin-google" onClick={google} disabled={disabled || !available}>
                <span className="signin-g" aria-hidden="true">
                  G
                </span>
                {busy === "google" ? "Opening Google" : "Continue with Google"}
              </button>
              <div className="signin-or">
                <span>or with email</span>
              </div>
              <div className="segmented signin-tabs" role="tablist">
                <button type="button" role="tab" aria-selected={mode === "signin"} onClick={() => switchMode("signin")}>
                  Sign in
                </button>
                <button type="button" role="tab" aria-selected={mode === "signup"} onClick={() => switchMode("signup")}>
                  Create account
                </button>
              </div>
            </>
          )}

          <form className="signin-form" onSubmit={submit} noValidate>
            {mode === "signup" && (
              <label className="signin-field">
                <span className="form-label">Name</span>
                <input className="input" value={name} onChange={(e) => setNameValue(e.target.value)} maxLength={20} autoComplete="nickname" placeholder="3 to 20 letters or numbers" />
              </label>
            )}
            <label className="signin-field">
              <span className="form-label">Email</span>
              <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" />
            </label>
            {mode !== "reset" && (
              <label className="signin-field">
                <span className="row between">
                  <span className="form-label">Password</span>
                  {mode === "signin" && (
                    <button type="button" className="signin-link" onClick={() => switchMode("reset")}>
                      Forgot password?
                    </button>
                  )}
                </span>
                <input
                  className="input"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  placeholder={mode === "signup" ? "At least 6 characters" : undefined}
                />
              </label>
            )}
            {error && (
              <p className="signin-msg bad" role="alert">
                <Icon name="warning" size={16} />
                {error}
              </p>
            )}
            {info && (
              <p className="signin-msg good" role="status">
                <Icon name="mail" size={16} />
                {info}
              </p>
            )}
            <button type="submit" className="btn primary block" disabled={disabled || !available}>
              <Icon name={mode === "reset" ? "mail" : "signIn"} size={18} />
              {busy === "email" ? "One moment" : mode === "signup" ? "Create account" : mode === "reset" ? "Send reset link" : "Sign in"}
            </button>
            {mode === "reset" && (
              <button type="button" className="btn ghost block" onClick={() => switchMode("signin")}>
                <Icon name="back" size={18} />
                Back to sign in
              </button>
            )}
          </form>

          {isGuest && mode !== "reset" && (
            <p className="tiny muted signin-note">
              {mode === "signup" ? "Your guest PLO, runs and matches move to the new account." : "New here? Create an account and your guest progress comes with you."}
            </p>
          )}
        </div>
        <Link to={backTo} className="btn ghost signin-guest">
          Keep playing as guest
        </Link>
      </div>
    </div>
  );
}
