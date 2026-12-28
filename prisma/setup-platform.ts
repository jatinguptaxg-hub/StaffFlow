import "dotenv/config";
import { config } from "dotenv";
import { prisma } from "../src/lib/prisma";
import { hashPassword } from "../src/lib/session";
config({ path: ".env.local", override: true });
const email = (
  process.env.PLATFORM_OWNER_EMAIL || "owner@stafflow.local"
).toLowerCase();
const password =
  process.env.PLATFORM_OWNER_PASSWORD ||
  (process.env.NODE_ENV !== "production"
    ? process.env.DEMO_PASSWORD || "StaffFlow2026!"
    : "");
async function main() {
  if (password.length < 10)
    throw new Error("Set PLATFORM_OWNER_PASSWORD to at least 10 characters.");
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (!existing.platformOwner)
      throw new Error(
        "That email belongs to a company account. Choose a separate platform-owner email.",
      );
    console.log(
      `Platform owner already exists: ${email}. Existing password retained.`,
    );
    return;
  }
  await prisma.organization.upsert({
    where: { id: "platform-control" },
    update: {},
    create: { id: "platform-control", name: "stafflow platform" },
  });
  await prisma.user.create({
    data: {
      email,
      name: "Platform owner",
      role: "PLATFORM_OWNER",
      platformOwner: true,
      type: "EMPLOYEE",
      orgId: "platform-control",
      passwordHash: hashPassword(password),
    },
  });
  console.log(
    `Platform owner created: ${email}. Sign in with the configured password (README demo password if not configured locally).`,
  );
}
main().finally(() => prisma.$disconnect());
