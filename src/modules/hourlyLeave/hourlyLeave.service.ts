import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { parseDateOnly, toDateOnlyString, todayUtcDateOnly } from '../../utils/leaveDays.js';

function decimalToNumber(value: Prisma.Decimal | number | string) {
  return Number(value);
}

function serializeHourly(request: {
  id: string;
  userId: string;
  leaveDate: Date;
  hours: Prisma.Decimal | number;
  reason: string | null;
  status: string;
  rejectionReason: string | null;
  reviewedById: string | null;
  reviewedAt: Date | null;
  daysGranted: number;
  hoursTowardDay: Prisma.Decimal | number;
  createdAt: Date;
  updatedAt: Date;
  user?: { id: string; name: string; username: string; email: string | null; managedById?: string | null };
  reviewedBy?: { id: string; name: string } | null;
}) {
  return {
    id: request.id,
    userId: request.userId,
    leaveDate: toDateOnlyString(request.leaveDate),
    hours: decimalToNumber(request.hours),
    reason: request.reason,
    status: request.status,
    rejectionReason: request.rejectionReason,
    reviewedById: request.reviewedById,
    reviewedAt: request.reviewedAt,
    daysGranted: request.daysGranted,
    hoursTowardDay: decimalToNumber(request.hoursTowardDay),
    createdAt: request.createdAt,
    updatedAt: request.updatedAt,
    requestDate: toDateOnlyString(request.createdAt),
    employeeName: request.user?.name,
    employeeUsername: request.user?.username,
    employeeEmail: request.user?.email ?? null,
    managedById: request.user?.managedById ?? null,
    reviewerName: request.reviewedBy?.name ?? null,
    canReview: false as boolean,
  };
}

export async function getLeavePolicy() {
  let policy = await prisma.leavePolicy.findFirst({
    include: { adminLeaveType: true },
  });

  if (!policy) {
    let adminType = await prisma.leaveType.findUnique({ where: { typeName: 'إجازة إدارية' } });
    if (!adminType) {
      adminType = await prisma.leaveType.create({
        data: { typeName: 'إجازة إدارية', defaultDays: 0, isActive: true },
      });
    }
    policy = await prisma.leavePolicy.create({
      data: { hoursPerAdminDay: 7, adminLeaveTypeId: adminType.id },
      include: { adminLeaveType: true },
    });
  }

  return {
    id: policy.id,
    hoursPerAdminDay: policy.hoursPerAdminDay,
    adminLeaveTypeId: policy.adminLeaveTypeId,
    adminLeaveTypeName: policy.adminLeaveType.typeName,
  };
}

export async function updateLeavePolicy(data: {
  hoursPerAdminDay?: number;
  adminLeaveTypeId?: string;
}) {
  const policy = await prisma.leavePolicy.findFirst();
  if (!policy) {
    throw new AppError('سياسة الإجازة الساعية غير مهيأة', 500);
  }

  if (data.adminLeaveTypeId) {
    const type = await prisma.leaveType.findFirst({
      where: { id: data.adminLeaveTypeId, isActive: true },
    });
    if (!type) {
      throw new AppError('نوع الإجازة غير موجود أو غير نشط', 404);
    }
  }

  const updated = await prisma.leavePolicy.update({
    where: { id: policy.id },
    data: {
      hoursPerAdminDay: data.hoursPerAdminDay,
      adminLeaveTypeId: data.adminLeaveTypeId,
    },
    include: { adminLeaveType: true },
  });

  return {
    id: updated.id,
    hoursPerAdminDay: updated.hoursPerAdminDay,
    adminLeaveTypeId: updated.adminLeaveTypeId,
    adminLeaveTypeName: updated.adminLeaveType.typeName,
  };
}

export async function getHourSummary(userId: string) {
  const [policy, hourBalance] = await Promise.all([
    prisma.leavePolicy.findFirst({ include: { adminLeaveType: true } }),
    prisma.userHourBalance.findUnique({ where: { userId } }),
  ]);

  const pendingHours = hourBalance ? decimalToNumber(hourBalance.pendingHours) : 0;
  const hoursPerAdminDay = policy?.hoursPerAdminDay ?? 7;
  const rem = pendingHours % hoursPerAdminDay;
  const hoursNeededForNextDay =
    pendingHours <= 0 ? hoursPerAdminDay : rem === 0 ? hoursPerAdminDay : hoursPerAdminDay - rem;

  return {
    pendingHours,
    hoursPerAdminDay,
    hoursNeededForNextDay,
    adminLeaveTypeId: policy?.adminLeaveTypeId ?? null,
    adminLeaveTypeName: policy?.adminLeaveType.typeName ?? null,
  };
}

export async function listMyHourlyRequests(userId: string) {
  const rows = await prisma.hourlyLeaveRequest.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map(serializeHourly);
}

