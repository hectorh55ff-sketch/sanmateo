import { supabase } from './supabaseClient.js';

const ALLOWED_PURGE_TABLES = new Set([
  'animals',
  'milk_records',
  'finance_transactions',
  'paddocks',
  'health_events'
]);

export async function listProfiles() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role_id, is_active, updated_at')
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

export async function updateProfileRole(userId, { role_id, is_active }, actorId = null) {
  const normalizedRole = String(role_id || '').trim().toLowerCase();
  if (!normalizedRole) {
    throw new Error('El rol es obligatorio.');
  }

  const activeFlag = Boolean(is_active);
  const { error } = await supabase
    .from('profiles')
    .update({
      role_id: normalizedRole,
      is_active: activeFlag,
      updated_at: new Date().toISOString()
    })
    .eq('id', userId);

  if (error) throw new Error(error.message);

  await logAuditAction({
    actorId,
    action: 'update_profile',
    targetTable: 'profiles',
    targetId: userId,
    details: { role_id: normalizedRole, is_active: activeFlag }
  });
}

export async function listRolePermissions() {
  const { data, error } = await supabase
    .from('role_permissions')
    .select('role_id, module_key, can_view, can_create, can_edit, can_delete, updated_at')
    .order('role_id', { ascending: true })
    .order('module_key', { ascending: true });

  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

export async function getPermissionsForRole(roleId) {
  if (!roleId) return {};
  const { data, error } = await supabase
    .from('role_permissions')
    .select('module_key, can_view, can_create, can_edit, can_delete')
    .eq('role_id', roleId);

  if (error) throw new Error(error.message);

  const map = {};
  for (const row of data || []) {
    map[row.module_key] = {
      can_view: Boolean(row.can_view),
      can_create: Boolean(row.can_create),
      can_edit: Boolean(row.can_edit),
      can_delete: Boolean(row.can_delete)
    };
  }
  return map;
}

export async function saveRolePermission(perm, actorId = null) {
  const payload = {
    role_id: String(perm.role_id || '').trim().toLowerCase(),
    module_key: String(perm.module_key || '').trim().toLowerCase(),
    can_view: Boolean(perm.can_view),
    can_create: Boolean(perm.can_create),
    can_edit: Boolean(perm.can_edit),
    can_delete: Boolean(perm.can_delete),
    updated_at: new Date().toISOString()
  };

  if (!payload.role_id || !payload.module_key) {
    throw new Error('role_id y module_key son obligatorios.');
  }

  const { error } = await supabase
    .from('role_permissions')
    .upsert(payload, { onConflict: 'role_id,module_key' });

  if (error) throw new Error(error.message);

  await logAuditAction({
    actorId,
    action: 'save_role_permission',
    targetTable: 'role_permissions',
    targetId: `${payload.role_id}:${payload.module_key}`,
    details: payload
  });
}

export async function inviteOrCreateUser({ email, full_name, role_id, password }, actorId = null) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(full_name || '').trim();
  const cleanRole = String(role_id || 'lectura').trim().toLowerCase();

  if (!cleanEmail) {
    throw new Error('El correo electrónico es obligatorio.');
  }

  const { data, error } = await supabase.functions.invoke('admin-create-user', {
    body: {
      email: cleanEmail,
      full_name: cleanName || cleanEmail.split('@')[0],
      role_id: cleanRole,
      password: password || undefined
    }
  });

  if (error) {
    throw new Error(
      `No se pudo crear el usuario desde la app (${error.message}). Despliega la Edge Function admin-create-user o crea el usuario en Supabase Auth > Users y asigna su rol aquí.`
    );
  }

  await logAuditAction({
    actorId,
    action: 'create_user',
    targetTable: 'profiles',
    targetId: data?.user_id || cleanEmail,
    details: { email: cleanEmail, full_name: cleanName, role_id: cleanRole }
  });

  return data;
}

export async function getAppSettings() {
  const { data, error } = await supabase
    .from('app_settings')
    .select('key, value, updated_at');

  if (error) throw new Error(error.message);
  const map = {};
  for (const row of data || []) {
    map[row.key] = row.value;
  }
  return map;
}

export async function saveAppSetting(key, value, actorId = null) {
  const { error } = await supabase
    .from('app_settings')
    .upsert({
      key,
      value,
      updated_by: actorId,
      updated_at: new Date().toISOString()
    });

  if (error) throw new Error(error.message);

  await logAuditAction({
    actorId,
    action: 'save_setting',
    targetTable: 'app_settings',
    targetId: key,
    details: value
  });
}

export async function deleteRemoteRecord(table, id, actorId = null) {
  if (!ALLOWED_PURGE_TABLES.has(table)) {
    throw new Error('Tabla no permitida para borrado administrativo.');
  }

  const { error } = await supabase.from(table).delete().eq('id', id);
  if (error) throw new Error(error.message);

  await logAuditAction({
    actorId,
    action: 'delete_record',
    targetTable: table,
    targetId: String(id),
    details: {}
  });
}

export async function listAuditLogs(limit = 30) {
  const { data, error } = await supabase
    .from('audit_logs')
    .select('id, actor_id, action, target_table, target_id, details, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

export async function logAuditAction({ actorId, action, targetTable, targetId, details }) {
  try {
    await supabase.from('audit_logs').insert({
      actor_id: actorId || null,
      action,
      target_table: targetTable,
      target_id: targetId ? String(targetId) : null,
      details: details || {}
    });
  } catch (err) {
    console.warn('No se pudo registrar auditoría:', err?.message || err);
  }
}
