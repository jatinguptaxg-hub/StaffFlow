"use client";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import TimeEditor from "./TimeEditor";
import RoleSettings from "./RoleSettings";
import ExtendedModules from "./ExtendedModules";
import { useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Users,
  Clock,
  CalendarDays,
  Wallet,
  FileText,
  FolderOpen,
  Building2,
  CheckCheck,
  Receipt,
  LogOut,
  Plus,
  ArrowUpRight,
  Search,
  X,
  ShieldCheck,
  Briefcase,
  Download,
  ChevronRight,
  CheckCircle2,
} from "lucide-react";
import type { getState } from "@/lib/workforce";
type State = Awaited<ReturnType<typeof getState>>;
type Staff = State["staff"][number];
type Doc = State["documents"][number];
type Field = {
  name: string;
  label: string;
  type?: string;
  value?: string | number;
  options?: { value: string; label: string }[];
  optional?: boolean;
  min?: number;
  max?: number;
  step?: string;
};
type FormSpec = {
  title: string;
  op: string;
  fields: Field[];
  extra?: Record<string, unknown>;
  upload?: boolean;
};
const navigation = [
  { id: "dashboard", name: "Overview", icon: LayoutDashboard },
  { id: "profile", name: "My profile", icon: Users },
  { id: "team", name: "People", icon: Users },
  { id: "attendance", name: "Attendance", icon: Clock },
  { id: "timesheets", name: "Timesheets", icon: Briefcase },
  { id: "leave", name: "Time off", icon: CalendarDays },
  { id: "expenses", name: "Expenses", icon: Receipt },
  { id: "approvals", name: "Approvals", icon: CheckCheck },
  { id: "payroll", name: "Payroll", icon: Wallet },
  { id: "payslips", name: "Payslips", icon: FileText },
  { id: "clients", name: "Clients & projects", icon: Building2 },
  { id: "documents", name: "Documents", icon: FolderOpen },
  { id: "policies", name: "Policies", icon: ShieldCheck },
  { id: "settings", name: "Organisation", icon: Building2 },
  { id: "projects", name: "Projects & charge codes", icon: Briefcase },
  { id: "hierarchy", name: "Organisation chart", icon: Users },
  { id: "tasks", name: "Tasks & onboarding", icon: CheckCheck },
  { id: "calendar", name: "Team calendar", icon: CalendarDays },
  { id: "reports", name: "Reports", icon: LayoutDashboard },
  { id: "guide", name: "Help & walkthrough", icon: CheckCircle2 },
];
const money = (n: number | undefined) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format((n || 0) / 100);
const day = (v: string | Date) =>
  new Date(v).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(
    new Date(),
  );
const options = (values: string[]) =>
  values.map((v) => ({ value: v, label: v.replaceAll("_", " ") }));
