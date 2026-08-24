-- CreateTable
CREATE TABLE "LeavePolicy" (
    "id" TEXT NOT NULL,
    "hoursPerAdminDay" INTEGER NOT NULL DEFAULT 7,
    "adminLeaveTypeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LeavePolicy_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LeavePolicy_adminLeaveTypeId_key" ON "LeavePolicy"("adminLeaveTypeId");

ALTER TABLE "LeavePolicy" ADD CONSTRAINT "LeavePolicy_adminLeaveTypeId_fkey" FOREIGN KEY ("adminLeaveTypeId") REFERENCES "LeaveType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "UserHourBalance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pendingHours" DECIMAL(8,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserHourBalance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserHourBalance_userId_key" ON "UserHourBalance"("userId");

ALTER TABLE "UserHourBalance" ADD CONSTRAINT "UserHourBalance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "HourlyLeaveRequest" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "leaveDate" TIMESTAMP(3) NOT NULL,
    "hours" DECIMAL(5,2) NOT NULL,
    "reason" TEXT,
    "status" "LeaveRequestStatus" NOT NULL DEFAULT 'pending',
    "rejectionReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "daysGranted" INTEGER NOT NULL DEFAULT 0,
    "hoursTowardDay" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HourlyLeaveRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "HourlyLeaveRequest_userId_idx" ON "HourlyLeaveRequest"("userId");
CREATE INDEX "HourlyLeaveRequest_status_idx" ON "HourlyLeaveRequest"("status");
CREATE INDEX "HourlyLeaveRequest_leaveDate_idx" ON "HourlyLeaveRequest"("leaveDate");
CREATE INDEX "HourlyLeaveRequest_createdAt_idx" ON "HourlyLeaveRequest"("createdAt");

ALTER TABLE "HourlyLeaveRequest" ADD CONSTRAINT "HourlyLeaveRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "HourlyLeaveRequest" ADD CONSTRAINT "HourlyLeaveRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
