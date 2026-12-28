import { getSessionUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
const styles = StyleSheet.create({
  page: {
    padding: 40,
    fontFamily: "Helvetica",
    fontSize: 10,
    color: "#172f37",
  },
  title: { fontSize: 24, marginBottom: 8 },
  subtitle: { fontSize: 11, color: "#64777b", marginBottom: 25 },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#e5ebeb",
  },
  total: {
    marginTop: 22,
    padding: 16,
    backgroundColor: "#e8f5f1",
    fontSize: 16,
  },
  footer: { marginTop: 40, fontSize: 8, color: "#65777d" },
});
export async function GET(request: Request) {
  const u = await getSessionUser();
  if (!u) return new Response("Unauthorized", { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  const slip = await prisma.payslip.findUnique({
    where: { id },
    include: { run: true },
  });
  if (
    !slip ||
    slip.run.orgId !== u.orgId ||
    (u.role !== "ADMIN" &&
      (slip.userId !== u.id || slip.run.status !== "PUBLISHED"))
  )
    return new Response("Not found", { status: 404 });
  const org = await prisma.organization.findUnique({ where: { id: u.orgId } });
  const money = (n: number) =>
    `${org?.currency || "INR"} ${(n / 100).toFixed(2)}`;
  const rows = [
    ["Employee", `${slip.name} · ${slip.employeeCode}`],
    ["Department / Designation", `${slip.department} / ${slip.designation}`],
    ["Pay basis", slip.payBasis],
    ["Base earnings", money(slip.basePaise)],
    ["Loss of pay", `${money(slip.lossOfPayPaise)} (${slip.unpaidDays} days)`],
    ["Configured deductions", money(slip.deductionPaise)],
    ["Expense reimbursement", money(slip.reimbursementPaise)],
    ["Approved hours", String(slip.hours)],
  ];
  const buffer = await renderToBuffer(
    <Document>
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{org?.name}</Text>
        <Text style={styles.subtitle}>{org?.address}</Text>
        <Text style={styles.title}>Payslip · {slip.run.period}</Text>
        <Text style={styles.subtitle}>
          {slip.run.status === "DRAFT"
            ? "DRAFT - For review"
            : `Published ${slip.run.publishedAt?.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata" })}`}
        </Text>
        {rows.map(([label, value]) => (
          <View key={label} style={styles.row}>
            <Text>{label}</Text>
            <Text>{value}</Text>
          </View>
        ))}
        <Text style={styles.total}>Net payable: {money(slip.netPaise)}</Text>
        <Text style={styles.footer}>
          Computer-generated payroll statement. Payroll publication does not
          execute a bank payment. Configured deductions are supplied by the
          organisation; this demo does not calculate statutory tax.
        </Text>
      </Page>
    </Document>,
  );
  return new Response(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="payslip-${slip.employeeCode}-${slip.run.period}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
