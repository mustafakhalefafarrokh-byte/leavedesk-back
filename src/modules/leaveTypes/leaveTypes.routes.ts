import { Router } from 'express';
import { authenticate, requirePasswordChanged, requireRole } from '../../middleware/auth.js';
import { createLeaveTypeSchema, updateLeaveTypeSchema } from './leaveTypes.schemas.js';
import * as leaveTypesService from './leaveTypes.service.js';

export const leaveTypesRouter = Router();

// Active types for employee form / supervisors assigning types
leaveTypesRouter.get(
  '/active',
  authenticate,
  requirePasswordChanged,
  requireRole('employee', 'manager', 'branch_head'),
  async (_req, res, next) => {
    try {
      const types = await leaveTypesService.listActiveLeaveTypes();
      res.json({ leaveTypes: types });
    } catch (err) {
      next(err);
    }
  },
);

leaveTypesRouter.get('/', authenticate, requirePasswordChanged, requireRole('manager'), async (_req, res, next) => {
  try {
    const types = await leaveTypesService.listLeaveTypes();
    res.json({ leaveTypes: types });
  } catch (err) {
    next(err);
  }
});

leaveTypesRouter.post('/', authenticate, requirePasswordChanged, requireRole('manager'), async (req, res, next) => {
  try {
    const body = createLeaveTypeSchema.parse(req.body);
    const leaveType = await leaveTypesService.createLeaveType(body.typeName, body.defaultDays);
    res.status(201).json({ leaveType });
  } catch (err) {
    next(err);
  }
});

leaveTypesRouter.patch('/:id', authenticate, requirePasswordChanged, requireRole('manager'), async (req, res, next) => {
  try {
    const body = updateLeaveTypeSchema.parse(req.body);
    const leaveType = await leaveTypesService.updateLeaveType(req.params.id, body);
    res.json({ leaveType });
  } catch (err) {
    next(err);
  }
});

leaveTypesRouter.delete('/:id', authenticate, requirePasswordChanged, requireRole('manager'), async (req, res, next) => {
  try {
    const result = await leaveTypesService.deleteLeaveType(req.params.id);
    res.json(result);
  } catch (err) {
    next(err);
  }
});
