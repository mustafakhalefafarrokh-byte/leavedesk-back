import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requirePermission,
  requireRole,
} from '../../middleware/auth.js';
import { hasPermission } from '../../lib/permissions.js';
import {
  adminListQuerySchema,
  createLeaveRequestSchema,
  rejectLeaveRequestSchema,
} from './leaveRequests.schemas.js';
import * as leaveRequestsService from './leaveRequests.service.js';

export const leaveRequestsRouter = Router();

leaveRequestsRouter.get(
  '/all/export',
  authenticate,
  requirePasswordChanged,
  requireRole('manager'),
  async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const leaveRequests = await leaveRequestsService.listAllRequests(
        req.user!.id,
        req.user!.role,
        query,
      );
      const buffer = await leaveRequestsService.exportRequestsXlsx(leaveRequests, 'كل الطلبات');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="leave-requests-all.xlsx"');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.get(
  '/all',
  authenticate,
  requirePasswordChanged,
  requireRole('manager'),
  async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const leaveRequests = await leaveRequestsService.listAllRequests(
        req.user!.id,
        req.user!.role,
        query,
      );
      res.json({ leaveRequests });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.get(
  '/team/export',
  authenticate,
  requirePasswordChanged,
  requirePermission('view_team_requests', 'approve_reject_requests'),
  async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const canReview = hasPermission(req.user!, 'approve_reject_requests');
      const leaveRequests = await leaveRequestsService.listTeamRequests(
        req.user!.teamOwnerId!,
        query,
        canReview,
      );
      const buffer = await leaveRequestsService.exportRequestsXlsx(leaveRequests, 'طلبات الفريق');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      res.setHeader('Content-Disposition', 'attachment; filename="leave-requests-team.xlsx"');
      res.send(buffer);
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.get(
  '/team',
  authenticate,
  requirePasswordChanged,
  requirePermission('view_team_requests', 'approve_reject_requests'),
  async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const canReview = hasPermission(req.user!, 'approve_reject_requests');
      const leaveRequests = await leaveRequestsService.listTeamRequests(
        req.user!.teamOwnerId!,
        query,
        canReview,
      );
      res.json({ leaveRequests });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.get(
  '/',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const leaveRequests = await leaveRequestsService.listMyRequests(req.user!.id);
      res.json({ leaveRequests });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.post(
  '/',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const body = createLeaveRequestSchema.parse(req.body);
      const leaveRequest = await leaveRequestsService.createRequest(req.user!.id, body);
      res.status(201).json({ leaveRequest });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.post(
  '/:id/cancel',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const leaveRequest = await leaveRequestsService.cancelRequest(req.user!.id, req.params.id);
      res.json({ leaveRequest });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.post(
  '/:id/approve',
  authenticate,
  requirePasswordChanged,
  requirePermission('approve_reject_requests'),
  async (req, res, next) => {
    try {
      const leaveRequest = await leaveRequestsService.approveRequest(
        req.user!.teamOwnerId!,
        req.user!.id,
        req.params.id,
      );
      res.json({ leaveRequest });
    } catch (err) {
      next(err);
    }
  },
);

leaveRequestsRouter.post(
  '/:id/reject',
  authenticate,
  requirePasswordChanged,
  requirePermission('approve_reject_requests'),
  async (req, res, next) => {
    try {
      const body = rejectLeaveRequestSchema.parse(req.body ?? {});
      const leaveRequest = await leaveRequestsService.rejectRequest(
        req.user!.teamOwnerId!,
        req.user!.id,
        req.params.id,
        body.rejectionReason,
      );
      res.json({ leaveRequest });
    } catch (err) {
      next(err);
    }
  },
);
