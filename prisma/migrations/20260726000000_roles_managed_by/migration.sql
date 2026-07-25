-- Create new Role enum and migrate admin -> manager
CREATE TYPE "Role_new" AS ENUM ('manager', 'branch_head', 'employee');

ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;

ALTER TABLE "User"
  ALTER COLUMN "role" TYPE "Role_new"
  USING (
    CASE
      WHEN "role"::text = 'admin' THEN 'manager'::"Role_new"
      WHEN "role"::text = 'employee' THEN 'employee'::"Role_new"
      ELSE 'employee'::"Role_new"
    END
  );

DROP TYPE "Role";
ALTER TYPE "Role_new" RENAME TO "Role";

-- Add managedBy relation
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "managedById" TEXT;

CREATE INDEX IF NOT EXISTS "User_managedById_idx" ON "User"("managedById");
CREATE INDEX IF NOT EXISTS "User_role_idx" ON "User"("role");

ALTER TABLE "User"
  ADD CONSTRAINT "User_managedById_fkey"
  FOREIGN KEY ("managedById") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
