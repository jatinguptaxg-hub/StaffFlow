import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { prisma } from "../src/lib/prisma";
import {
  requestPasswordRecovery,
  resetPassword,
  sendRecoveryEmail,
  recoveryConfigured,
} from "../src/lib/recovery";
const base = process.env.TEST_URL || "http://127.0.0.1:3000";
const password = process.env.DEMO_PASSWORD || "StaffFlow2026!";
const stamp = Date.now();
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
async function login(email: string, pass = password, expected = 200) {
  const response = await fetch(`${base}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: base },
    body: JSON.stringify({ email, password: pass }),
  });
  assert.equal(response.status, expected, await response.text());
  return response.headers.get("set-cookie")?.split(";")[0] || "";
}
async function act(
  cookie: string,
  op: string,
  data: object,
  expected = 200,
  path = "/api/platform",
) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: base,
      Cookie: cookie,
    },
    body: JSON.stringify({ op, data }),
  });
  const body = await response.json();
  assert.equal(response.status, expected, JSON.stringify(body));
  return body;
}
async function denied(cookie: string) {
  for (const path of [
    "/api/workforce",
    "/api/documents?id=missing",
    "/api/payslips?id=missing",
    "/api/payroll-export",
  ])
    assert.equal(
      (await fetch(base + path, { headers: { Cookie: cookie } })).status,
      401,
      path,
    );
}
async function main() {
  const owner = await login(
    process.env.PLATFORM_OWNER_EMAIL || "owner@stafflow.local",
    process.env.PLATFORM_OWNER_PASSWORD || password,
  );
  const companyAdmin = await login("admin@staffflow.com");
  await act(companyAdmin, "createOrganization", {}, 403);
  await act(companyAdmin, "createOrganization", {}, 403, "/api/workforce");
  await denied(owner);
  console.log(
    "PASS Organisation administrators cannot create companies; platform owner cannot access company data APIs",
  );
  const email = `owner-platform-${stamp}@staffflow.demo`;
  const created = await act(owner, "createOrganization", {
    name: `QA organisation platform ${stamp}`,
    adminName: "QA Platform Company Admin",
    email,
    password,
    activeDays: 30,
  });
  const id: string = created.id;
  let org = await prisma.organization.findUniqueOrThrow({ where: { id } });
  assert.ok(
    org.activeUntil && org.activeUntil.getTime() > Date.now() + 29 * 86400000,
  );
  const dashboard = await fetch(base + "/api/platform", {
    headers: { Cookie: owner },
  });
  const listed = (await dashboard.json()).organisations.find(
    (o: { id: string }) => o.id === id,
  );
  assert.deepEqual(
    Object.keys(listed).sort(),
    [
      "id",
      "name",
      "address",
      "accessEnabled",
      "activeUntil",
      "createdAt",
    ].sort(),
  );
  console.log(
    "PASS Owner creates a time-limited organisation and sees only access-management details",
  );
  let cookie = await login(email);
  const workforce = await fetch(base + "/api/workforce", {
    headers: { Cookie: cookie },
  });
  assert.equal(workforce.status, 200);
  const userId = (await workforce.json()).user.id as string;
  await act(owner, "suspendAccess", { id });
  await denied(cookie);
  await login(email, password, 403);
  assert.equal(await prisma.session.count({ where: { userId } }), 0);
  console.log(
    "PASS Immediate suspension blocks login and protected APIs and revokes existing sessions",
  );
  const oldExpiry = org.activeUntil!.getTime();
  await act(owner, "extendAccess", { id, activeDays: 7 });
  org = await prisma.organization.findUniqueOrThrow({ where: { id } });
  assert.equal(org.activeUntil!.getTime(), oldExpiry + 7 * 86400000);
  cookie = await login(email);
  await prisma.organization.update({
    where: { id },
    data: { activeUntil: new Date(Date.now() - 1000) },
  });
  await denied(cookie);
  await login(email, password, 403);
  await act(owner, "resumeAccess", { id });
  await login(email, password, 403);
  await act(owner, "extendAccess", { id, activeDays: 2 });
  cookie = await login(email);
  await act(companyAdmin, "extendAccess", { id, activeDays: 365 }, 403);
  await act(owner, "setAccessPeriod", { id, activeDays: 1 });
  org = await prisma.organization.findUniqueOrThrow({ where: { id } });
  assert.ok(
    org.activeUntil!.getTime() <= Date.now() + 86400000 &&
      org.activeUntil!.getTime() > Date.now() + 23 * 3600000,
  );
  console.log(
    "PASS Automatic expiry, renewal, setting a shorter deadline, and owner-only access changes work",
  );
  let token = "";
  await requestPasswordRecovery(email, async (recipient, resetToken) => {
    assert.equal(recipient, email);
    token = resetToken;
  });
  const saved = await prisma.passwordReset.findUniqueOrThrow({
    where: { id: digest(token) },
  });
  assert.notEqual(saved.id, token);
  assert.ok(saved.expiresAt.getTime() > Date.now() + 29 * 60000);
  assert.equal(await resetPassword(token, "NewStafflow2026!"), true);
  await denied(cookie);
  await login(email, password, 401);
  cookie = await login(email, "NewStafflow2026!");
  assert.equal(await resetPassword(token, "AnotherStafflow2026!"), false);
  console.log(
    "PASS Reset tokens are hashed, change the password once, and revoke old sessions",
  );
  await requestPasswordRecovery(email, async (_, value) => {
    token = value;
  });
  await prisma.passwordReset.update({
    where: { id: digest(token) },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal(await resetPassword(token, "AnotherStafflow2026!"), false);
  await requestPasswordRecovery(email, async (_, value) => {
    token = value;
  });
  const superseded = token;
  await requestPasswordRecovery(email, async (_, value) => {
    token = value;
  });
  assert.equal(await resetPassword(superseded, "AnotherStafflow2026!"), false);
  await act(owner, "suspendAccess", { id });
  assert.equal(await resetPassword(token, "AnotherStafflow2026!"), false);
  let delivered = false;
  await requestPasswordRecovery(email, async () => {
    delivered = true;
  });
  await requestPasswordRecovery(`missing-${stamp}@staffflow.demo`, async () => {
    delivered = true;
  });
  assert.equal(delivered, false);
  console.log(
    "PASS Expired and superseded links fail; suspended and unknown accounts do not receive recovery mail",
  );
  await act(owner, "resumeAccess", { id });
  await assert.rejects(
    requestPasswordRecovery(email, async () => {
      throw new Error("Synthetic provider failure");
    }),
  );
  assert.equal(await prisma.passwordReset.count({ where: { userId } }), 0);
  console.log("PASS Failed delivery removes the unusable token");
  const originalFetch = globalThis.fetch;
  const original = {
    key: process.env.RESEND_API_KEY,
    from: process.env.RESEND_FROM_EMAIL,
    url: process.env.APP_URL,
  };
  try {
    process.env.RESEND_API_KEY = "synthetic-test-key";
    process.env.RESEND_FROM_EMAIL = "stafflow <support@example.com>";
    process.env.APP_URL = "https://stafflow.example.com";
    assert.equal(recoveryConfigured(), true);
    globalThis.fetch = (async (
      input: string | URL | Request,
      init?: RequestInit,
    ) => {
      assert.equal(input, "https://api.resend.com/emails");
      const body = JSON.parse(String(init?.body));
      assert.deepEqual(body.to, [email]);
      assert.ok(
        body.text.includes(
          `https://stafflow.example.com/reset-password#${"a".repeat(64)}`,
        ),
      );
      assert.ok(body.text.includes("30 minutes"));
      return Response.json({ id: "synthetic-email" });
    }) as typeof fetch;
    await sendRecoveryEmail(email, "a".repeat(64));
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries({
      RESEND_API_KEY: original.key,
      RESEND_FROM_EMAIL: original.from,
      APP_URL: original.url,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
  if (!recoveryConfigured()) {
    const unavailable = await fetch(base + "/api/recovery", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: base },
      body: JSON.stringify({ op: "request", email }),
    });
    assert.equal(unavailable.status, 503);
  }
  const badOrigin = await fetch(base + "/api/recovery", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://untrusted.example",
    },
    body: JSON.stringify({ op: "reset", token: "a".repeat(64), password }),
  });
  assert.equal(badOrigin.status, 403);
  console.log(
    "PASS Resend request format and fragment links are verified without sending emails; unavailable service and cross-origin requests are handled",
  );
  console.log(
    "8/8 platform and recovery checks passed. Email delivery requires real sender configuration.",
  );
}
main().finally(() => prisma.$disconnect());
