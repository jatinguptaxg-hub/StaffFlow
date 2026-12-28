import { prisma } from "@/lib/prisma";
import { getSessionUser, hashPassword } from "@/lib/session";
import { sameOrigin } from "@/lib/request";
import { z } from "zod";
const days = z.coerce.number().int().min(1).max(3650);
export async function GET() {
  const user = await getSessionUser({ allowPlatformOwner: true });
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  if (!user.platformOwner)
    return Response.json(
      { error: "Platform owner access required." },
      { status: 403 },
    );
  const organisations = await prisma.organization.findMany({
    where: { id: { not: "platform-control" } },
    select: {
      id: true,
      name: true,
      address: true,
      accessEnabled: true,
      activeUntil: true,
      createdAt: true,
    },
    orderBy: { name: "asc" },
  });
  return Response.json(
    { user: { name: user.name, email: user.email }, organisations },
    { headers: { "Cache-Control": "no-store" } },
  );
}
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getSessionUser({ allowPlatformOwner: true });
  if (!user)
    return Response.json({ error: "Please sign in." }, { status: 401 });
  if (!user.platformOwner)
    return Response.json(
      { error: "Platform owner access required." },
      { status: 403 },
    );
  try {
    const { op, data } = await request.json();
    if (op === "createOrganization") {
      const v = z
        .object({
          name: z.string().trim().min(1).max(300),
          address: z.string().max(1000).default(""),
          adminName: z.string().trim().min(1).max(300),
          email: z.email(),
          password: z.string().min(10).max(128),
          activeDays: days.default(30),
        })
        .parse(data);
      const org = await prisma.$transaction(async (tx) => {
        const org = await tx.organization.create({
          data: {
            name: v.name,
            address: v.address,
            activeUntil: new Date(Date.now() + v.activeDays * 86400000),
          },
        });
        await tx.user.create({
          data: {
            name: v.adminName,
            email: v.email.toLowerCase(),
            passwordHash: hashPassword(v.password),
            role: "ADMIN",
            type: "EMPLOYEE",
            orgId: org.id,
            employeeCode: "ADM001",
          },
        });
        await tx.auditEvent.create({
          data: {
            orgId: "platform-control",
            actorId: user.id,
            action: op,
            detail: `${org.id} · ${v.name} · ${v.activeDays} days`,
          },
        });
        return org;
      });
      return Response.json({ success: true, id: org.id });
    }
    if (
      ![
        "extendAccess",
        "setAccessPeriod",
        "suspendAccess",
        "resumeAccess",
      ].includes(op)
    )
      return Response.json({ error: "Unknown action." }, { status: 400 });
    const v = z
      .object({ id: z.string().min(1), activeDays: days.optional() })
      .parse(data);
    if (v.id === "platform-control")
      return Response.json(
        { error: "The platform account cannot be suspended." },
        { status: 400 },
      );
    await prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({
        where: { id: v.id },
      });
      if (["extendAccess", "setAccessPeriod"].includes(op) && !v.activeDays)
        throw new Error("Choose the number of access days.");
      const activeUntil =
        op === "extendAccess"
          ? new Date(
              Math.max(Date.now(), org.activeUntil?.getTime() || 0) +
                v.activeDays! * 86400000,
            )
          : op === "setAccessPeriod"
            ? new Date(Date.now() + v.activeDays! * 86400000)
            : org.activeUntil;
      await tx.organization.update({
        where: { id: v.id },
        data: { activeUntil, accessEnabled: op !== "suspendAccess" },
      });
      if (op === "suspendAccess")
        await tx.session.deleteMany({ where: { user: { orgId: v.id } } });
      await tx.auditEvent.create({
        data: {
          orgId: "platform-control",
          actorId: user.id,
          action: op,
          detail: `${v.id} · ${activeUntil?.toISOString() || "No expiry assigned"}`,
        },
      });
    });
    return Response.json({ success: true });
  } catch (error) {
    if (error instanceof z.ZodError)
      return Response.json(
        { error: error.issues.map((i) => i.message).join("; ") },
        { status: 400 },
      );
    if (error instanceof Error && "code" in error && error.code === "P2002")
      return Response.json(
        { error: "That administrator email is already in use." },
        { status: 409 },
      );
    return Response.json(
      {
        error:
          "Unable to update organisation access. Check the organisation and access days.",
      },
      { status: 400 },
    );
  }
}
