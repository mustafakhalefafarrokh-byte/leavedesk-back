import { z } from 'zod';

export const createEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().email(),
});

export const updateEmployeeSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
});
