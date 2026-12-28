import Workspace from "@/components/Workspace";
import { notFound } from "next/navigation";
export default async function Page({
  params,
}: {
  params: Promise<{ module: string }>;
}) {
  const { module } = await params;
  if (
    ![
      "guide",
      "hierarchy",
      "projects",
      "tasks",
      "calendar",
      "reports",
      "profile",
      "attendance",
      "expenses",
      "approvals",
      "payroll",
      "payslips",
      "clients",
      "documents",
      "policies",
      "settings",
    ].includes(module)
  )
    notFound();
  return <Workspace section={module} />;
}
