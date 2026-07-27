import { Router, type Request } from 'express';
import {
  authenticate,
  requirePasswordChanged,
  requirePermission,
  requireRole,
} from '../../middleware/auth.js';
import {
  createBranchHeadSchema,
  createEmployeeSchema,
  setPermissionsSchema,
  updateBranchHeadSchema,
  updateEmployeeSchema,
} from './users.schemas.js';
import * as usersService from './users.service.js';

export const employeesRouter = Router();
export const balancesRouter = Router();
export const branchHeadsRouter = Router();

function teamOwnerId(req: Request) {
  return req.user!.teamOwnerId!;
}

employeesRouter.get(
  '/',
  authenticate,
  requirePasswordChanged,
  requirePermission('manage_employees', 'view_team_requests', 'approve_reject_requests'),
  async (req, res, next) => {
    try {
      const employees = await usersService.listMyEmployees(teamOwnerId(req));
      res.json({ employees });
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.post(
  '/',
  authenticate,
  requirePasswordChanged,
  requirePermission('manage_employees'),
  async (req, res, next) => {
    try {
      const body = createEmployeeSchema.parse(req.body);
      const result = await usersService.createEmployee(teamOwnerId(req), body);
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.get(
  '/permissions-catalog',
  authenticate,
  requirePasswordChanged,
  requireRole('manager', 'branch_head'),
  async (_req, res, next) => {
    try {
      res.json({ permissions: usersService.listPermissionCatalog() });
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.get(
  '/:id',
  authenticate,
  requirePasswordChanged,
  requirePermission('manage_employees', 'view_team_requests', 'approve_reject_requests'),
  async (req, res, next) => {
    try {
      const employee = await usersService.getEmployee(teamOwnerId(req), req.params.id);
      res.json({ employee });
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.patch(
  '/:id',
  authenticate,
  requirePasswordChanged,
  requirePermission('manage_employees'),
  async (req, res, next) => {
    try {
      const body = updateEmployeeSchema.parse(req.body);
      const employee = await usersService.updateEmployee(teamOwnerId(req), req.params.id, body);
      res.json({ employee });
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.post(
  '/:id/regenerate-password',
  authenticate,
  requirePasswordChanged,
  requirePermission('manage_employees'),
  async (req, res, next) => {
    try {
      const result = await usersService.regeneratePassword(teamOwnerId(req), req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);

employeesRouter.put(
  '/:id/permissions',
  authenticate,
  requirePasswordChanged,
  requireRole('manager', 'branch_head'),
  async (req, res, next) => {
    try {
      const body = setPermissionsSchema.parse(req.body);
      const result = await usersService.setEmployeePermissions(
        req.user!.id,
        req.params.id,
        body.permissions,
      );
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

branchHeadsRouter.get('/', authenticate, requirePasswordChanged, requireRole('manager'), async (_req, res, next) => {
  try {
    const branchHeads = await usersService.listBranchHeads();
    res.json({ branchHeads });
  } catch (err) {
    next(err);
  }
});

branchHeadsRouter.post('/', authenticate, requirePasswordChanged, requireRole('manager'), async (req, res, next) => {
  try {
    const body = createBranchHeadSchema.parse(req.body);
    const result = await usersService.createBranchHead(body);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

branchHeadsRouter.patch(
  '/:id',
  authenticate,
  requirePasswordChanged,
  requireRole('manager'),
  async (req, res, next) => {
    try {
      const body = updateBranchHeadSchema.parse(req.body);
      const branchHead = await usersService.updateBranchHead(req.params.id, body);
      res.json({ branchHead });
    } catch (err) {
      next(err);
    }
  },
);

branchHeadsRouter.post(
  '/:id/regenerate-password',
  authenticate,
  requirePasswordChanged,
  requireRole('manager'),
  async (req, res, next) => {
    try {
      const result = await usersService.regenerateBranchHeadPassword(req.params.id);
      res.json(result);
    } catch (err) {
      next(err);
    }
  },
);
