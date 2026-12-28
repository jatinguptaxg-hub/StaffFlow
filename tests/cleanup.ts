import { PrismaClient } from "@prisma/client";
import { PrismaLibSql } from "@prisma/adapter-libsql";
const p = new PrismaClient({
  adapter: new PrismaLibSql({ url: "file:dev.db" }),
});
async function main() {
  const qaUsers = await p.user.findMany({
    where: {
      email: { endsWith: "@staffflow.demo" },
      OR: [
        { email: { startsWith: "test-" } },
        { email: { startsWith: "owner-" } },
      ],
    },
  });
  const qaIds = qaUsers.map((u) => u.id);
  await p.$transaction(async (tx) => {
    const qaOrgs = await tx.organization.findMany({
      where: {
        name: { startsWith: "QA organisation " },
        id: {
          in: qaUsers
            .filter((u) => u.email.startsWith("owner-"))
            .map((u) => u.orgId),
        },
      },
    });
    const orgIds = qaOrgs.map((o) => o.id);
    // These organisations were created only by the workflow tests above.
    await tx.workTask.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.holiday.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.payrollRun.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.expense.deleteMany({ where: { user: { orgId: { in: orgIds } } } });
    await tx.leaveRequest.deleteMany({
      where: { user: { orgId: { in: orgIds } } },
    });
    await tx.timesheet.deleteMany({
      where: { user: { orgId: { in: orgIds } } },
    });
    await tx.attendance.deleteMany({
      where: { user: { orgId: { in: orgIds } } },
    });
    await tx.document.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.project.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.client.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.auditEvent.deleteMany({ where: { orgId: { in: orgIds } } });
    await tx.user.updateMany({
      where: { orgId: { in: orgIds } },
      data: { managerId: null },
    });
    await tx.expense.deleteMany({
      where: {
        user: { orgId: "demo-org" },
        description: { startsWith: "QA taxi " },
      },
    });
    await tx.leaveRequest.deleteMany({
      where: { user: { orgId: "demo-org" }, reason: { startsWith: "QA " } },
    });
    await tx.timesheet.deleteMany({
      where: {
        user: { orgId: "demo-org" },
        OR: [
          { notes: { startsWith: "QA client work" } },
          { notes: { startsWith: "Corrected QA work" } },
          { notes: "Manager QA" },
        ],
      },
    });
    await tx.document.deleteMany({
      where: { orgId: "demo-org", title: { startsWith: "QA " } },
    });
    const clients = await tx.client.findMany({
      where: { orgId: "demo-org", name: { startsWith: "QA client " } },
    });
    await tx.project.deleteMany({
      where: { clientId: { in: clients.map((c) => c.id) } },
    });
    await tx.client.deleteMany({
      where: { id: { in: clients.map((c) => c.id) } },
    });
    await tx.payslip.deleteMany({ where: { userId: { in: qaIds } } });
    await tx.user.deleteMany({ where: { id: { in: qaIds } } });
    await tx.organization.deleteMany({
      where: {
        id: {
          in: qaUsers
            .filter((u) => u.email.startsWith("owner-"))
            .map((u) => u.orgId),
        },
        name: { startsWith: "QA organisation " },
      },
    });
  });
  console.log(
    "Removed only synthetic QA fixtures; retained demo payroll and original records.",
  );
}
main().finally(() => p.$disconnect());
