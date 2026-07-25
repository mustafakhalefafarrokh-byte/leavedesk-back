import { z } from 'zod';

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
  leaveTypeIds: z.array(z.string().min(1)).min(1, 'يجب اختيار نوع إجازة واحد على الأقل'),
});

export const updateEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  leaveTypeIds: z.array(z.string().min(1)).optional(),
});

export const createBranchHeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
});

export const updateBranchHeadSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
});
