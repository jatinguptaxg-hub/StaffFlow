import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
import { hashPassword } from "../src/lib/session";
export async function seedWorkspace(p: PrismaClient) {
  const users = await p.user.findMany({ where: { orgId: "demo-org" } });
  const jane = users.find((u) => u.email === "manager@staffflow.com"),
    aditi = users.find((u) => u.email === "admin@staffflow.com");
  if (!jane || !aditi) return;
  for (const u of users) {
    const grade =
      u.role === "ADMIN"
        ? "DIRECTOR"
        : u.role === "MANAGER"
          ? "LEAD"
          : /Senior|Consultant|Designer/.test(u.designation)
            ? "SENIOR"
            : "JUNIOR";
    await p.user.update({
      where: { id: u.id },
      data: {
        grade,
        ...(u.email === "reviewer@staffflow.com"
          ? { managerId: aditi.id }
          : {}),
      },
    });
  }
  const senior = await p.user.upsert({
    where: { email: "lead@staffflow.com" },
    update: {},
    create: {
      email: "lead@staffflow.com",
      name: "Ishaan Mehta",
      employeeCode: "NX008",
      designation: "Senior Consultant",
      department: "Advisory",
      grade: "SENIOR",
      role: "MANAGER",
      type: "EMPLOYEE",
      orgId: "demo-org",
      managerId: jane.id,
      joinedAt: new Date("2026-10-01"),
      salaryPaise: 7200000,
      deductionPaise: 180000,
      passwordHash: hashPassword(process.env.DEMO_PASSWORD || "StaffFlow2026!"),
    },
  });
  const junior = await p.user.upsert({
    where: { email: "associate@staffflow.com" },
    update: {},
    create: {
      email: "associate@staffflow.com",
      name: "Ananya Verma",
      employeeCode: "NX009",
      designation: "Junior Analyst",
      department: "Advisory",
      grade: "JUNIOR",
      role: "EMPLOYEE",
      type: "EMPLOYEE",
      orgId: "demo-org",
      managerId: senior.id,
      joinedAt: new Date("2026-10-01"),
      salaryPaise: 3200000,
      deductionPaise: 180000,
      passwordHash: hashPassword(process.env.DEMO_PASSWORD || "StaffFlow2026!"),
    },
  });
  await p.project.updateMany({
    where: { id: "demo-project" },
    data: {
      code: "EV-001",
      managerId: jane.id,
      description:
        "Management accounts, variance analysis and board reporting.",
      billable: true,
    },
  });
  await p.client.upsert({
    where: { id: "demo-client-2" },
    update: {},
    create: {
      id: "demo-client-2",
      orgId: "demo-org",
      name: "Bluebird Technologies",
      contact: "Neha Bansal",
      email: "neha@example.com",
    },
  });
  await p.project.upsert({
    where: { id: "demo-project-2" },
    update: {},
    create: {
      id: "demo-project-2",
      orgId: "demo-org",
      clientId: "demo-client-2",
      name: "People operations rollout",
      code: "BT-001",
      description: "HR policy rollout, onboarding and process improvements.",
      managerId: senior.id,
      budgetHours: 120,
      billable: true,
    },
  });
  for (const userId of [senior.id, junior.id, jane.id])
    await p.projectMember.upsert({
      where: { projectId_userId: { projectId: "demo-project-2", userId } },
      update: {},
      create: { projectId: "demo-project-2", userId },
    });
  for (const [id, name, date] of [
    ["demo-holiday-1", "Diwali · demo holiday", "2026-11-08"],
    ["demo-holiday-2", "Christmas · demo holiday", "2026-12-25"],
  ])
    await p.holiday.upsert({
      where: { id },
      update: {},
      create: { id, orgId: "demo-org", name, date: new Date(date) },
    });
  for (const t of [
    {
      id: "demo-task-1",
      title: "Complete your onboarding checklist",
      description:
        "Review the employee handbook, acknowledge both policies, update your profile and submit your first project timesheet.",
      assigneeId: junior.id,
      projectId: null,
      dueDate: new Date("2026-10-09"),
      priority: "HIGH",
    },
    {
      id: "demo-task-2",
      title: "Prepare client delivery plan",
      description:
        "Confirm the project scope, allocate the 120-hour budget and review the junior analyst's first time entries.",
      assigneeId: senior.id,
      projectId: "demo-project-2",
      dueDate: new Date("2026-10-12"),
      priority: "NORMAL",
    },
  ])
    await p.workTask.upsert({
      where: { id: t.id },
      update: {},
      create: { ...t, orgId: "demo-org", createdBy: jane.id },
    });
  await p.timesheet.upsert({
    where: { id: "demo-daily-draft" },
    update: {},
    create: {
      id: "demo-daily-draft",
      userId: junior.id,
      weekStartDate: new Date("2026-10-05"),
      hoursWorked: 16,
      status: "DRAFT",
      notes: "Daily project time",
      entries: {
        create: [
          {
            date: new Date("2026-10-05"),
            projectId: "demo-project-2",
            hours: 6,
            description: "Review HR policy requirements",
            billable: true,
          },
          {
            date: new Date("2026-10-05"),
            projectId: null,
            hours: 2,
            description: "Employee onboarding",
            billable: false,
          },
          {
            date: new Date("2026-10-06"),
            projectId: "demo-project",
            hours: 8,
            description: "Prepare finance review workpapers",
            billable: true,
          },
        ],
      },
    },
  });
  console.log(
    "Project charge codes, senior/junior hierarchy, daily timesheet, onboarding tasks and holidays are ready.",
  );
}
if (process.argv[1]?.endsWith("seed-workspace.ts")) {
  const p = new PrismaClient({
    adapter: new PrismaLibSql({ url: "file:dev.db" }),
  });
  seedWorkspace(p).finally(() => p.$disconnect());
}