export async function listTeamHourlyRequests(
  teamOwnerId: string,
  filters: { status?: string; userId?: string },
  canReview: boolean,
) {
  const rows = await prisma.hourlyLeaveRequest.findMany({
    where: {
      status: filters.status as never,
      userId: filters.userId,
      user: { managedById: teamOwnerId },
    },
    include: {
      user: { select: { id: true, name: true, username: true, email: true, managedById: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({ ...serializeHourly(r), canReview }));
}

export async function createHourlyRequest(
  userId: string,
  input: { leaveDate: string; hours: number; reason?: string },
) {
  let leaveDate: Date;
  try {
    leaveDate = parseDateOnly(input.leaveDate);
  } catch {
    throw new AppError('تاريخ غير صالح', 400);
  }

  const today = todayUtcDateOnly();
  if (leaveDate < today) {
    throw new AppError('لا يمكن أن يكون تاريخ الإجازة الساعية في الماضي', 400);
  }

  const hours = Math.round(input.hours * 100) / 100;
  if (hours <= 0 || hours > 8) {
    throw new AppError('عدد الساعات يجب أن يكون بين 0.01 و 8', 400);
  }

  const created = await prisma.hourlyLeaveRequest.create({
    data: {
      userId,
      leaveDate,
      hours,
      reason: input.reason?.trim() || null,
      status: 'pending',
    },
  });

  return serializeHourly(created);
}

export async function cancelHourlyRequest(userId: string, id: string) {
  const request = await prisma.hourlyLeaveRequest.findFirst({ where: { id, userId } });
  if (!request) {
    throw new AppError('طلب الإجازة الساعية غير موجود', 404);
  }
  if (request.status !== 'pending') {
    throw new AppError('يمكن إلغاء الطلبات المعلّقة فقط', 400);
  }

  const updated = await prisma.hourlyLeaveRequest.update({
    where: { id },
    data: { status: 'cancelled' },
  });
  return serializeHourly(updated);
}

export async function approveHourlyRequest(teamOwnerId: string, actorId: string, id: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.hourlyLeaveRequest.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!request) {
      throw new AppError('طلب الإجازة الساعية غير موجود', 404);
    }
    if (request.user.managedById !== teamOwnerId) {
      throw new AppError('يمكنك اعتماد طلبات موظفي فريقك فقط', 403);
    }
    if (request.userId === actorId) {
      throw new AppError('لا يمكنك اعتماد طلبك الخاص', 403);
    }
    if (request.status !== 'pending') {
      throw new AppError('يمكن اعتماد الطلبات المعلّقة فقط', 400);
    }

    const policy = await tx.leavePolicy.findFirst({ include: { adminLeaveType: true } });
    if (!policy) {
      throw new AppError('سياسة الإجازة الساعية غير مهيأة', 500);
    }

    const hoursPerDay = policy.hoursPerAdminDay;
    const approvedHours = decimalToNumber(request.hours);

    let hourBalance = await tx.userHourBalance.findUnique({ where: { userId: request.userId } });
    if (!hourBalance) {
      hourBalance = await tx.userHourBalance.create({
        data: { userId: request.userId, pendingHours: 0 },
      });
    }

    const previousPending = decimalToNumber(hourBalance.pendingHours);
    const newPendingTotal = previousPending + approvedHours;
    const daysGranted = Math.floor(newPendingTotal / hoursPerDay);
    const remainingPending = Math.round((newPendingTotal % hoursPerDay) * 100) / 100;

    await tx.userHourBalance.update({
      where: { userId: request.userId },
      data: { pendingHours: remainingPending },
    });

    if (daysGranted > 0) {
      const existing = await tx.userBalance.findUnique({
        where: {
          userId_leaveTypeId: {
            userId: request.userId,
            leaveTypeId: policy.adminLeaveTypeId,
          },
        },
      });

      if (existing) {
        await tx.userBalance.update({
          where: { id: existing.id },
          data: { totalDays: existing.totalDays + daysGranted },
        });
      } else {
        await tx.userBalance.create({
          data: {
            userId: request.userId,
            leaveTypeId: policy.adminLeaveTypeId,
            totalDays: daysGranted,
            usedDays: 0,
          },
        });
      }
    }

    const updated = await tx.hourlyLeaveRequest.update({
      where: { id },
      data: {
        status: 'approved',
        reviewedById: actorId,
        reviewedAt: new Date(),
        rejectionReason: null,
        daysGranted,
        hoursTowardDay: remainingPending,
      },
      include: {
        user: { select: { id: true, name: true, username: true, email: true, managedById: true } },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    return { ...serializeHourly(updated), canReview: true };
  });
}

export async function rejectHourlyRequest(
  teamOwnerId: string,
  actorId: string,
  id: string,
  rejectionReason?: string,
) {
  const request = await prisma.hourlyLeaveRequest.findUnique({
    where: { id },
    include: { user: true },
  });
  if (!request) {
    throw new AppError('طلب الإجازة الساعية غير موجود', 404);
  }
  if (request.user.managedById !== teamOwnerId) {
    throw new AppError('يمكنك رفض طلبات موظفي فريقك فقط', 403);
  }
  if (request.userId === actorId) {
    throw new AppError('لا يمكنك رفض طلبك الخاص', 403);
  }
  if (request.status !== 'pending') {
    throw new AppError('يمكن رفض الطلبات المعلّقة فقط', 400);
  }

  const updated = await prisma.hourlyLeaveRequest.update({
    where: { id },
    data: {
      status: 'rejected',
      rejectionReason: rejectionReason?.trim() || null,
      reviewedById: actorId,
      reviewedAt: new Date(),
    },
    include: {
      user: { select: { id: true, name: true, username: true, email: true, managedById: true } },
      reviewedBy: { select: { id: true, name: true } },
    },
  });

  return { ...serializeHourly(updated), canReview: true };
}
