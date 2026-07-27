import { z } from 'zod';

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, 'اسم المستخدم 3 أحرف على الأقل')
  .max(50)
  .regex(/^[a-z0-9_]+$/, 'اسم المستخدم: أحرف إنجليزية وأرقام و _ فقط');

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  username: usernameSchema,
  email: z.string().email().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
  leaveTypeIds: z.array(z.string().min(1)).min(1, 'يجب اختيار نوع إجازة واحد على الأقل'),
});

export const updateEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  username: usernameSchema.optional(),
  email: z
    .string()
    .email()
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  isActive: z.boolean().optional(),
  leaveTypeIds: z.array(z.string().min(1)).optional(),
});

export const createBranchHeadSchema = z.object({
  name: z.string().trim().min(2).max(120),
  username: usernameSchema,
  email: z.string().email().optional().or(z.literal('')).transform((v) => (v ? v : undefined)),
});

export const updateBranchHeadSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  username: usernameSchema.optional(),
  email: z
    .string()
    .email()
    .optional()
    .nullable()
    .or(z.literal(''))
    .transform((v) => (v === '' ? null : v)),
  isActive: z.boolean().optional(),
});

export const setPermissionsSchema = z.object({
  permissions: z.array(
    z.enum(['view_team_requests', 'approve_reject_requests', 'manage_employees']),
  ),
});
