import type { PermissionCode, Role } from '@prisma/client';

export const PERMISSIONS: { code: PermissionCode; labelAr: string }[] = [
  { code: 'view_team_requests', labelAr: 'عرض طلبات الفريق' },
  { code: 'approve_reject_requests', labelAr: 'اعتماد / رفض الطلبات' },
  { code: 'manage_employees', labelAr: 'إضافة / تعديل الموظفين' },
];

export function isSupervisorRole(role: Role) {
  return role === 'manager' || role === 'branch_head';
}

/** Team owner whose employees/requests this actor can manage. */
export function getTeamOwnerId(actor: {
  id: string;
  role: Role;
  managedById?: string | null;
}): string | null {
  if (isSupervisorRole(actor.role)) return actor.id;
  if (actor.role === 'employee' && actor.managedById) return actor.managedById;
  return null;
}

export function hasPermission(
  actor: { role: Role; permissions?: PermissionCode[] },
  permission: PermissionCode,
) {
  if (isSupervisorRole(actor.role)) return true;
  return actor.permissions?.includes(permission) ?? false;
}
