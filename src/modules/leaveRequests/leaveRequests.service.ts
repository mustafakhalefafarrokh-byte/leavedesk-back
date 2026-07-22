import type { LeaveRequestStatus, Prisma } from '@prisma/client';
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
  user?: { id: string; name: string; email: string };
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
    leaveTypeName: request.leaveType?.typeName,
    reviewerName: request.reviewedBy?.name ?? null,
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
    throw new AppError('This date range overlaps an existing pending or approved request', 400);
  }
}

export async function listMyRequests(userId: string) {
  const rows = await prisma.leaveRequest.findMany({
    where: { userId },
    include: { leaveType: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializeRequest);
}

export async function listAllRequests(filters: {
  status?: LeaveRequestStatus;
  userId?: string;
  from?: string;
  to?: string;
}) {
  const where: Prisma.LeaveRequestWhereInput = {};

  if (filters.status) where.status = filters.status;
  if (filters.userId) where.userId = filters.userId;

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

  const rows = await prisma.leaveRequest.findMany({
    where,
    include: {
      user: { select: { id: true, name: true, email: true } },
      leaveType: true,
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map(serializeRequest);
}

export async function createRequest(
  userId: string,
  input: { leaveTypeId: string; startDate: string; endDate: string; reason?: string },
) {
  const start = parseDateOnly(input.startDate);
  const end = parseDateOnly(input.endDate);
  const today = todayUtcDateOnly();

  if (start < today) {
    throw new AppError('Start date cannot be in the past', 400);
  }

  let requestedDays: number;
  try {
    requestedDays = calculateLeaveDays(start, end);
  } catch {
    throw new AppError('Invalid date range', 400);
  }

  if (requestedDays <= 0) {
    throw new AppError('Requested days must be at least 1 working day (weekends are excluded)', 400);
  }

  const leaveType = await prisma.leaveType.findFirst({
    where: { id: input.leaveTypeId, isActive: true },
  });
  if (!leaveType) {
    throw new AppError('Leave type not found or inactive', 404);
  }

  const balance = await prisma.userBalance.findUnique({
    where: { userId_leaveTypeId: { userId, leaveTypeId: leaveType.id } },
  });
  if (!balance) {
    throw new AppError('No leave balance found for this leave type', 400);
  }

  const remaining = balance.totalDays - balance.usedDays;
  if (requestedDays > remaining) {
    throw new AppError(`Insufficient balance. Remaining: ${remaining} day(s)`, 400);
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
    throw new AppError('Leave request not found', 404);
  }
  if (request.status !== 'pending') {
    throw new AppError('Only pending requests can be cancelled', 400);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: { status: 'cancelled' },
    include: { leaveType: true },
  });

  return serializeRequest(updated);
}

export async function approveRequest(adminId: string, requestId: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findUnique({
      where: { id: requestId },
      include: { leaveType: true, user: true },
    });

    if (!request) {
      throw new AppError('Leave request not found', 404);
    }
    if (request.status !== 'pending') {
      throw new AppError('Only pending requests can be approved', 400);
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
      throw new AppError('Employee balance not found', 400);
    }

    const remaining = balance.totalDays - balance.usedDays;
    if (request.requestedDays > remaining) {
      throw new AppError(`Insufficient balance to approve. Remaining: ${remaining} day(s)`, 400);
    }

    await tx.userBalance.update({
      where: { id: balance.id },
      data: { usedDays: balance.usedDays + request.requestedDays },
    });

    const updated = await tx.leaveRequest.update({
      where: { id: requestId },
      data: {
        status: 'approved',
        reviewedById: adminId,
        reviewedAt: new Date(),
        rejectionReason: null,
      },
      include: {
        leaveType: true,
        user: { select: { id: true, name: true, email: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    return serializeRequest(updated);
  });
}

export async function rejectRequest(adminId: string, requestId: string, rejectionReason?: string) {
  const request = await prisma.leaveRequest.findUnique({ where: { id: requestId } });
  if (!request) {
    throw new AppError('Leave request not found', 404);
  }
  if (request.status !== 'pending') {
    throw new AppError('Only pending requests can be rejected', 400);
  }

  const updated = await prisma.leaveRequest.update({
    where: { id: requestId },
    data: {
      status: 'rejected',
      rejectionReason: rejectionReason?.trim() || null,
      reviewedById: adminId,
      reviewedAt: new Date(),
    },
    include: {
      leaveType: true,
      user: { select: { id: true, name: true, email: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
  });

  return serializeRequest(updated);
}
