"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  ShieldCheck,
  Users,
  Wallet,
  FolderOpen,
} from "lucide-react";
type DemoUser = { id: string; name: string; email: string; role: string };
export default function Login() {
  const [users, setUsers] = useState<DemoUser[]>([]),
    [demo, setDemo] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const router = useRouter();
  useEffect(() => {
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => {
        setUsers(d.users);
        setDemo(d.demo);
      })
      .catch(() => setError("Unable to load sign-in options."));
  }, []);
  async function login(data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      router.push(d.redirect || "/");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    login(Object.fromEntries(new FormData(e.currentTarget)));
  }
  return (
    <main className="login-page">
      <section className="login-story">
        <div className="brand">
          <span className="brand-mark">S</span>
          <span>stafflow.</span>
        </div>
        <div>
          <span className="pill">YOUR PEOPLE. YOUR WORKSPACE.</span>
          <h1>
            Great teams
            <br />
            deserve a<br />
            <em>better flow.</em>
          </h1>
          <p>
            People, approvals, payroll, and the documents
            <br />
            that bring it all together.
          </p>
          <div className="login-features">
            <span>
              <Users size={19} />
              Connected teams
            </span>
            <span>
              <Wallet size={19} />
              Clear payroll
            </span>
            <span>
              <FolderOpen size={19} />
              Organised documents
            </span>
          </div>
        </div>
        <small>Built for a smoother workday.</small>
      </section>
      <section className="login-form-wrap">
        <div className="login-form">
          <p className="eyebrow">WELCOME TO YOUR WORKSPACE</p>
          <h2>Let’s get you signed in.</h2>
          <p>Manage your workday in one place.</p>
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          <form onSubmit={submit}>
            <label className="field">
              <span>Work email</span>
              <input
                type="email"
                name="email"
                required
                placeholder="you@company.com"
              />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                type="password"
                name="password"
                required
                placeholder="Enter your password"
              />
            </label>
            <button className="primary" disabled={busy}>
              Sign in <ArrowRight size={17} />
            </button>
          </form>
          <p className="login-hint">
            <Link href="/forgot-password">Forgot password or login email?</Link>
          </p>
          {demo && (
            <>
              <div className="login-divider">
                <span>OR EXPLORE THE DEMO</span>
              </div>
              <div className="demo-users">
                {users.map((u) => (
                  <button
                    disabled={busy}
                    key={u.id}
                    onClick={() => login({ demoUserId: u.id })}
                  >
                    <span className="avatar light">{u.name[0]}</span>
                    <span>
                      <strong>{u.name}</strong>
                      <small>{u.role.toLowerCase()}</small>
                    </span>
                    <ArrowRight size={16} />
                  </button>
                ))}
              </div>
              <div className="login-hint">
                <ShieldCheck size={17} />
                <span>
                  Synthetic demo data. Choose a role to explore its workspace.
                </span>
              </div>
            </>
          )}
        </div>
      </section>
    </main>
  );
}
