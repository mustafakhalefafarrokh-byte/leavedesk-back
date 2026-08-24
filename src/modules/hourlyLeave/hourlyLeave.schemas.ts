import { z } from 'zod';

export const createHourlyLeaveSchema = z.object({
  leaveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاريخ غير صالح'),
  hours: z.coerce.number().positive('يجب أن تكون الساعات أكبر من صفر').max(8, 'الحد الأقصى 8 ساعات في الطلب'),
  reason: z.string().trim().max(500).optional(),
});

export const rejectHourlyLeaveSchema = z.object({
  rejectionReason: z.string().trim().max(500).optional(),
});

export const updateLeavePolicySchema = z.object({
  hoursPerAdminDay: z.coerce.number().int().min(1).max(24).optional(),
  adminLeaveTypeId: z.string().min(1).optional(),
});

export const teamHourlyQuerySchema = z.object({
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  userId: z.string().optional(),
});
