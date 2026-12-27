export const ROLE_PERMISSIONS = {
  admin: ['*'],
  vet: [
    'herd.read',
    'weighings.read',
    'weighings.write',
    'health.read',
    'health.write',
    'health.emergency',
    'media.upload'
  ],
  manager: [
    'herd.read',
    'herd.write',
    'weighings.read',
    'weighings.write',
    'milking.read',
    'paddocks.read',
    'paddocks.write',
    'health.read',
    'health.batch_apply',
    'media.upload'
  ],
  milker: ['herd.read', 'milking.read', 'milking.write'],
  accountant: [
    'herd.read',
    'health.read',
    'finance.read',
    'finance.write',
    'reports.export'
  ]
};

export const ONLINE_REQUIRED_ACTIONS = new Set([
  'users.manage',
  'permissions.manage',
  'finance.close_period',
  'records.hard_delete'
]);

export function buildPermissionActor(session, profile = null) {
  const user = session?.user || null;
  if (!user && !profile) return null;

  const roleId = profile?.role_id ?? user?.role_id ?? user?.app_metadata?.role_id ?? null;
  const isActive =
    profile?.is_active !== undefined
      ? Boolean(profile.is_active)
      : user?.active !== undefined
        ? Boolean(user.active)
        : true;

  const customPermissions =
    profile?.custom_permissions && typeof profile.custom_permissions === 'object'
      ? profile.custom_permissions
      : user?.custom_permissions && typeof user.custom_permissions === 'object'
        ? user.custom_permissions
        : {};

  return {
    id: profile?.id ?? user?.id ?? null,
    role_id: roleId,
    active: isActive,
    custom_permissions: customPermissions
  };
}

export function canPerform(sessionOrActor, permission, { isOnline = true, profile = null } = {}) {
  const actor = sessionOrActor?.user
    ? buildPermissionActor(sessionOrActor, profile)
    : sessionOrActor?.role_id !== undefined || sessionOrActor?.custom_permissions !== undefined
      ? {
          ...sessionOrActor,
          active: sessionOrActor.active !== false && sessionOrActor.is_active !== false
        }
      : null;

  if (!actor || actor.active === false) return false;
  if (ONLINE_REQUIRED_ACTIONS.has(permission) && !isOnline) return false;

  const overrides = actor.custom_permissions || {};
  if (typeof overrides[permission] === 'boolean') return overrides[permission];

  const allowed = ROLE_PERMISSIONS[actor.role_id] || [];
  return allowed.includes('*') || allowed.includes(permission);
}

export function getModuleWritePermission(moduleId) {
  const map = {
    herd: 'herd.write',
    milk: 'milking.write',
    finance: 'finance.write',
    paddocks: 'paddocks.write',
    health: 'health.write'
  };
  return map[moduleId] || null;
}

export function getModuleReadPermission(moduleId) {
  const map = {
    herd: 'herd.read',
    milk: 'milking.read',
    finance: 'finance.read',
    paddocks: 'paddocks.read',
    health: 'health.read'
  };
  return map[moduleId] || null;
}
