import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const managerPassword = await bcrypt.hash('Manager123!', 10);
  const branchPassword = await bcrypt.hash('Branch123!', 10);
  const employeePassword = await bcrypt.hash('Employee123!', 10);

  const manager = await prisma.user.upsert({
    where: { email: 'manager@company.com' },
    update: { role: 'manager', name: 'المدير العام', mustChangePassword: false, isActive: true },
    create: {
      name: 'المدير العام',
      email: 'manager@company.com',
      passwordHash: managerPassword,
      role: 'manager',
      mustChangePassword: false,
    },
  });

  // Migrate legacy admin account if present
  await prisma.user.updateMany({
    where: { email: 'admin@company.com' },
    data: { role: 'manager', name: 'المدير العام' },
  });

  const leaveTypeDefs = [
    { typeName: 'إجازة سنوية', defaultDays: 21 },
    { typeName: 'إجازة مرضية', defaultDays: 10 },
    { typeName: 'إجازة طارئة', defaultDays: 5 },
    { typeName: 'إجازة زواج', defaultDays: 5 },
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

  const branchHead = await prisma.user.upsert({
    where: { email: 'branch@company.com' },
    update: {
      role: 'branch_head',
      name: 'رئيس فرع المحافظة',
      mustChangePassword: false,
      isActive: true,
    },
    create: {
      name: 'رئيس فرع المحافظة',
      email: 'branch@company.com',
      passwordHash: branchPassword,
      role: 'branch_head',
      mustChangePassword: false,
    },
  });

  const managerEmployee = await prisma.user.upsert({
    where: { email: 'emp-manager@company.com' },
    update: {
      role: 'employee',
      managedById: manager.id,
      name: 'موظف المدير',
      mustChangePassword: false,
      isActive: true,
    },
    create: {
      name: 'موظف المدير',
      email: 'emp-manager@company.com',
      passwordHash: employeePassword,
      role: 'employee',
      managedById: manager.id,
      mustChangePassword: false,
    },
  });

  const branchEmployee = await prisma.user.upsert({
    where: { email: 'employee@company.com' },
    update: {
      role: 'employee',
      managedById: branchHead.id,
      name: 'موظف الفرع',
      mustChangePassword: false,
      isActive: true,
    },
    create: {
      name: 'موظف الفرع',
      email: 'employee@company.com',
      passwordHash: employeePassword,
      role: 'employee',
      managedById: branchHead.id,
      mustChangePassword: false,
    },
  });

  // Manager employee: annual + sick only
  for (const lt of leaveTypes.filter((t) => ['إجازة سنوية', 'إجازة مرضية'].includes(t.typeName))) {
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

  // Branch employee: all leave types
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
  console.log('Manager: manager@company.com / Manager123!');
  console.log('Branch head: branch@company.com / Branch123!');
  console.log('Branch employee: employee@company.com / Employee123!');
  console.log('Manager employee: emp-manager@company.com / Employee123!');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
