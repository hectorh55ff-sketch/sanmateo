export const ROLE_PERMISSIONS = {
  admin: ['*'],
  vet: [
    'herd.read', 'weighings.read', 'weighings.write',
    'health.read', 'health.write', 'health.emergency', 'media.upload'
  ],
  manager: [
    'herd.read', 'herd.write', 'weighings.read', 'weighings.write',
    'milking.read', 'paddocks.read', 'paddocks.write',
    'health.read', 'health.batch_apply', 'media.upload'
  ],
  milker: ['herd.read', 'milking.read', 'milking.write'],
  accountant: ['herd.read', 'health.read', 'finance.read', 'finance.write', 'reports.export']
};

export const ONLINE_REQUIRED_ACTIONS = new Set([
  'users.manage',
  'permissions.manage',
  'finance.close_period',
  'records.hard_delete'
]);

export function canPerform(session, permission, { isOnline = true } = {}) {
  if (!session?.user || session.user.active === false) return false;
  if (ONLINE_REQUIRED_ACTIONS.has(permission) && !isOnline) return false;

  const overrides = session.user.custom_permissions || {};
  if (typeof overrides[permission] === 'boolean') return overrides[permission];

  const allowed = ROLE_PERMISSIONS[session.user.role_id] || [];
  return allowed.includes('*') || allowed.includes(permission);
}
