"use client";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import Link from "next/link";
function subscribeHash(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}
const readHash = () => window.location.hash.slice(1);
const serverHash = () => "";
export default function Recovery({ reset = false }: { reset?: boolean }) {
  const token = useSyncExternalStore(subscribeHash, readHash, serverHash);
  const [resetDone, setResetDone] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [configured, setConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    if (!reset)
      void fetch("/api/recovery")
        .then((r) => r.json())
        .then((d) => setConfigured(d.configured))
        .catch(() => setError("Unable to check recovery availability."));
  }, [reset]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (reset && data.password !== data.confirm) {
      setError("Passwords must match.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch("/api/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          reset
            ? { op: "reset", token, password: data.password }
            : { op: "request", email: data.email },
        ),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      setMessage(
        reset
          ? "Password updated. Previous sessions have been signed out. Sign in with your new password."
          : body.message,
      );
      if (reset) {
        setResetDone(true);
        window.history.replaceState(null, "", "/reset-password");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Recovery failed.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="recovery-main">
      <section className="panel module-body">
        <p className="eyebrow">stafflow</p>
        <h1>{reset ? "Set a new password" : "Recover your account"}</h1>
        {error && (
          <p className="alert error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="alert success" role="status">
            {message}
          </p>
        )}
        {!reset && configured === false && (
          <p className="info-banner">
            Email recovery is not configured yet. Your administrator can help
            you recover access.
          </p>
        )}
        {!reset || (token && !resetDone) ? (
          <form className="module-form spaced" onSubmit={submit}>
            {reset ? (
              <>
                <label className="field">
                  New password
                  <input
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    disabled={busy}
                  />
                </label>
                <label className="field">
                  Confirm password
                  <input
                    name="confirm"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={10}
                    maxLength={128}
                    disabled={busy}
                  />
                </label>
              </>
            ) : (
              <label className="field">
                Login email
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  maxLength={254}
                  disabled={busy}
                />
              </label>
            )}
            <button
              className="primary"
              disabled={busy || (!reset && configured !== true)}
            >
              {busy
                ? "Please wait…"
                : reset
                  ? "Update password"
                  : "Email reset link"}
            </button>
          </form>
        ) : (
          !message && (
            <p className="info-banner">
              Open the full link from your reset email. Links expire after 30
              minutes and can be used once.
            </p>
          )
        )}
        {!reset && (
          <div className="spaced">
            <h2>Forgot your username?</h2>
            <p>
              Your login email is your username. Ask your organisation
              administrator to look up your email in People using your name or
              employee code. We do not publish account emails through recovery.
            </p>
          </div>
        )}
        <p className="spaced">
          <Link className="secondary" href="/login">
            Back to sign in
          </Link>
        </p>
      </section>
    </main>
  );
}
