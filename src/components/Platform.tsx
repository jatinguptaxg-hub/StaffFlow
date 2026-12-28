"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
type Org = {
  id: string;
  name: string;
  address: string;
  accessEnabled: boolean;
  activeUntil: string | null;
};
export default function Platform() {
  const router = useRouter();
  const [orgs, setOrgs] = useState<Org[]>([]),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [create, setCreate] = useState(false);
  const [durations, setDurations] = useState<Record<string, string>>({});
  async function load() {
    const response = await fetch("/api/platform", { cache: "no-store" });
    if (response.status === 401) {
      router.replace("/login");
      return;
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error);
    setOrgs(data.organisations);
  }
  useEffect(() => {
    let mounted = true;
    void fetch("/api/platform", { cache: "no-store" })
      .then(async (response) => {
        if (response.status === 401) {
          router.replace("/login");
          return;
        }
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        if (mounted) setOrgs(data.organisations);
      })
      .catch((e) => {
        if (mounted) setError(e.message);
      });
    return () => {
      mounted = false;
    };
  }, [router]);
  async function act(op: string, data: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, data }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error);
      await load();
      setNotice(
        op === "createOrganization"
          ? "Organisation created. Its administrator can sign in with the credentials you supplied."
          : "Organisation access updated.",
      );
      setCreate(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void act(
      "createOrganization",
      Object.fromEntries(new FormData(e.currentTarget)),
    );
  }
  return (
    <main className="platform-main">
      <header className="panel-heading">
        <div>
          <p className="eyebrow">stafflow · PLATFORM OWNER</p>
          <h1>Organisation access</h1>
        </div>
        <button
          className="secondary"
          onClick={async () => {
            await fetch("/api/auth", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ logout: true }),
            });
            router.replace("/login");
          }}
        >
          Sign out
        </button>
      </header>
      <p>
        Control company onboarding and access periods. Company staff, salaries,
        payroll and documents remain in their separate workspaces.
      </p>
      {error && (
        <p role="alert" className="alert error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert success">
          {notice}
        </p>
      )}
      <section className="panel spaced">
        <div className="panel-heading">
          <h2>Organisations</h2>
          <button
            className="primary"
            disabled={busy}
            onClick={() => setCreate(!create)}
          >
            + Create organisation
          </button>
        </div>
        {create && (
          <form className="module-form module-body" onSubmit={submit}>
            {[
              { name: "name", label: "Organisation name" },
              { name: "address", label: "Address", optional: true },
              { name: "adminName", label: "First administrator name" },
              { name: "email", label: "Administrator email", type: "email" },
              {
                name: "password",
                label: "Initial password (10+ characters)",
                type: "password",
              },
            ].map((field) => (
              <label className="field" key={field.name}>
                {field.label}
                <input
                  name={field.name}
                  required={!field.optional}
                  type={field.type || "text"}
                  minLength={field.type === "password" ? 10 : undefined}
                  maxLength={field.type === "password" ? 128 : 300}
                  disabled={busy}
                />
              </label>
            ))}
            <label className="field">
              Access days
              <input
                name="activeDays"
                type="number"
                required
                min="1"
                max="3650"
                defaultValue="30"
                disabled={busy}
              />
            </label>
            <button className="primary" disabled={busy}>
              Create organisation
            </button>
          </form>
        )}
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Organisation</th>
                <th>Status</th>
                <th>Access expires (India time)</th>
                <th>Access days</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {orgs.map((org) => {
                const expired =
                  !!org.activeUntil && new Date(org.activeUntil) <= new Date();
                return (
                  <tr key={org.id}>
                    <td>
                      <strong>{org.name}</strong>
                      <br />
                      <small>{org.address}</small>
                    </td>
                    <td>
                      {!org.accessEnabled
                        ? "Suspended"
                        : expired
                          ? "Expired"
                          : "Active"}
                    </td>
                    <td>
                      {org.activeUntil
                        ? new Date(org.activeUntil).toLocaleString("en-IN", {
                            timeZone: "Asia/Kolkata",
                          })
                        : "Not set — existing organisation"}
                    </td>
                    <td>
                      <input
                        className="access-days"
                        aria-label={`${org.name} access days`}
                        type="number"
                        min="1"
                        max="3650"
                        value={durations[org.id] ?? "30"}
                        onChange={(e) =>
                          setDurations({
                            ...durations,
                            [org.id]: e.target.value,
                          })
                        }
                      />
                    </td>
                    <td>
                      <div className="platform-actions">
                        <button
                          className="secondary"
                          disabled={
                            busy ||
                            !Number.isInteger(
                              Number(durations[org.id] ?? 30),
                            ) ||
                            Number(durations[org.id] ?? 30) < 1 ||
                            Number(durations[org.id] ?? 30) > 3650
                          }
                          onClick={() =>
                            void act("setAccessPeriod", {
                              id: org.id,
                              activeDays: Number(durations[org.id] ?? 30),
                            })
                          }
                        >
                          Set days from now
                        </button>
                        <button
                          className="primary"
                          disabled={
                            busy ||
                            !Number.isInteger(
                              Number(durations[org.id] ?? 30),
                            ) ||
                            Number(durations[org.id] ?? 30) < 1 ||
                            Number(durations[org.id] ?? 30) > 3650
                          }
                          onClick={() =>
                            void act("extendAccess", {
                              id: org.id,
                              activeDays: Number(durations[org.id] ?? 30),
                            })
                          }
                        >
                          {expired ? "Renew access" : "Grant / extend access"}
                        </button>
                        <button
                          className="secondary"
                          disabled={busy}
                          onClick={() =>
                            void act(
                              org.accessEnabled
                                ? "suspendAccess"
                                : "resumeAccess",
                              { id: org.id },
                            )
                          }
                        >
                          {org.accessEnabled ? "Suspend now" : "Resume"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="panel-footnote">
          Access days are 24-hour periods. Set days from now replaces the
          current deadline. Extensions add days to the current expiry, or start
          now if access expired. Suspension takes effect immediately and keeps
          company records. Resuming an expired organisation still requires
          renewal.
        </p>
      </section>
    </main>
  );
}
