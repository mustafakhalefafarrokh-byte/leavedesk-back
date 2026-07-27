import type { LeaveRequestStatus, Prisma, Role } from '@prisma/client';
import ExcelJS from 'exceljs';
import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  calculateLeaveDays,
  parseDateOnly,
  toDateOnlyString,
  todayUtcDateOnly,
} from '../../utils/leaveDays.js';

const statusAr: Record<LeaveRequestStatus, string> = {
  pending: 'معلّق',
  approved: 'معتمد',
  rejected: 'مرفوض',
  cancelled: 'ملغى',
};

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
  user?: {
    id: string;
    name: string;
    username?: string;
    email: string | null;
    managedById?: string | null;
  };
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
    requestDate: toDateOnlyString(request.createdAt),
    employeeName: request.user?.name,
    employeeUsername: request.user?.username,
    employeeEmail: request.user?.email ?? null,
    managedById: request.user?.managedById ?? null,
    leaveTypeName: request.leaveType?.typeName,
    reviewerName: request.reviewedBy?.name ?? null,
    canReview: false as boolean,
  };
}

const userSelect = {
  id: true,
  name: true,
  username: true,
  email: true,
  managedById: true,
} as const;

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

/** Team requests scoped to the admin who owns the team. */
export async function listTeamRequests(
  teamOwnerId: string,
  filters: { status?: LeaveRequestStatus; userId?: string; from?: string; to?: string },
  canReview: boolean,
) {
  const rows = await prisma.leaveRequest.findMany({
    where: buildFilterWhere({ ...filters, managedById: teamOwnerId }),
    include: {
      user: { select: userSelect },
      leaveType: true,
      reviewedBy: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  return rows.map((r) => ({ ...serializeRequest(r), canReview }));
}

/** Manager company-wide view (read-only for other teams). */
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
      user: { select: userSelect },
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

export async function exportRequestsXlsx(
  rows: ReturnType<typeof serializeRequest>[],
  sheetName: string,
) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'LeaveDesk';
  const sheet = workbook.addWorksheet(sheetName);

  sheet.columns = [
    { header: 'الموظف', key: 'employeeName', width: 22 },
    { header: 'اسم المستخدم', key: 'employeeUsername', width: 18 },
    { header: 'نوع الإجازة', key: 'leaveTypeName', width: 18 },
    { header: 'تاريخ الطلب', key: 'requestDate', width: 14 },
    { header: 'من', key: 'startDate', width: 12 },
    { header: 'إلى', key: 'endDate', width: 12 },
    { header: 'الأيام', key: 'requestedDays', width: 10 },
    { header: 'الحالة', key: 'status', width: 12 },
    { header: 'السبب', key: 'reason', width: 24 },
    { header: 'سبب الرفض', key: 'rejectionReason', width: 24 },
    { header: 'المراجع', key: 'reviewerName', width: 18 },
  ];

  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ rightToLeft: true }];

  for (const r of rows) {
    sheet.addRow({
      employeeName: r.employeeName ?? '',
      employeeUsername: r.employeeUsername ?? '',
      leaveTypeName: r.leaveTypeName ?? '',
      requestDate: r.requestDate,
      startDate: r.startDate,
      endDate: r.endDate,
      requestedDays: r.requestedDays,
      status: statusAr[r.status] ?? r.status,
      reason: r.reason ?? '',
      rejectionReason: r.rejectionReason ?? '',
      reviewerName: r.reviewerName ?? '',
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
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
    throw new AppError(
      'يجب أن يكون عدد أيام الإجازة يوم عمل واحداً على الأقل (تُستثنى عطلة نهاية الأسبوع)',
      400,
    );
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

async function loadReviewable(teamOwnerId: string, actorId: string, requestId: string) {
  const request = await prisma.leaveRequest.findUnique({
    where: { id: requestId },
    include: { user: true, leaveType: true },
  });
  if (!request) {
    throw new AppError('طلب الإجازة غير موجود', 404);
  }
  if (request.user.managedById !== teamOwnerId) {
    throw new AppError('يمكنك مراجعة طلبات موظفي فريقك فقط', 403);
  }
  if (request.userId === actorId) {
    throw new AppError('لا يمكنك مراجعة طلبك الخاص', 403);
  }
  return request;
}

export async function approveRequest(teamOwnerId: string, actorId: string, requestId: string) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.leaveRequest.findUnique({
      where: { id: requestId },
      include: { leaveType: true, user: true },
    });

    if (!request) {
      throw new AppError('طلب الإجازة غير موجود', 404);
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
        user: { select: userSelect },
        reviewedBy: { select: { id: true, name: true } },
      },
    });

    return { ...serializeRequest(updated), canReview: true };
  });
}

export async function rejectRequest(
  teamOwnerId: string,
  actorId: string,
  requestId: string,
  rejectionReason?: string,
) {
  await loadReviewable(teamOwnerId, actorId, requestId);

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
      user: { select: userSelect },
      reviewedBy: { select: { id: true, name: true } },
    },
  });

  return { ...serializeRequest(updated), canReview: true };
}
