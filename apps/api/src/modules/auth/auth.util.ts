import type { AuthContext, AuthStore } from '../../common/auth/auth.types';

interface UserRolesShape {
  roles: Array<{
    role: {
      key: string;
      permissions: Array<{ permission: { key: string } }>;
    };
  }>;
  stores: Array<{
    isDefault: boolean;
    store: { id: string; code: string; name: string; status: string };
  }>;
}

export function buildPermissions(user: UserRolesShape): { permissions: string[]; roles: string[] } {
  const permissions = new Set<string>();
  for (const userRole of user.roles) {
    for (const rolePermission of userRole.role.permissions) {
      permissions.add(rolePermission.permission.key);
    }
  }
  const roles = user.roles.map((userRole) => userRole.role.key);
  if (roles.includes('ADMIN')) permissions.add('*');
  return { permissions: Array.from(permissions), roles };
}

export function buildStores(user: UserRolesShape): AuthStore[] {
  return user.stores
    .filter((entry) => entry.store.status === 'ACTIVE')
    .map((entry) => ({
      id: entry.store.id,
      code: entry.store.code,
      name: entry.store.name,
      isDefault: entry.isDefault,
    }));
}

export function toAuthContext(params: {
  user: { id: string; email: string; name: string; mustChangePassword: boolean } & UserRolesShape;
  sessionId: string;
  activeStoreId: string | null;
}): AuthContext {
  const { permissions, roles } = buildPermissions(params.user);
  const stores = buildStores(params.user);
  const activeStoreId =
    params.activeStoreId && stores.some((store) => store.id === params.activeStoreId)
      ? params.activeStoreId
      : stores.length === 1
        ? stores[0].id
        : null;
  return {
    userId: params.user.id,
    email: params.user.email,
    name: params.user.name,
    sessionId: params.sessionId,
    activeStoreId,
    permissions,
    roles,
    stores,
    businessWide: permissions.includes('*') || permissions.includes('report.view_all'),
    mustChangePassword: params.user.mustChangePassword,
  };
}

export const userWithAccessInclude = {
  roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
  stores: { include: { store: true } },
} as const;
