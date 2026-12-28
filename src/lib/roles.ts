export const moduleOptions = [
  { id: "dashboard", name: "Overview" },
  { id: "profile", name: "My profile" },
  { id: "team", name: "People" },
  { id: "attendance", name: "Attendance" },
  { id: "timesheets", name: "Timesheets" },
  { id: "leave", name: "Time off" },
  { id: "expenses", name: "Expenses" },
  { id: "approvals", name: "Approvals" },
  { id: "payroll", name: "Payroll" },
  { id: "payslips", name: "Payslips" },
  { id: "clients", name: "Clients & projects" },
  { id: "documents", name: "Documents" },
  { id: "policies", name: "Policies" },
  { id: "settings", name: "Organisation" },
  { id: "projects", name: "Projects & charge codes" },
  { id: "hierarchy", name: "Organisation chart" },
  { id: "tasks", name: "Tasks & onboarding" },
  { id: "calendar", name: "Team calendar" },
  { id: "reports", name: "Reports" },
  { id: "guide", name: "Help & walkthrough" },
] as const;
export const baseRoles = [
  "ADMIN",
  "MANAGER",
  "EMPLOYEE",
  "CONTRACTOR",
] as const;
export type BaseRole = (typeof baseRoles)[number];
export type AccessRole = {
  key: string;
  name: string;
  baseRole: BaseRole;
  modules: string[];
};
export function allowedModules(baseRole: BaseRole): string[] {
  return moduleOptions
    .filter(
      (m) =>
        !(
          ["settings", "payroll", "clients"].includes(m.id) &&
          baseRole !== "ADMIN"
        ) &&
        !(
          ["team", "approvals", "projects", "reports"].includes(m.id) &&
          !["ADMIN", "MANAGER"].includes(baseRole)
        ),
    )
    .map((m) => m.id);
}
export function requiredModules(baseRole: BaseRole): string[] {
  return baseRole === "ADMIN" ? ["dashboard", "settings"] : ["dashboard"];
}
export function accessRoles(settings: string): AccessRole[] {
  const defaults: AccessRole[] = baseRoles.map((baseRole) => ({
    key: baseRole,
    name: baseRole[0] + baseRole.slice(1).toLowerCase(),
    baseRole,
    modules: allowedModules(baseRole),
  }));
  const saved = JSON.parse(settings) as AccessRole[];
  return [
    ...defaults.map((role) => saved.find((r) => r.key === role.key) || role),
    ...saved.filter((role) => !baseRoles.some((key) => key === role.key)),
  ];
}
export function roleFor(
  roles: AccessRole[],
  user: { role: string; accessRoleKey: string },
): AccessRole {
  return (
    roles.find((role) => role.key === (user.accessRoleKey || user.role)) ||
    roles.find((role) => role.key === user.role)!
  );
}
