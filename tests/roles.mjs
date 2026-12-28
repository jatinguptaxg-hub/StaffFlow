import assert from "node:assert/strict";
import { createTestOrganisation } from "./support/platform.mjs";
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
const password = process.env.DEMO_PASSWORD || "StaffFlow2026!";
const stamp = Date.now();
async function login(email) {
  const response = await fetch(`${base}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(response.status, 200, await response.text());
  return response.headers.get("set-cookie").split(";")[0];
}
async function state(cookie) {
  const response = await fetch(`${base}/api/workforce`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200);
  return response.json();
}
async function act(cookie, op, data, expected = 200) {
  if (op === "createOrganization") return createTestOrganisation(base, data);
  const response = await fetch(`${base}/api/workforce`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: base,
    },
    body: JSON.stringify({ op, data }),
  });
  const body = await response.json();
  assert.equal(response.status, expected, JSON.stringify(body));
  return body;
}
const admin = await login("admin@staffflow.com");
await act(admin, "createOrganization", {
  name: `QA organisation roles ${stamp}`,
  address: "Synthetic role checks",
  adminName: "QA Roles Owner",
  email: `owner-roles-${stamp}@staffflow.demo`,
  password,
});
const owner = await login(`owner-roles-${stamp}@staffflow.demo`);
let org = await state(owner);
await act(owner, "saveRole", {
  name: "Junior analyst",
  baseRole: "EMPLOYEE",
  modules: ["dashboard", "profile", "timesheets"],
});
org = await state(owner);
const role = org.roles.find((role) => role.name === "Junior analyst");
assert.ok(role);
console.log("PASS Administrator defines an organisation-specific role");
const staff = {
  name: "QA Role Junior",
  email: `test-roles-${stamp}@staffflow.demo`,
  accessRoleKey: role.key,
  managerId: org.user.id,
  employeeCode: "QAROLE",
  department: "QA",
  designation: "Analyst",
  grade: "JUNIOR",
  status: "ACTIVE",
  phone: "",
  joinedAt: "2026-10-01",
  payBasis: "MONTHLY",
  salary: 1000,
  hourlyRate: 0,
  deduction: 0,
  leaveAllowance: 24,
  bankLast4: "",
  password,
};
await act(owner, "saveStaff", staff);
const junior = await login(staff.email);
let juniorState = await state(junior);
assert.equal(juniorState.user.role, "EMPLOYEE");
assert.equal(juniorState.user.roleName, "Junior analyst");
assert.deepEqual(juniorState.user.visibleModules, [
  "dashboard",
  "profile",
  "timesheets",
]);
console.log(
  "PASS Custom role assignment uses its permission level and selected modules",
);
await act(
  junior,
  "saveRole",
  { name: "Escalation", baseRole: "ADMIN", modules: ["dashboard", "settings"] },
  403,
);
await act(
  junior,
  "saveStaff",
  { ...staff, role: "ADMIN", accessRoleKey: "ADMIN" },
  403,
);
console.log(
  "PASS Employees cannot manage roles or grant administrator permissions",
);
await act(
  owner,
  "saveRole",
  { ...role, modules: ["dashboard", "payroll"] },
  400,
);
await act(
  owner,
  "saveRole",
  { key: "ADMIN", name: "Admin", baseRole: "ADMIN", modules: ["dashboard"] },
  400,
);
await act(
  owner,
  "saveRole",
  { ...role, baseRole: "ADMIN", modules: ["dashboard", "settings"] },
  400,
);
console.log(
  "PASS Permission ceilings, administrator lockout and permission-level changes are rejected",
);
await act(owner, "saveRole", { ...role, modules: ["dashboard", "profile"] });
juniorState = await state(junior);
assert.deepEqual(juniorState.user.visibleModules, ["dashboard", "profile"]);
console.log("PASS Role changes apply to existing logged-in staff on reload");
const other = await state(admin);
assert.ok(!other.roles.some((r) => r.key === role.key));
await act(admin, "saveRole", { ...role, modules: ["dashboard"] }, 404);
console.log("PASS Role definitions are isolated between organisations");
console.log(
  "6/6 role checks passed; run test:cleanup to remove synthetic fixtures.",
);
