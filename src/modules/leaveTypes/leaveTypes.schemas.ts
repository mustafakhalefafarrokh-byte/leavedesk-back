import { z } from 'zod';

export const createLeaveTypeSchema = z.object({
  typeName: z.string().trim().min(2).max(80),
  defaultDays: z.number().int().min(0).max(365),
});

export const updateLeaveTypeSchema = z.object({
  typeName: z.string().trim().min(2).max(80).optional(),
  defaultDays: z.number().int().min(0).max(365).optional(),
  isActive: z.boolean().optional(),
});
