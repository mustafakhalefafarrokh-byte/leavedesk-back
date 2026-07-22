import { prisma } from '../../lib/prisma.js';
import { AppError } from '../../middleware/errorHandler.js';
import { generateTempPassword, hashPassword } from '../../utils/passwords.js';

function mapEmployee(user: {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function listEmployees() {
  const users = await prisma.user.findMany({
    where: { role: 'employee' },
    orderBy: { name: 'asc' },
  });
  return users.map(mapEmployee);
}

export async function getEmployee(id: string) {
  const user = await prisma.user.findFirst({
    where: { id, role: 'employee' },
    include: {
      balances: {
        include: { leaveType: true },
        orderBy: { leaveType: { typeName: 'asc' } },
      },
    },
  });

  if (!user) {
    throw new AppError('Employee not found', 404);
  }

  return {
    ...mapEmployee(user),
    balances: user.balances.map((b) => ({
      id: b.id,
      leaveTypeId: b.leaveTypeId,
      leaveTypeName: b.leaveType.typeName,
      totalDays: b.totalDays,
      usedDays: b.usedDays,
      remainingDays: b.totalDays - b.usedDays,
      leaveTypeActive: b.leaveType.isActive,
    })),
  };
}

export async function createEmployee(name: string, email: string) {
  const normalized = email.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email: normalized } });
  if (exists) {
    throw new AppError('Email already in use', 409);
  }

  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);

  const activeTypes = await prisma.leaveType.findMany({ where: { isActive: true } });

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name,
        email: normalized,
        passwordHash,
        role: 'employee',
        mustChangePassword: true,
      },
    });

    if (activeTypes.length > 0) {
      await tx.userBalance.createMany({
        data: activeTypes.map((t) => ({
          userId: created.id,
          leaveTypeId: t.id,
          totalDays: t.defaultDays,
          usedDays: 0,
        })),
      });
    }

    return created;
  });

  return {
    employee: mapEmployee(user),
    temporaryPassword: tempPassword,
  };
}

export async function updateEmployee(id: string, data: { name?: string; isActive?: boolean }) {
  const user = await prisma.user.findFirst({ where: { id, role: 'employee' } });
  if (!user) {
    throw new AppError('Employee not found', 404);
  }

  const updated = await prisma.user.update({
    where: { id },
    data: {
      name: data.name,
      isActive: data.isActive,
    },
  });

  return mapEmployee(updated);
}

export async function regeneratePassword(id: string) {
  const user = await prisma.user.findFirst({ where: { id, role: 'employee' } });
  if (!user) {
    throw new AppError('Employee not found', 404);
  }

  const temporaryPassword = generateTempPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.user.update({
    where: { id },
    data: { passwordHash, mustChangePassword: true },
  });

  return { temporaryPassword };
}

export async function getMyBalances(userId: string) {
  const balances = await prisma.userBalance.findMany({
    where: { userId, leaveType: { isActive: true } },
    include: { leaveType: true },
    orderBy: { leaveType: { typeName: 'asc' } },
  });

  return balances.map((b) => ({
    id: b.id,
    leaveTypeId: b.leaveTypeId,
    leaveTypeName: b.leaveType.typeName,
    totalDays: b.totalDays,
    usedDays: b.usedDays,
    remainingDays: b.totalDays - b.usedDays,
  }));
}
