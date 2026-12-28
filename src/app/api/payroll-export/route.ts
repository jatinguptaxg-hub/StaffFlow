import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
export async function GET() {
  const u = await getSessionUser();
  if (!u) return new Response("Unauthorized", { status: 401 });
  if (u.role !== "ADMIN")
    return new Response("Administrator access required", { status: 403 });
  const runs = await prisma.payrollRun.findMany({
    where: { orgId: u.orgId },
    include: { payslips: true },
    orderBy: { period: "desc" },
  });
  const rows: (string | number)[][] = [
    [
      "Period",
      "Status",
      "Employee",
      "Code",
      "Base INR",
      "Loss of pay INR",
      "Deductions INR",
      "Reimbursement INR",
      "Net INR",
    ],
    ...runs.flatMap((r) =>
      r.payslips.map((p) => [
        r.period,
        r.status,
        p.name,
        p.employeeCode,
        p.basePaise / 100,
        p.lossOfPayPaise / 100,
        p.deductionPaise / 100,
        p.reimbursementPaise / 100,
        p.netPaise / 100,
      ]),
    ),
  ];
  const escape = (v: string | number) =>
    `"${String(v)
      .replace(/^[=+@-]/, "'$&")
      .replaceAll('"', '""')}"`;
  return new Response(
    "\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\r\n"),
    {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="stafflow-payroll.csv"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
