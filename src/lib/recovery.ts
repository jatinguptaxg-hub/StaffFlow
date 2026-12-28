import { randomBytes, createHash } from "node:crypto";
import { prisma } from "./prisma";
import { hashPassword } from "./session";
import { organizationActive } from "./organization-access";
export const recoveryMessage =
  "If this email belongs to an active account with organisation access, a reset link will arrive shortly. Check your inbox and spam folder.";
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export function recoveryConfigured() {
  try {
    const url = new URL(process.env.APP_URL || "");
    return (
      !!process.env.RESEND_API_KEY &&
      !!process.env.RESEND_FROM_EMAIL &&
      !url.username &&
      !url.password &&
      (url.protocol === "https:" ||
        (process.env.NODE_ENV !== "production" &&
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1"].includes(url.hostname)))
    );
  } catch {
    return false;
  }
}
export async function sendRecoveryEmail(email: string, token: string) {
  const url = new URL("/reset-password", process.env.APP_URL);
  url.hash = token;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL,
      to: [email],
      subject: "Reset your stafflow password",
      text: `You requested a password reset for stafflow. Open this single-use link within 30 minutes:\n\n${url.toString()}\n\nIf you did not request this, ignore this email. Your password stays unchanged.`,
    }),
  });
  if (!response.ok)
    throw new Error("Email provider did not accept the reset email.");
}
export async function requestPasswordRecovery(
  email: string,
  send = sendRecoveryEmail,
) {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
  });
  if (!user || user.status === "INACTIVE") return;
  if (
    !user.platformOwner &&
    !organizationActive(
      await prisma.organization.findUnique({ where: { id: user.orgId } }),
    )
  )
    return;
  const token = randomBytes(32).toString("hex");
  const id = digest(token);
  await prisma.$transaction(async (tx) => {
    await tx.passwordReset.deleteMany({ where: { userId: user.id } });
    await tx.passwordReset.create({
      data: { id, userId: user.id, expiresAt: new Date(Date.now() + 1800000) },
    });
  });
  try {
    await send(user.email, token);
  } catch (error) {
    await prisma.passwordReset.deleteMany({ where: { id } });
    throw error;
  }
}
export async function resetPassword(token: string, password: string) {
  if (
    !/^[a-f0-9]{64}$/.test(token) ||
    password.length < 10 ||
    password.length > 128
  )
    return false;
  const passwordHash = hashPassword(password);
  return prisma.$transaction(async (tx) => {
    const reset = await tx.passwordReset.findUnique({
      where: { id: digest(token) },
      include: { user: true },
    });
    if (
      !reset ||
      reset.expiresAt <= new Date() ||
      reset.user.status === "INACTIVE"
    )
      return false;
    if (
      !reset.user.platformOwner &&
      !organizationActive(
        await tx.organization.findUnique({ where: { id: reset.user.orgId } }),
      )
    )
      return false;
    const consumed = await tx.passwordReset.deleteMany({
      where: { id: reset.id, expiresAt: { gt: new Date() } },
    });
    if (consumed.count !== 1) return false;
    await tx.user.update({
      where: { id: reset.userId },
      data: { passwordHash },
    });
    await tx.session.deleteMany({ where: { userId: reset.userId } });
    await tx.passwordReset.deleteMany({ where: { userId: reset.userId } });
    await tx.auditEvent.create({
      data: {
        orgId: reset.user.orgId,
        actorId: reset.userId,
        action: "passwordReset",
        detail: "Password reset completed; prior sessions revoked.",
      },
    });
    return true;
  });
}
