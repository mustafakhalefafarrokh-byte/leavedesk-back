import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const adminPassword = await bcrypt.hash('Admin123!', 10);
  const employeePassword = await bcrypt.hash('Employee123!', 10);

  const admin = await prisma.user.upsert({
    where: { email: 'admin@company.com' },
    update: {},
    create: {
      name: 'System Admin',
      email: 'admin@company.com',
      passwordHash: adminPassword,
      role: 'admin',
      mustChangePassword: false,
    },
  });

  const leaveTypeDefs = [
    { typeName: 'Annual Leave', defaultDays: 21 },
    { typeName: 'Sick Leave', defaultDays: 10 },
    { typeName: 'Emergency Leave', defaultDays: 5 },
    { typeName: 'Marriage Leave', defaultDays: 5 },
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

  const employee = await prisma.user.upsert({
    where: { email: 'employee@company.com' },
    update: {},
    create: {
      name: 'Demo Employee',
      email: 'employee@company.com',
      passwordHash: employeePassword,
      role: 'employee',
      mustChangePassword: false,
    },
  });

  for (const lt of leaveTypes) {
    await prisma.userBalance.upsert({
      where: {
        userId_leaveTypeId: {
          userId: employee.id,
          leaveTypeId: lt.id,
        },
      },
      update: {},
      create: {
        userId: employee.id,
        leaveTypeId: lt.id,
        totalDays: lt.defaultDays,
        usedDays: 0,
      },
    });

    await prisma.userBalance.upsert({
      where: {
        userId_leaveTypeId: {
          userId: admin.id,
          leaveTypeId: lt.id,
        },
      },
      update: {},
      create: {
        userId: admin.id,
        leaveTypeId: lt.id,
        totalDays: lt.defaultDays,
        usedDays: 0,
      },
    });
  }

  console.log('Seed complete');
  console.log('Admin: admin@company.com / Admin123!');
  console.log('Employee: employee@company.com / Employee123!');
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
