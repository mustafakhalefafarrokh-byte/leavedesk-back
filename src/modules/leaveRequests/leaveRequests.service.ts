import type { LeaveRequestStatus, Prisma, Role } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  calculateLeaveDays,
  parseDateOnly,
  toDateOnlyString,
  todayUtcDateOnly,
} from '../../utils/leaveDays.js';

function serializeRequest(request: {
  id: string;
  userId: string;
  leaveTypeId: string;
  startDate: Date;
  endDate: Date;
  requestedDays: number;
  status: LeaveRequestStatus;
  reason: string | null;
  rejectionReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  user?: { id: string; name: string; email: string; managedById?: string | null };
  leaveType?: { id: string; typeName: string };
  reviewedBy?: { id: string; name: string } | null;
}) {
  return {
    id: request.id,
    userId: request.userId,
    leaveTypeId: request.leaveTypeId,
    startDate: toDateOnlyString(request.startDate),
    endDate: toDateOnlyString(request.endDate),
    requestedDays: request.requestedDays,
    status: request.status,
    reason: request.reason,
    rejectionReason: request.rejectionReason,
    reviewedById: request.reviewedById,
    reviewedAt: request.reviewedAt,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    employeeName: request.user?.name,
    employeeEmail: request.user?.email,
    managedById: request.user?.managedById ?? null,
    leaveTypeName: request.leaveType?.typeName,
    reviewerName: request.reviewedBy?.name ?? null,
    canReview: false as boolean,
  };
}

async function assertNoOverlap(userId: string, start: Date, end: Date, excludeId?: string) {
  const overlap = await prisma.leaveRequest.findFirst({
    where: {
      userId,
      status: { in: ['pending', 'approved'] },
      id: excludeId ? { not: excludeId } : undefined,
      startDate: { lte: end },
      endDate: { gte: start },
    },
  });

  if (overlap) {
    throw new AppError('تتداخل هذه الفترة مع طلب معلّق أو معتمد', 400);
  }
}

function buildFilterWhere(filters: {
  status?: LeaveRequestStatus;
  userId?: string;
  from?: string;
  to?: string;
  managedById?: string;
}): Prisma.LeaveRequestWhereInput {
  const where: Prisma.LeaveRequestWhereInput = {};

  if (filters.status) where.status = filters.status;
  if (filters.userId) where.userId = filters.userId;
  if (filters.managedById) {
    where.user = { managedById: filters.managedById };
  }

  if (filters.from || filters.to) {
    where.AND = [];
    if (filters.from) {
      (where.AND as Prisma.LeaveRequestWhereInput[]).push({
        endDate: { gte: parseDateOnly(filters.from) },
      });
    }
    if (filters.to) {
      (where.AND as Prisma.LeaveRequestWhereInput[]).push({
        startDate: { lte: parseDateOnly(filters.to) },
      });
    }
  }

  return where;
}

