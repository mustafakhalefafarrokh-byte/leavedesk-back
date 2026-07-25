import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { verifyToken } from '../utils/jwt.js';
import { AppError } from './errorHandler.js';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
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
    const user = await prisma.user.findUnique({ where: { id: payload.sub } });

    if (!user || !user.isActive) {
      throw new AppError('يلزم تسجيل الدخول', 401);
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
    };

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

export function requirePasswordChanged(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.mustChangePassword) {
    next(new AppError('يجب تغيير كلمة المرور', 403));
    return;
  }
  next();
}

export function isSupervisor(role: Role) {
  return role === 'manager' || role === 'branch_head';
}
