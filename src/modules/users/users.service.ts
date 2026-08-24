import type { PermissionCode, Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { PERMISSIONS } from '../../lib/permissions.js';
import { toDateOnlyString } from '../../utils/leaveDays.js';
import { generateTempPassword, hashPassword } from '../../utils/passwords.js';
import { getHourSummary } from '../hourlyLeave/hourlyLeave.service.js';

function mapUser(user: {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  managedById?: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    managedById: user.managedById ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function assertUsernameFree(username: string, excludeId?: string) {
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing && existing.id !== excludeId) {
    throw new AppError('اسم المستخدم مستخدم مسبقاً', 409);
  }
}

async function assertEmailFree(email: string | null | undefined, excludeId?: string) {
  if (!email) return;
  const existing = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
  if (existing && existing.id !== excludeId) {
    throw new AppError('البريد الإلكتروني مستخدم مسبقاً', 409);
  }
}

async function assertCanManageEmployee(teamOwnerId: string, employeeId: string) {
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, role: 'employee', managedById: teamOwnerId },
  });
  if (!employee) {
    throw new AppError('الموظف غير موجود أو غير تابع لك', 404);
  }
  return employee;
}

async function syncLeaveTypeBalances(
  tx: Prisma.TransactionClient,
  userId: string,
  leaveTypeIds: string[],
) {
  const uniqueIds = [...new Set(leaveTypeIds)];
  const types = await tx.leaveType.findMany({
    where: { id: { in: uniqueIds }, isActive: true },
  });
  if (types.length !== uniqueIds.length) {
    throw new AppError('بعض أنواع الإجازات غير موجودة أو غير نشطة', 400);
  }

  const existing = await tx.userBalance.findMany({ where: { userId } });
  const keep = new Set(uniqueIds);

  for (const bal of existing) {
    if (!keep.has(bal.leaveTypeId)) {
      if (bal.usedDays > 0) {
        throw new AppError('لا يمكن إزالة نوع إجازة مستخدم مسبقاً', 400);
      }
      await tx.userBalance.delete({ where: { id: bal.id } });
    }
  }

  for (const type of types) {
    const has = existing.find((b) => b.leaveTypeId === type.id);
    if (!has) {
      await tx.userBalance.create({
        data: {
          userId,
          leaveTypeId: type.id,
          totalDays: type.defaultDays,
          usedDays: 0,
        },
      });
    }
  }
}

export async function listMyEmployees(teamOwnerId: string) {
  const users = await prisma.user.findMany({
    where: { role: 'employee', managedById: teamOwnerId },
    orderBy: { name: 'asc' },
    include: {
      permissions: { where: { isActive: true }, select: { permission: true } },
    },
  });
  return users.map((u) => ({
    ...mapUser(u),
    permissions: u.permissions.map((p) => p.permission),
  }));
}

export async function getEmployee(teamOwnerId: string, id: string) {
  const user = await prisma.user.findFirst({
    where: { id, role: 'employee', managedById: teamOwnerId },
    include: {
      balances: {
        include: { leaveType: true },
        orderBy: { leaveType: { typeName: 'asc' } },
      },
      permissions: { where: { isActive: true }, select: { permission: true } },
      leaveRequests: {
        include: { leaveType: true },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!user) {
    throw new AppError('الموظف غير موجود أو غير تابع لك', 404);
  }

  const [hourSummary, hourlyLeaveRequests] = await Promise.all([
    getHourSummary(user.id),
    prisma.hourlyLeaveRequest.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
    }),
  ]);

  return {
    ...mapUser(user),
    balances: user.balances.map((b) => ({
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: b.leaveType.typeName,
      totalDays: b.totalDays,
      usedDays: b.usedDays,
      remainingDays: b.totalDays - b.usedDays,
      leaveTypeActive: b.leaveType.isActive,
    })),
    leaveTypeIds: user.balances.map((b) => b.leaveTypeId),
    permissions: user.permissions.map((p) => p.permission),
    hourSummary,
    hourlyLeaveRequests: hourlyLeaveRequests.map((r) => ({
      id: r.id,
      leaveDate: toDateOnlyString(r.leaveDate),
      hours: Number(r.hours),
      status: r.status,
      reason: r.reason,
      rejectionReason: r.rejectionReason,
      daysGranted: r.daysGranted,
      requestDate: toDateOnlyString(r.createdAt),
      createdAt: r.createdAt,
    })),
    leaveRequests: user.leaveRequests.map((r) => ({
      id: r.id,
      leaveTypeName: r.leaveType.typeName,
      startDate: toDateOnlyString(r.startDate),
      endDate: toDateOnlyString(r.endDate),
      requestedDays: r.requestedDays,
      status: r.status,
      reason: r.reason,
      rejectionReason: r.rejectionReason,
      requestDate: toDateOnlyString(r.createdAt),
      createdAt: r.createdAt,
    })),
  };
}

export async function createEmployee(
  teamOwnerId: string,
  input: { name: string; username: string; email?: string; leaveTypeIds: string[] },
) {
  const username = input.username.toLowerCase();
  await assertUsernameFree(username);
  const email = input.email?.toLowerCase() || null;
  await assertEmailFree(email);

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        username,
        email,
        passwordHash,
        role: 'employee',
        managedById: teamOwnerId,
        mustChangePassword: true,
      },
    });

    await syncLeaveTypeBalances(tx, created.id, input.leaveTypeIds);
    return created;
  });

  return {
    employee: mapUser(user),
    temporaryPassword,
  };
}

