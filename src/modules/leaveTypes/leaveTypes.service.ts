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
    throw new AppError('Leave type name already exists', 409);
  }

  return prisma.$transaction(async (tx) => {
    const leaveType = await tx.leaveType.create({
      data: { typeName, defaultDays },
    });

    const users = await tx.user.findMany({ select: { id: true } });
    if (users.length > 0) {
      await tx.userBalance.createMany({
        data: users.map((u) => ({
          userId: u.id,
          leaveTypeId: leaveType.id,
          totalDays: defaultDays,
          usedDays: 0,
        })),
      });
    }

    return leaveType;
  });
}

export async function updateLeaveType(
  id: string,
  data: { typeName?: string; defaultDays?: number; isActive?: boolean },
) {
  const current = await prisma.leaveType.findUnique({ where: { id } });
  if (!current) {
    throw new AppError('Leave type not found', 404);
  }

  if (data.typeName && data.typeName !== current.typeName) {
    const clash = await prisma.leaveType.findUnique({ where: { typeName: data.typeName } });
    if (clash) {
      throw new AppError('Leave type name already exists', 409);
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
    throw new AppError('Leave type not found', 404);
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
