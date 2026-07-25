import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';

export async function listLeaveTypes() {
  return prisma.leaveType.findMany({ orderBy: { typeName: 'asc' } });
}

export async function listActiveLeaveTypes() {
  return prisma.leaveType.findMany({
    where: { isActive: true },
    orderBy: { typeName: 'asc' },
  });
}

export async function createLeaveType(typeName: string, defaultDays: number) {
  const existing = await prisma.leaveType.findUnique({ where: { typeName } });
  if (existing) {
    throw new AppError('اسم نوع الإجازة موجود مسبقاً', 409);
  }

  // Do not auto-assign to all employees — assignment happens per employee
  return prisma.leaveType.create({
    data: { typeName, defaultDays },
  });
}

export async function updateLeaveType(
  id: string,
  data: { typeName?: string; defaultDays?: number; isActive?: boolean },
) {
  const current = await prisma.leaveType.findUnique({ where: { id } });
  if (!current) {
    throw new AppError('نوع الإجازة غير موجود', 404);
  }

  if (data.typeName && data.typeName !== current.typeName) {
    const clash = await prisma.leaveType.findUnique({ where: { typeName: data.typeName } });
    if (clash) {
      throw new AppError('اسم نوع الإجازة موجود مسبقاً', 409);
    }
  }

  return prisma.leaveType.update({
    where: { id },
    data: {
      typeName: data.typeName,
      defaultDays: data.defaultDays,
      isActive: data.isActive,
    },
  });
}

export async function deleteLeaveType(id: string) {
  const leaveType = await prisma.leaveType.findUnique({
    where: { id },
    include: {
      _count: { select: { requests: true, balances: true } },
    },
  });

  if (!leaveType) {
    throw new AppError('نوع الإجازة غير موجود', 404);
  }

  const inUse = leaveType._count.requests > 0 || leaveType._count.balances > 0;
  if (inUse) {
    return prisma.leaveType.update({
      where: { id },
      data: { isActive: false },
    });
  }

  await prisma.leaveType.delete({ where: { id } });
  return { deleted: true, id };
}
