import assert from "node:assert/strict";
import { createTestOrganisation } from "./support/platform.mjs";
import { writeFile } from "node:fs/promises";
const base = process.env.TEST_URL || "http://127.0.0.1:3000",
  password = "StaffFlow2026!",
  stamp = Date.now(),
  results = [];
async function check(name, fn) {
  await fn();
  results.push({ name, status: "PASS" });
  console.log("PASS", name);
}
async function login(email) {
  const r = await fetch(base + "/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(r.status, 200, await r.text());
  return r.headers.get("set-cookie").split(";")[0];
}
async function state(cookie) {
  const r = await fetch(base + "/api/workforce", {
    headers: { Cookie: cookie },
  });
  assert.equal(r.status, 200);
  return r.json();
}
async function act(cookie, op, data, status = 200) {
  if (op === "createOrganization") return createTestOrganisation(base, data);
  const r = await fetch(base + "/api/workforce", {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: base,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ op, data }),
  });
  const v = await r.json();
  assert.equal(r.status, status, JSON.stringify(v));
  return v;
}
let owner,
  reviewer,
  senior,
  junior,
  outsider,
  org,
  leadId,
  juniorId,
  outsiderId,
  projectId,
  internalId,
  sheetId,
  taskId;
const member = (name, email, role, managerId, code) => ({
  name,
  email,
  role,
  managerId,
  employeeCode: code,
  department: "QA Delivery",
  designation: "QA Consultant",
  grade: role === "MANAGER" ? "SENIOR" : "JUNIOR",
  status: "ACTIVE",
  phone: "",
  joinedAt: "2027-01-01",
  payBasis: role === "EMPLOYEE" ? "HOURLY" : "MONTHLY",
  salary: 1000,
  hourlyRate: 50,
  deduction: 0,
  leaveAllowance: 24,
  bankLast4: "",
  password,
});
let project;
const week = {
  date: "2027-12-27",
  entries: [
    {
      date: "2027-12-31",
      projectId: null,
      hours: 4,
      description: "QA December client delivery",
    },
    {
      date: "2028-01-01",
      projectId: null,
      hours: 6,
      description: "QA January internal project",
    },
    {
      date: "2028-01-01",
      projectId: null,
      hours: 2,
      description: "QA January onboarding",
    },
  ],
};
try {
  await check(
    "Isolated QA organisation with administrator, senior manager and junior reporting chain",
    async () => {
      const main = await login("admin@staffflow.com");
      await act(main, "createOrganization", {
        name: `QA organisation extended ${stamp}`,
        address: "Synthetic test",
        adminName: "QA Owner",
        email: `owner-ext-${stamp}@staffflow.demo`,
        password,
      });
      owner = await login(`owner-ext-${stamp}@staffflow.demo`);
      const s = await state(owner);
      org = s.user.orgId;
      await act(
        owner,
        "saveStaff",
        member(
          "QA Senior",
          `test-ext-lead-${stamp}@staffflow.demo`,
          "MANAGER",
          s.user.id,
          "QAL",
        ),
      );
      let q = await state(owner);
      leadId = q.staff.find((p) => p.employeeCode === "QAL").id;
      await act(
        owner,
        "saveStaff",
        member(
          "QA Junior",
          `test-ext-junior-${stamp}@staffflow.demo`,
          "EMPLOYEE",
          leadId,
          "QAJ",
        ),
      );
      await act(
        owner,
        "saveStaff",
        member(
          "QA Outsider",
          `test-ext-other-${stamp}@staffflow.demo`,
          "EMPLOYEE",
          s.user.id,
          "QAO",
        ),
      );
      await act(
        owner,
        "saveStaff",
        member(
          "QA Reviewer",
          `test-ext-review-${stamp}@staffflow.demo`,
          "ADMIN",
          null,
          "QAR",
        ),
      );
      q = await state(owner);
      juniorId = q.staff.find((p) => p.employeeCode === "QAJ").id;
      outsiderId = q.staff.find((p) => p.employeeCode === "QAO").id;
      [senior, junior, outsider, reviewer] = await Promise.all(
        [
          `test-ext-lead-${stamp}`,
          `test-ext-junior-${stamp}`,
          `test-ext-other-${stamp}`,
          `test-ext-review-${stamp}`,
        ].map((e) => login(e + "@staffflow.demo")),
      );
      assert.equal(q.staff.find((p) => p.id === juniorId).managerId, leadId);
      assert.equal(q.staff.find((p) => p.id === leadId).grade, "SENIOR");
    },
  );
  await check(
    "Organisation directory exposes reporting levels without private pay or contact data",
    async () => {
      const s = await state(junior);
      assert.equal(s.directory.length, 5);
      assert(
        s.directory.every(
          (p) =>
            p.salaryPaise === undefined &&
            p.email === undefined &&
            p.passwordHash === undefined,
        ),
      );
      assert.equal(s.staff.length, 1);
      const m = await state(senior);
      assert.equal(m.staff.length, 2);
    },
  );
  await check(
    "Reporting cycles and removing an approver with active reports are rejected",
    async () => {
      const s = await state(owner),
        u = s.staff.find((p) => p.id === s.user.id);
      await act(
        owner,
        "saveStaff",
        {
          ...member(u.name, u.email, "ADMIN", leadId, u.employeeCode),
          id: u.id,
        },
        400,
      );
      await act(
        owner,
        "saveStaff",
        {
          ...member(
            "QA Senior",
            `test-ext-lead-${stamp}@staffflow.demo`,
            "EMPLOYEE",
            s.user.id,
            "QAL",
          ),
          id: leadId,
        },
        400,
      );
    },
  );
  await check(
    "Project charge codes, budgets, leads, billing flags and member assignments persist",
    async () => {
      await act(owner, "client", {
        name: "QA client extended",
        contact: "",
        email: "",
      });
      const s = await state(owner);
      project = {
        name: "QA assigned project",
        code: "QA-001",
        clientId: s.clients[0].id,
        description: "Synthetic test",
        budgetHours: 4,
        managerId: leadId,
        status: "ACTIVE",
        billable: true,
        memberIds: [juniorId],
      };
      await act(owner, "saveProject", project);
      await act(owner, "saveProject", {
        ...project,
        name: "QA internal project",
        code: "QA-002",
        billable: false,
        memberIds: [],
      });
      const q = await state(owner);
      projectId = q.projects.find((p) => p.code === "QA-001").id;
      internalId = q.projects.find((p) => p.code === "QA-002").id;
      assert.equal(
        q.projects.find((p) => p.id === projectId).members[0].userId,
        juniorId,
      );
      week.entries[0].projectId = projectId;
      week.entries[1].projectId = internalId;
    },
  );
  await check(
    "Duplicate charge codes, cross-organisation members and unauthorised project edits are rejected",
    async () => {
      await act(owner, "saveProject", project, 400);
      const apex = await state(await login("admin@apex.demo"));
      await act(
        owner,
        "saveProject",
        { ...project, code: "QA-003", memberIds: [apex.user.id] },
        400,
      );
      await act(junior, "saveProject", { ...project, code: "QA-004" }, 403);
    },
  );
  await check(
    "Project member restrictions apply to daily and legacy weekly submissions",
    async () => {
      await act(outsider, "saveTimesheet", week, 400);
      await act(
        outsider,
        "timesheet",
        { date: week.date, hours: 4, notes: "QA", projectId },
        400,
      );
    },
  );
  await check(
    "Daily entry validation enforces Monday, week boundaries, positive hours and 24-hour daily totals",
    async () => {
      await act(junior, "saveTimesheet", { ...week, date: "2027-12-28" }, 400);
      await act(
        junior,
        "saveTimesheet",
        { ...week, entries: [{ ...week.entries[0], date: "2028-01-03" }] },
        400,
      );
      await act(
        junior,
        "saveTimesheet",
        { ...week, entries: [{ ...week.entries[0], hours: 0 }] },
        400,
      );
      await act(
        junior,
        "saveTimesheet",
        {
          ...week,
          entries: [
            { ...week.entries[0], hours: 20 },
            { ...week.entries[0], hours: 8 },
          ],
        },
        400,
      );
    },
  );
  await check(
    "Draft daily timesheet preserves multiple project rows and server-controlled billing flags",
    async () => {
      await act(junior, "saveTimesheet", week);
      const s = await state(junior),
        t = s.timesheets[0];
      sheetId = t.id;
      assert.equal(t.status, "DRAFT");
      assert.equal(t.hoursWorked, 12);
      assert.equal(t.entries.length, 3);
      assert.equal(t.entries[0].billable, true);
      assert.equal(t.entries[1].billable, false);
      assert.equal(t.entries[2].billable, false);
    },
  );
  await check(
    "Submission, edit locking, withdrawal and resubmission work",
    async () => {
      await act(junior, "submitTimesheet", week);
      await act(junior, "saveTimesheet", week, 409);
      await act(junior, "withdrawTimesheet", { id: sheetId });
      assert.equal((await state(junior)).timesheets[0].status, "DRAFT");
      await act(junior, "submitTimesheet", week);
    },
  );
  await check(
    "Cross-month pending time blocks both affected payroll periods",
    async () => {
      await act(owner, "payrollDraft", { period: "2027-12" }, 400);
      await act(owner, "payrollDraft", { period: "2028-01" }, 400);
    },
  );
  await check(
    "Assigned senior can review junior daily time; unrelated staff and self approval are blocked",
    async () => {
      await act(
        outsider,
        "review",
        { kind: "timesheet", id: sheetId, status: "APPROVED", note: "" },
        403,
      );
      await act(
        junior,
        "review",
        { kind: "timesheet", id: sheetId, status: "APPROVED", note: "" },
        403,
      );
      await act(senior, "review", {
        kind: "timesheet",
        id: sheetId,
        status: "APPROVED",
        note: "",
      });
      await act(junior, "withdrawTimesheet", { id: sheetId }, 409);
    },
  );
  await check(
    "Hourly payroll splits a cross-month week by actual work dates",
    async () => {
      await act(owner, "payrollDraft", { period: "2027-12" });
      await act(owner, "payrollDraft", { period: "2028-01" });
      const s = await state(owner);
      const dec = s.runs.find((r) => r.period === "2027-12"),
        jan = s.runs.find((r) => r.period === "2028-01");
      assert.equal(dec.payslips.find((p) => p.userId === juniorId).hours, 4);
      assert.equal(
        dec.payslips.find((p) => p.userId === juniorId).netPaise,
        20000,
      );
      assert.equal(jan.payslips.find((p) => p.userId === juniorId).hours, 8);
      assert.equal(
        jan.payslips.find((p) => p.userId === juniorId).netPaise,
        40000,
      );
      await act(owner, "payrollPublish", { id: dec.id }, 400);
      await act(reviewer, "payrollPublish", { id: dec.id });
      await act(owner, "payrollVoid", { id: jan.id });
      await act(junior, "saveTimesheet", week, 409);
    },
  );
  await check("Completed and on-hold projects reject new charges", async () => {
    await act(owner, "saveProject", {
      ...project,
      id: projectId,
      status: "COMPLETED",
    });
    await act(
      junior,
      "saveTimesheet",
      {
        date: "2028-02-07",
        entries: [{ ...week.entries[0], date: "2028-02-07" }],
      },
      400,
    );
    await act(owner, "saveProject", {
      ...project,
      id: projectId,
      status: "ON_HOLD",
    });
    await act(
      junior,
      "saveTimesheet",
      {
        date: "2028-02-07",
        entries: [{ ...week.entries[0], date: "2028-02-07" }],
      },
      400,
    );
  });
  await check(
    "Task assignment respects team scope and assignee progress permissions",
    async () => {
      const data = {
        title: "QA onboarding",
        description: "Acknowledge policies and log first time",
        assigneeId: juniorId,
        projectId: internalId,
        dueDate: "2028-02-01",
        priority: "HIGH",
      };
      await act(senior, "saveTask", data);
      taskId = (await state(senior)).tasks[0].id;
      await act(senior, "saveTask", { ...data, assigneeId: outsiderId }, 403);
      await act(junior, "saveTask", data, 403);
      await act(outsider, "taskStatus", { id: taskId, status: "DONE" }, 403);
      assert.equal((await state(outsider)).tasks.length, 0);
      await act(junior, "taskStatus", { id: taskId, status: "IN_PROGRESS" });
      await act(junior, "taskStatus", { id: taskId, status: "DONE" });
      assert.equal((await state(senior)).tasks[0].status, "DONE");
    },
  );
  await check(
    "Holiday calendar is organisation-scoped and administrator-managed",
    async () => {
      await act(owner, "holiday", { name: "QA holiday", date: "2028-02-10" });
      await act(owner, "holiday", {
        name: "QA updated holiday",
        date: "2028-02-10",
      });
      const s = await state(junior);
      assert.equal(s.holidays.length, 1);
      assert.equal(s.holidays[0].name, "QA updated holiday");
      await act(
        junior,
        "holiday",
        { name: "Forbidden", date: "2028-02-11" },
        403,
      );
      const apex = await login("admin@apex.demo");
      await act(apex, "deleteHoliday", { id: s.holidays[0].id }, 404);
      await act(owner, "deleteHoliday", { id: s.holidays[0].id });
    },
  );
  await check(
    "Mobile manifest and icon load without authentication",
    async () => {
      const r = await fetch(base + "/manifest.webmanifest");
      assert.equal(r.status, 200);
      assert.equal((await r.json()).display, "standalone");
      const icon = await fetch(base + "/icon");
      assert.equal(icon.status, 200);
      assert(icon.headers.get("content-type").includes("image/png"));
    },
  );
  console.log(`${results.length}/${results.length} extended checks passed`);
} catch (e) {
  results.push({
    name: "Extended test failure",
    status: "FAIL",
    error: e.message,
  });
  throw e;
} finally {
  await writeFile(
    "artifacts/extended-workflow-results.json",
    JSON.stringify({ orgId: org, results }, null, 2),
  );
}
