import type { NextFunction, Request, Response } from 'express';
import type { PermissionCode, Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { getTeamOwnerId, hasPermission, isSupervisorRole } from '../lib/permissions.js';
import { verifyToken } from '../utils/jwt.js';
import { AppError } from './errorHandler.js';

export type AuthUser = {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  managedById: string | null;
  permissions: PermissionCode[];
  teamOwnerId: string | null;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = req.cookies?.token as string | undefined;
    if (!token) {
      throw new AppError('يلزم تسجيل الدخول', 401);
    }

    const payload = verifyToken(token);
    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      include: {
        permissions: {
          where: { isActive: true },
          select: { permission: true },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppError('يلزم تسجيل الدخول', 401);
    }

    const permissions = user.permissions.map((p) => p.permission);
    const authUser: AuthUser = {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      managedById: user.managedById,
      permissions,
      teamOwnerId: getTeamOwnerId({
        id: user.id,
        role: user.role,
        managedById: user.managedById,
      }),
    };

    req.user = authUser;
    next();
  } catch (err) {
    if (err instanceof AppError) {
      next(err);
      return;
    }
    next(new AppError('جلسة غير صالحة أو منتهية', 401));
  }
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError('يلزم تسجيل الدخول', 401));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError('غير مصرح', 403));
      return;
    }
    next();
  };
}

/** Supervisor role OR employee with one of the listed permissions. */
export function requirePermission(...permissions: PermissionCode[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      next(new AppError('يلزم تسجيل الدخول', 401));
      return;
    }
    if (isSupervisorRole(req.user.role)) {
      next();
      return;
    }
    const ok = permissions.some((p) => hasPermission(req.user!, p));
    if (!ok) {
      next(new AppError('غير مصرح', 403));
      return;
    }
    if (!req.user.teamOwnerId) {
      next(new AppError('غير مصرح', 403));
      return;
    }
    next();
  };
}

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.mustChangePassword) {
    next(new AppError('يجب تغيير كلمة المرور', 403));
    return;
  }
  next();
}

export { isSupervisorRole };
