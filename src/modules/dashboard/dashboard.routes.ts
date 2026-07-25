import { Router } from 'express';
import { prisma } from '../../lib/prisma.js';
import { authenticate, requirePasswordChanged, requireRole } from '../../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.get(
  '/stats',
  authenticate,
  requirePasswordChanged,
  requireRole('manager', 'branch_head'),
  async (req, res, next) => {
    try {
      const scopeAll = req.query.scope === 'all' && req.user!.role === 'manager';
      const where = scopeAll ? {} : { user: { managedById: req.user!.id } };

      const [approved, pending, rejected, employees] = await Promise.all([
        prisma.leaveRequest.count({ where: { ...where, status: 'approved' } }),
        prisma.leaveRequest.count({ where: { ...where, status: 'pending' } }),
        prisma.leaveRequest.count({ where: { ...where, status: 'rejected' } }),
        scopeAll
          ? prisma.user.count({ where: { role: 'employee' } })
          : prisma.user.count({ where: { role: 'employee', managedById: req.user!.id } }),
      ]);

      const branchHeads =
        req.user!.role === 'manager'
          ? await prisma.user.count({ where: { role: 'branch_head' } })
          : undefined;

      res.json({
        stats: {
          approved,
          pending,
          rejected,
          employees,
          branchHeads,
          scope: scopeAll ? 'all' : 'team',
        },
      });
    } catch (err) {
      next(err);
    }
  },
);
