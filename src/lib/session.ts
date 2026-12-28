import { cookies } from "next/headers";
import {
  randomBytes,
  createHash,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { prisma } from "./prisma";
import { organizationActive } from "./organization-access";
export const demoEnabled = () =>
  process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "true";
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return `${salt}:${scryptSync(password, salt, 64).toString("hex")}`;
}
export function verifyPassword(password: string, hash: string) {
  const [salt, key] = hash.split(":");
  if (!salt || !key) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(key, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
export async function setSessionCookie(userId: string) {
  const token = randomBytes(32).toString("hex");
  await prisma.session.create({
    data: {
      id: digest(token),
      userId,
      expiresAt: new Date(Date.now() + 604800000),
    },
  });
  const store = await cookies();
  store.set("staffflow_session", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 604800,
  });
}
export async function getSessionUser(
  options: { allowPlatformOwner?: boolean } = {},
) {
  const token = (await cookies()).get("staffflow_session")?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { id: digest(token) },
    include: { user: true },
  });
  if (
    !session ||
    session.expiresAt <= new Date() ||
    session.user.status === "INACTIVE"
  )
    return null;
  if (session.user.platformOwner)
    return options.allowPlatformOwner ? session.user : null;
  const org = await prisma.organization.findUnique({
    where: { id: session.user.orgId },
  });
  return organizationActive(org) ? session.user : null;
}
export async function clearSessionCookie() {
  const store = await cookies();
  const token = store.get("staffflow_session")?.value;
  if (token) await prisma.session.deleteMany({ where: { id: digest(token) } });
  store.delete("staffflow_session");
}
