import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/stats',
  authenticate,
  requirePasswordChanged,
  requireRole('admin'),
  async (_req, res, next) => {
    try {
      const [approved, pending, rejected] = await Promise.all([
        prisma.leaveRequest.count({ where: { status: 'approved' } }),
        prisma.leaveRequest.count({ where: { status: 'pending' } }),
        prisma.leaveRequest.count({ where: { status: 'rejected' } }),
      ]);

      res.json({
        stats: {
          approved,
          pending,
          rejected,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
