import { Router } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requirePermission,
  requireRole,
} from '../../middleware/auth.js';
import { hasPermission } from '../../lib/permissions.js';
import {
  createHourlyLeaveSchema,
  rejectHourlyLeaveSchema,
  teamHourlyQuerySchema,
  updateLeavePolicySchema,
} from './hourlyLeave.schemas.js';
import * as hourlyLeaveService from './hourlyLeave.service.js';

export const hourlyLeaveRouter = Router();
export const leavePolicyRouter = Router();

leavePolicyRouter.get(
  '/',
  authenticate,
  requirePasswordChanged,
  async (_req, res, next) => {
    try {
      const policy = await hourlyLeaveService.getLeavePolicy();
      res.json({ policy });
    } catch (err) {
      next(err);
    }
  },
);

leavePolicyRouter.patch(
  '/',
  authenticate,
  requirePasswordChanged,
  requireRole('manager'),
  async (req, res, next) => {
    try {
      const body = updateLeavePolicySchema.parse(req.body);
      const policy = await hourlyLeaveService.updateLeavePolicy(body);
      res.json({ policy });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.get(
  '/summary/me',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const summary = await hourlyLeaveService.getHourSummary(req.user!.id);
      res.json({ summary });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.get(
  '/team',
  authenticate,
  requirePasswordChanged,
  requirePermission('view_team_requests', 'approve_reject_requests'),
  async (req, res, next) => {
    try {
      const query = teamHourlyQuerySchema.parse(req.query);
      const canReview = hasPermission(req.user!, 'approve_reject_requests');
      const requests = await hourlyLeaveService.listTeamHourlyRequests(
        req.user!.teamOwnerId!,
        query,
        canReview,
      );
      res.json({ requests });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.get(
  '/',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const requests = await hourlyLeaveService.listMyHourlyRequests(req.user!.id);
      res.json({ requests });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.post(
  '/',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const body = createHourlyLeaveSchema.parse(req.body);
      const request = await hourlyLeaveService.createHourlyRequest(req.user!.id, body);
      res.status(201).json({ request });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.post(
  '/:id/cancel',
  authenticate,
  requirePasswordChanged,
  requireRole('employee'),
  async (req, res, next) => {
    try {
      const request = await hourlyLeaveService.cancelHourlyRequest(req.user!.id, req.params.id);
      res.json({ request });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.post(
  '/:id/approve',
  authenticate,
  requirePasswordChanged,
  requirePermission('approve_reject_requests'),
  async (req, res, next) => {
    try {
      const request = await hourlyLeaveService.approveHourlyRequest(
        req.user!.teamOwnerId!,
        req.user!.id,
        req.params.id,
      );
      res.json({ request });
    } catch (err) {
      next(err);
    }
  },
);

hourlyLeaveRouter.post(
  '/:id/reject',
  authenticate,
  requirePasswordChanged,
  requirePermission('approve_reject_requests'),
  async (req, res, next) => {
    try {
      const body = rejectHourlyLeaveSchema.parse(req.body ?? {});
      const request = await hourlyLeaveService.rejectHourlyRequest(
        req.user!.teamOwnerId!,
        req.user!.id,
        req.params.id,
        body.rejectionReason,
      );
      res.json({ request });
    } catch (err) {
      next(err);
    }
  },
);