export async function updateEmployee(
  teamOwnerId: string,
  id: string,
  data: {
    name?: string;
    username?: string;
    email?: string | null;
    isActive?: boolean;
    leaveTypeIds?: string[];
  },
) {
  await assertCanManageEmployee(teamOwnerId, id);
  if (data.username) await assertUsernameFree(data.username.toLowerCase(), id);
  if (data.email !== undefined) await assertEmailFree(data.email, id);

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id },
      data: {
        name: data.name,
        username: data.username?.toLowerCase(),
        email: data.email === undefined ? undefined : data.email?.toLowerCase() ?? null,
        isActive: data.isActive,
      },
    });

    if (data.leaveTypeIds) {
      await syncLeaveTypeBalances(tx, id, data.leaveTypeIds);
    }

    return user;
  });

  return mapUser(updated);
}

export async function regeneratePassword(teamOwnerId: string, id: string) {
  await assertCanManageEmployee(teamOwnerId, id);

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.user.update({
    where: { id },
    data: { passwordHash, mustChangePassword: true },
  });

  return { temporaryPassword };
}

export async function getMyBalances(userId: string) {
  const [balances, hourSummary] = await Promise.all([
    prisma.userBalance.findMany({
      where: { userId, leaveType: { isActive: true } },
      include: { leaveType: true },
      orderBy: { leaveType: { typeName: 'asc' } },
    }),
    getHourSummary(userId),
  ]);

  return {
    balances: balances.map((b) => ({
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: b.leaveType.typeName,
      totalDays: b.totalDays,
      usedDays: b.usedDays,
      remainingDays: b.totalDays - b.usedDays,
    })),
    hourSummary,
  };
}

export async function listBranchHeads() {
  const users = await prisma.user.findMany({
    where: { role: 'branch_head' },
    orderBy: { name: 'asc' },
    include: { _count: { select: { employees: true } } },
  });

  return users.map((u) => ({
    ...mapUser(u),
    employeeCount: u._count.employees,
  }));
}

export async function createBranchHead(input: {
  name: string;
  username: string;
  email?: string;
}) {
  const username = input.username.toLowerCase();
  await assertUsernameFree(username);
  const email = input.email?.toLowerCase() || null;
  await assertEmailFree(email);

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      username,
      email,
      passwordHash,
      role: 'branch_head',
      mustChangePassword: true,
    },
  });

  return { branchHead: mapUser(user), temporaryPassword };
}

export async function updateBranchHead(
  id: string,
  data: { name?: string; username?: string; email?: string | null; isActive?: boolean },
) {
  const user = await prisma.user.findFirst({ where: { id, role: 'branch_head' } });
  if (!user) {
    throw new AppError('رئيس الفرع غير موجود', 404);
  }
  if (data.username) await assertUsernameFree(data.username.toLowerCase(), id);
  if (data.email !== undefined) await assertEmailFree(data.email, id);

  const updated = await prisma.user.update({
    where: { id },
    data: {
      name: data.name,
      username: data.username?.toLowerCase(),
      email: data.email === undefined ? undefined : data.email?.toLowerCase() ?? null,
      isActive: data.isActive,
    },
  });

  return mapUser(updated);
}

export async function regenerateBranchHeadPassword(id: string) {
  const user = await prisma.user.findFirst({ where: { id, role: 'branch_head' } });
  if (!user) {
    throw new AppError('رئيس الفرع غير موجود', 404);
  }

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.user.update({
    where: { id },
    data: { passwordHash, mustChangePassword: true },
  });

  return { temporaryPassword };
}

export function listPermissionCatalog() {
  return PERMISSIONS;
}

export async function setEmployeePermissions(
  granterId: string,
  employeeId: string,
  permissions: PermissionCode[],
) {
  await assertCanManageEmployee(granterId, employeeId);
  const unique = [...new Set(permissions)];

  await prisma.$transaction(async (tx) => {
    const existing = await tx.userPermission.findMany({ where: { userId: employeeId } });
    const wanted = new Set(unique);

    for (const row of existing) {
      if (wanted.has(row.permission)) {
        if (!row.isActive) {
          await tx.userPermission.update({
            where: { id: row.id },
            data: { isActive: true, revokedAt: null, grantedById: granterId, grantedAt: new Date() },
          });
        }
      } else if (row.isActive) {
        await tx.userPermission.update({
          where: { id: row.id },
          data: { isActive: false, revokedAt: new Date() },
        });
      }
    }

    for (const code of unique) {
      const has = existing.find((e) => e.permission === code);
      if (!has) {
        await tx.userPermission.create({
          data: {
            userId: employeeId,
            permission: code,
            grantedById: granterId,
            isActive: true,
          },
        });
      }
    }
  });

  const active = await prisma.userPermission.findMany({
    where: { userId: employeeId, isActive: true },
    select: { permission: true },
  });
  return { permissions: active.map((p) => p.permission) };
}
