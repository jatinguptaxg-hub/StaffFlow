import { sameOrigin } from "@/lib/request";
import { prisma } from "@/lib/prisma";
import { organizationActive } from "@/lib/organization-access";
import {
  clearSessionCookie,
  demoEnabled,
  setSessionCookie,
  verifyPassword,
} from "@/lib/session";
const attempts = new Map<string, { count: number; until: number }>();
export async function GET() {
  return Response.json(
    {
      demo: demoEnabled(),
      users: demoEnabled()
        ? await prisma.user.findMany({
            where: { status: "ACTIVE", orgId: "demo-org" },
            select: { id: true, name: true, role: true, email: true },
            orderBy: { role: "asc" },
          })
        : [],
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const d = await request.json().catch(() => null);
  if (
    !d ||
    typeof d !== "object" ||
    String(d.email || "").length > 254 ||
    String(d.password || "").length > 128 ||
    String(d.demoUserId || "").length > 100
  )
    return Response.json(
      { error: "Invalid sign-in request." },
      { status: 400 },
    );
  if (d.logout) {
    await clearSessionCookie();
    return Response.json({ success: true });
  }
  const key = String(d.email || d.demoUserId || "").toLowerCase();
  const now = Date.now();
  for (const [identity, entry] of attempts)
    if (entry.until <= now) attempts.delete(identity);
  if (attempts.size > 10000)
    return Response.json(
      { error: "Please try again shortly." },
      { status: 429 },
    );
  const a = attempts.get(key);
  if (a && a.until > now && a.count >= 8)
    return Response.json(
      { error: "Too many attempts. Try again in 15 minutes." },
      { status: 429 },
    );
  const user =
    d.demoUserId && demoEnabled()
      ? await prisma.user.findFirst({
          where: {
            id: String(d.demoUserId),
            orgId: "demo-org",
            status: "ACTIVE",
          },
        })
      : await prisma.user.findUnique({
          where: { email: String(d.email || "").toLowerCase() },
        });
  if (
    !user ||
    user.status === "INACTIVE" ||
    (!(d.demoUserId && demoEnabled()) &&
      !verifyPassword(String(d.password || ""), user.passwordHash))
  ) {
    attempts.set(key, {
      count: a && a.until > now ? a.count + 1 : 1,
      until: now + 900000,
    });
    return Response.json(
      { error: "Invalid email or password." },
      { status: 401 },
    );
  }
  attempts.delete(key);
  if (
    !user.platformOwner &&
    !organizationActive(
      await prisma.organization.findUnique({ where: { id: user.orgId } }),
    )
  )
    return Response.json(
      {
        error:
          "Your organisation's access is suspended or has expired. Contact your organisation administrator to arrange renewal with the platform owner.",
      },
      { status: 403 },
    );
  await setSessionCookie(user.id);
  return Response.json({
    success: true,
    redirect: user.platformOwner ? "/platform" : "/",
  });
}
