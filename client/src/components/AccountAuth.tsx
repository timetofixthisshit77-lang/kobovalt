import { useState } from "react";
import {
  ArrowRight,
  Eye,
  EyeOff,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import type { KoboState } from "@/hooks/useKobo";
import { toast } from "sonner";

export default function AccountAuth({ k }: { k: KoboState }) {
  const [mode, setMode] = useState<"login" | "signup">(
    new URLSearchParams(window.location.search).get("auth") === "signup"
      ? "signup"
      : "login"
  );
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (mode === "signup" && password !== confirm) {
      setError("Your passwords do not match.");
      return;
    }
    try {
      if (mode === "signup")
        await k.signup({
          name: name.trim(),
          identifier: identifier.trim(),
          password,
        });
      else await k.login({ identifier: identifier.trim(), password });
      k.setDemoOverride(false);
      setPassword("");
      setConfirm("");
      window.history.replaceState(null, "", "/account");
      toast.success(
        mode === "signup"
          ? "Your account is ready. Let’s build your first vault."
          : "You’re logged in. Your vaults are waiting."
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not access your account."
      );
    }
  }
  return (
    <section className="auth-layout">
      <div className="auth-intro">
        <span className="section-kicker">YOUR NEXT CHAPTER STARTS HERE</span>
        <h1>
          Your goals deserve
          <br />
          <span className="emerald">a place to grow.</span>
        </h1>
        <p>
          Create your KoboValt account to fund a vault, follow every second, and
          enjoy your progress.
        </p>
        <div className="auth-benefit">
          <ShieldCheck size={18} />
          <div>
            <strong>Secure, persistent sessions</strong>
            <span>Your account stays connected across refreshes.</span>
          </div>
        </div>
        <div className="auth-benefit">
          <LockKeyhole size={18} />
          <div>
            <strong>Terms built around you</strong>
            <span>Ten starting packages, from 14 to 365 days.</span>
          </div>
        </div>
        <p className="fine-print left">
          Mobile Money deposits and withdrawals are submitted as requests for
          manual review. A deposit is not credited until an administrator
          approves it; withdrawal requests are not transfers.
        </p>
      </div>
      <div className="auth-card">
        <div className="auth-tabs">
          <button
            type="button"
            className={mode === "login" ? "active" : ""}
            onClick={() => {
              setMode("login");
              setError("");
            }}
          >
            Log In
          </button>
          <button
            type="button"
            className={mode === "signup" ? "active" : ""}
            onClick={() => {
              setMode("signup");
              setError("");
            }}
          >
            Sign Up
          </button>
        </div>
        <h2>{mode === "signup" ? "Make it yours." : "Good to see you."}</h2>
        <p>
          {mode === "signup"
            ? "Create an account with your email or phone."
            : "Log in with your email or phone and password."}
        </p>
        <form onSubmit={submit} data-testid="account-auth-form">
          {mode === "signup" && (
            <label className="field-label">
              Full name
              <input
                required
                autoComplete="name"
                value={name}
                onChange={e => setName(e.target.value)}
                minLength={2}
                maxLength={120}
                disabled={k.authBusy}
                placeholder="Your name"
              />
            </label>
          )}
          <label className="field-label">
            Email or phone
            <input
              required
              autoComplete="username"
              value={identifier}
              onChange={e => setIdentifier(e.target.value)}
              disabled={k.authBusy}
              maxLength={320}
              placeholder="you@example.com or +256700123456"
            />
          </label>
          <label className="field-label">
            Password
            <div className="password-field">
              <input
                required
                type={show ? "text" : "password"}
                autoComplete={
                  mode === "signup" ? "new-password" : "current-password"
                }
                minLength={mode === "signup" ? 10 : 1}
                maxLength={128}
                value={password}
                onChange={e => setPassword(e.target.value)}
                disabled={k.authBusy}
                placeholder={
                  mode === "signup" ? "At least 10 characters" : "Your password"
                }
              />
              <button
                type="button"
                aria-label={show ? "Hide password" : "Show password"}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
          {mode === "signup" && (
            <label className="field-label">
              Confirm password
              <input
                required
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={confirm}
                onChange={e => setConfirm(e.target.value)}
                disabled={k.authBusy}
                placeholder="Repeat your password"
              />
            </label>
          )}
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <button
            type="submit"
            className="button primary full"
            disabled={k.authBusy}
          >
            {k.authBusy ? (
              <LoaderCircle size={16} className="spin" />
            ) : (
              <ArrowRight size={16} />
            )}
            {k.authBusy
              ? "One moment…"
              : mode === "signup"
                ? "Create account"
                : "Log in"}
          </button>
          <p className="fine-print left">
            Email and phone are login identifiers. Verification messages and
            password-reset delivery are not connected yet.
          </p>
        </form>
      </div>
    </section>
  );
}
