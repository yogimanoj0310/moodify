import { useEffect, useState } from "react";
import { ArrowRight, Clapperboard, X } from "lucide-react";
import { useAuth } from "../auth/AuthContext.jsx";

function messageFromError(error) {
  return error.response?.data?.error || error.message || "Something went wrong. Please try again.";
}

export default function AuthDialog({ open, onClose }) {
  const { login, register } = useAuth();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const credentials = { email, password };
      if (mode === "register") await register(credentials);
      else await login(credentials);
      onClose();
    } catch (requestError) {
      setError(messageFromError(requestError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section aria-labelledby="auth-title" aria-modal="true" className="auth-dialog modal-panel" role="dialog">
        <button aria-label="Close sign in" className="modal-close icon-button" onClick={onClose} type="button">
          <X size={18} />
        </button>
        <div className="auth-emblem"><Clapperboard size={22} /></div>
        <p className="eyebrow">YOUR NEXT FAVORITE NIGHT</p>
        <h2 id="auth-title">{mode === "login" ? "Welcome back" : "Join MoodReel"}</h2>
        <p className="muted-copy">
          {mode === "login"
            ? "Sign in to revisit your mood, save your picks and share a card."
            : "Create an account to save your discoveries and publish mood cards."}
        </p>

        <div aria-label="Account action" className="auth-tabs" role="tablist">
          <button aria-selected={mode === "login"} className={mode === "login" ? "selected" : ""} onClick={() => { setMode("login"); setError(""); }} role="tab" type="button">
            Sign in
          </button>
          <button aria-selected={mode === "register"} className={mode === "register" ? "selected" : ""} onClick={() => { setMode("register"); setError(""); }} role="tab" type="button">
            Create account
          </button>
        </div>

        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="auth-email">Email address</label>
          <input
            autoComplete="email"
            id="auth-email"
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            required
            type="email"
            value={email}
          />
          <label htmlFor="auth-password">Password</label>
          <input
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            id="auth-password"
            minLength={8}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="At least 8 characters"
            required
            type="password"
            value={password}
          />
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button full-width" disabled={busy} type="submit">
            {busy ? "One moment…" : mode === "login" ? "Sign in" : "Create account"}
            {!busy && <ArrowRight size={17} />}
          </button>
        </form>
        <p className="auth-footnote">Three free mood prompts are waiting for you.</p>
      </section>
    </div>
  );
}
