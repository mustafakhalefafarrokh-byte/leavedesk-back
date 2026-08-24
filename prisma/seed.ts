import { PrismaClient, type Role } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function upsertAccount(input: {
  username: string;
  email: string;
  name: string;
  role: Role;
  passwordHash: string;
  managedById?: string | null;
}) {
  const byUsername = await prisma.user.findUnique({ where: { username: input.username } });
  if (byUsername) {
    return prisma.user.update({
      where: { id: byUsername.id },
      data: {
        name: input.name,
        email: input.email,
        role: input.role,
        passwordHash: input.passwordHash,
        mustChangePassword: false,
        isActive: true,
        managedById: input.managedById ?? null,
      },
    });
  }

  const byEmail = await prisma.user.findUnique({ where: { email: input.email } });
  if (byEmail) {
    return prisma.user.update({
      where: { id: byEmail.id },
      data: {
        username: input.username,
        name: input.name,
        role: input.role,
        passwordHash: input.passwordHash,
        mustChangePassword: false,
        isActive: true,
        managedById: input.managedById ?? null,
      },
    });
  }

  return prisma.user.create({
    data: {
      username: input.username,
      email: input.email,
      name: input.name,
      role: input.role,
      passwordHash: input.passwordHash,
      mustChangePassword: false,
      managedById: input.managedById ?? null,
    },
  });
}

async function main() {
  const managerPassword = await bcrypt.hash('Manager123!', 10);
  const branchPassword = await bcrypt.hash('Branch123!', 10);
  const employeePassword = await bcrypt.hash('Employee123!', 10);

  const manager = await upsertAccount({
    username: 'manager',
    email: 'manager@company.com',
    name: 'المدير العام',
    role: 'manager',
    passwordHash: managerPassword,
  });

  await prisma.user.updateMany({
    where: { email: 'admin@company.com' },
    data: { role: 'manager', name: 'المدير العام' },
  });

  const leaveTypeDefs = [
    { typeName: 'إجازة سنوية', defaultDays: 21 },
    { typeName: 'إجازة مرضية', defaultDays: 10 },
    { typeName: 'إجازة طارئة', defaultDays: 5 },
    { typeName: 'إجازة زواج', defaultDays: 5 },
    { typeName: 'إجازة إدارية', defaultDays: 0 },
  ];

  const leaveTypes = [];
  for (const def of leaveTypeDefs) {
    const lt = await prisma.leaveType.upsert({
      where: { typeName: def.typeName },
      update: { defaultDays: def.defaultDays, isActive: true },
      create: def,
    });
    leaveTypes.push(lt);
  }

  const adminLeaveType = leaveTypes.find((t) => t.typeName === 'إجازة إدارية')!;
  const existingPolicy = await prisma.leavePolicy.findFirst();
  if (existingPolicy) {
    await prisma.leavePolicy.update({
      where: { id: existingPolicy.id },
      data: {
        adminLeaveTypeId: existingPolicy.adminLeaveTypeId || adminLeaveType.id,
      },
    });
  } else {
    await prisma.leavePolicy.create({
      data: {
        hoursPerAdminDay: 7,
        adminLeaveTypeId: adminLeaveType.id,
      },
    });
  }

  const branchHead = await upsertAccount({
    username: 'branch',
    email: 'branch@company.com',
    name: 'رئيس فرع المحافظة',
    role: 'branch_head',
    passwordHash: branchPassword,
  });

  const managerEmployee = await upsertAccount({
    username: 'emp_manager',
    email: 'emp-manager@company.com',
    name: 'موظف المدير',
    role: 'employee',
    passwordHash: employeePassword,
    managedById: manager.id,
  });

  const branchEmployee = await upsertAccount({
    username: 'employee',
    email: 'employee@company.com',
    name: 'موظف الفرع',
    role: 'employee',
    passwordHash: employeePassword,
    managedById: branchHead.id,
  });

  const managerTypes = leaveTypes.filter((t) =>
    ['إجازة سنوية', 'إجازة مرضية', 'إجازة إدارية'].includes(t.typeName),
  );
  for (const lt of managerTypes) {
    await prisma.userBalance.upsert({
      where: { userId_leaveTypeId: { userId: managerEmployee.id, leaveTypeId: lt.id } },
      update: {},
      create: {
        userId: managerEmployee.id,
        leaveTypeId: lt.id,
        totalDays: lt.defaultDays,
        usedDays: 0,
      },
    });
  }

  for (const lt of leaveTypes) {
    await prisma.userBalance.upsert({
      where: { userId_leaveTypeId: { userId: branchEmployee.id, leaveTypeId: lt.id } },
      update: {},
      create: {
        userId: branchEmployee.id,
        leaveTypeId: lt.id,
        totalDays: lt.defaultDays,
        usedDays: 0,
      },
    });
  }

  console.log('Seed complete');
  console.log('Manager: manager / Manager123!');
  console.log('Branch head: branch / Branch123!');
  console.log('Branch employee: employee / Employee123!');
  console.log('Manager employee: emp_manager / Employee123!');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
