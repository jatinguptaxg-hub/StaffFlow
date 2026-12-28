import assert from "node:assert/strict";
import { createTestOrganisation } from "./support/platform.mjs";
import { writeFile, mkdir } from "node:fs/promises";
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
const password = process.env.DEMO_PASSWORD || "StaffFlow2026!";
const results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, status: "PASS" });
    console.log("PASS", name);
  } catch (e) {
    results.push({ name, status: "FAIL", error: e.message });
    console.error("FAIL", name, e);
    throw e;
  }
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
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: base,
    },
    body: JSON.stringify({ op, data }),
  });
  const v = await r.json();
  assert.equal(r.status, status, JSON.stringify(v));
  return v;
}
const stamp = Date.now();
let admin,
  reviewer,
  employee,
  manager,
  apex,
  adminState,
  employeeState,
  createdId,
  runId,
  receiptId;
try {
  await check("Unauthenticated API access is rejected", async () => {
    assert.equal((await fetch(base + "/api/workforce")).status, 401);
  });
  await check(
    "Password login for all four roles and separate organisation",
    async () => {
      [admin, reviewer, employee, manager, apex] = await Promise.all(
        [
          "admin@staffflow.com",
          "reviewer@staffflow.com",
          "employee@staffflow.com",
          "manager@staffflow.com",
          "admin@apex.demo",
        ].map(login),
      );
      adminState = await state(admin);
      employeeState = await state(employee);
    },
  );
  await check(
    "Employee sees only own records and no colleague salaries",
    async () => {
      assert.equal(employeeState.staff.length, 1);
      assert(
        employeeState.timesheets.every(
          (t) => t.userId === employeeState.user.id,
        ),
      );
      assert.equal(employeeState.auditEvents.length, 0);
      assert(
        employeeState.documents.every(
          (d) =>
            ["COMPANY", "POLICY"].includes(d.category) ||
            d.userId === employeeState.user.id,
        ),
      );
    },
  );
  await check(
    "Manager sees assigned team, not organisation administrators or their pay",
    async () => {
      const s = await state(manager);
      assert(!s.staff.some((u) => u.role === "ADMIN"));
      assert(
        s.staff
          .filter((u) => u.id !== s.user.id)
          .every((u) => u.salaryPaise === undefined),
      );
    },
  );
  await check("Organisation data is isolated", async () => {
    const s = await state(apex);
    assert.equal(s.organization.name, "Apex Design Studio");
    assert.equal(s.clients.length, 0);
    assert(s.staff.every((u) => u.email.endsWith("apex.demo")));
  });
  await check("Cross-origin mutations are rejected", async () => {
    const r = await fetch(base + "/api/workforce", {
      method: "POST",
      headers: {
        Cookie: admin,
        "Content-Type": "application/json",
        Origin: "https://attacker.example",
      },
      body: JSON.stringify({ op: "clock" }),
    });
    assert.equal(r.status, 403);
  });
  await check("Organisation profile is editable", async () => {
    await act(admin, "saveOrganization", {
      name: adminState.organization.name,
      address: adminState.organization.address,
      payrollDay: 28,
    });
  });
  await check(
    "Staff member can be added with salary profile and approver",
    async () => {
      await act(admin, "saveStaff", {
        name: "Demo Test Analyst",
        email: `test-${stamp}@staffflow.demo`,
        employeeCode: `QA${stamp}`,
        role: "EMPLOYEE",
        status: "ACTIVE",
        department: "Quality Assurance",
        designation: "Analyst",
        phone: "",
        managerId: adminState.staff.find((s) => s.role === "MANAGER").id,
        salary: 50000,
        hourlyRate: 0,
        payBasis: "MONTHLY",
        deduction: 1000,
        leaveAllowance: 24,
        joinedAt: "2026-01-01",
        bankLast4: "1234",
        password: "DemoTest2026!",
      });
      createdId = (await state(admin)).staff.find(
        (s) => s.email === `test-${stamp}@staffflow.demo`,
      ).id;
    },
  );
  await check("Employee cannot manage staff", async () => {
    await act(employee, "saveStaff", {}, 403);
  });
  await check("Staff member can be edited", async () => {
    await act(admin, "saveStaff", {
      id: createdId,
      name: "Demo Test Analyst",
      email: `test-${stamp}@staffflow.demo`,
      employeeCode: `QA${stamp}`,
      role: "EMPLOYEE",
      status: "INACTIVE",
      department: "Quality Assurance",
      designation: "Senior Analyst",
      phone: "",
      managerId: adminState.staff.find((s) => s.role === "MANAGER").id,
      salary: 55000,
      hourlyRate: 0,
      payBasis: "MONTHLY",
      deduction: 1000,
      leaveAllowance: 24,
      joinedAt: "2026-01-01",
      bankLast4: "1234",
    });
    assert.equal(
      (await state(admin)).staff.find((s) => s.id === createdId).salaryPaise,
      5500000,
    );
  });
  await check("Invalid dates and hours are rejected", async () => {
    await act(
      employee,
      "timesheet",
      { date: "2026-02-31", hours: 40, notes: "", projectId: null },
      400,
    );
    await act(
      employee,
      "timesheet",
      { date: "2026-11-02", hours: 169, notes: "", projectId: null },
      400,
    );
  });
  await check(
    "Timesheet submission, duplication control, rejection, and resubmission",
    async () => {
      const date = "2026-11-02";
      let s = await state(employee);
      const old = s.timesheets.find(
        (t) => t.weekStartDate.slice(0, 10) === date,
      );
      if (old && old.status === "SUBMITTED")
        await act(manager, "review", {
          kind: "timesheet",
          id: old.id,
          status: "REJECTED",
          note: "Re-run QA",
        });
      await act(employee, "timesheet", {
        date,
        hours: 35,
        notes: "QA client work",
        projectId: "demo-project",
      });
      await act(
        employee,
        "timesheet",
        { date, hours: 35, notes: "duplicate", projectId: null },
        400,
      );
      s = await state(employee);
      const t = s.timesheets.find((t) => t.weekStartDate.slice(0, 10) === date);
      await act(
        employee,
        "review",
        { kind: "timesheet", id: t.id, status: "APPROVED", note: "" },
        403,
      );
      await act(manager, "review", {
        kind: "timesheet",
        id: t.id,
        status: "REJECTED",
        note: "Please correct hours",
      });
      await act(employee, "timesheet", {
        date,
        hours: 36,
        notes: "Corrected QA work",
        projectId: "demo-project",
      });
      await act(manager, "review", {
        kind: "timesheet",
        id: t.id,
        status: "APPROVED",
        note: "Verified",
      });
      assert.equal(
        (await state(employee)).timesheets.find((x) => x.id === t.id)
          .hoursWorked,
        36,
      );
      await act(
        manager,
        "review",
        { kind: "timesheet", id: t.id, status: "APPROVED", note: "" },
        409,
      );
    },
  );
  await check("Cross-organisation and self-approval are rejected", async () => {
    const s = await state(admin);
    const t = s.timesheets.find((t) => t.status === "SUBMITTED");
    if (t)
      await act(
        apex,
        "review",
        { kind: "timesheet", id: t.id, status: "APPROVED", note: "" },
        404,
      );
    await act(manager, "timesheet", {
      date: "2026-11-09",
      hours: 8,
      notes: "Manager QA",
      projectId: null,
    });
    const m = await state(manager);
    const mt = m.timesheets.find(
      (t) => t.userId === m.user.id && t.weekStartDate.startsWith("2026-11-09"),
    );
    await act(
      manager,
      "review",
      { kind: "timesheet", id: mt.id, status: "APPROVED", note: "" },
      403,
    );
    await act(admin, "review", {
      kind: "timesheet",
      id: mt.id,
      status: "APPROVED",
      note: "",
    });
  });
  await check(
    "Leave balance, overlap, cancellation, and manager approval",
    async () => {
      await act(
        employee,
        "leave",
        {
          startDate: "2026-12-01",
          endDate: "2026-12-31",
          type: "VACATION",
          reason: "Too long",
        },
        400,
      );
      await act(employee, "leave", {
        startDate: "2026-12-05",
        endDate: "2026-12-06",
        type: "VACATION",
        reason: `QA ${stamp}`,
      });
      const l = (await state(employee)).leaveRequests.find(
        (l) => l.reason === `QA ${stamp}`,
      );
      await act(
        employee,
        "leave",
        {
          startDate: "2026-12-06",
          endDate: "2026-12-07",
          type: "VACATION",
          reason: "Overlap",
        },
        400,
      );
      await act(employee, "cancelLeave", { id: l.id });
      await act(employee, "leave", {
        startDate: "2026-12-05",
        endDate: "2026-12-06",
        type: "VACATION",
        reason: `QA approved ${stamp}`,
      });
      const l2 = (await state(employee)).leaveRequests.find(
        (l) => l.reason === `QA approved ${stamp}`,
      );
      await act(manager, "review", {
        kind: "leave",
        id: l2.id,
        status: "APPROVED",
        note: "",
      });
    },
  );
  await check(
    "Receipt upload, protected download, and expense approval",
    async () => {
      const f = new FormData();
      f.set(
        "file",
        new Blob(["Demo taxi receipt INR 1000"], { type: "text/plain" }),
        "receipt.txt",
      );
      f.set("title", "QA expense receipt");
      f.set("category", "EMPLOYEE");
      f.set("userId", employeeState.user.id);
      const r = await fetch(base + "/api/documents", {
        method: "POST",
        headers: { Cookie: employee, Origin: base },
        body: f,
      });
      assert.equal(r.status, 200, await r.clone().text());
      receiptId = (await r.json()).id;
      const download = await fetch(base + `/api/documents?id=${receiptId}`, {
        headers: { Cookie: employee },
      });
      assert.equal(await download.text(), "Demo taxi receipt INR 1000");
      assert.equal(
        (
          await fetch(base + `/api/documents?id=${receiptId}`, {
            headers: { Cookie: apex },
          })
        ).status,
        404,
      );
      await act(employee, "expense", {
        date: "2026-11-05",
        category: "TRAVEL",
        amount: 1000,
        description: `QA taxi ${stamp}`,
        receiptDocumentId: receiptId,
      });
      const e = (await state(employee)).expenses.find(
        (e) => e.description === `QA taxi ${stamp}`,
      );
      await act(manager, "review", {
        kind: "expense",
        id: e.id,
        status: "APPROVED",
        note: "",
      });
    },
  );
  await check(
    "Policies can be created, read, and acknowledged once",
    async () => {
      await act(admin, "document", {
        title: `QA policy ${stamp}`,
        category: "POLICY",
        content: "Demo policy for verification.",
        userId: null,
        clientId: null,
      });
      const d = (await state(employee)).documents.find(
        (d) => d.title === `QA policy ${stamp}`,
      );
      await act(employee, "acknowledge", { id: d.id });
      await act(employee, "acknowledge", { id: d.id });
      assert.equal(
        (await state(employee)).documents.find((x) => x.id === d.id)
          .acknowledgements.length,
        1,
      );
    },
  );
  await check(
    "Policy revisions preserve history and require fresh acknowledgement",
    async () => {
      const old = (await state(employee)).documents.find(
        (d) => d.title === `QA policy ${stamp}`,
      );
      await act(admin, "reviseDocument", {
        id: old.id,
        title: old.title,
        content: "Revised demo policy.",
      });
      const next = (await state(employee)).documents.find(
        (d) => d.title === old.title,
      );
      assert.equal(next.version, 2);
      assert.equal(next.acknowledgements.length, 0);
      assert.equal(
        (
          await fetch(base + `/api/documents?id=${old.id}`, {
            headers: { Cookie: employee },
          })
        ).status,
        200,
      );
      await act(employee, "acknowledge", { id: next.id });
    },
  );
  await check(
    "Concurrent overlapping leave submissions allow only one request",
    async () => {
      const data = {
        startDate: "2027-02-01",
        endDate: "2027-02-03",
        type: "VACATION",
        reason: `QA concurrent ${stamp}`,
      };
      const responses = await Promise.all(
        [1, 2].map(() =>
          fetch(base + "/api/workforce", {
            method: "POST",
            headers: {
              Cookie: employee,
              Origin: base,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ op: "leave", data }),
          }),
        ),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
      const l = (await state(employee)).leaveRequests.find(
        (l) => l.reason === data.reason,
      );
      await act(employee, "cancelLeave", { id: l.id });
    },
  );
  await check(
    "Employee contact profile updates retain salary and role",
    async () => {
      const before = await state(employee);
      await act(employee, "updateProfile", {
        name: before.user.name,
        phone: "",
      });
      const after = await state(employee);
      assert.equal(after.user.role, before.user.role);
      assert.equal(after.staff[0].salaryPaise, before.staff[0].salaryPaise);
      assert.equal(after.user.approverName, "Jane Manager");
    },
  );
  await check("Clients and projects can be created", async () => {
    await act(admin, "client", {
      name: `QA client ${stamp}`,
      contact: "Demo Contact",
      email: "demo@example.com",
    });
    const c = (await state(admin)).clients.find(
      (c) => c.name === `QA client ${stamp}`,
    );
    await act(admin, "project", {
      name: "Demo delivery",
      clientId: c.id,
      budgetHours: 100,
    });
  });
  await check("New organisation and administrator login work", async () => {
    await act(admin, "createOrganization", {
      name: `QA organisation ${stamp}`,
      address: "Demo address",
      adminName: "QA Owner",
      email: `owner-${stamp}@staffflow.demo`,
      password,
    });
    const owner = await login(`owner-${stamp}@staffflow.demo`);
    const s = await state(owner);
    assert.equal(s.organization.name, `QA organisation ${stamp}`);
    assert.equal(s.staff.length, 1);
    assert.equal(s.timesheets.length, 0);
  });
  await check("Attendance clocks in and out once per day", async () => {
    const s = await state(employee);
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    const existing = s.attendance.find(
      (a) => a.userId === s.user.id && a.date === date,
    );
    if (!existing) await act(employee, "clock", {});
    if (!existing?.clockOut) await act(employee, "clock", {});
    await act(employee, "clock", {}, 400);
  });
  await check("Pending requests block payroll preparation", async () => {
    await act(admin, "payrollDraft", { period: "2026-10" }, 400);
  });
  await check(
    "Payroll preparation creates accurate snapshot and locks inputs",
    async () => {
      const period = "2026-09";
      const existing = (await state(admin)).runs.find(
        (r) => r.period === period,
      );
      if (existing?.status === "DRAFT")
        await act(admin, "payrollVoid", { id: existing.id });
      if (existing?.status === "PUBLISHED") {
        runId = existing.id;
        return;
      }
      const inputs = await state(admin);
      for (const l of inputs.leaveRequests.filter(
        (l) =>
          l.status === "PENDING" &&
          l.startDate < "2026-10-01" &&
          l.endDate >= "2026-09-01",
      ))
        await act(l.userId === inputs.user.id ? reviewer : admin, "review", {
          kind: "leave",
          id: l.id,
          status: "APPROVED",
          note: "Demo payroll review",
        });
      await act(admin, "payrollDraft", { period });
      const run = (await state(admin)).runs.find((r) => r.period === period);
      runId = run.id;
      assert.equal(
        run.payslips.find((s) => s.name === "Sam Contractor").basePaise,
        128 * 150000,
      );
      assert.equal(
        run.payslips.find((s) => s.name === "John Employee").netPaise,
        6000000 - 180000,
      );
      await act(
        employee,
        "timesheet",
        { date: "2026-09-01", hours: 8, notes: "late input", projectId: null },
        409,
      );
      await act(admin, "payrollDraft", { period }, 409);
      await act(admin, "payrollPublish", { id: runId }, 400);
    },
  );
  await check(
    "Draft payslips are private and payroll needs second-admin publication",
    async () => {
      const r = (await state(admin)).runs.find((r) => r.id === runId);
      const slip = r.payslips.find((p) => p.userId === employeeState.user.id);
      if (r.status === "DRAFT") {
        assert.equal(
          (
            await fetch(base + `/api/payslips?id=${slip.id}`, {
              headers: { Cookie: employee },
            })
          ).status,
          404,
        );
        await act(reviewer, "payrollPublish", { id: runId });
      }
      const s = await state(employee);
      assert(s.runs.some((r) => r.id === runId));
      assert(
        s.runs.every((r) => r.payslips.every((p) => p.userId === s.user.id)),
      );
      await act(admin, "payrollVoid", { id: runId }, 404);
    },
  );
  await check(
    "PDF payslip downloads and is inaccessible to other organisations",
    async () => {
      const s = await state(employee);
      const slip = s.runs.find((r) => r.id === runId).payslips[0];
      const r = await fetch(base + `/api/payslips?id=${slip.id}`, {
        headers: { Cookie: employee },
      });
      assert.equal(r.status, 200, await r.clone().text());
      assert.equal(r.headers.get("content-type"), "application/pdf");
      const bytes = Buffer.from(await r.arrayBuffer());
      assert.equal(bytes.subarray(0, 4).toString(), "%PDF");
      await mkdir("artifacts", { recursive: true });
      await writeFile("artifacts/demo-payslip.pdf", bytes);
      assert.equal(
        (
          await fetch(base + `/api/payslips?id=${slip.id}`, {
            headers: { Cookie: apex },
          })
        ).status,
        404,
      );
    },
  );
  await check(
    "Draft discard releases reimbursements for recalculation",
    async () => {
      await act(admin, "payrollDraft", { period: "2026-11" });
      const run = (await state(admin)).runs.find((r) => r.period === "2026-11");
      assert(
        run.payslips.find((p) => p.userId === employeeState.user.id)
          .reimbursementPaise >= 100000,
      );
      await act(admin, "payrollVoid", { id: run.id });
      assert(
        (await state(employee)).expenses.find(
          (e) => e.description === `QA taxi ${stamp}`,
        ).payrollRunId === null,
      );
    },
  );
  await check(
    "Payroll CSV export requires administrator access and includes totals",
    async () => {
      assert.equal(
        (
          await fetch(base + "/api/payroll-export", {
            headers: { Cookie: employee },
          })
        ).status,
        403,
      );
      const r = await fetch(base + "/api/payroll-export", {
        headers: { Cookie: admin },
      });
      assert.equal(r.status, 200);
      assert.match(r.headers.get("content-type"), /text\/csv/);
      const csv = await r.text();
      assert(csv.includes("John Employee"));
      assert(csv.includes("58200"));
      await writeFile("artifacts/demo-payroll.csv", csv);
    },
  );
  await check("Audit trail records mutations without passwords", async () => {
    const s = await state(admin);
    assert(s.auditEvents.some((e) => e.action === "payrollVoid"));
    assert(s.auditEvents.length <= 80);
    assert(!JSON.stringify(s).includes("passwordHash"));
    assert(!JSON.stringify(s.auditEvents).includes(password));
  });
  await check("Sign-out invalidates server session", async () => {
    await fetch(base + "/api/auth", {
      method: "POST",
      headers: { Cookie: apex, "Content-Type": "application/json" },
      body: JSON.stringify({ logout: true }),
    });
    assert.equal(
      (await fetch(base + "/api/workforce", { headers: { Cookie: apex } }))
        .status,
      401,
    );
  });
} catch {
  process.exitCode = 1;
} finally {
  await mkdir("artifacts", { recursive: true });
  await writeFile(
    "artifacts/workflow-results.json",
    JSON.stringify(
      { testedAt: new Date().toISOString(), base, results },
      null,
      2,
    ),
  );
  console.log(
    `${results.filter((r) => r.status === "PASS").length}/${results.length} checks passed`,
  );
}
