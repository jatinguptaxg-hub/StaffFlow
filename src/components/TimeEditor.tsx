"use client";
import { useState } from "react";
import type { getState } from "@/lib/workforce";
type State = Awaited<ReturnType<typeof getState>>;
type Sheet = State["timesheets"][number];
type Row = { projectId: string; hours: string[]; descriptions: string[] };
const iso = (d: string | Date) => new Date(d).toISOString().slice(0, 10);
const blankRow = (projectId = ""): Row => ({
  projectId,
  hours: Array(7).fill(""),
  descriptions: Array(7).fill(""),
});
function monday() {
  const d = new Date(
    new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
      new Date(),
    ),
  );
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return iso(d);
}
function initialRows(sheet?: Sheet): Row[] {
  if (!sheet) return [blankRow()];
  if (!sheet.entries.length) {
    const row = blankRow(sheet.projectId || "");
    return [row];
  }
  const rows: Row[] = [];
  for (const entry of sheet.entries) {
    const day = Math.round(
      (new Date(iso(entry.date)).getTime() -
        new Date(iso(sheet.weekStartDate)).getTime()) /
        86400000,
    );
    if (day < 0 || day > 6) continue;
    // Preserve separate entries for the same job and day.
    let row = rows.find(
      (r) => r.projectId === (entry.projectId || "") && !r.hours[day],
    );
    if (!row) {
      row = blankRow(entry.projectId || "");
      rows.push(row);
    }
    row.hours[day] = String(entry.hours);
    row.descriptions[day] = entry.description;
  }
  return rows.length ? rows : [blankRow()];
}
export default function TimeEditor({
  state,
  sheet,
  act,
  onClose,
}: {
  state: State;
  sheet?: Sheet;
  act: (op: string, data: Record<string, unknown>) => Promise<boolean>;
  onClose: () => void;
}) {
  const [week, setWeek] = useState(sheet ? iso(sheet.weekStartDate) : monday());
  const [rows, setRows] = useState<Row[]>(() => initialRows(sheet));
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [query, setQuery] = useState("");
  const projects = state.projects.filter(
    (p) =>
      p.status === "ACTIVE" &&
      (!p.members.length ||
        p.members.some((m) => m.userId === state.user.id) ||
        state.user.role === "ADMIN"),
  );
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(week + "T00:00:00Z");
    date.setUTCDate(date.getUTCDate() + i);
    return iso(date);
  });
  const totals = days.map((_, i) =>
    rows.reduce((sum, row) => sum + (Number(row.hours[i]) || 0), 0),
  );
  const total = totals.reduce((sum, hours) => sum + hours, 0);
  const label = (id: string) => {
    const p = state.projects.find((p) => p.id === id);
    return id
      ? `${p?.code || "Job"} · ${p?.name || "Unavailable project"}`
      : "Internal / non-billable";
  };
  function change(
    rowIndex: number,
    day: number,
    key: "hours" | "descriptions",
    value: string,
  ) {
    setRows((current) =>
      current.map((row, i) =>
        i === rowIndex
          ? {
              ...row,
              [key]: row[key].map((cell, j) => (j === day ? value : cell)),
            }
          : row,
      ),
    );
  }
  function changeWeek(value: string) {
    if (!value) return;
    const date = new Date(value + "T00:00:00Z");
    if (Number.isNaN(date.getTime())) return;
    if (!sheet || sheet.entries.length)
      date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    setWeek(iso(date));
  }
  async function save(op: string) {
    setError("");
    if (totals.some((hours) => hours > 24)) {
      setError("Daily totals cannot exceed 24 hours.");
      return;
    }
    const entries = rows.flatMap((row) =>
      days.flatMap((date, day) =>
        Number(row.hours[day]) > 0
          ? [
              {
                date,
                projectId: row.projectId || null,
                hours: Number(row.hours[day]),
                description: row.descriptions[day].trim(),
              },
            ]
          : [],
      ),
    );
    if (!entries.length) {
      setError("Enter hours for at least one day.");
      return;
    }
    if (entries.length > 70) {
      setError("A week can contain at most 70 daily entries.");
      return;
    }
    if (entries.some((e) => !e.description)) {
      setError("Add a work description for each day with hours.");
      return;
    }
    setBusy(true);
    try {
      if (await act(op, { date: week, entries })) onClose();
      else
        setError(
          "The timesheet could not be saved. Check the message above and your entries.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel editor-panel">
      <div className="panel-heading">
        <div>
          <h2>{sheet ? "Edit weekly timesheet" : "Log this week's time"}</h2>
          <small>
            Choose job codes on the right, then enter hours across the week.
          </small>
        </div>
        <button className="secondary" disabled={busy} onClick={onClose}>
          Close editor
        </button>
      </div>
      <form
        className="module-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save("submitTimesheet");
        }}
      >
        {sheet && !sheet.entries.length && (
          <p className="muted">
            This older timesheet records {sheet.hoursWorked} hours for the week
            without a daily breakdown. Enter the actual hours and descriptions
            for each day to replace it. Your original record stays saved until
            you save or submit these entries.
            {sheet.notes && <> Original notes: {sheet.notes}</>}
          </p>
        )}
        <label className="field">
          {sheet && !sheet.entries.length
            ? "Week starting (original record)"
            : "Week starting (Monday)"}
          <input
            required
            type="date"
            value={week}
            disabled={busy}
            onInput={(e) => changeWeek(e.currentTarget.value)}
            onChange={(e) => changeWeek(e.target.value)}
          />
        </label>
        <div className="weekly-time-layout">
          <div className="table-scroll weekly-time-grid">
            <table>
              <caption className="sr-only">
                Weekly hours by job code, with work descriptions for each day
              </caption>
              <thead>
                <tr>
                  <th scope="col">Job code / work</th>
                  {days.map((date) => (
                    <th key={date} scope="col">
                      {new Date(date).toLocaleDateString("en-IN", {
                        weekday: "short",
                        timeZone: "UTC",
                      })}
                      <br />
                      <small>
                        {new Date(date).toLocaleDateString("en-IN", {
                          day: "numeric",
                          month: "short",
                          timeZone: "UTC",
                        })}
                      </small>
                    </th>
                  ))}
                  <th scope="col">Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i}>
                    <th scope="row">
                      <span>{label(row.projectId)}</span>
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        aria-label={`Remove job row ${i + 1}`}
                        onClick={() =>
                          setRows((current) =>
                            current.filter((_, j) => i !== j),
                          )
                        }
                      >
                        Remove
                      </button>
                    </th>
                    {days.map((date, day) => (
                      <td key={date}>
                        <input
                          type="number"
                          min="0"
                          max="24"
                          step="0.25"
                          placeholder="0"
                          disabled={busy}
                          aria-label={`${label(row.projectId)}, row ${i + 1}, ${date} hours`}
                          value={row.hours[day]}
                          onChange={(e) =>
                            change(i, day, "hours", e.target.value)
                          }
                        />
                        <input
                          type="text"
                          maxLength={300}
                          placeholder="Work description"
                          disabled={busy}
                          required={Number(row.hours[day]) > 0}
                          aria-label={`${label(row.projectId)}, row ${i + 1}, ${date} description`}
                          value={row.descriptions[day]}
                          onChange={(e) =>
                            change(i, day, "descriptions", e.target.value)
                          }
                        />
                      </td>
                    ))}
                    <td>
                      <strong>
                        {row.hours.reduce(
                          (sum, hours) => sum + (Number(hours) || 0),
                          0,
                        )}
                      </strong>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Daily totals</th>
                  {totals.map((hours, i) => (
                    <td key={i} className={hours > 24 ? "time-over-limit" : ""}>
                      {hours}
                    </td>
                  ))}
                  <td>{total}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <aside className="job-code-picker" aria-label="Job code picker">
            <h3>Add job code</h3>
            <label className="field">
              Search job codes
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Code or project name"
              />
            </label>
            <button
              className="secondary"
              type="button"
              disabled={busy || rows.length >= 70}
              onClick={() => setRows((current) => [...current, blankRow()])}
            >
              + Internal / non-billable
            </button>
            {projects
              .filter((p) =>
                `${p.code} ${p.name}`
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((p) => (
                <button
                  key={p.id}
                  className="secondary job-code-option"
                  type="button"
                  disabled={busy || rows.length >= 70}
                  onClick={() =>
                    setRows((current) => [...current, blankRow(p.id)])
                  }
                >
                  <strong>+ {p.code || "Job"}</strong>
                  <span>{p.name}</span>
                  <small>{p.billable ? "Billable" : "Non-billable"}</small>
                </button>
              ))}
            {!projects.length && (
              <p className="muted">
                No active job codes assigned. Ask your administrator to create
                or assign one.
              </p>
            )}
          </aside>
        </div>
        <div className="editor-actions">
          <strong>{total} hours total</strong>
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={(e) => {
              if (e.currentTarget.form?.reportValidity())
                void save("saveTimesheet");
            }}
          >
            Save draft
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : "Submit for approval"}
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
        <p className="muted">
          Leave unused days blank. Each day supports multiple job codes. Daily
          totals cannot exceed 24 hours. Submitted time goes to your assigned
          approver.
        </p>
      </form>
    </section>
  );
}
