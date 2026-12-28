import { prisma } from "./prisma";
import { calculatePay, leaveDays, monthBounds } from "./payroll";
import { hashPassword } from "./session";
import { z } from "zod";
import type { User } from "@prisma/client";
import { organizationActive } from "./organization-access";
import { randomUUID } from "node:crypto";
import {
  accessRoles,
  allowedModules,
  requiredModules,
  roleFor,
  baseRoles,
  moduleOptions,
} from "./roles";
export class AppError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
const text = z.string().trim().min(1).max(300);
const money = z.coerce
  .number()
  .finite()
  .min(0)
  .max(100000000)
  .transform((v) => Math.round(v * 100));
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (v) =>
      !isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v,
    "Invalid date",
  );
export const isAdmin = (u: User) => u.role === "ADMIN";
export const isManager = (u: User) => u.role === "MANAGER";
export function admin(u: User) {
  if (!isAdmin(u))
    throw new AppError("Organisation administrator access required.", 403);
}
export const scope = (u: User) =>
  isAdmin(u)
    ? { orgId: u.orgId }
    : isManager(u)
      ? { orgId: u.orgId, OR: [{ id: u.id }, { managerId: u.id }] }
      : { id: u.id, orgId: u.orgId };
export async function audit(u: User, action: string, detail: string) {
  await prisma.auditEvent.create({
    data: { orgId: u.orgId, actorId: u.id, action, detail },
  });
}
async function unlocked(orgId: string, start: Date, end: Date = start) {
  const first = start.toISOString().slice(0, 7),
    last = end.toISOString().slice(0, 7);
  if (
    await prisma.payrollRun.findFirst({
      where: { orgId, period: { gte: first, lte: last } },
    })
  )
    throw new AppError(
      "Payroll is already prepared for this period. Ask an administrator to discard an unpublished draft before changing inputs.",
      409,
    );
}
async function nonOverlappingWeek(userId: string, start: Date, id?: string) {
  const overlap = await prisma.timesheet.findFirst({
    where: {
      userId,
      ...(id ? { id: { not: id } } : {}),
      weekStartDate: {
        gt: new Date(start.getTime() - 7 * 86400000),
        lt: new Date(start.getTime() + 7 * 86400000),
      },
    },
  });
  if (overlap)
    throw new AppError(
      "Another timesheet overlaps this week. Edit the existing record instead.",
      409,
    );
}
export async function getState(u: User) {
  const [
    organization,
    staff,
    clients,
    projects,
    timesheets,
    leaveRequests,
    expenses,
    attendance,
    runs,
    documents,
    auditEvents,
    directory,
    tasks,
    holidays,
  ] = await Promise.all([
    prisma.organization.findUnique({ where: { id: u.orgId } }),
    prisma.user.findMany({ where: scope(u), orderBy: { name: "asc" } }),
    prisma.client.findMany({
      where: { orgId: u.orgId },
      orderBy: { name: "asc" },
    }),
    prisma.project.findMany({
      where: { orgId: u.orgId },
      include: { client: true, members: true },
    }),
    prisma.timesheet.findMany({
      where: { user: scope(u) },
      include: {
        user: { select: { name: true, employeeCode: true } },
        entries: { orderBy: { date: "asc" } },
      },
      orderBy: { weekStartDate: "desc" },
    }),
    prisma.leaveRequest.findMany({
      where: { user: scope(u) },
      include: { user: { select: { name: true, employeeCode: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.expense.findMany({
      where: { user: scope(u) },
      include: { user: { select: { name: true, employeeCode: true } } },
      orderBy: { date: "desc" },
    }),
    prisma.attendance.findMany({
      where: { user: scope(u) },
      include: { user: { select: { name: true } } },
      orderBy: { date: "desc" },
      take: 100,
    }),
    prisma.payrollRun.findMany({
      where: {
        orgId: u.orgId,
        ...(!isAdmin(u) ? { status: "PUBLISHED" } : {}),
      },
      include: { payslips: { where: isAdmin(u) ? {} : { userId: u.id } } },
      orderBy: { period: "desc" },
    }),
    prisma.document.findMany({
      where: {
        orgId: u.orgId,
        archived: false,
        ...(!isAdmin(u)
          ? {
              OR: [
                { category: "POLICY" },
                { category: "COMPANY" },
                { userId: u.id },
                ...(isManager(u) ? [{ category: "CLIENT" }] : []),
              ],
            }
          : {}),
      },
      select: {
        id: true,
        title: true,
        category: true,
        content: true,
        userId: true,
        clientId: true,
        fileName: true,
        version: true,
        createdAt: true,
        acknowledgements: { where: isAdmin(u) ? {} : { userId: u.id } },
      },
      orderBy: { createdAt: "desc" },
    }),
    isAdmin(u)
      ? prisma.auditEvent.findMany({
          where: { orgId: u.orgId },
          orderBy: { createdAt: "desc" },
          take: 80,
        })
      : Promise.resolve([]),
    prisma.user.findMany({
      where: { orgId: u.orgId },
      select: {
        id: true,
        name: true,
        department: true,
        designation: true,
        grade: true,
        role: true,
        status: true,
        managerId: true,
        employeeCode: true,
      },
      orderBy: { name: "asc" },
    }),
    prisma.workTask.findMany({
      where: {
        orgId: u.orgId,
        ...(!isAdmin(u)
          ? {
              assigneeId: {
                in: (
                  await prisma.user.findMany({
                    where: scope(u),
                    select: { id: true },
                  })
                ).map((s) => s.id),
              },
            }
          : {}),
      },
      orderBy: { dueDate: "asc" },
    }),
    prisma.holiday.findMany({
      where: { orgId: u.orgId },
      orderBy: { date: "asc" },
    }),
  ]);
  const approver = u.managerId
    ? await prisma.user.findFirst({
        where: { id: u.managerId, orgId: u.orgId },
        select: { name: true },
      })
    : null;
  const roles = accessRoles(organization!.roleSettings);
  const accessRole = roleFor(roles, u);
  return {
    roles,
    user: {
      id: u.id,
      name: u.name,
      role: u.role,
      accessRoleKey: u.accessRoleKey,
      roleName: accessRole.name,
      visibleModules: accessRole.modules,
      orgId: u.orgId,
      employeeCode: u.employeeCode,
      department: u.department,
      leaveAllowance: u.leaveAllowance,
      approverName: approver?.name || "Organisation administrator",
    },
    organization,
    mobileUrl: process.env.MOBILE_DEMO_URL || null,
    staff: staff.map((s) => ({
      id: s.id,
      name: s.name,
      email: s.email,
      role: s.role,
      accessRoleKey: s.accessRoleKey,
      status: s.status,
      type: s.type,
      department: s.department,
      managerId: s.managerId,
      employeeCode: s.employeeCode,
      designation: s.designation,
      grade: s.grade,
      phone: s.phone,
      joinedAt: s.joinedAt,
      agency: s.agency,
      leaveAllowance: s.leaveAllowance,
      ...(isAdmin(u) || s.id === u.id
        ? {
            salaryPaise: s.salaryPaise,
            hourlyRatePaise: s.hourlyRatePaise,
            payBasis: s.payBasis,
            deductionPaise: s.deductionPaise,
            bankLast4: s.bankLast4,
          }
        : {}),
    })),
    clients,
    projects,
    timesheets,
    leaveRequests,
    expenses,
    attendance,
    runs,
    documents,
    auditEvents,
    directory,
    tasks,
    holidays,
  };
}
// Serialise changes per organisation in this single-process SQLite deployment.
// Database constraints and transactions remain the source of record integrity.
const queues = new Map<string, Promise<void>>();
export async function mutate(u: User, op: string, raw: unknown) {
  const previous = queues.get(u.orgId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  queues.set(u.orgId, gate);
  await previous;
  try {
    const current = await prisma.user.findFirst({
      where: { id: u.id, orgId: u.orgId, status: { not: "INACTIVE" } },
    });
    if (!current) throw new AppError("Your account is no longer active.", 403);
    if (
      current.platformOwner ||
      !organizationActive(
        await prisma.organization.findUnique({ where: { id: current.orgId } }),
      )
    )
      throw new AppError("Organisation access is suspended or expired.", 403);
    return await mutateInternal(current, op, raw);
  } finally {
    release();
    if (queues.get(u.orgId) === gate) queues.delete(u.orgId);
  }
}
async function mutateInternal(u: User, op: string, raw: unknown) {
  const d = (raw || {}) as Record<string, unknown>;
  if (op === "saveRole") {
    admin(u);
    const v = z
      .object({
        key: z.string().optional(),
        name: text,
        baseRole: z.enum(baseRoles),
        modules: z.array(z.string()).max(moduleOptions.length),
      })
      .parse(d);
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: u.orgId },
    });
    const roles = accessRoles(org.roleSettings);
    const old = v.key ? roles.find((role) => role.key === v.key) : undefined;
    if (v.key && !old) throw new AppError("Role not found.", 404);
    if (old && old.baseRole !== v.baseRole)
      throw new AppError("Create a new role to change its permission level.");
    if (
      roles.some(
        (role) =>
          role.key !== old?.key &&
          role.name.toLowerCase() === v.name.toLowerCase(),
      )
    )
      throw new AppError("Role name is already in use.");
    const allowed = allowedModules(v.baseRole);
    if (v.modules.some((id) => !allowed.includes(id)))
      throw new AppError("This permission level cannot access those modules.");
    if (requiredModules(v.baseRole).some((id) => !v.modules.includes(id)))
      throw new AppError(
        "Overview is required; administrators also need Organisation to manage access.",
      );
    const role = {
      ...v,
      key: old?.key || `custom-${randomUUID()}`,
      modules: [...new Set(v.modules)],
    };
    await prisma.organization.update({
      where: { id: u.orgId },
      data: {
        roleSettings: JSON.stringify([
          ...roles.filter((r) => r.key !== role.key),
          role,
        ]),
      },
    });
    await audit(u, op, `${role.name} · ${role.baseRole}`);
  } else if (op === "updateProfile") {
    const v = z.object({ name: text, phone: z.string().max(40) }).parse(d);
    await prisma.user.update({ where: { id: u.id }, data: v });
    await audit(u, op, "Personal contact details updated");
  } else if (op === "saveOrganization") {
    admin(u);
    const v = z
      .object({
        name: text,
        address: z.string().max(1000),
        payrollDay: z.coerce.number().int().min(1).max(28),
      })
      .parse(d);
    await prisma.organization.update({ where: { id: u.orgId }, data: v });
    await audit(u, op, v.name);
  } else if (op === "createOrganization") {
    throw new AppError(
      "Only the platform owner can create organisations.",
      403,
    );
  } else if (op === "saveStaff") {
    admin(u);
    const parsed = z
      .object({
        id: z.string().optional(),
        name: text,
        email: z.email(),
        role: z.enum(baseRoles).optional(),
        accessRoleKey: z.string().optional(),
        status: z.enum(["ACTIVE", "INACTIVE", "ON_LEAVE"]),
        department: text,
        designation: text,
        grade: z
          .enum(["JUNIOR", "SENIOR", "LEAD", "HEAD", "DIRECTOR"])
          .optional(),
        employeeCode: text,
        phone: z.string().max(40),
        managerId: z.string().nullable(),
        salary: money,
        hourlyRate: money,
        payBasis: z.enum(["MONTHLY", "HOURLY"]),
        deduction: money,
        leaveAllowance: z.coerce.number().int().min(0).max(365),
        joinedAt: date,
        bankLast4: z.string().regex(/^\d{0,4}$/),
        password: z.string().max(128).optional(),
      })
      .parse(d);
    const org = await prisma.organization.findUniqueOrThrow({
      where: { id: u.orgId },
    });
    const role = accessRoles(org.roleSettings).find(
      (r) => r.key === (parsed.accessRoleKey || parsed.role),
    );
    if (!role)
      throw new AppError("Choose a role defined in this organisation.");
    const v = {
      ...parsed,
      role: role.baseRole,
      accessRoleKey: role.key === role.baseRole ? "" : role.key,
    };
    if (!v.id && (!v.password || v.password.length < 10))
      throw new AppError(
        "A password of at least 10 characters is required for new staff.",
      );
    if (v.password && v.password.length < 10)
      throw new AppError("Password must contain at least 10 characters.");
    if (v.id) {
      const old = await prisma.user.findFirst({
        where: { id: v.id, orgId: u.orgId },
      });
      if (!old) throw new AppError("Staff member not found.", 404);
      if (old.id === u.id && (v.role !== "ADMIN" || v.status === "INACTIVE"))
        throw new AppError("You cannot remove your own administrator access.");
    }
    if (v.managerId) {
      const mgr = await prisma.user.findFirst({
        where: {
          id: v.managerId,
          orgId: u.orgId,
          status: "ACTIVE",
          role: { in: ["ADMIN", "MANAGER"] },
        },
      });
      if (!mgr || mgr.id === v.id)
        throw new AppError("Choose an active approver in this organisation.");
      let cursor: string | null = mgr.managerId;
      const visited = new Set<string>();
      while (cursor) {
        if (cursor === v.id)
          throw new AppError("This approver would create a reporting cycle.");
        if (visited.has(cursor)) break;
        visited.add(cursor);
        cursor =
          (await prisma.user.findUnique({ where: { id: cursor } }))
            ?.managerId ?? null;
      }
    }
    if (["EMPLOYEE", "CONTRACTOR"].includes(v.role) && !v.managerId)
      throw new AppError("Employees and contractors need an approver.");
    if (
      v.id &&
      (v.status !== "ACTIVE" || !["ADMIN", "MANAGER"].includes(v.role)) &&
      (await prisma.user.count({
        where: { managerId: v.id, status: { not: "INACTIVE" } },
      }))
    )
      throw new AppError(
        "Reassign this person's active direct reports before removing their approver access.",
      );
    if (
      await prisma.user.findFirst({
        where: {
          orgId: u.orgId,
          employeeCode: v.employeeCode,
          ...(v.id ? { id: { not: v.id } } : {}),
        },
      })
    )
      throw new AppError("Employee code is already in use.");
    const data = {
      name: v.name,
      email: v.email.toLowerCase(),
      role: v.role,
      accessRoleKey: v.accessRoleKey,
      status: v.status,
      type: v.role === "CONTRACTOR" ? "CONTRACTOR" : "EMPLOYEE",
      department: v.department,
      designation: v.designation,
      ...(v.grade ? { grade: v.grade } : {}),
      employeeCode: v.employeeCode,
      phone: v.phone,
      managerId: v.managerId,
      salaryPaise: v.salary,
      hourlyRatePaise: v.hourlyRate,
      payBasis: v.payBasis,
      deductionPaise: v.deduction,
      leaveAllowance: v.leaveAllowance,
      joinedAt: new Date(v.joinedAt),
      bankLast4: v.bankLast4,
      ...(v.password ? { passwordHash: hashPassword(v.password) } : {}),
    };
    if (v.id) await prisma.user.update({ where: { id: v.id }, data });
    else await prisma.user.create({ data: { ...data, orgId: u.orgId } });
    await audit(u, op, `${v.name} · ${v.employeeCode}`);
  } else if (op === "saveTimesheet" || op === "submitTimesheet") {
    const v = z
      .object({
        date,
        entries: z
          .array(
            z.object({
              date,
              projectId: z.string().nullable(),
              hours: z.coerce.number().finite().min(0.25).max(24),
              description: text,
            }),
          )
          .min(1)
          .max(70),
      })
      .parse(d);
    const start = new Date(v.date),
      end = new Date(start.getTime() + 7 * 86400000);
    const old = await prisma.timesheet.findUnique({
      where: { userId_weekStartDate: { userId: u.id, weekStartDate: start } },
    });
    const legacy =
      old &&
      !(await prisma.timeEntry.count({ where: { timesheetId: old.id } }));
    if (start.getUTCDay() !== 1 && !legacy)
      throw new AppError("Choose a Monday as the week starting date.");
    await nonOverlappingWeek(u.id, start, old?.id);
    if (old && !["DRAFT", "REJECTED"].includes(old.status))
      throw new AppError(
        "Submitted or approved timesheets cannot be edited.",
        409,
      );
    const totals = new Map<string, number>();
    const projectIds = [
      ...new Set(
        v.entries.map((e) => e.projectId).filter((id): id is string => !!id),
      ),
    ];
    const projects = await prisma.project.findMany({
      where: { id: { in: projectIds }, orgId: u.orgId, status: "ACTIVE" },
      include: { members: true },
    });
    const rows = v.entries.map((e) => {
      const entryDate = new Date(e.date);
      if (entryDate < start || entryDate >= end)
        throw new AppError("Every entry must fall within the selected week.");
      totals.set(e.date, (totals.get(e.date) || 0) + e.hours);
      if (totals.get(e.date)! > 24)
        throw new AppError("Daily entries cannot exceed 24 hours in total.");
      const p = projects.find((p) => p.id === e.projectId);
      if (
        e.projectId &&
        (!p ||
          (p.members.length &&
            !p.members.some((m) => m.userId === u.id) &&
            !isAdmin(u)))
      )
        throw new AppError("Choose an active project assigned to you.");
      return {
        date: entryDate,
        projectId: e.projectId,
        hours: e.hours,
        description: e.description,
        billable: p?.billable || false,
      };
    });
    for (const e of rows) await unlocked(u.orgId, e.date);
    if (old) {
      await unlocked(u.orgId, old.weekStartDate);
      for (const e of await prisma.timeEntry.findMany({
        where: { timesheetId: old.id },
      }))
        await unlocked(u.orgId, e.date);
    }
    const data = {
      hoursWorked: rows.reduce((sum, e) => sum + e.hours, 0),
      notes: "Daily project time",
      projectId: null,
      status: op === "saveTimesheet" ? "DRAFT" : "SUBMITTED",
      reviewedBy: null,
      reviewNote: null,
    };
    await prisma.$transaction(async (tx) => {
      if (old) {
        await tx.timeEntry.deleteMany({ where: { timesheetId: old.id } });
        await tx.timesheet.update({
          where: { id: old.id },
          data: { ...data, entries: { create: rows } },
        });
      } else
        await tx.timesheet.create({
          data: {
            ...data,
            userId: u.id,
            weekStartDate: start,
            entries: { create: rows },
          },
        });
    });
    await audit(u, op, v.date);
  } else if (op === "withdrawTimesheet") {
    const id = text.parse(d.id);
    const sheet = await prisma.timesheet.findFirst({
      where: { id, userId: u.id, status: "SUBMITTED" },
      include: { entries: true },
    });
    if (!sheet)
      throw new AppError(
        "Only your submitted timesheet can be withdrawn.",
        409,
      );
    await unlocked(u.orgId, sheet.weekStartDate);
    for (const e of sheet.entries) await unlocked(u.orgId, e.date);
    await prisma.timesheet.update({ where: { id }, data: { status: "DRAFT" } });
    await audit(u, op, id);
  } else if (op === "timesheet") {
    const v = z
      .object({
        date,
        hours: z.coerce.number().finite().min(0.5).max(168),
        notes: z.string().max(2000),
        projectId: z.string().nullable(),
      })
      .parse(d);
    if (v.projectId) {
      const project = await prisma.project.findFirst({
        where: { id: v.projectId, orgId: u.orgId, status: "ACTIVE" },
        include: { members: true },
      });
      if (
        !project ||
        (project.members.length &&
          !project.members.some((m) => m.userId === u.id) &&
          !isAdmin(u))
      )
        throw new AppError("Choose an active project assigned to you.");
    }
    await unlocked(u.orgId, new Date(v.date));
    const existing = await prisma.timesheet.findUnique({
      where: {
        userId_weekStartDate: { userId: u.id, weekStartDate: new Date(v.date) },
      },
    });
    if (new Date(v.date).getUTCDay() !== 1 && !existing)
      throw new AppError("New weekly timesheets must start on Monday.");
    await nonOverlappingWeek(u.id, new Date(v.date), existing?.id);
    if (
      existing &&
      (await prisma.timeEntry.count({ where: { timesheetId: existing.id } }))
    )
      throw new AppError(
        "Use the daily timesheet editor to update this sheet.",
      );
    if (existing && !["DRAFT", "REJECTED"].includes(existing.status))
      throw new AppError("A timesheet already exists for this week.");
    const data = {
      hoursWorked: v.hours,
      notes: v.notes,
      projectId: v.projectId,
      status: "SUBMITTED",
      reviewedBy: null,
      reviewNote: null,
    };
    if (existing)
      await prisma.timesheet.update({ where: { id: existing.id }, data });
    else
      await prisma.timesheet.create({
        data: { ...data, userId: u.id, weekStartDate: new Date(v.date) },
      });
    await audit(u, op, v.date);
  } else if (op === "leave") {
    const v = z
      .object({
        startDate: date,
        endDate: date,
        type: z.enum(["VACATION", "SICK", "PERSONAL", "UNPAID"]),
        reason: z.string().max(2000),
      })
      .parse(d);
    const start = new Date(v.startDate),
      end = new Date(v.endDate);
    if (end < start) throw new AppError("End date must follow the start date.");
    if (start.getUTCFullYear() !== end.getUTCFullYear())
      throw new AppError(
        "Split requests spanning two years into separate requests.",
      );
    await unlocked(u.orgId, start, end);
    const existing = await prisma.leaveRequest.findMany({
      where: { userId: u.id, status: { in: ["PENDING", "APPROVED"] } },
    });
    if (existing.some((l) => l.startDate <= end && l.endDate >= start))
      throw new AppError("This request overlaps existing leave.");
    const used = existing
      .filter(
        (l) =>
          l.type !== "UNPAID" &&
          l.startDate.getUTCFullYear() === start.getUTCFullYear(),
      )
      .reduce((s, l) => s + leaveDays(l.startDate, l.endDate), 0);
    if (v.type !== "UNPAID" && used + leaveDays(start, end) > u.leaveAllowance)
      throw new AppError(
        "This request exceeds your annual paid leave allowance.",
      );
    await prisma.leaveRequest.create({
      data: {
        userId: u.id,
        startDate: start,
        endDate: end,
        type: v.type,
        reason: v.reason,
      },
    });
    await audit(u, op, `${v.startDate} to ${v.endDate}`);
  } else if (op === "expense") {
    const v = z
      .object({
        date,
        category: z.enum(["TRAVEL", "MEALS", "SUPPLIES", "OTHER"]),
        amount: money,
        description: text,
        receiptDocumentId: z.string().nullable().optional(),
      })
      .parse(d);
    if (v.amount === 0) throw new AppError("Expense amount must be positive.");
    await unlocked(u.orgId, new Date(v.date));
    if (
      v.receiptDocumentId &&
      !(await prisma.document.findFirst({
        where: { id: v.receiptDocumentId, orgId: u.orgId, userId: u.id },
      }))
    )
      throw new AppError("Receipt not found.");
    await prisma.expense.create({
      data: {
        userId: u.id,
        date: new Date(v.date),
        category: v.category,
        amountPaise: v.amount,
        description: v.description,
        receiptDocumentId: v.receiptDocumentId,
      },
    });
    await audit(u, op, v.description);
  } else if (op === "review") {
    const v = z
      .object({
        kind: z.enum(["timesheet", "leave", "expense"]),
        id: text,
        status: z.enum(["APPROVED", "REJECTED"]),
        note: z.string().max(1000),
      })
      .parse(d);
    if (!isAdmin(u) && !isManager(u))
      throw new AppError("Approver access required.", 403);
    const item =
      v.kind === "timesheet"
        ? await prisma.timesheet.findUnique({
            where: { id: v.id },
            include: { user: true },
          })
        : v.kind === "leave"
          ? await prisma.leaveRequest.findUnique({
              where: { id: v.id },
              include: { user: true },
            })
          : await prisma.expense.findUnique({
              where: { id: v.id },
              include: { user: true },
            });
    if (!item || item.user.orgId !== u.orgId)
      throw new AppError("Request not found.", 404);
    if (item.userId === u.id)
      throw new AppError("You cannot approve your own request.", 403);
    if (!isAdmin(u) && item.user.managerId !== u.id)
      throw new AppError("You are not the assigned approver.", 403);
    if (!["SUBMITTED", "PENDING"].includes(item.status))
      throw new AppError("This request has already been reviewed.", 409);
    if ("weekStartDate" in item) {
      await unlocked(u.orgId, item.weekStartDate);
      for (const e of await prisma.timeEntry.findMany({
        where: { timesheetId: item.id },
      }))
        await unlocked(u.orgId, e.date);
    } else if ("startDate" in item)
      await unlocked(u.orgId, item.startDate, item.endDate);
    else await unlocked(u.orgId, item.date);
    if (v.status === "REJECTED" && !v.note.trim())
      throw new AppError("Add a reason for rejecting the request.");
    const data = { status: v.status, reviewedBy: u.id, reviewNote: v.note };
    let count = 0;
    if (v.kind === "timesheet")
      count = (
        await prisma.timesheet.updateMany({
          where: { id: v.id, status: "SUBMITTED" },
          data,
        })
      ).count;
    else if (v.kind === "leave")
      count = (
        await prisma.leaveRequest.updateMany({
          where: { id: v.id, status: "PENDING" },
          data,
        })
      ).count;
    else
      count = (
        await prisma.expense.updateMany({
          where: { id: v.id, status: "PENDING" },
          data,
        })
      ).count;
    if (!count)
      throw new AppError("This request has already been reviewed.", 409);
    await audit(u, op, `${v.kind} ${v.id}: ${v.status} ${v.note}`);
  } else if (op === "cancelLeave") {
    const id = text.parse(d.id);
    const leave = await prisma.leaveRequest.findFirst({
      where: { id, userId: u.id, status: "PENDING" },
    });
    if (!leave) throw new AppError("Only your pending leave can be cancelled.");
    await unlocked(u.orgId, leave.startDate, leave.endDate);
    await prisma.leaveRequest.update({
      where: { id },
      data: { status: "CANCELLED" },
    });
    await audit(u, op, id);
  } else if (op === "clock") {
    const today = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
    }).format(new Date());
    const entry = await prisma.attendance.findUnique({
      where: { userId_date: { userId: u.id, date: today } },
    });
    if (!entry)
      await prisma.attendance.create({
        data: { userId: u.id, date: today, clockIn: new Date() },
      });
    else if (!entry.clockOut)
      await prisma.attendance.update({
        where: { id: entry.id },
        data: { clockOut: new Date() },
      });
    else throw new AppError("Your attendance for today is already complete.");
    await audit(u, op, today);
  } else if (op === "client") {
    admin(u);
    const v = z
      .object({
        name: text,
        contact: z.string().max(200),
        email: z.union([z.email(), z.literal("")]),
      })
      .parse(d);
    await prisma.client.create({ data: { ...v, orgId: u.orgId } });
    await audit(u, op, v.name);
  } else if (op === "project") {
    admin(u);
    const v = z
      .object({
        name: text,
        clientId: text,
        budgetHours: z.coerce.number().finite().min(0).max(1000000),
      })
      .parse(d);
    if (
      !(await prisma.client.findFirst({
        where: { id: v.clientId, orgId: u.orgId },
      }))
    )
      throw new AppError("Client not found.");
    await prisma.project.create({ data: { ...v, orgId: u.orgId } });
    await audit(u, op, v.name);
  } else if (op === "saveProject") {
    admin(u);
    const v = z
      .object({
        id: z.string().optional(),
        name: text,
        code: text,
        clientId: text,
        description: z.string().max(2000),
        budgetHours: z.coerce.number().finite().min(0).max(1000000),
        managerId: z.string().nullable(),
        status: z.enum(["ACTIVE", "ON_HOLD", "COMPLETED"]),
        billable: z.boolean(),
        memberIds: z.array(z.string()).max(1000),
      })
      .parse(d);
    if (
      v.id &&
      !(await prisma.project.findFirst({ where: { id: v.id, orgId: u.orgId } }))
    )
      throw new AppError("Project not found.", 404);
    if (
      !(await prisma.client.findFirst({
        where: { id: v.clientId, orgId: u.orgId },
      }))
    )
      throw new AppError("Client not found.");
    if (
      await prisma.project.findFirst({
        where: {
          orgId: u.orgId,
          code: v.code,
          ...(v.id ? { id: { not: v.id } } : {}),
        },
      })
    )
      throw new AppError("Project code is already in use.");
    if (
      v.managerId &&
      !(await prisma.user.findFirst({
        where: {
          id: v.managerId,
          orgId: u.orgId,
          status: "ACTIVE",
          role: { in: ["ADMIN", "MANAGER"] },
        },
      }))
    )
      throw new AppError("Choose an active project lead.");
    const ids = [...new Set(v.memberIds)];
    if (
      (await prisma.user.count({
        where: { id: { in: ids }, orgId: u.orgId, status: { not: "INACTIVE" } },
      })) !== ids.length
    )
      throw new AppError(
        "Project members must be active staff in this organisation.",
      );
    const { id, memberIds, ...data } = v;
    void memberIds;
    await prisma.$transaction(async (tx) => {
      if (id) {
        await tx.projectMember.deleteMany({ where: { projectId: id } });
        await tx.project.update({
          where: { id },
          data: {
            ...data,
            members: { create: ids.map((userId) => ({ userId })) },
          },
        });
      } else
        await tx.project.create({
          data: {
            ...data,
            orgId: u.orgId,
            members: { create: ids.map((userId) => ({ userId })) },
          },
        });
    });
    await audit(u, op, v.name);
  } else if (op === "saveTask") {
    if (!isAdmin(u) && !isManager(u))
      throw new AppError("Manager access required.", 403);
    const v = z
      .object({
        id: z.string().optional(),
        title: text,
        description: z.string().max(2000),
        assigneeId: text,
        projectId: z.string().nullable(),
        dueDate: date,
        priority: z.enum(["LOW", "NORMAL", "HIGH"]),
      })
      .parse(d);
    if (
      !(await prisma.user.findFirst({
        where: { ...scope(u), id: v.assigneeId, status: { not: "INACTIVE" } },
      }))
    )
      throw new AppError(
        "Assign a task to yourself or a person in your team.",
        403,
      );
    if (
      v.projectId &&
      !(await prisma.project.findFirst({
        where: { id: v.projectId, orgId: u.orgId },
      }))
    )
      throw new AppError("Project not found.");
    const { id, ...data } = v;
    if (id) {
      const old = await prisma.workTask.findFirst({
        where: { id, orgId: u.orgId },
      });
      if (!old || (!isAdmin(u) && old.createdBy !== u.id))
        throw new AppError("You cannot edit this task.", 403);
      await prisma.workTask.update({
        where: { id },
        data: { ...data, dueDate: new Date(v.dueDate) },
      });
    } else
      await prisma.workTask.create({
        data: {
          ...data,
          dueDate: new Date(v.dueDate),
          orgId: u.orgId,
          createdBy: u.id,
        },
      });
    await audit(u, op, v.title);
  } else if (op === "taskStatus") {
    const v = z
      .object({ id: text, status: z.enum(["TODO", "IN_PROGRESS", "DONE"]) })
      .parse(d);
    const task = await prisma.workTask.findFirst({
      where: { id: v.id, orgId: u.orgId },
    });
    if (
      !task ||
      (!isAdmin(u) &&
        task.assigneeId !== u.id &&
        !(isManager(u) && task.createdBy === u.id))
    )
      throw new AppError("You cannot update this task.", 403);
    await prisma.workTask.update({
      where: { id: task.id },
      data: { status: v.status },
    });
    await audit(u, op, `${task.title}: ${v.status}`);
  } else if (op === "holiday") {
    admin(u);
    const v = z.object({ name: text, date }).parse(d);
    await prisma.holiday.upsert({
      where: { orgId_date: { orgId: u.orgId, date: new Date(v.date) } },
      update: { name: v.name },
      create: { orgId: u.orgId, name: v.name, date: new Date(v.date) },
    });
    await audit(u, op, v.name);
  } else if (op === "deleteHoliday") {
    admin(u);
    const id = text.parse(d.id);
    const result = await prisma.holiday.deleteMany({
      where: { id, orgId: u.orgId },
    });
    if (!result.count) throw new AppError("Holiday not found.", 404);
    await audit(u, op, id);
  } else if (op === "payrollDraft") {
    admin(u);
    const period = text.parse(d.period);
    const { start, end, days } = monthBounds(period);
    await prisma.$transaction(async (tx) => {
      if (
        await tx.payrollRun.findUnique({
          where: { orgId_period: { orgId: u.orgId, period } },
        })
      )
        throw new AppError("Payroll already exists for this month.", 409);
      const members = await tx.user.findMany({
        where: {
          orgId: u.orgId,
          status: { not: "INACTIVE" },
          joinedAt: { lt: end },
        },
      });
      if (!members.length)
        throw new AppError("Add staff before running payroll.");
      const pending =
        (await tx.expense.count({
          where: {
            user: { orgId: u.orgId },
            status: "PENDING",
            date: { gte: start, lt: end },
          },
        })) +
        (await tx.timesheet.count({
          where: {
            user: { orgId: u.orgId },
            status: "SUBMITTED",
            OR: [
              { entries: { some: { date: { gte: start, lt: end } } } },
              { entries: { none: {} }, weekStartDate: { gte: start, lt: end } },
            ],
          },
        })) +
        (await tx.leaveRequest.count({
          where: {
            user: { orgId: u.orgId },
            status: "PENDING",
            startDate: { lt: end },
            endDate: { gte: start },
          },
        }));
      if (pending)
        throw new AppError(
          `Resolve ${pending} pending requests in this month before payroll.`,
        );
      const run = await tx.payrollRun.create({
        data: { orgId: u.orgId, period, createdBy: u.id },
      });
      for (const s of members) {
        const sheets = await tx.timesheet.findMany({
          where: {
            userId: s.id,
            status: "APPROVED",
            OR: [
              { entries: { some: { date: { gte: start, lt: end } } } },
              { entries: { none: {} }, weekStartDate: { gte: start, lt: end } },
            ],
          },
          include: { entries: { where: { date: { gte: start, lt: end } } } },
        });
        const hours = sheets.reduce(
          (a, b) =>
            a +
            (b.entries.length
              ? b.entries.reduce((s, e) => s + e.hours, 0)
              : b.hoursWorked),
          0,
        );
        const leaves = await tx.leaveRequest.findMany({
          where: {
            userId: s.id,
            status: "APPROVED",
            type: "UNPAID",
            startDate: { lt: end },
            endDate: { gte: start },
          },
        });
        let unpaidDays = leaves.reduce(
          (a, l) =>
            a +
            leaveDays(
              new Date(Math.max(start.getTime(), l.startDate.getTime())),
              new Date(Math.min(end.getTime() - 86400000, l.endDate.getTime())),
            ),
          0,
        );
        unpaidDays += Math.max(
          0,
          Math.ceil((s.joinedAt.getTime() - start.getTime()) / 86400000),
        );
        unpaidDays = Math.min(days, unpaidDays);
        const expenses = await tx.expense.findMany({
          where: {
            userId: s.id,
            status: "APPROVED",
            payrollRunId: null,
            date: { lt: end },
          },
        });
        const reimbursementPaise = expenses.reduce(
          (a, b) => a + b.amountPaise,
          0,
        );
        const pay = calculatePay({
          ...s,
          hours,
          unpaidDays,
          days,
          reimbursementPaise,
        });
        await tx.payslip.create({
          data: {
            runId: run.id,
            userId: s.id,
            name: s.name,
            employeeCode: s.employeeCode,
            designation: s.designation,
            department: s.department || "",
            payBasis: s.payBasis,
            unpaidDays,
            hours,
            ...pay,
          },
        });
        await tx.expense.updateMany({
          where: { id: { in: expenses.map((e) => e.id) }, payrollRunId: null },
          data: { payrollRunId: run.id },
        });
      }
    });
    await audit(u, op, period);
  } else if (op === "payrollPublish" || op === "payrollVoid") {
    admin(u);
    const id = text.parse(d.id);
    const run = await prisma.payrollRun.findFirst({
      where: { id, orgId: u.orgId, status: "DRAFT" },
    });
    if (!run) throw new AppError("Draft payroll not found.", 404);
    if (op === "payrollPublish") {
      if (run.createdBy === u.id)
        throw new AppError(
          "A second organisation administrator must review and publish this payroll.",
        );
      const result = await prisma.payrollRun.updateMany({
        where: {
          id,
          orgId: u.orgId,
          status: "DRAFT",
          createdBy: { not: u.id },
        },
        data: {
          status: "PUBLISHED",
          approvedBy: u.id,
          publishedAt: new Date(),
        },
      });
      if (!result.count)
        throw new AppError("Payroll is no longer a draft.", 409);
    } else
      await prisma.$transaction(async (tx) => {
        const draft = await tx.payrollRun.findFirst({
          where: { id, orgId: u.orgId, status: "DRAFT" },
        });
        if (!draft) throw new AppError("Payroll is no longer a draft.", 409);
        await tx.expense.updateMany({
          where: { payrollRunId: id },
          data: { payrollRunId: null },
        });
        await tx.payrollRun.delete({ where: { id } });
      });
    await audit(u, op, run.period);
  } else if (op === "document") {
    admin(u);
    const v = z
      .object({
        title: text,
        category: z.enum(["POLICY", "COMPANY", "EMPLOYEE", "CLIENT"]),
        content: z.string().max(20000),
        userId: z.string().nullable(),
        clientId: z.string().nullable(),
      })
      .parse(d);
    if (
      v.category === "EMPLOYEE" &&
      (!v.userId ||
        !(await prisma.user.findFirst({
          where: { id: v.userId, orgId: u.orgId },
        })))
    )
      throw new AppError("Choose a staff member.");
    if (
      v.category === "CLIENT" &&
      (!v.clientId ||
        !(await prisma.client.findFirst({
          where: { id: v.clientId, orgId: u.orgId },
        })))
    )
      throw new AppError("Choose a client.");
    if (!v.content.trim()) throw new AppError("Document content is required.");
    await prisma.document.create({
      data: {
        ...v,
        userId: v.category === "EMPLOYEE" ? v.userId : null,
        clientId: v.category === "CLIENT" ? v.clientId : null,
        orgId: u.orgId,
        uploadedBy: u.id,
      },
    });
    await audit(u, op, v.title);
  } else if (op === "reviseDocument") {
    admin(u);
    const v = z
      .object({
        id: text,
        title: text,
        content: z.string().trim().min(1).max(20000),
      })
      .parse(d);
    const old = await prisma.document.findFirst({
      where: { id: v.id, orgId: u.orgId, archived: false },
    });
    if (!old) throw new AppError("Document not found.", 404);
    if (old.fileName)
      throw new AppError("Create a new upload to replace an attached file.");
    await prisma.$transaction(async (tx) => {
      await tx.document.update({
        where: { id: old.id },
        data: { archived: true },
      });
      await tx.document.create({
        data: {
          orgId: u.orgId,
          title: v.title,
          content: v.content,
          category: old.category,
          userId: old.userId,
          clientId: old.clientId,
          uploadedBy: u.id,
          version: old.version + 1,
          revisionOf: old.id,
        },
      });
    });
    await audit(u, op, `${v.title} · version ${old.version + 1}`);
  } else if (op === "acknowledge") {
    const id = text.parse(d.id);
    if (
      !(await prisma.document.findFirst({
        where: { id, orgId: u.orgId, category: "POLICY", archived: false },
      }))
    )
      throw new AppError("Policy not found.", 404);
    await prisma.acknowledgement.upsert({
      where: { documentId_userId: { documentId: id, userId: u.id } },
      create: { documentId: id, userId: u.id },
      update: {},
    });
    await audit(u, op, id);
  } else throw new AppError("Unknown action.");
  return { success: true };
}
