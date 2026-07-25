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
      balances: true,
      _count: { select: { requests: true } },
    },
  });

  if (!leaveType) {
    throw new AppError('نوع الإجازة غير موجود', 404);
  }

  const hasRequests = leaveType._count.requests > 0;
  const usedBalances = leaveType.balances.filter((b) => b.usedDays > 0);

  // History exists → soft-disable only (preserve records)
  if (hasRequests || usedBalances.length > 0) {
    const updated = await prisma.leaveType.update({
      where: { id },
      data: { isActive: false },
    });
    return {
      deleted: false,
      disabled: true,
      leaveType: updated,
      message: 'لا يمكن الحذف النهائي لوجود سجلات مرتبطة. تم تعطيل النوع بدلاً من ذلك.',
    };
  }

  // Unused balances only → remove them then hard-delete
  await prisma.$transaction(async (tx) => {
    await tx.userBalance.deleteMany({ where: { leaveTypeId: id } });
    await tx.leaveType.delete({ where: { id } });
  });

  return {
    deleted: true,
    disabled: false,
    id,
    message: 'تم حذف نوع الإجازة نهائياً.',
  };
}
