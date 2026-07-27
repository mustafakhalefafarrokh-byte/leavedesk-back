import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { getTeamOwnerId } from '../../lib/permissions.js';
import { signToken } from '../../utils/jwt.js';
import { hashPassword, verifyPassword } from '../../utils/passwords.js';

function mapPublicUser(user: {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: 'manager' | 'branch_head' | 'employee';
  mustChangePassword: boolean;
  managedById: string | null;
  permissions?: { permission: 'view_team_requests' | 'approve_reject_requests' | 'manage_employees' }[];
}) {
  const permissions = user.permissions?.map((p) => p.permission) ?? [];
  return {
    id: user.id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    managedById: user.managedById,
    permissions,
    teamOwnerId: getTeamOwnerId(user),
  };
}

export async function login(identifier: string, password: string) {
  const normalized = identifier.trim().toLowerCase();
  const include = {
    permissions: { where: { isActive: true }, select: { permission: true } },
  } as const;

  const user =
    (await prisma.user.findUnique({ where: { username: normalized }, include })) ??
    (await prisma.user.findUnique({ where: { email: normalized }, include }));

  if (!user || !user.isActive) {
    throw new AppError('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
  }

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) {
    throw new AppError('اسم المستخدم أو كلمة المرور غير صحيحة', 401);
  }

  const token = signToken({ sub: user.id, role: user.role });

  return {
    token,
    user: mapPublicUser(user),
  };
}

export async function changePassword(userId: string, currentPassword: string, newPassword: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      permissions: { where: { isActive: true }, select: { permission: true } },
    },
  });
  if (!user || !user.isActive) {
    throw new AppError('المستخدم غير موجود', 404);
  }

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) {
    throw new AppError('كلمة المرور الحالية غير صحيحة', 400);
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash, mustChangePassword: false },
    include: {
      permissions: { where: { isActive: true }, select: { permission: true } },
    },
  });

  return mapPublicUser(updated);
}

export async function getMe(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      permissions: { where: { isActive: true }, select: { permission: true } },
    },
  });
  if (!user || !user.isActive) {
    throw new AppError('المستخدم غير موجود', 404);
  }
  return mapPublicUser(user);
}
