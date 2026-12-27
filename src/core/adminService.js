import { supabase } from './supabaseClient.js';

export async function listProfiles() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role_id, is_active, updated_at')
    .order('full_name', { ascending: true });

  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

export async function updateProfileRole(userId, { role_id, is_active }, actorId = null) {
  const { error } = await supabase
    .from('profiles')
    .update({
      role_id,
      is_active: Boolean(is_active),
      updated_at: new Date().toISOString()
    })
    .eq('id', userId);

  if (error) throw new Error(error.message);

  await logAuditAction({
    actorId,
    action: 'update_profile',
    targetTable: 'profiles',
    targetId: userId,
    details: { role_id, is_active: Boolean(is_active) }
  });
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
  const allowedTables = new Set([
    'animals',
    'milk_records',
    'finance_transactions',
    'paddocks',
    'health_events'
  ]);
  if (!allowedTables.has(table)) {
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
