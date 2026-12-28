"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import type { getState } from "@/lib/workforce";
type State = Awaited<ReturnType<typeof getState>>;
type Project = State["projects"][number];
const iso = (v: string | Date) => new Date(v).toISOString().slice(0, 10);
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
const label = (v: string) => v.replaceAll("_", " ");
const taskLabel = (v: string) =>
  (
    ({ TODO: "To do", IN_PROGRESS: "In progress", DONE: "Done" }) as Record<
      string,
      string
    >
  )[v] || v;
function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault();
  return Object.fromEntries(new FormData(e.currentTarget));
}
export default function ExtendedModules({
  section,
  state,
  act,
}: {
  section: string;
  state: State;
  act: (op: string, data: Record<string, unknown>) => Promise<boolean>;
}) {
  const admin = state.user.role === "ADMIN",
    manager = admin || state.user.role === "MANAGER";
  const [project, setProject] = useState<Project | null | undefined>(),
    [task, setTask] = useState(false),
    [busy, setBusy] = useState(false),
    [period, setPeriod] = useState(today().slice(0, 7)),
    [query, setQuery] = useState("");
  async function save(op: string, data: Record<string, unknown>) {
    setBusy(true);
    try {
      return await act(op, data);
    } finally {
      setBusy(false);
    }
  }
  const person = (id: string | null) =>
    state.directory.find((p) => p.id === id)?.name || "Unassigned";
  const charges = state.timesheets.flatMap((t) =>
    t.entries.length
      ? t.entries.map((e) => ({ ...e, userId: t.userId, status: t.status }))
      : [
          {
            id: t.id,
            date: t.weekStartDate,
            projectId: t.projectId,
            hours: t.hoursWorked,
            description: t.notes || "Weekly summary",
            billable:
              state.projects.find((p) => p.id === t.projectId)?.billable ||
              false,
            userId: t.userId,
            status: t.status,
          },
        ],
  );
  const projectHours = (id: string) =>
    charges
      .filter((c) => c.projectId === id && c.status === "APPROVED")
      .reduce((s, c) => s + c.hours, 0);
  const report = charges.filter((c) => iso(c.date).startsWith(period));
  const approved = report.filter((c) => c.status === "APPROVED");
  function download() {
    const rows = [
      [
        "Date",
        "Person",
        "Project",
        "Client",
        "Hours",
        "Billable",
        "Status",
        "Description",
      ],
      ...report.map((c) => {
        const p = state.projects.find((p) => p.id === c.projectId);
        return [
          iso(c.date),
          person(c.userId),
          p?.name || "Internal",
          p?.client.name || "",
          c.hours,
          c.billable ? "Yes" : "No",
          c.status,
          c.description,
        ];
      }),
    ];
    const csv = rows
      .map((r) =>
        r
          .map((v) => {
            let s = String(v);
            if (/^[=+@\-\t\r]/.test(s)) s = "'" + s;
            return '"' + s.replaceAll('"', '""') + '"';
          })
          .join(","),
      )
      .join("\r\n");
    const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `stafflow-time-${period}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }
  if (section === "guide")
    return (
      <>
        <section className="panel">
          <div className="panel-heading">
            <div>
              <p className="eyebrow">YOUR FIRST WALKTHROUGH</p>
              <h2>One system. Three clear roles.</h2>
            </div>
          </div>
          <div className="module-body">
            <p>
              Administrators set up people, projects and payroll. Managers
              review their direct reports&apos; requests. Employees log time,
              request leave, claim expenses and read their payslips.
            </p>
            <div className="guide-steps">
              {[
                {
                  name: "1. Set up your organisation",
                  detail:
                    "Review organisation details and payroll day. The demo includes Nexus Advisory and a separate Apex organisation.",
                  url: "/settings",
                  adminOnly: true,
                },
                {
                  name: "2. Add people and reporting lines",
                  detail:
                    "Set a Junior, Senior, Lead, Head or Director level; choose app permissions and an assigned approver. Browse the reporting tree.",
                  url: admin ? "/team" : "/hierarchy",
                  adminOnly: false,
                },
                {
                  name: "3. Create clients and project charge codes",
                  detail:
                    "Add a client, create a project, set its hour budget and assign the people who can charge time.",
                  url: "/projects",
                  adminOnly: false,
                },
                {
                  name: "4. Log daily project time",
                  detail:
                    "Split the week across days and projects. Save a draft, submit it, or withdraw a submitted sheet to edit it.",
                  url: "/timesheets",
                  adminOnly: false,
                },
                {
                  name: "5. Review requests",
                  detail:
                    "An assigned approver accepts or rejects time, leave and expenses. Rejections include a reason. Self-approval is blocked.",
                  url: manager ? "/approvals" : "/leave",
                  adminOnly: false,
                },
                {
                  name: "6. Prepare and publish payroll",
                  detail:
                    "Resolve pending inputs, prepare the month's payroll, and have a second administrator publish it. Published payslips stay immutable.",
                  url: admin ? "/payroll" : "/payslips",
                  adminOnly: false,
                },
                {
                  name: "7. Keep delivery and onboarding moving",
                  detail:
                    "Assign tasks, check the team calendar, read policies and review time reports.",
                  url: "/tasks",
                  adminOnly: false,
                },
              ]
                .filter(
                  (s) =>
                    (!s.adminOnly || admin) &&
                    state.user.visibleModules.includes(s.url.slice(1)),
                )
                .map((s) => (
                  <Link href={s.url} className="guide-step" key={s.name}>
                    <strong>{s.name} →</strong>
                    <p>{s.detail}</p>
                  </Link>
                ))}
            </div>
          </div>
        </section>
        <section className="panel spaced">
          <div className="panel-heading">
            <h2>Your onboarding progress</h2>
          </div>
          <div className="module-body">
            <p className="directory-row">
              Profile{" "}
              <strong>
                {state.staff.find((s) => s.id === state.user.id)?.phone
                  ? "Contact details added"
                  : "Add a phone number in My profile"}
              </strong>
            </p>
            <p className="directory-row">
              Policies{" "}
              <strong>
                {
                  state.documents.filter(
                    (d) =>
                      d.category === "POLICY" &&
                      d.acknowledgements.some(
                        (a) => a.userId === state.user.id,
                      ),
                  ).length
                }{" "}
                /{" "}
                {state.documents.filter((d) => d.category === "POLICY").length}{" "}
                acknowledged
              </strong>
            </p>
            <p className="directory-row">
              Timesheets{" "}
              <strong>
                {
                  state.timesheets.filter(
                    (t) =>
                      t.userId === state.user.id &&
                      ["SUBMITTED", "APPROVED"].includes(t.status),
                  ).length
                }{" "}
                submitted / approved
              </strong>
            </p>
            <Link className="secondary" href="/profile">
              Open my profile
            </Link>
          </div>
        </section>
        <section className="panel spaced">
          <div className="panel-heading">
            <h2>Use stafflow on your phone</h2>
          </div>
          <div className="module-body">
            <p>
              Connect your phone to this computer&apos;s Wi-Fi and open the link
              below. Keep the computer and app server running.
            </p>
            {state.mobileUrl ? (
              <a className="mobile-url" href={state.mobileUrl}>
                {state.mobileUrl}
              </a>
            ) : (
              <p className="muted">
                Use your deployed HTTPS address, or configure MOBILE_DEMO_URL
                for a local Wi-Fi preview.
              </p>
            )}
            <p className="muted">
              The same responsive web app works on phones, tablets and
              computers. A deployed HTTPS version can be added to the home
              screen; this local Wi-Fi preview uses your phone&apos;s browser.
            </p>
          </div>
        </section>
        <div className="info-banner spaced">
          Demo accounts use StaffFlow2026! unless configured otherwise. Senior
          manager: lead@staffflow.com. Junior analyst: associate@staffflow.com.
          Sign out to switch roles. Sample data is illustrative; statutory
          filings and bank transfers are not enabled.
        </div>
      </>
    );
  if (section === "hierarchy") {
    const active = state.directory.filter((p) => p.status !== "INACTIVE");
    function branch(
      p: (typeof active)[number],
      seen: string[],
    ): React.ReactNode {
      if (seen.includes(p.id)) return null;
      const children = active.filter((c) => c.managerId === p.id);
      return (
        <li key={p.id}>
          <div className="org-person">
            <span className="avatar light">
              {p.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{p.name}</strong>
              <small>
                {p.designation} · {label(p.grade)}
              </small>
              <small>
                {p.department} · {label(p.role)} access
              </small>
            </div>
            {children.length > 0 && (
              <span className="count">{children.length} direct</span>
            )}
          </div>
          {children.length > 0 && (
            <ul>{children.map((c) => branch(c, [...seen, p.id]))}</ul>
          )}
        </li>
      );
    }
    return (
      <>
        <div className="info-banner">
          Reporting lines identify each person&apos;s approver. Junior, Senior,
          Lead, Head and Director describe seniority; app access is controlled
          separately.
        </div>
        <section className="panel">
          <div className="panel-heading">
            <h2>{state.organization?.name} · Reporting tree</h2>
            {admin && (
              <Link className="secondary" href="/team">
                Manage people
              </Link>
            )}
          </div>
          <ul className="org-tree">
            {active
              .filter(
                (p) =>
                  !p.managerId || !active.some((m) => m.id === p.managerId),
              )
              .map((p) => branch(p, []))}
          </ul>
        </section>
        <div className="department-grid">
          {[...new Set(active.map((p) => p.department || "Unassigned"))].map(
            (d) => (
              <section className="panel" key={d}>
                <div className="panel-heading">
                  <h2>{d}</h2>
                  <span className="count">
                    {
                      active.filter((p) => (p.department || "Unassigned") === d)
                        .length
                    }
                  </span>
                </div>
                <div className="module-body">
                  {active
                    .filter((p) => (p.department || "Unassigned") === d)
                    .map((p) => (
                      <p className="directory-row" key={p.id}>
                        <strong>{p.name}</strong>
                        <small>
                          {label(p.grade)} · {p.designation}
                        </small>
                      </p>
                    ))}
                </div>
              </section>
            ),
          )}
        </div>
      </>
    );
  }
  if (section === "projects")
    return (
      <>
        <div className="info-banner">
          Budget progress uses approved time visible to your role:
          organisation-wide for administrators, your direct team for managers,
          and your own time for staff.
        </div>
        <div className="module-toolbar">
          <label className="field">
            Find a project
            <input
              placeholder="Search name, code or client"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {admin && (
            <button className="primary" onClick={() => setProject(null)}>
              + Add project
            </button>
          )}
        </div>
        {project !== undefined && (
          <section className="panel editor-panel">
            <div className="panel-heading">
              <h2>{project ? "Edit project" : "Create project"}</h2>
              <button
                className="secondary"
                onClick={() => setProject(undefined)}
              >
                Close
              </button>
            </div>
            <form
              key={project?.id || "new"}
              className="module-form"
              onSubmit={async (e) => {
                const f = fields(e);
                const members = new FormData(e.currentTarget).getAll(
                  "memberIds",
                );
                if (
                  await save("saveProject", {
                    ...f,
                    ...(project ? { id: project.id } : {}),
                    managerId: f.managerId || null,
                    billable: f.billable === "on",
                    memberIds: members,
                  })
                )
                  setProject(undefined);
              }}
            >
              <div className="form-grid">
                <label className="field">
                  Project name
                  <input name="name" required defaultValue={project?.name} />
                </label>
                <label className="field">
                  Charge code
                  <input
                    name="code"
                    required
                    placeholder="e.g. EV-002"
                    defaultValue={project?.code}
                  />
                </label>
                <label className="field">
                  Client
                  <select
                    name="clientId"
                    required
                    defaultValue={project?.clientId}
                  >
                    <option value="">Choose client</option>
                    {state.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Project lead
                  <select
                    name="managerId"
                    defaultValue={project?.managerId || ""}
                  >
                    <option value="">Unassigned</option>
                    {state.directory
                      .filter(
                        (p) =>
                          ["ADMIN", "MANAGER"].includes(p.role) &&
                          p.status === "ACTIVE",
                      )
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  Budget (hours)
                  <input
                    type="number"
                    step="0.25"
                    name="budgetHours"
                    required
                    min="0"
                    max="1000000"
                    defaultValue={project?.budgetHours || 0}
                  />
                </label>
                <label className="field">
                  Status
                  <select
                    name="status"
                    defaultValue={project?.status || "ACTIVE"}
                  >
                    {["ACTIVE", "ON_HOLD", "COMPLETED"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label className="field full">
                  Description
                  <textarea
                    name="description"
                    maxLength={2000}
                    defaultValue={project?.description}
                  />
                </label>
              </div>
              <label className="check-label">
                <input
                  type="checkbox"
                  name="billable"
                  defaultChecked={project?.billable ?? true}
                />{" "}
                Client-billable project
              </label>
              <fieldset className="membership">
                <legend>Team members</legend>
                <p className="muted">
                  Select who can charge time. With nobody selected, all active
                  organisation staff can charge time.
                </p>
                {state.directory
                  .filter((p) => p.status !== "INACTIVE")
                  .map((p) => (
                    <label key={p.id} className="check-label">
                      <input
                        name="memberIds"
                        type="checkbox"
                        value={p.id}
                        defaultChecked={project?.members.some(
                          (m) => m.userId === p.id,
                        )}
                      />
                      {p.name} · {label(p.grade)}
                    </label>
                  ))}
              </fieldset>
              <div className="editor-actions">
                <button
                  className="primary"
                  disabled={busy || !state.clients.length}
                >
                  {busy ? "Saving…" : "Save project"}
                </button>
                {!state.clients.length && (
                  <Link href="/clients">Create a client first →</Link>
                )}
              </div>
            </form>
          </section>
        )}
        <div className="project-grid">
          {state.projects
            .filter((p) =>
              `${p.name} ${p.code} ${p.client.name}`
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((p) => {
              const hours = projectHours(p.id),
                percent = p.budgetHours
                  ? Math.round((hours / p.budgetHours) * 100)
                  : 0;
              return (
                <section className="panel project-card" key={p.id}>
                  <div className="panel-heading">
                    <div>
                      <p className="eyebrow">
                        {p.code || "NO CODE"} · {p.client.name}
                      </p>
                      <h2>{p.name}</h2>
                    </div>
                    <span className="badge">{label(p.status)}</span>
                  </div>
                  <div className="module-body">
                    <p>
                      {p.description || "Project delivery and time tracking"}
                    </p>
                    <p className="project-lead">
                      Lead: {person(p.managerId)} ·{" "}
                      {p.billable ? "Billable" : "Non-billable"}
                    </p>
                    <div className="budget-meter">
                      <strong>
                        {hours} / {p.budgetHours || "No budget"} hours
                      </strong>
                      <small>
                        {p.budgetHours
                          ? `${percent}% used${percent > 100 ? " · Over budget" : ""}`
                          : "Set a budget to track utilisation"}
                      </small>
                      <progress
                        aria-label={`${p.name} budget used`}
                        max={100}
                        value={Math.min(100, percent)}
                      />
                    </div>
                    <p className="muted">
                      Team:{" "}
                      {p.members.length
                        ? p.members.map((m) => person(m.userId)).join(", ")
                        : "All organisation staff"}
                    </p>
                    <div className="editor-actions">
                      <Link className="secondary" href="/timesheets">
                        Log time
                      </Link>
                      {admin && (
                        <button
                          className="secondary"
                          onClick={() => setProject(p)}
                        >
                          Edit project
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
        </div>
        {!state.projects.length && (
          <p className="empty">
            Create your first client project to start charging time.
          </p>
        )}
      </>
    );
  if (section === "tasks")
    return (
      <>
        <div className="module-toolbar">
          <p className="muted">
            Use tasks for project delivery, onboarding and internal follow-ups.
          </p>
          {manager && (
            <button className="primary" onClick={() => setTask(!task)}>
              {task ? "Close form" : "+ Assign task"}
            </button>
          )}
        </div>
        {task && (
          <section className="panel editor-panel">
            <form
              className="module-form"
              onSubmit={async (e) => {
                const f = fields(e);
                if (
                  await save("saveTask", {
                    ...f,
                    projectId: f.projectId || null,
                  })
                )
                  setTask(false);
              }}
            >
              <div className="form-grid">
                <label className="field">
                  Task title
                  <input required name="title" maxLength={300} />
                </label>
                <label className="field">
                  Assigned to
                  <select required name="assigneeId">
                    {state.staff
                      .filter((p) => p.status !== "INACTIVE")
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  Due date
                  <input
                    required
                    type="date"
                    name="dueDate"
                    defaultValue={today()}
                  />
                </label>
                <label className="field">
                  Priority
                  <select name="priority" defaultValue="NORMAL">
                    {["LOW", "NORMAL", "HIGH"].map((p) => (
                      <option key={p}>{p}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Project
                  <select name="projectId">
                    <option value="">Internal / onboarding</option>
                    {state.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field full">
                  Instructions
                  <textarea name="description" maxLength={2000} />
                </label>
              </div>
              <div className="editor-actions">
                <button disabled={busy} className="primary">
                  Assign task
                </button>
              </div>
            </form>
          </section>
        )}
        <div className="task-board">
          {["TODO", "IN_PROGRESS", "DONE"].map((status) => (
            <section key={status} className="panel">
              <div className="panel-heading">
                <h2>{taskLabel(status)}</h2>
                <span className="count">
                  {state.tasks.filter((t) => t.status === status).length}
                </span>
              </div>
              <div className="module-body">
                {state.tasks
                  .filter((t) => t.status === status)
                  .map((t) => (
                    <article key={t.id} className="task-card">
                      <span className="eyebrow">{t.priority} PRIORITY</span>
                      <h3>{t.title}</h3>
                      <p>{t.description}</p>
                      <small>
                        {person(t.assigneeId)} · Due {iso(t.dueDate)}
                        {iso(t.dueDate) < today() && t.status !== "DONE"
                          ? " · OVERDUE"
                          : ""}
                      </small>
                      <small>
                        {state.projects.find((p) => p.id === t.projectId)
                          ?.name || "Internal"}
                      </small>
                      <label className="field">
                        Progress
                        <select
                          disabled={
                            busy ||
                            (!admin &&
                              t.assigneeId !== state.user.id &&
                              t.createdBy !== state.user.id)
                          }
                          value={t.status}
                          onChange={(e) =>
                            void save("taskStatus", {
                              id: t.id,
                              status: e.target.value,
                            })
                          }
                        >
                          {["TODO", "IN_PROGRESS", "DONE"].map((s) => (
                            <option key={s} value={s}>
                              {taskLabel(s)}
                            </option>
                          ))}
                        </select>
                      </label>
                    </article>
                  ))}
              </div>
            </section>
          ))}
        </div>
      </>
    );
  if (section === "calendar") {
    const first = new Date(`${period}-01T00:00:00Z`),
      days = new Date(
        Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
      ).getUTCDate();
    return (
      <>
        <div className="module-toolbar">
          <label className="field">
            Month
            <input
              type="month"
              value={period}
              onInput={(e) =>
                e.currentTarget.value && setPeriod(e.currentTarget.value)
              }
              onChange={(e) => e.target.value && setPeriod(e.target.value)}
            />
          </label>
          <span className="muted">
            Approved leave shown for your permitted team. Holidays are
            organisation-wide.
          </span>
        </div>
        {admin && (
          <section className="panel editor-panel">
            <form
              className="module-form holiday-form"
              onSubmit={(e) => {
                const f = fields(e);
                void save("holiday", f);
              }}
            >
              <label className="field">
                Holiday name
                <input
                  required
                  name="name"
                  placeholder="e.g. Diwali"
                  maxLength={300}
                />
              </label>
              <label className="field">
                Date
                <input
                  required
                  name="date"
                  type="date"
                  defaultValue={today()}
                />
              </label>
              <button className="primary" disabled={busy}>
                Add / update holiday
              </button>
            </form>
          </section>
        )}
        <section className="panel calendar-panel">
          <div className="calendar-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <strong key={d} className="calendar-heading">
                {d}
              </strong>
            ))}
            {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, i) => (
              <div key={`blank${i}`} className="calendar-blank" />
            ))}
            {Array.from({ length: days }, (_, i) => {
              const date = `${period}-${String(i + 1).padStart(2, "0")}`,
                holidays = state.holidays.filter((h) => iso(h.date) === date),
                leaves = state.leaveRequests.filter(
                  (l) =>
                    l.status === "APPROVED" &&
                    iso(l.startDate) <= date &&
                    iso(l.endDate) >= date,
                );
              return (
                <div
                  className={`calendar-day ${date === today() ? "is-today" : ""}`}
                  key={date}
                >
                  <strong>{i + 1}</strong>
                  {holidays.map((h) => (
                    <p className="calendar-event holiday" key={h.id}>
                      {h.name}
                      {admin && (
                        <button
                          aria-label={`Remove holiday ${h.name}`}
                          disabled={busy}
                          onClick={() =>
                            void save("deleteHoliday", { id: h.id })
                          }
                        >
                          ×
                        </button>
                      )}
                    </p>
                  ))}
                  {leaves.map((l) => (
                    <p className="calendar-event" key={l.id}>
                      {l.user.name}
                      <small>{label(l.type)}</small>
                    </p>
                  ))}
                </div>
              );
            })}
          </div>
        </section>
        <div className="info-banner spaced">
          Holidays are for planning. This demo&apos;s paid leave balance and
          unpaid payroll deductions use calendar days.
        </div>
      </>
    );
  }
  if (section === "reports")
    return (
      <>
        <div className="module-toolbar">
          <label className="field">
            Reporting month
            <input
              type="month"
              value={period}
              onInput={(e) =>
                e.currentTarget.value && setPeriod(e.currentTarget.value)
              }
              onChange={(e) => e.target.value && setPeriod(e.target.value)}
            />
          </label>
          <button className="secondary" onClick={download}>
            Download time report CSV
          </button>
        </div>
        <div className="stats-grid">
          {[
            {
              label: "Approved time",
              value: `${approved.reduce((s, c) => s + c.hours, 0)} hrs`,
            },
            {
              label: "Billable time",
              value: `${approved.filter((c) => c.billable).reduce((s, c) => s + c.hours, 0)} hrs`,
            },
            {
              label: "Awaiting review",
              value: `${report.filter((c) => c.status === "SUBMITTED").reduce((s, c) => s + c.hours, 0)} hrs`,
            },
            {
              label: "Open tasks",
              value: state.tasks.filter((t) => t.status !== "DONE").length,
            },
          ].map((s) => (
            <div className="stat" key={s.label}>
              <p>{s.label}</p>
              <strong>{s.value}</strong>
            </div>
          ))}
        </div>
        <section className="panel spaced">
          <div className="panel-heading">
            <h2>Time by project · {period}</h2>
            <span className="muted">Approved entries only</span>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Project",
                    "Client",
                    "Billable hours",
                    "Internal hours",
                    "Budget hours",
                    "All-time used",
                  ].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[
                  ...state.projects,
                  {
                    id: "",
                    name: "Internal work",
                    client: { name: "Organisation" },
                    budgetHours: 0,
                  },
                ].map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.client.name}</td>
                    <td>
                      {approved
                        .filter(
                          (c) => (c.projectId || "") === p.id && c.billable,
                        )
                        .reduce((s, c) => s + c.hours, 0)}
                    </td>
                    <td>
                      {approved
                        .filter(
                          (c) => (c.projectId || "") === p.id && !c.billable,
                        )
                        .reduce((s, c) => s + c.hours, 0)}
                    </td>
                    <td>{p.budgetHours || "—"}</td>
                    <td>{projectHours(p.id)} hrs</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <section className="panel spaced">
          <div className="panel-heading">
            <h2>People utilisation</h2>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Department</th>
                  <th>Approved hours</th>
                  <th>Billable hours</th>
                  <th>Submitted hours</th>
                </tr>
              </thead>
              <tbody>
                {state.staff.map((p) => (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>{p.department}</td>
                    <td>
                      {approved
                        .filter((c) => c.userId === p.id)
                        .reduce((s, c) => s + c.hours, 0)}
                    </td>
                    <td>
                      {approved
                        .filter((c) => c.userId === p.id && c.billable)
                        .reduce((s, c) => s + c.hours, 0)}
                    </td>
                    <td>
                      {report
                        .filter(
                          (c) => c.userId === p.id && c.status === "SUBMITTED",
                        )
                        .reduce((s, c) => s + c.hours, 0)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <p className="muted spaced">
          Daily entries are reported by their actual work date. Legacy weekly
          summaries are attributed to the week starting month. Reports respect
          your role and team access.
        </p>
      </>
    );
  return null;
}
