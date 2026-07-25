import { Router } from 'express';
import { authenticate, requirePasswordChanged, requireRole } from '../../middleware/auth.js';
import {
  adminListQuerySchema,
  createLeaveRequestSchema,
  rejectLeaveRequestSchema,
} from './leaveRequests.schemas.js';
import * as leaveRequestsService from './leaveRequests.service.js';

export const leaveRequestsRouter = Router();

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
  '/team',
  authenticate,
  requirePasswordChanged,
  requireRole('manager', 'branch_head'),
  async (req, res, next) => {
    try {
      const query = adminListQuerySchema.parse(req.query);
      const leaveRequests = await leaveRequestsService.listTeamRequests(req.user!.id, query);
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
  requireRole('manager', 'branch_head'),
  async (req, res, next) => {
    try {
      const leaveRequest = await leaveRequestsService.approveRequest(req.user!.id, req.params.id);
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
  requireRole('manager', 'branch_head'),
  async (req, res, next) => {
    try {
      const body = rejectLeaveRequestSchema.parse(req.body ?? {});
      const leaveRequest = await leaveRequestsService.rejectRequest(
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