export async function listMyRequests(userId: string) {
  const rows = await prisma.leaveRequest.findMany({
    where: { userId },
    include: { leaveType: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializeRequest);
}

/** Team requests the actor can manage (approve/reject). */
export async function listTeamRequests(
  actorId: string,
  filters: { status?: LeaveRequestStatus; userId?: string; from?: string; to?: string },
) {
  const rows = await prisma.leaveRequest.findMany({
    where: buildFilterWhere({ ...filters, managedById: actorId }),
    include: {
      user: { select: { id: true, name: true, email: true, managedById: true } },
      leaveType: true,
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({ ...serializeRequest(r), canReview: true }));
}

/** Manager company-wide view (read-only). */
export async function listAllRequests(
  actorId: string,
  actorRole: Role,
  filters: { status?: LeaveRequestStatus; userId?: string; from?: string; to?: string },
) {
  if (actorRole !== 'manager') {
    throw new AppError('غير مصرح', 403);
  }

  const rows = await prisma.leaveRequest.findMany({
    where: buildFilterWhere(filters),
    include: {
      user: { select: { id: true, name: true, email: true, managedById: true } },
      leaveType: true,
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({
    ...serializeRequest(r),
    canReview: r.user.managedById === actorId,
  }));
}

export async function createRequest(
  userId: string,
  input: { leaveTypeId: string; startDate: string; endDate: string; reason?: string },
) {
  const start = parseDateOnly(input.startDate);
  const end = parseDateOnly(input.endDate);
  const today = todayUtcDateOnly();

  if (start < today) {
    throw new AppError('لا يمكن أن يكون تاريخ البداية في الماضي', 400);
  }

  let requestedDays: number;
  try {
    requestedDays = calculateLeaveDays(start, end);
  } catch {
    throw new AppError('نطاق التاريخ غير صالح', 400);
  }

  if (requestedDays <= 0) {
    throw new AppError('يجب أن يكون عدد أيام الإجازة يوم عمل واحداً على الأقل (تُستثنى عطلة نهاية الأسبوع)', 400);
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: input.leaveTypeId, isActive: true },
  });
  if (!leaveType) {
    throw new AppError('نوع الإجازة غير موجود أو غير نشط', 404);
  }

  const balance = await prisma.userBalance.findUnique({
    where: { userId_leaveTypeId: { userId, leaveTypeId: leaveType.id } },
  });
  if (!balance) {
    throw new AppError('نوع الإجازة غير مخصص لك', 400);
  }

  const remaining = balance.totalDays - balance.usedDays;
  if (requestedDays > remaining) {
    throw new AppError(`الرصيد غير كافٍ. المتبقي: ${remaining} يوم`, 400);
  }

  await assertNoOverlap(userId, start, end);

  const created = await prisma.leaveRequest.create({
    data: {
      userId,
      leaveTypeId: leaveType.id,
      startDate: start,
      endDate: end,
      requestedDays,
      reason: input.reason?.trim() || null,
      status: 'pending',
    },
    include: { leaveType: true },
  });

  return serializeRequest(created);
}

export async function cancelRequest(userId: string, requestId: string) {
  const request = await prisma.leaveRequest.findFirst({
    where: { id: requestId, userId },
    include: { leaveType: true },
  });

  if (!request) {
    throw new AppError('طلب الإجازة غير موجود', 404);
  }
  if (request.status !== 'pending') {
    throw new AppError('يمكن إلغاء الطلبات المعلّقة فقط', 400);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: { status: 'cancelled' },
    include: { leaveType: true },
  });

  return serializeRequest(updated);
}

async function assertCanReview(actorId: string, requestId: string) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { user: true, leaveType: true },
  });
  if (!request) {
    throw new AppError('طلب الإجازة غير موجود', 404);
  }
  if (request.user.managedById !== actorId) {
    throw new AppError('يمكنك مراجعة طلبات موظفيك فقط', 403);
  }
  return request;
}

export async function approveRequest(actorId: string, requestId: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findUnique({
      where: { id: requestId },
      include: { leaveType: true, user: true },
    });

    if (!request) {
      throw new AppError('طلب الإجازة غير موجود', 404);
    }
    if (request.user.managedById !== actorId) {
      throw new AppError('يمكنك اعتماد طلبات موظفيك فقط', 403);
    }
    if (request.status !== 'pending') {
      throw new AppError('يمكن اعتماد الطلبات المعلّقة فقط', 400);
    }

    const balance = await tx.userBalance.findUnique({
      where: {
        userId_leaveTypeId: {
          userId: request.userId,
          leaveTypeId: request.leaveTypeId,
        },
      },
    });

    if (!balance) {
      throw new AppError('رصيد الموظف غير موجود', 400);
    }

    const remaining = balance.totalDays - balance.usedDays;
    if (request.requestedDays > remaining) {
      throw new AppError(`الرصيد غير كافٍ للاعتماد. المتبقي: ${remaining} يوم`, 400);
    }

    await tx.userBalance.update({
      where: { id: balance.id },
      data: { usedDays: balance.usedDays + request.requestedDays },
    });

    const updated = await tx.leaveRequest.update({
      where: { id: requestId },
      data: {
        status: 'approved',
        reviewedById: actorId,
        reviewedAt: new Date(),
        rejectionReason: null,
      },
      include: {
        leaveType: true,
        user: { select: { id: true, name: true, email: true, managedById: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    return { ...serializeRequest(updated), canReview: true };
  });
}

export async function rejectRequest(actorId: string, requestId: string, rejectionReason?: string) {
  await assertCanReview(actorId, requestId);

  const request = await prisma.leaveRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    throw new AppError('طلب الإجازة غير موجود', 404);
  }
  if (request.status !== 'pending') {
    throw new AppError('يمكن رفض الطلبات المعلّقة فقط', 400);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: {
      status: 'rejected',
      rejectionReason: rejectionReason?.trim() || null,
      reviewedById: actorId,
      reviewedAt: new Date(),
    },
    include: {
      leaveType: true,
      user: { select: { id: true, name: true, email: true, managedById: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
  });

  return { ...serializeRequest(updated), canReview: true };
}
