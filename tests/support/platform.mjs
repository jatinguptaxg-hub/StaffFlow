import assert from "node:assert/strict";
export async function createTestOrganisation(base, data) {
  const login = await fetch(`${base}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({
      email: process.env.PLATFORM_OWNER_EMAIL || "owner@stafflow.local",
      password:
        process.env.PLATFORM_OWNER_PASSWORD ||
        process.env.DEMO_PASSWORD ||
        "StaffFlow2026!",
    }),
  });
  assert.equal(login.status, 200, await login.text());
  const response = await fetch(`${base}/api/platform`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      Cookie: login.headers.get("set-cookie").split(";")[0],
    },
    body: JSON.stringify({
      op: "createOrganization",
      data: { ...data, activeDays: 30 },
    }),
  });
  const body = await response.json();
  assert.equal(response.status, 200, JSON.stringify(body));
  return body;
}