function Badge({ value }: { value: string }) {
  return (
    <span className={`badge badge-${value.toLowerCase()}`}>
      {value.replaceAll("_", " ")}
    </span>
  );
}
function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <FolderOpen size={30} />
      <h3>Nothing here yet</h3>
      <p>{children}</p>
    </div>
  );
}
function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="table-scroll">
      <table>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export default function Workspace({
  section = "dashboard",
}: {
  section?: string;
}) {
  const [state, setState] = useState<State | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [form, setForm] = useState<FormSpec | null>(null),
    [reading, setReading] = useState<Doc | null>(null),
    [search, setSearch] = useState(""),
    [formError, setFormError] = useState("");
  const [timeEditor, setTimeEditor] = useState<
    State["timesheets"][number] | null | undefined
  >();
  const router = useRouter();
  useEffect(() => {
    const check = async () => {
      try {
        const response = await fetch("/api/session", { cache: "no-store" });
        if (response.status === 401) router.replace("/login");
      } catch {
        /* Retry at the next check if the network is temporarily unavailable. */
      }
    };
    const interval = window.setInterval(() => void check(), 30000);
    const onFocus = () => void check();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [router]);
  useEffect(() => {
    if (error)
      document
        .querySelector('[role="alert"]')
        ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [error]);
  async function load() {
    const r = await fetch("/api/workforce", { cache: "no-store" });
    if (r.status === 401) {
      router.replace("/login");
      return;
    }
    if (!r.ok) throw new Error("Unable to load your workspace.");
    setState(await r.json());
  }
  useEffect(() => {
    let mounted = true;
    fetch("/api/workforce", { cache: "no-store" })
      .then(async (r) => {
        if (r.status === 401) {
          router.replace("/login");
          return;
        }
        if (!r.ok) throw new Error("Unable to load your workspace.");
        const d = await r.json();
        if (mounted) {
          setState(d);
          if (
            window.location.pathname === "/timesheets" &&
            new URLSearchParams(window.location.search).get("new")
          ) {
            setTimeEditor(null);
            window.history.replaceState(null, "", "/timesheets");
          }
        }
      })
      .catch((e) => {
        if (mounted) setError(e.message);
      });
    return () => {
      mounted = false;
    };
  }, [router]);
  useEffect(() => {
    if (!form && !reading) return;
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const previous = document.activeElement as HTMLElement | null;
    dialog
      ?.querySelector<HTMLElement>("input,select,textarea,button,a")
      ?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) {
        setForm(null);
        setReading(null);
      }
      if (e.key === "Tab") {
        const elements = Array.from(
          dialog?.querySelectorAll<HTMLElement>(
            "button:not(:disabled),input,select,textarea,a[href]",
          ) || [],
        );
        const first = elements[0],
          last = elements[elements.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, [form, reading, busy]);
  async function act(op: string, data: Record<string, unknown> = {}) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await fetch("/api/workforce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, data }),
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      await load();
      setNotice("Saved successfully.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save.");
      return false;
    } finally {
      setBusy(false);
    }
  }
  function open(spec: FormSpec) {
    setFormError("");
    setError("");
    setForm(spec);
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form) return;
    setFormError("");
    const f = new FormData(e.currentTarget);
    const data: Record<string, unknown> = {
      ...Object.fromEntries(f),
      ...form.extra,
    };
    for (const key of ["managerId", "projectId", "clientId", "userId"])
      if (key in data && !data[key]) data[key] = null;
    if (data.password === "") delete data.password;
    const receipt = f.get("receipt");
    if (form.op === "expense" && receipt instanceof File && receipt.size) {
      const receiptForm = new FormData();
      receiptForm.set("file", receipt);
      receiptForm.set("title", `Expense receipt · ${String(data.description)}`);
      receiptForm.set("category", "EMPLOYEE");
      receiptForm.set("userId", state!.user.id);
      setBusy(true);
      try {
        const r = await fetch("/api/documents", {
          method: "POST",
          body: receiptForm,
        });
        const result = await r.json();
        if (!r.ok) throw new Error(result.error);
        data.receiptDocumentId = result.id;
      } catch (e) {
        setFormError(e instanceof Error ? e.message : "Receipt upload failed");
        setBusy(false);
        return;
      }
    }
    if (form.upload) {
      setBusy(true);
      try {
        const r = await fetch("/api/documents", { method: "POST", body: f });
        const v = await r.json();
        if (!r.ok) throw new Error(v.error);
        await load();
        setForm(null);
        setNotice("Document uploaded.");
      } catch (e) {
        setFormError(e instanceof Error ? e.message : "Upload failed");
      } finally {
        setBusy(false);
      }
    } else {
      const ok = await act(form.op, data);
      if (ok) setForm(null);
    }
  }
  if (!state)
    return (
      <div className="loading">
        <div className="brand-mark">S</div>
        <p>{error || "Opening your workspace…"}</p>
        {error && <button onClick={() => load()}>Retry</button>}
      </div>
    );
  const u = state.user,
    isAdmin = u.role === "ADMIN",
    approver = isAdmin || u.role === "MANAGER",
    staffOptions = state.staff.map((s) => ({ value: s.id, label: s.name })),
    clientOptions = state.clients.map((c) => ({ value: c.id, label: c.name }));
  const pending = [
    ...state.timesheets
      .filter((t) => t.status === "SUBMITTED")
      .map((t) => ({
        id: t.id,
        userId: t.userId,
        name: t.user.name,
        kind: "timesheet",
        lines: t.entries.length
          ? t.entries.map(
              (e) =>
                `${day(e.date)} · ${state.projects.find((p) => p.id === e.projectId)?.name || "Internal"} · ${e.hours} hrs · ${e.description}`,
            )
          : [t.notes || "No work description"],
        detail: `${t.hoursWorked} hours · ${day(t.weekStartDate)}`,
      })),
    ...state.leaveRequests
      .filter((l) => l.status === "PENDING")
      .map((l) => ({
        id: l.id,
        userId: l.userId,
        name: l.user.name,
        kind: "leave",
        lines: [l.reason || "No reason provided"],
        detail: `${l.type} · ${day(l.startDate)} — ${day(l.endDate)}`,
      })),
    ...state.expenses
      .filter((e) => e.status === "PENDING")
      .map((e) => ({
        id: e.id,
        userId: e.userId,
        name: e.user.name,
        kind: "expense",
        lines: [e.description],
        detail: `${e.category} · ${money(e.amountPaise)}`,
      })),
  ];
  const myPending = pending.filter((p) => p.userId !== u.id);
  const approvedHours = state.timesheets
    .filter((t) => t.status === "APPROVED")
    .reduce((a, b) => a + b.hoursWorked, 0);
  const currentPayroll = state.runs.find((r) => r.payslips.length > 0);
  const weekStart = new Date(today());
  weekStart.setUTCDate(
    weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7),
  );
  const editableSheet =
    timeEditor ||
    state.timesheets.find(
      (t) =>
        t.userId === u.id &&
        new Date(t.weekStartDate).toISOString().slice(0, 10) ===
          weekStart.toISOString().slice(0, 10) &&
        ["DRAFT", "REJECTED"].includes(t.status),
    );
  const visibleNav = navigation.filter((n) =>
    state.user.visibleModules.includes(n.id),
  );
  const active = navigation.find((n) => n.id === section) || navigation[0];
  const team = state.staff.filter((s) =>
    `${s.name} ${s.email} ${s.department} ${s.employeeCode}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  function staffForm(s?: Staff) {
    open({
      title: s ? "Edit staff member" : "Add staff member",
      op: "saveStaff",
      extra: s ? { id: s.id } : {},
      fields: [
        { name: "name", label: "Full name", value: s?.name },
        { name: "email", label: "Work email", type: "email", value: s?.email },
        {
          name: "employeeCode",
          label: "Employee code",
          value: s?.employeeCode,
        },
        {
          name: "accessRoleKey",
          label: "Role",
          type: "select",
          value: s?.accessRoleKey || s?.role || "EMPLOYEE",
          options: state!.roles.map((role) => ({
            value: role.key,
            label: `${role.name} (${role.baseRole})`,
          })),
        },
        { name: "department", label: "Department", value: s?.department || "" },
        { name: "designation", label: "Designation", value: s?.designation },
        {
          name: "grade",
          label: "Seniority level",
          type: "select",
          value: s?.grade || "JUNIOR",
          options: options(["JUNIOR", "SENIOR", "LEAD", "HEAD", "DIRECTOR"]),
        },
        {
          name: "managerId",
          label: "Assigned approver",
          type: "select",
          value: s?.managerId || "",
          optional: true,
          options: state!.staff
            .filter(
              (p) =>
                ["ADMIN", "MANAGER"].includes(p.role) &&
                p.id !== s?.id &&
                p.status === "ACTIVE",
            )
            .map((p) => ({ value: p.id, label: p.name })),
        },
        {
          name: "joinedAt",
          label: "Joining date",
          type: "date",
          value: s ? new Date(s.joinedAt).toISOString().slice(0, 10) : today(),
        },
        {
          name: "payBasis",
          label: "Pay basis",
          type: "select",
          value: s?.payBasis || "MONTHLY",
          options: options(["MONTHLY", "HOURLY"]),
        },
        {
          name: "salary",
          label: "Monthly base salary (INR)",
          type: "number",
          value: (s?.salaryPaise || 0) / 100,
          min: 0,
          step: ".01",
        },
        {
          name: "hourlyRate",
          label: "Hourly rate (INR)",
          type: "number",
          value: (s?.hourlyRatePaise || 0) / 100,
          min: 0,
          step: ".01",
        },
        {
          name: "deduction",
          label: "Monthly configured deduction (INR)",
          type: "number",
          value: (s?.deductionPaise || 0) / 100,
          min: 0,
          step: ".01",
        },
        {
          name: "leaveAllowance",
          label: "Annual paid leave (calendar days)",
          type: "number",
          value: s?.leaveAllowance ?? 24,
          min: 0,
          max: 365,
        },
        {
          name: "status",
          label: "Status",
          type: "select",
          value: s?.status || "ACTIVE",
          options: options(["ACTIVE", "ON_LEAVE", "INACTIVE"]),
        },
        { name: "phone", label: "Phone", value: s?.phone, optional: true },
        {
          name: "bankLast4",
          label: "Bank account last 4 digits",
          value: s?.bankLast4,
          optional: true,
        },
        {
          name: "password",
          label: s
            ? "New password (leave blank to keep)"
            : "Initial password (10+ characters)",
          type: "password",
          optional: !!s,
        },
      ],
    });
  }
  function requestForm(kind: string) {
    if (kind === "timesheet") {
      setTimeEditor(null);
      if (section !== "timesheets") router.push("/timesheets?new=1");
      return;
    }
    if (kind === "leave")
      open({
        title: "Request time off",
        op: "leave",
        fields: [
          {
            name: "startDate",
            label: "Start date",
            type: "date",
            value: today(),
          },
          { name: "endDate", label: "End date", type: "date", value: today() },
          {
            name: "type",
            label: "Leave type",
            type: "select",
            options: options(["VACATION", "SICK", "PERSONAL", "UNPAID"]),
          },
          { name: "reason", label: "Reason", type: "textarea", optional: true },
        ],
      });
    else
      open({
        title: "Submit expense claim",
        op: "expense",
        fields: [
          { name: "date", label: "Expense date", type: "date", value: today() },
          {
            name: "category",
            label: "Category",
            type: "select",
            options: options(["TRAVEL", "MEALS", "SUPPLIES", "OTHER"]),
          },
          {
            name: "amount",
            label: "Amount (INR)",
            type: "number",
            min: 0.01,
            step: ".01",
          },
          { name: "description", label: "Description" },
          {
            name: "receipt",
            label: "Receipt · PDF, PNG, JPEG, TXT · up to 5 MB",
            type: "file",
            optional: true,
          },
        ],
      });
  }
  function documentForm(upload = false, category = "COMPANY") {
    open({
      title: upload ? "Upload document" : "Create document",
      op: "document",
      upload,
      fields: [
        { name: "title", label: "Document title" },
        {
          name: "category",
          label: "Category",
          type: "select",
          value: category,
          options: options(
            isAdmin
              ? ["COMPANY", "POLICY", "EMPLOYEE", "CLIENT"]
              : ["EMPLOYEE"],
          ),
        },
        {
          name: "userId",
          label: "Staff member (employee documents)",
          type: "select",
          value: !isAdmin ? u.id : "",
          options: staffOptions,
          optional: true,
        },
        {
          name: "clientId",
          label: "Client (client documents)",
          type: "select",
          options: clientOptions,
          optional: true,
        },
        upload
          ? {
              name: "file",
              label: "File · PDF, PNG, JPEG, TXT · up to 5 MB",
              type: "file",
            }
          : { name: "content", label: "Document text", type: "textarea" },
      ],
    });
  }
  const payslips = state.runs.flatMap((r) =>
    r.payslips.map((p) => ({ ...p, period: r.period, status: r.status })),
  );
  const policyDocs = state.documents.filter((d) => d.category === "POLICY");
  const documentList = state.documents
    .filter((d) =>
      section === "policies"
        ? d.category === "POLICY"
        : d.category !== "POLICY",
    )
    .filter((d) => d.title.toLowerCase().includes(search.toLowerCase()));
  const usedLeave = state.leaveRequests
    .filter(
      (l) =>
        l.userId === u.id &&
        l.type !== "UNPAID" &&
        ["APPROVED", "PENDING"].includes(l.status) &&
        new Date(l.startDate).getUTCFullYear() === new Date().getUTCFullYear(),
    )
    .reduce(
      (a, l) =>
        a +
        Math.round(
          (new Date(l.endDate).getTime() - new Date(l.startDate).getTime()) /
            86400000,
        ) +
        1,
      0,
    );
  if (!visibleNav.some((item) => item.id === section))
    return (
      <main className="loading access-restricted">
        <h1>Access restricted</h1>
        <p>This module is available only to authorised roles.</p>
        <Link className="primary" href="/">
          Return to overview
        </Link>
      </main>
    );
  return (
    <div className="app-shell">
      <aside className="app-sidebar">
        <Link href="/" className="brand">
          <span className="brand-mark">S</span>
          <span>
            stafflow<span className="brand-dot">.</span>
          </span>
        </Link>
        <div className="org-chip">
          <span className="org-icon">
            <Building2 size={17} />
          </span>
          <div>
            <strong>{state.organization?.name}</strong>
            <small>People & payroll workspace</small>
          </div>
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav>
          {visibleNav.map((n) => (
            <Link
              key={n.id}
              href={n.id === "dashboard" ? "/" : `/${n.id}`}
              className={section === n.id ? "nav-item active" : "nav-item"}
            >
              <n.icon size={18} />
              <span>{n.name}</span>
              {n.id === "approvals" && myPending.length > 0 && (
                <em>{myPending.length}</em>
              )}
            </Link>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="demo-note">
            <ShieldCheck size={17} />
            <span>Local demo workspace</span>
          </div>
          <div className="profile">
            <span className="avatar">
              {u.name
                .split(" ")
                .map((n) => n[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <strong>{u.name}</strong>
              <small>{u.roleName}</small>
            </div>
            <button
              aria-label="Sign out"
              onClick={async () => {
                await fetch("/api/auth", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ logout: true }),
                });
                router.push("/login");
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span>
            {state.organization?.name}
            <ChevronRight size={14} />
            <strong>{active.name}</strong>
          </span>
          <div>
            <span className="live-dot" />
            Connected to your workspace
            <span className="mini-avatar">{u.name[0]}</span>
          </div>
          <button
            className="mobile-signout"
            aria-label="Sign out"
            onClick={async () => {
              await fetch("/api/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ logout: true }),
              });
              router.push("/login");
            }}
          >
            <LogOut size={17} />
          </button>
        </header>
        <main className="workspace-main">
          <div className="page-heading">
            <div>
              <p className="eyebrow">
                {section === "dashboard" ? today() : "YOUR WORKSPACE"}
              </p>
              <h1>
                {section === "dashboard"
                  ? `A good day starts here, ${u.name.split(" ")[0]}.`
                  : active.name}
              </h1>
              <p>
                {
                  (
                    {
                      profile:
                        "Your details, salary profile, and assigned approver.",
                      dashboard:
                        "Your people, their work, and everything that keeps things moving.",
                      team: "Manage your people, salary profiles, and reporting relationships.",
                      attendance:
                        "Keep a clear record of daily clock-ins and clock-outs.",
                      timesheets:
                        "Track weekly work and the projects behind it.",
                      leave:
                        "Plan time away, check your balance, and follow every request.",
                      expenses:
                        "Business expenses, from submission to payroll reimbursement.",
                      approvals: "Review requests from your assigned team.",
                      payroll: "Prepare, review, and publish monthly payroll.",
                      payslips:
                        "A clear view of earnings, deductions, and reimbursements.",
                      clients:
                        "Keep client relationships and project work together.",
                      documents:
                        "A secure home for company, employee, and client documents.",
                      policies:
                        "Read the latest policies and record your acknowledgement.",
                      settings:
                        "Your organisation, payroll preferences, and activity history.",
                      hierarchy:
                        "See seniority, departments and who reports to whom.",
                      guide:
                        "A guided tour of the whole system, from setup to payslips.",
                      projects:
                        "Create charge codes, assign project teams and track your budgets.",
                      tasks:
                        "Keep project delivery, onboarding and follow-ups moving.",
                      calendar: "Plan around holidays and approved team leave.",
                      reports:
                        "Review billable time, project budgets and team utilisation.",
                    } as Record<string, string>
                  )[section]
                }
              </p>
            </div>
            <div className="heading-actions">
              {section === "team" && isAdmin && (
                <button className="primary" onClick={() => staffForm()}>
                  <Plus size={17} />
                  Add member
                </button>
              )}
              {["timesheets", "leave", "expenses"].includes(section) && (
                <button
                  className="primary"
                  onClick={() =>
                    requestForm(
                      section === "timesheets"
                        ? "timesheet"
                        : section === "leave"
                          ? "leave"
                          : "expense",
                    )
                  }
                >
                  <Plus size={17} />
                  {section === "leave"
                    ? "Request time off"
                    : section === "expenses"
                      ? "Submit claim"
                      : "Submit timesheet"}
                </button>
              )}
              {section === "payroll" && isAdmin && (
                <>
                  <a
                    className="secondary"
                    href="/api/payroll-export"
                    download="stafflow-payroll.csv"
                  >
                    <Download size={16} />
                    Export CSV
                  </a>
                  <button
                    className="primary"
                    onClick={() =>
                      open({
                        title: "Prepare monthly payroll",
                        op: "payrollDraft",
                        fields: [
                          {
                            name: "period",
                            label: "Payroll month",
                            type: "month",
                            value: today().slice(0, 7),
                          },
                        ],
                      })
                    }
                  >
                    <Plus size={17} />
                    Run payroll
                  </button>
                </>
              )}
              {["documents", "policies"].includes(section) && (
                <>
                  <button
                    className="secondary"
                    onClick={() =>
                      documentForm(
                        true,
                        section === "policies" ? "POLICY" : "EMPLOYEE",
                      )
                    }
                  >
                    <Plus size={17} />
                    Upload
                  </button>
                  {isAdmin && (
                    <button
                      className="primary"
                      onClick={() =>
                        documentForm(
                          false,
                          section === "policies" ? "POLICY" : "COMPANY",
                        )
                      }
                    >
                      <Plus size={17} />
                      Create {section === "policies" ? "policy" : "document"}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
          {error && (
            <div role="alert" className="alert error">
              {error}
              <button onClick={() => setError("")} aria-label="Dismiss error">
                <X size={16} />
              </button>
            </div>
          )}
          {notice && (
            <div role="status" className="alert success">
              <CheckCircle2 size={17} />
              {notice}
              <button onClick={() => setNotice("")} aria-label="Dismiss notice">
                <X size={16} />
              </button>
            </div>
          )}
          {[
            "guide",
            "hierarchy",
            "projects",
            "tasks",
            "calendar",
            "reports",
          ].includes(section) && (
            <ExtendedModules section={section} state={state} act={act} />
          )}
          {section === "dashboard" && (
            <>
              <div className="overview-banner">
                <div>
                  <span className="pill">PEOPLE FIRST. WORK FLOWS.</span>
                  <h2>
                    One workspace.
                    <br />A smoother workday.
                  </h2>
                  <p>
                    From the first clock-in to the final payslip,
                    <br />
                    keep your team connected and in control.
                  </p>
                  {u.visibleModules.includes("timesheets") && (
                    <button onClick={() => requestForm("timesheet")}>
                      Log this week’s work <ArrowUpRight size={17} />
                    </button>
                  )}
                </div>
                <div className="banner-art">
                  <div className="art-ring" />
                  <div className="art-card">
                    <span className="art-check">
                      <CheckCheck />
                    </span>
                    <small>WORKSPACE HEALTH</small>
                    <strong>Looking good!</strong>
                    <p>
                      {state.staff.filter((s) => s.status === "ACTIVE").length}{" "}
                      active people · {state.projects.length} projects
                    </p>
                  </div>
                  <div className="art-float">
                    <Clock size={16} />
                    {approvedHours} hours approved
                  </div>
                </div>
              </div>
              <div className="stats-grid">
                {[
                  {
                    label: approver
                      ? "People in your team"
                      : "Your monthly base",
                    value: approver
                      ? state.staff.length
                      : money(
                          state.staff.find((s) => s.id === u.id)?.salaryPaise,
                        ),
                    note: approver
                      ? "Employees & contractors"
                      : "Salary profile",
                    icon: Users,
                  },
                  {
                    label: "Awaiting approval",
                    value: approver ? myPending.length : pending.length,
                    note: "Timesheets, leave & claims",
                    icon: CheckCheck,
                  },
                  {
                    label: "Approved work",
                    value: `${approvedHours} hrs`,
                    note: "Across recorded timesheets",
                    icon: Clock,
                  },
                  {
                    label: "Latest payroll",
                    value: currentPayroll
                      ? money(
                          currentPayroll.payslips.reduce(
                            (a, p) => a + p.netPaise,
                            0,
                          ),
                        )
                      : "—",
                    note: currentPayroll
                      ? `${currentPayroll.period} · ${currentPayroll.status.toLowerCase()}`
                      : isAdmin
                        ? "Prepare your first payroll"
                        : "No published payslip yet",
                    icon: Wallet,
                  },
                ].map((c) => (
                  <div className="stat" key={c.label}>
                    <span className="stat-icon">
                      <c.icon size={19} />
                    </span>
                    <p>{c.label}</p>
                    <strong>{c.value}</strong>
                    <small>{c.note}</small>
                  </div>
                ))}
              </div>
              <div className="dashboard-columns">
                <section className="panel">
                  <div className="panel-heading">
                    <h2>
                      {approver ? "Your approval inbox" : "Your requests"}
                    </h2>
                    {u.visibleModules.includes(
                      approver ? "approvals" : "leave",
                    ) && (
                      <Link href={approver ? "/approvals" : "/leave"}>
                        View all <ArrowUpRight size={15} />
                      </Link>
                    )}
                  </div>
                  {(approver ? myPending : pending).slice(0, 4).map((p) => (
                    <div className="inbox-row" key={p.id}>
                      <span className="avatar light">{p.name[0]}</span>
                      <div>
                        <strong>{p.name}</strong>
                        <small>{p.detail}</small>
                      </div>
                      <Badge value="PENDING" />
                    </div>
                  ))}
                  {!(approver ? myPending : pending).length && (
                    <Empty>You’re all caught up.</Empty>
                  )}
                </section>
                <section className="panel">
                  <div className="panel-heading">
                    <h2>Quick actions</h2>
                    <span className="muted">Make your day easier</span>
                  </div>
                  <div className="quick-grid">
                    {[
                      {
                        name: "Request time off",
                        module: "leave",
                        icon: CalendarDays,
                        run: () => requestForm("leave"),
                      },
                      {
                        name: "Submit expense",
                        module: "expenses",
                        icon: Receipt,
                        run: () => requestForm("expense"),
                      },
                      {
                        name: "View payslips",
                        module: "payslips",
                        icon: FileText,
                        run: () => router.push("/payslips"),
                      },
                      {
                        name: "Read policies",
                        module: "policies",
                        icon: ShieldCheck,
                        run: () => router.push("/policies"),
                      },
                    ]
                      .filter((a) => u.visibleModules.includes(a.module))
                      .map((a) => (
                        <button key={a.name} onClick={a.run}>
                          <a.icon size={20} />
                          <span>{a.name}</span>
                          <ChevronRight size={14} />
                        </button>
                      ))}
                  </div>
                  <div className="policy-callout">
                    <ShieldCheck size={20} />
                    <p>
                      <strong>Stay up to date</strong>
                      <small>
                        {
                          policyDocs.filter(
                            (d) =>
                              !d.acknowledgements.some(
                                (a) => a.userId === u.id,
                              ),
                          ).length
                        }{" "}
                        policies awaiting your acknowledgement
                      </small>
                    </p>
                  </div>
                </section>
              </div>
            </>
          )}
          {section === "profile" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Personal & employment details</h2>
                <button
                  className="secondary"
                  onClick={() =>
                    open({
                      title: "Update contact details",
                      op: "updateProfile",
                      fields: [
                        { name: "name", label: "Full name", value: u.name },
                        {
                          name: "phone",
                          label: "Phone",
                          value: state.staff.find((s) => s.id === u.id)?.phone,
                          optional: true,
                        },
                      ],
                    })
                  }
                >
                  Edit contact details
                </button>
              </div>
              <div className="org-details">
                {(() => {
                  const s = state.staff.find((s) => s.id === u.id)!;
                  return (
                    <>
                      <div>
                        <small>EMPLOYEE</small>
                        <strong>{s.name}</strong>
                        <p>
                          {s.employeeCode} · {s.email}
                        </p>
                        <p>{s.phone || "No phone added"}</p>
                      </div>
                      <div>
                        <small>ROLE & DEPARTMENT</small>
                        <strong>{s.designation}</strong>
                        <p>
                          {s.department} · {s.role}
                        </p>
                        <p>Joined {day(s.joinedAt)}</p>
                      </div>
                      <div>
                        <small>SALARY PROFILE</small>
                        <strong>
                          {s.payBasis === "HOURLY"
                            ? `${money(s.hourlyRatePaise)} / hour`
                            : `${money(s.salaryPaise)} / month`}
                        </strong>
                        <p>Configured deduction: {money(s.deductionPaise)}</p>
                        <p>
                          Bank account:{" "}
                          {s.bankLast4
                            ? `ending ${s.bankLast4}`
                            : "Not configured"}
                        </p>
                      </div>
                      <div>
                        <small>ASSIGNED APPROVER</small>
                        <strong>{u.approverName}</strong>
                        <p>{u.leaveAllowance} annual paid leave days</p>
                        <p>
                          <Badge value={s.status} />
                        </p>
                      </div>
                    </>
                  );
                })()}
              </div>
            </section>
          )}
          {section === "team" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>
                  Team directory{" "}
                  <span className="count">{state.staff.length}</span>
                </h2>
                <div className="search">
                  <Search size={16} />
                  <input
                    aria-label="Search people"
                    placeholder="Search people, department…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
              <Table
                head={[
                  "Team member",
                  "Department",
                  "Role",
                  "Approver",
                  "Pay basis",
                  "Status",
                  ...(isAdmin ? [""] : []),
                ]}
              >
                {team.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <div className="person-cell">
                        <span className="avatar light">{s.name[0]}</span>
                        <div>
                          <strong>{s.name}</strong>
                          <small>
                            {s.employeeCode} · {s.email}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>
                      {s.department}
                      <small>
                        {s.designation} · {s.grade.toLowerCase()}
                      </small>
                    </td>
                    <td>
                      <Badge value={s.role} />
                      {s.accessRoleKey && (
                        <small>
                          {
                            state.roles.find(
                              (role) => role.key === s.accessRoleKey,
                            )?.name
                          }
                        </small>
                      )}
                    </td>
                    <td>
                      {state.staff.find((m) => m.id === s.managerId)?.name ||
                        "Administrator review"}
                    </td>
                    <td>
                      {s.payBasis || "Private"}
                      {isAdmin && (
                        <small>
                          {s.payBasis === "HOURLY"
                            ? `${money(s.hourlyRatePaise)}/hr`
                            : money(s.salaryPaise)}
                        </small>
                      )}
                    </td>
                    <td>
                      <Badge value={s.status} />
                    </td>
                    {isAdmin && (
                      <td>
                        <button
                          className="text-button"
                          onClick={() => staffForm(s)}
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </Table>
              {!team.length && <Empty>No people match your search.</Empty>}
            </section>
          )}
          {section === "attendance" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>Daily attendance</h2>
                <button
                  disabled={
                    busy ||
                    !!state.attendance.find(
                      (a) =>
                        a.userId === u.id && a.date === today() && a.clockOut,
                    )
                  }
                  className="primary"
                  onClick={() => act("clock")}
                >
                  {state.attendance.find(
                    (a) => a.userId === u.id && a.date === today(),
                  )
                    ? "Clock out"
                    : "Clock in"}
                </button>
              </div>
              <Table
                head={["Person", "Date", "Clock in", "Clock out", "Duration"]}
              >
                {state.attendance.map((a) => (
                  <tr key={a.id}>
                    <td>{a.user.name}</td>
                    <td>{day(a.date)}</td>
                    <td>
                      {new Date(a.clockIn).toLocaleTimeString("en-IN", {
                        timeZone: "Asia/Kolkata",
                      })}
                    </td>
                    <td>
                      {a.clockOut ? (
                        new Date(a.clockOut).toLocaleTimeString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })
                      ) : (
                        <Badge value="ACTIVE" />
                      )}
                    </td>
                    <td>
                      {a.clockOut
                        ? `${((new Date(a.clockOut).getTime() - new Date(a.clockIn).getTime()) / 3600000).toFixed(2)} hrs`
                        : "In progress"}
                    </td>
                  </tr>
                ))}
              </Table>
              {!state.attendance.length && (
                <Empty>Clock in to start your day.</Empty>
              )}
              <p className="panel-footnote">
                Attendance uses Asia/Kolkata time. Hourly payroll uses approved
                timesheets; attendance is an independent daily record.
              </p>
            </section>
          )}
          {section === "timesheets" && (
            <>
              <div className="info-banner">
                Log daily work against a project charge code, save a draft, then
                submit your week to {u.approverName}. Submitted time can be
                withdrawn until reviewed.
              </div>
              {timeEditor !== undefined && (
                <TimeEditor
                  key={editableSheet?.id || "new"}
                  state={state}
                  sheet={editableSheet}
                  act={act}
                  onClose={() => setTimeEditor(undefined)}
                />
              )}
              <section className="panel spaced">
                <Table
                  head={[
                    "Person",
                    "Week starting",
                    "Projects / time entries",
                    "Hours",
                    "Status",
                    "Review",
                    "Actions",
                  ]}
                >
                  {state.timesheets.map((t) => (
                    <tr key={t.id}>
                      <td>
                        <strong>{t.user.name}</strong>
                        <small>{t.user.employeeCode}</small>
                      </td>
                      <td>{day(t.weekStartDate)}</td>
                      <td>
                        {t.entries.length ? (
                          <details>
                            <summary>
                              {t.entries.length} daily entries ·{" "}
                              {
                                [
                                  ...new Set(
                                    t.entries
                                      .map((e) => e.projectId)
                                      .filter(Boolean),
                                  ),
                                ].length
                              }{" "}
                              projects
                            </summary>
                            <ul className="time-detail">
                              {t.entries.map((e) => (
                                <li key={e.id}>
                                  <strong>
                                    {day(e.date)} · {e.hours} hrs
                                  </strong>
                                  <small>
                                    {state.projects.find(
                                      (p) => p.id === e.projectId,
                                    )?.name || "Internal work"}{" "}
                                    · {e.description} ·{" "}
                                    {e.billable ? "Billable" : "Non-billable"}
                                  </small>
                                </li>
                              ))}
                            </ul>
                          </details>
                        ) : (
                          <>
                            <strong>
                              {state.projects.find((p) => p.id === t.projectId)
                                ?.name || "Internal work"}
                            </strong>
                            <small>{t.notes}</small>
                          </>
                        )}
                      </td>
                      <td>
                        <strong>{t.hoursWorked} hrs</strong>
                      </td>
                      <td>
                        <Badge value={t.status} />
                      </td>
                      <td>{t.reviewNote || "—"}</td>
                      <td>
                        {t.userId === u.id &&
                          ["DRAFT", "REJECTED"].includes(t.status) && (
                            <button
                              className="text-button"
                              onClick={() => setTimeEditor(t)}
                            >
                              Edit / submit
                            </button>
                          )}
                        {t.userId === u.id && t.status === "SUBMITTED" && (
                          <button
                            className="text-button"
                            disabled={busy}
                            onClick={() =>
                              act("withdrawTimesheet", { id: t.id })
                            }
                          >
                            Withdraw
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
                {!state.timesheets.length && (
                  <Empty>Log your first week with the button above.</Empty>
                )}
              </section>
            </>
          )}
          {section === "leave" && (
            <>
              <div className="leave-summary">
                <CalendarDays />
                <div>
                  <strong>
                    {Math.max(0, u.leaveAllowance - usedLeave)} days available
                  </strong>
                  <p>
                    {u.leaveAllowance} annual paid days · {usedLeave} days
                    approved or reserved · Calendar day basis
                  </p>
                </div>
              </div>
              <section className="panel">
                <Table
                  head={["Person", "Type", "Dates", "Status", "Reason", ""]}
                >
                  {state.leaveRequests.map((l) => (
                    <tr key={l.id}>
                      <td>{l.user.name}</td>
                      <td>{l.type}</td>
                      <td>
                        {day(l.startDate)} — {day(l.endDate)}
                      </td>
                      <td>
                        <Badge value={l.status} />
                      </td>
                      <td>
                        {l.reason || "—"}
                        {l.reviewNote && <small>Review: {l.reviewNote}</small>}
                      </td>
                      <td>
                        {l.userId === u.id && l.status === "PENDING" && (
                          <button
                            disabled={busy}
                            className="text-button"
                            onClick={() => act("cancelLeave", { id: l.id })}
                          >
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </Table>
                {!state.leaveRequests.length && (
                  <Empty>Your time-off requests will appear here.</Empty>
                )}
              </section>
            </>
          )}
          {section === "expenses" && (
            <section className="panel">
              <Table
                head={[
                  "Person",
                  "Date",
                  "Category",
                  "Description",
                  "Amount",
                  "Status",
                  "Receipt",
                  "Reimbursement",
                ]}
              >
                {state.expenses.map((e) => (
                  <tr key={e.id}>
                    <td>{e.user.name}</td>
                    <td>{day(e.date)}</td>
                    <td>{e.category}</td>
                    <td>
                      {e.description}
                      {e.reviewNote && <small>Review: {e.reviewNote}</small>}
                    </td>
                    <td>
                      <strong>{money(e.amountPaise)}</strong>
                    </td>
                    <td>
                      <Badge value={e.status} />
                    </td>
                    <td>
                      {e.receiptDocumentId ? (
                        <a
                          className="text-button"
                          href={"/api/documents?id=" + e.receiptDocumentId}
                        >
                          Download receipt
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      {e.payrollRunId
                        ? "Included in payroll"
                        : "Not yet included"}
                    </td>
                  </tr>
                ))}
              </Table>
              {!state.expenses.length && (
                <Empty>Submit a claim for a business expense.</Empty>
              )}
              <p className="panel-footnote">
                Upload supporting receipts under Documents → Employee documents.
                Approved expenses are included once in payroll.
              </p>
            </section>
          )}
          {section === "approvals" && (
            <section className="panel">
              <div className="panel-heading">
                <h2>
                  Awaiting your review{" "}
                  <span className="count">{myPending.length}</span>
                </h2>
                <span className="muted">Self-approval is disabled</span>
              </div>
              {myPending.map((p) => (
                <div className="approval-row" key={p.id}>
                  <span className="avatar light">{p.name[0]}</span>
                  <div>
                    <strong>{p.name}</strong>
                    <small>
                      {p.kind} · {p.detail}
                    </small>
                    <details className="approval-details">
                      <summary>View request details</summary>
                      {p.lines.map((line, i) => (
                        <p key={i}>{line}</p>
                      ))}
                    </details>
                  </div>
                  <button
                    className="secondary"
                    disabled={busy}
                    onClick={() =>
                      open({
                        title: "Reject request",
                        op: "review",
                        extra: { kind: p.kind, id: p.id, status: "REJECTED" },
                        fields: [
                          {
                            name: "note",
                            label: "Reason for rejection",
                            type: "textarea",
                          },
                        ],
                      })
                    }
                  >
                    Reject
                  </button>
                  <button
                    className="primary"
                    disabled={busy}
                    onClick={() =>
                      act("review", {
                        kind: p.kind,
                        id: p.id,
                        status: "APPROVED",
                        note: "",
                      })
                    }
                  >
                    Approve
                  </button>
                </div>
              ))}
              {!myPending.length && (
                <Empty>No requests need your review.</Empty>
              )}
            </section>
          )}
          {section === "payroll" && (
            <>
              <div className="info-banner">
                <ShieldCheck size={22} />
                <p>
                  <strong>Prepare → review → publish</strong>
                  <small>
                    A different administrator publishes the draft. Monthly pay
                    uses calendar-day proration; hourly pay uses approved
                    timesheets. Deductions are configured amounts, not an
                    automated statutory tax calculation.
                  </small>
                </p>
              </div>
              {state.runs.map((r) => (
                <section className="panel payroll-panel" key={r.id}>
                  <div className="panel-heading">
                    <h2>
                      {new Date(`${r.period}-01`).toLocaleDateString("en-IN", {
                        month: "long",
                        year: "numeric",
                      })}{" "}
                      <Badge value={r.status} />
                    </h2>
                    <div className="heading-actions">
                      {r.status === "DRAFT" && (
                        <>
                          <button
                            disabled={busy}
                            className="secondary"
                            onClick={() => act("payrollVoid", { id: r.id })}
                          >
                            Discard draft
                          </button>
                          <button
                            disabled={busy || r.createdBy === u.id}
                            title={
                              r.createdBy === u.id
                                ? "Sign in as another administrator to publish"
                                : ""
                            }
                            className="primary"
                            onClick={() => act("payrollPublish", { id: r.id })}
                          >
                            Publish payslips
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <Table
                    head={[
                      "Person",
                      "Base earnings",
                      "Loss of pay",
                      "Deduction",
                      "Reimbursement",
                      "Net payable",
                      "Payslip",
                    ]}
                  >
                    {r.payslips.map((p) => (
                      <tr key={p.id}>
                        <td>
                          <strong>{p.name}</strong>
                          <small>{p.employeeCode}</small>
                        </td>
                        <td>{money(p.basePaise)}</td>
                        <td>
                          {money(p.lossOfPayPaise)}
                          <small>{p.unpaidDays} calendar days</small>
                        </td>
                        <td>{money(p.deductionPaise)}</td>
                        <td>{money(p.reimbursementPaise)}</td>
                        <td className="net-pay">{money(p.netPaise)}</td>
                        <td>
                          <a
                            className="text-button"
                            href={`/api/payslips?id=${p.id}`}
                          >
                            <Download size={15} />
                            PDF
                          </a>
                        </td>
                      </tr>
                    ))}
                  </Table>
                  <div className="payroll-total">
                    <span>
                      {r.payslips.length} payslips ·{" "}
                      {r.status === "DRAFT"
                        ? "Review the snapshot before publication"
                        : "Published payslips are locked"}
                    </span>
                    <strong>
                      Total net payable{" "}
                      {money(r.payslips.reduce((a, p) => a + p.netPaise, 0))}
                    </strong>
                  </div>
                </section>
              ))}
              {!state.runs.length && (
                <section className="panel">
                  <Empty>
                    Run payroll to prepare the first monthly salary sheet.
                  </Empty>
                </section>
              )}
            </>
          )}
          {section === "payslips" && (
            <div className="document-grid">
              {payslips.map((p) => (
                <article className="panel payslip-card" key={p.id}>
                  <div className="doc-icon">
                    <FileText size={25} />
                  </div>
                  <Badge value={p.status} />
                  <h2>{p.period}</h2>
                  <p>
                    {p.name} · {p.employeeCode}
                  </p>
                  <div className="slip-lines">
                    <span>
                      Base earnings<strong>{money(p.basePaise)}</strong>
                    </span>
                    <span>
                      Deductions + loss of pay
                      <strong>
                        {money(p.deductionPaise + p.lossOfPayPaise)}
                      </strong>
                    </span>
                    <span>
                      Reimbursement
                      <strong>{money(p.reimbursementPaise)}</strong>
                    </span>
                  </div>
                  <div className="slip-net">
                    <small>NET PAYABLE</small>
                    <strong>{money(p.netPaise)}</strong>
                  </div>
                  <a className="secondary" href={`/api/payslips?id=${p.id}`}>
                    <Download size={16} />
                    Download payslip
                  </a>
                </article>
              ))}
              {!payslips.length && (
                <section className="panel full-width">
                  <Empty>
                    Your payslips will appear once payroll is published.
                  </Empty>
                </section>
              )}
            </div>
          )}
          {section === "clients" && (
            <>
              <section className="panel">
                <div className="panel-heading">
                  <h2>Client directory</h2>
                  {isAdmin && (
                    <button
                      className="primary"
                      onClick={() =>
                        open({
                          title: "Add client",
                          op: "client",
                          fields: [
                            { name: "name", label: "Client name" },
                            {
                              name: "contact",
                              label: "Contact person",
                              optional: true,
                            },
                            {
                              name: "email",
                              label: "Contact email",
                              type: "email",
                              optional: true,
                            },
                          ],
                        })
                      }
                    >
                      <Plus size={16} />
                      Add client
                    </button>
                  )}
                </div>
                <Table head={["Client", "Contact", "Email", "Projects"]}>
                  {state.clients.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                      </td>
                      <td>{c.contact || "—"}</td>
                      <td>{c.email || "—"}</td>
                      <td>
                        {
                          state.projects.filter((p) => p.clientId === c.id)
                            .length
                        }
                      </td>
                    </tr>
                  ))}
                </Table>
              </section>
              <div className="info-banner spaced">
                Manage charge codes, budgets and teams in{" "}
                <Link className="text-button" href="/projects">
                  Projects
                </Link>
                .
              </div>
            </>
          )}
          {["documents", "policies"].includes(section) && (
            <>
              <div className="document-toolbar">
                <span>
                  {documentList.length}{" "}
                  {section === "policies" ? "policies" : "documents"}
                </span>
                <div className="search">
                  <Search size={16} />
                  <input
                    aria-label="Search documents"
                    placeholder="Search library…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="document-grid">
                {documentList.map((d) => (
                  <article className="panel doc-card" key={d.id}>
                    <div className="doc-icon">
                      {d.category === "POLICY" ? (
                        <ShieldCheck size={24} />
                      ) : (
                        <FileText size={24} />
                      )}
                    </div>
                    <Badge value={d.category} />
                    <h2>{d.title}</h2>
                    <p>
                      {d.category === "CLIENT"
                        ? state.clients.find((c) => c.id === d.clientId)?.name
                        : d.category === "EMPLOYEE"
                          ? state.staff.find((s) => s.id === d.userId)?.name
                          : "Organisation library"}
                    </p>
                    <small>
                      Version {d.version} · {day(d.createdAt)}
                    </small>
                    <div className="doc-actions">
                      {isAdmin && !d.fileName && (
                        <button
                          className="text-button"
                          onClick={() =>
                            open({
                              title: "Publish revised document",
                              op: "reviseDocument",
                              extra: { id: d.id },
                              fields: [
                                {
                                  name: "title",
                                  label: "Title",
                                  value: d.title,
                                },
                                {
                                  name: "content",
                                  label: "New version content",
                                  type: "textarea",
                                  value: d.content,
                                },
                              ],
                            })
                          }
                        >
                          Revise
                        </button>
                      )}
                      <button
                        className="text-button"
                        onClick={() => setReading(d)}
                      >
                        Read document <ArrowUpRight size={15} />
                      </button>
                      <a
                        aria-label={`Download ${d.title}`}
                        href={`/api/documents?id=${d.id}`}
                      >
                        <Download size={17} />
                      </a>
                    </div>
                    {d.category === "POLICY" && (
                      <div className="ack-status">
                        {d.acknowledgements.some((a) => a.userId === u.id) ? (
                          <span>
                            <CheckCircle2 size={16} />
                            Acknowledged
                          </span>
                        ) : (
                          <button
                            disabled={busy}
                            className="secondary"
                            onClick={() => setReading(d)}
                          >
                            Read & acknowledge
                          </button>
                        )}
                        {isAdmin && (
                          <small>
                            {d.acknowledgements.length} acknowledgements
                          </small>
                        )}
                      </div>
                    )}
                  </article>
                ))}
                {!documentList.length && (
                  <section className="panel full-width">
                    <Empty>Add your first document to the library.</Empty>
                  </section>
                )}
              </div>
            </>
          )}
          {section === "settings" && isAdmin && (
            <>
              <RoleSettings roles={state.roles} act={act} />
              <section className="panel">
                <div className="panel-heading">
                  <h2>Organisation profile</h2>
                  <button
                    className="secondary"
                    onClick={() =>
                      open({
                        title: "Edit organisation",
                        op: "saveOrganization",
                        fields: [
                          {
                            name: "name",
                            label: "Organisation name",
                            value: state.organization?.name,
                          },
                          {
                            name: "address",
                            label: "Address",
                            type: "textarea",
                            value: state.organization?.address,
                            optional: true,
                          },
                          {
                            name: "payrollDay",
                            label: "Payroll day of month",
                            type: "number",
                            value: state.organization?.payrollDay,
                            min: 1,
                            max: 28,
                          },
                        ],
                      })
                    }
                  >
                    Edit profile
                  </button>
                </div>
                <div className="org-details">
                  <div>
                    <small>ORGANISATION</small>
                    <strong>{state.organization?.name}</strong>
                    <p>{state.organization?.address}</p>
                  </div>
                  <div>
                    <small>PAYROLL</small>
                    <strong>INR · Day {state.organization?.payrollDay}</strong>
                    <p>Asia/Kolkata · Calendar day proration</p>
                  </div>
                </div>
                <p className="panel-footnote">
                  Demo data is synthetic. Payroll publication records approval
                  and generates payslips; it does not send bank payments.
                </p>
              </section>
              <section className="panel spaced">
                <div className="panel-heading">
                  <h2>Organisation access period</h2>
                </div>
                <div className="module-body">
                  <p>
                    {state.organization?.activeUntil
                      ? `Access expires ${new Date(state.organization.activeUntil).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} (India time).`
                      : "An access expiry has not yet been assigned to this existing organisation."}
                  </p>
                  <p className="muted">
                    Contact the platform owner to renew your access. Only the
                    platform owner can create organisations or change their
                    access period.
                  </p>
                </div>
              </section>
              <section className="panel spaced">
                <div className="panel-heading">
                  <h2>Activity log</h2>
                  <span className="muted">Latest 80 events</span>
                </div>
                <Table head={["When", "Actor", "Action", "Details"]}>
                  {state.auditEvents.map((e) => (
                    <tr key={e.id}>
                      <td>{day(e.createdAt)}</td>
                      <td>
                        {state.staff.find((s) => s.id === e.actorId)?.name ||
                          e.actorId}
                      </td>
                      <td>{e.action}</td>
                      <td>{e.detail}</td>
                    </tr>
                  ))}
                </Table>
              </section>
            </>
          )}
        </main>
        <footer className="workspace-footer">
          stafflow · A little less admin. A lot more flow.
          <span>Local demo · INR payroll</span>
        </footer>
      </div>
      {form && (
        <div className="modal-backdrop">
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="form-title"
          >
            <header>
              <div>
                <p className="eyebrow">STAFFLOW WORKSPACE</p>
                <h2 id="form-title">{form.title}</h2>
              </div>
              <button
                disabled={busy}
                aria-label="Close dialog"
                onClick={() => setForm(null)}
              >
                <X size={21} />
              </button>
            </header>
            <form onSubmit={submit}>
              {(formError || error) && (
                <div role="alert" className="alert error">
                  {formError || error}
                </div>
              )}
              <div className="form-grid">
                {form.fields.map((f) => (
                  <label
                    className={
                      ["textarea", "file"].includes(f.type || "")
                        ? "field full"
                        : "field"
                    }
                    key={f.name}
                  >
                    <span>
                      {f.label}
                      {!f.optional && " *"}
                    </span>
                    {f.type === "select" ? (
                      <select
                        name={f.name}
                        required={!f.optional}
                        defaultValue={f.value ?? f.options?.[0]?.value ?? ""}
                      >
                        {f.optional && (
                          <option value="">None / not applicable</option>
                        )}
                        {f.options?.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    ) : f.type === "textarea" ? (
                      <textarea
                        name={f.name}
                        defaultValue={f.value}
                        required={!f.optional}
                        rows={5}
                      />
                    ) : (
                      <input
                        name={f.name}
                        type={f.type || "text"}
                        defaultValue={f.type === "file" ? undefined : f.value}
                        required={!f.optional}
                        min={f.min}
                        max={f.max}
                        step={f.step}
                        accept={
                          f.type === "file"
                            ? ".pdf,.png,.jpg,.jpeg,.txt"
                            : undefined
                        }
                      />
                    )}
                  </label>
                ))}
              </div>
              <div className="form-footer">
                <button
                  type="button"
                  className="secondary"
                  disabled={busy}
                  onClick={() => setForm(null)}
                >
                  Cancel
                </button>
                <button className="primary" disabled={busy}>
                  {busy ? "Saving…" : "Save changes"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {reading && (
        <div className="modal-backdrop">
          <section
            className="modal reader"
            role="dialog"
            aria-modal="true"
            aria-labelledby="doc-title"
          >
            <header>
              <div>
                <p className="eyebrow">
                  {reading.category} · VERSION {reading.version}
                </p>
                <h2 id="doc-title">{reading.title}</h2>
              </div>
              <button
                aria-label="Close document"
                onClick={() => setReading(null)}
              >
                <X size={21} />
              </button>
            </header>
            <div className="document-content">
              {reading.content ||
                `Attached file: ${reading.fileName}. Download the file to read it.`}
            </div>
            <div className="form-footer">
              <a className="secondary" href={`/api/documents?id=${reading.id}`}>
                <Download size={16} />
                Download
              </a>
              {reading.category === "POLICY" &&
                !reading.acknowledgements.some((a) => a.userId === u.id) && (
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={async () => {
                      if (await act("acknowledge", { id: reading.id }))
                        setReading(null);
                    }}
                  >
                    I have read this policy
                  </button>
                )}
              <button className="secondary" onClick={() => setReading(null)}>
                Close
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
