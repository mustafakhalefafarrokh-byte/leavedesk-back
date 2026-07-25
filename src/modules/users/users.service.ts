import type { Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { generateTempPassword, hashPassword } from '../../utils/passwords.js';

function mapUser(user: {
  id: string;
  name: string;
  email: string;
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
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    managedById: user.managedById ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function assertCanManageEmployee(actorId: string, employeeId: string) {
  const employee = await prisma.user.findFirst({
    where: { id: employeeId, role: 'employee', managedById: actorId },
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

export async function listMyEmployees(managerId: string) {
  const users = await prisma.user.findMany({
    where: { role: 'employee', managedById: managerId },
    orderBy: { name: 'asc' },
  });
  return users.map(mapUser);
}

export async function getEmployee(actorId: string, id: string) {
  const user = await prisma.user.findFirst({
    where: { id, role: 'employee', managedById: actorId },
    include: {
      balances: {
        include: { leaveType: true },
        orderBy: { leaveType: { typeName: 'asc' } },
      },
    },
  });

  if (!user) {
    throw new AppError('الموظف غير موجود أو غير تابع لك', 404);
  }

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
  };
}

export async function createEmployee(
  managerId: string,
  input: { name: string; email: string; leaveTypeIds: string[] },
) {
  const normalized = input.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: normalized } });
  if (exists) {
    throw new AppError('البريد الإلكتروني مستخدم مسبقاً', 409);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: normalized,
        passwordHash,
        role: 'employee',
        managedById: managerId,
        mustChangePassword: true,
      },
    });

    await syncLeaveTypeBalances(tx, created.id, input.leaveTypeIds);
    return created;
  });

  return {
    employee: mapUser(user),
    temporaryPassword: tempPassword,
  };
}

export async function updateEmployee(
  actorId: string,
  id: string,
  data: { name?: string; isActive?: boolean; leaveTypeIds?: string[] },
) {
  await assertCanManageEmployee(actorId, id);

  const updated = await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id },
      data: {
        name: data.name,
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

export async function regeneratePassword(actorId: string, id: string) {
  await assertCanManageEmployee(actorId, id);

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.user.update({
    where: { id },
    data: { passwordHash, mustChangePassword: true },
  });

  return { temporaryPassword };
}

export async function getMyBalances(userId: string) {
  const balances = await prisma.userBalance.findMany({
    where: { userId, leaveType: { isActive: true } },
    include: { leaveType: true },
    orderBy: { leaveType: { typeName: 'asc' } },
  });

  return balances.map((b) => ({
    id: b.id,
    leaveTypeId: b.leaveTypeId,
    leaveTypeName: b.leaveType.typeName,
    totalDays: b.totalDays,
    usedDays: b.usedDays,
    remainingDays: b.totalDays - b.usedDays,
  }));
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

export async function createBranchHead(input: { name: string; email: string }) {
  const normalized = input.email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: normalized } });
  if (exists) {
    throw new AppError('البريد الإلكتروني مستخدم مسبقاً', 409);
  }

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const user = await prisma.user.create({
    data: {
      name: input.name,
      email: normalized,
      passwordHash,
      role: 'branch_head',
      mustChangePassword: true,
    },
  });

  return { branchHead: mapUser(user), temporaryPassword };
}

export async function updateBranchHead(
  id: string,
  data: { name?: string; isActive?: boolean },
) {
  const user = await prisma.user.findFirst({ where: { id, role: 'branch_head' } });
  if (!user) {
    throw new AppError('رئيس الفرع غير موجود', 404);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: { name: data.name, isActive: data.isActive },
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
