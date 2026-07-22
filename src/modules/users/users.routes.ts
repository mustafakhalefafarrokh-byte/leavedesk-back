import { Router } from 'express';
import { authenticate, requirePasswordChanged, requireRole } from '../../middleware/auth.js';
import { createEmployeeSchema, updateEmployeeSchema } from './users.schemas.js';
import * as usersService from './users.service.js';

export const employeesRouter = Router();
export const balancesRouter = Router();

employeesRouter.get('/', authenticate, requirePasswordChanged, requireRole('admin'), async (_req, res, next) => {
  try {
    const employees = await usersService.listEmployees();
    res.json({ employees });
  } catch (err) {
    next(err);
  }
});

employeesRouter.post('/', authenticate, requirePasswordChanged, requireRole('admin'), async (req, res, next) => {
  try {
    const body = createEmployeeSchema.parse(req.body);
    const result = await usersService.createEmployee(body.name, body.email);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

employeesRouter.get('/:id', authenticate, requirePasswordChanged, requireRole('admin'), async (req, res, next) => {
  try {
    const employee = await usersService.getEmployee(req.params.id);
    res.json({ employee });
  } catch (err) {
    next(err);
  }
});

employeesRouter.patch('/:id', authenticate, requirePasswordChanged, requireRole('admin'), async (req, res, next) => {
  try {
    const body = updateEmployeeSchema.parse(req.body);
    const employee = await usersService.updateEmployee(req.params.id, body);
    res.json({ employee });
  } catch (err) {
    next(err);
  }
});

employeesRouter.post(
  '/:id/regenerate-password',
  authenticate,
  requirePasswordChanged,
  requireRole('admin'),
  async (req, res, next) => {
    try {
      const result = await usersService.regeneratePassword(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

balancesRouter.get('/me', authenticate, requirePasswordChanged, requireRole('employee'), async (req, res, next) => {
  try {
    const balances = await usersService.getMyBalances(req.user!.id);
    res.json({ balances });
  } catch (err) {
    next(err);
  }
});
