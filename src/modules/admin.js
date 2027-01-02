import {
  listProfiles,
  updateProfileRole,
  listRolePermissions,
  saveRolePermission,
  inviteOrCreateUser,
  getAppSettings,
  saveAppSetting,
  deleteRemoteRecord,
  listAuditLogs
} from '../core/adminService.js';
import { getPendingOperations } from '../core/offlineQueue.js';

const ROLES = ['admin', 'encargado', 'ordeñador', 'veterinario', 'lectura'];
const MODULE_KEYS = [
  ['herd', 'Rebaño'],
  ['milk', 'Ordeño'],
  ['finance', 'Finanzas'],
  ['paddocks', 'Potreros'],
  ['health', 'Salud y Reproducción'],
  ['admin', 'Administración']
];

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function summarizeRecord(table, r = {}) {
  if (table === 'animals') {
    return [r.code || 'Sin arete', r.name, r.category, r.status].filter(Boolean).join(' · ');
  }
  if (table === 'milk_records') {
    return [r.milk_date, r.shift, r.liters != null ? `${r.liters} L` : '', r.notes]
      .filter(Boolean)
      .join(' · ');
  }
  if (table === 'finance_transactions') {
    return [r.tx_date, r.tx_type, r.description, r.amount_usd != null ? `$${r.amount_usd}` : '']
      .filter(Boolean)
      .join(' · ');
  }
  if (table === 'paddocks') {
    return [r.name, r.forage_type, r.status].filter(Boolean).join(' · ');
  }
  if (table === 'health_events') {
    return [r.event_date, r.event_type, r.product_name, r.vet_name].filter(Boolean).join(' · ');
  }
  return r.code || r.name || r.description || r.event_type || r.liters || 'Registro';
}

export function createAdminController({
  getState,
  setFeedback,
  onRefreshAll,
  onClearOfflineDb,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory
}) {
  let subTab = 'users';
  let profiles = [];
  let permissions = [];
  let permissionRoleFilter = 'encargado';
  let settings = {};
  let auditLogs = [];
  let purgeTable = 'milk_records';
  let purgeRows = [];
  let loading = false;
  let loadingPurge = false;

  async function loadAdminData() {
    loading = true;
    try {
      const [p, perms, s, a] = await Promise.allSettled([
        listProfiles(),
        listRolePermissions(),
        getAppSettings(),
        listAuditLogs(25)
      ]);
      profiles = p.status === 'fulfilled' ? p.value : [];
      permissions = perms.status === 'fulfilled' ? perms.value : [];
      settings = s.status === 'fulfilled' ? s.value : {};
      auditLogs = a.status === 'fulfilled' ? a.value : [];
      purgeRows = getState().rowsByTable?.[purgeTable] || [];
    } finally {
      loading = false;
    }
  }

  function getPermRow(roleId, moduleKey) {
    const found = permissions.find(
      (r) => r.role_id === roleId && r.module_key === moduleKey
    );
    if (found) return found;
    const isAdmin = roleId === 'admin';
    return {
      role_id: roleId,
      module_key: moduleKey,
      can_view: isAdmin || moduleKey !== 'admin',
      can_create: isAdmin,
      can_edit: isAdmin,
      can_delete: isAdmin
    };
  }

  function render(container) {
    const state = getState();
    const role = state.profile?.role_id;
    if (role !== 'admin') {
      container.innerHTML = `
        <div style="padding:16px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;">
          Acceso restringido: este módulo requiere rol <strong>admin</strong>.
        </div>
      `;
      return;
    }

    const farm = settings.farm_config || {
      name: 'Finca San Mateo',
      currency_primary: 'USD',
      currency_secondary: 'VES',
      usd_ves_rate: ''
    };
    const foragesText = Array.isArray(settings.catalogs?.forages)
      ? settings.catalogs.forages.join(', ')
      : 'Massai, Cuba 22, Mombaza, Bermuda, BRS Capiaçu';

    container.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:16px;padding-bottom:12px;border-bottom:1px solid #e5e7eb;">
        ${[
          ['users', 'Usuarios y Roles'],
          ['permissions', 'Permisos'],
          ['settings', 'Parámetros y Catálogos'],
          ['queue', `Cola Offline (${state.pendingOps.length})`],
          ['audit', 'Limpieza y Auditoría']
        ]
          .map(
            ([id, label]) => `
          <button
            type="button"
            data-admin-tab="${id}"
            style="padding:7px 12px;border-radius:999px;border:1px solid ${
              subTab === id ? '#14532d' : '#d1d5db'
            };cursor:pointer;font-size:13px;font-weight:600;background:${
              subTab === id ? '#f0fdf4' : '#ffffff'
            };color:${subTab === id ? '#14532d' : '#374151'};"
          >${esc(label)}</button>
        `
          )
          .join('')}
      </div>
      <div id="admin-subview">${
        loading
          ? '<p style="color:#4b5563;font-size:13px;">Cargando panel administrativo...</p>'
          : renderSubView(farm, foragesText, state)
      }</div>
    `;

    container.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        subTab = btn.getAttribute('data-admin-tab') || 'users';
        await loadAdminData();
        if (subTab === 'audit') {
          loadingPurge = true;
          render(container);
          await onRefreshAll(purgeTable);
          purgeRows = getState().rowsByTable?.[purgeTable] || [];
          loadingPurge = false;
        }
        render(container);
      });
    });

    bindSubViewEvents(container, state);
  }

  function renderSubView(farm, foragesText, state) {
    if (subTab === 'users') {
      return `
        <form id="admin-create-user-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;padding:14px;margin-bottom:16px;background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;align-items:end;">
          <div style="grid-column:1/-1;font-weight:700;color:#14532d;font-size:14px;">Crear nuevo usuario</div>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Correo electrónico
            <input name="email" type="email" required placeholder="operador@finca.com" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Nombre completo
            <input name="full_name" type="text" placeholder="Juan Pérez" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Rol inicial
            <select name="role_id" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;">
              ${ROLES.map((r) => `<option value="${r}" ${r === 'encargado' ? 'selected' : ''}>${r}</option>`).join('')}
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Contraseña temporal (opcional)
            <input name="password" type="password" minlength="6" placeholder="Mín. 6 caracteres" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
          </label>
          <button type="submit" style="padding:9px 14px;background:#166534;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">
            Crear usuario
          </button>
        </form>

        <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f3f4f6;text-align:left;">
                <th style="padding:10px;">Nombre</th>
                <th style="padding:10px;">Rol</th>
                <th style="padding:10px;">Estado</th>
                <th style="padding:10px;">Acción</th>
              </tr>
            </thead>
            <tbody>
              ${profiles
                .map(
                  (p) => `
                <tr data-profile-id="${esc(p.id)}">
                  <td style="padding:9px 10px;border-top:1px solid #f3f4f6;">${esc(p.full_name || p.id)}</td>
                  <td style="padding:9px 10px;border-top:1px solid #f3f4f6;">
                    <select class="admin-role-select" style="padding:6px;border-radius:6px;border:1px solid #9ca3af;">
                      ${ROLES.map(
                        (r) =>
                          `<option value="${r}" ${p.role_id === r ? 'selected' : ''}>${r}</option>`
                      ).join('')}
                    </select>
                  </td>
                  <td style="padding:9px 10px;border-top:1px solid #f3f4f6;">
                    <label style="display:inline-flex;align-items:center;gap:6px;">
                      <input type="checkbox" class="admin-active-chk" ${p.is_active !== false ? 'checked' : ''} />
                      Activo
                    </label>
                  </td>
                  <td style="padding:9px 10px;border-top:1px solid #f3f4f6;">
                    <button type="button" class="admin-save-user" style="padding:6px 10px;background:#166534;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Guardar</button>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (subTab === 'permissions') {
      return `
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px;">
          <label style="font-size:13px;font-weight:600;">
            Rol a configurar:
            <select id="admin-perm-role-filter" style="padding:7px;border:1px solid #9ca3af;border-radius:8px;margin-left:6px;">
              ${ROLES.map(
                (r) => `<option value="${r}" ${permissionRoleFilter === r ? 'selected' : ''}>${r}</option>`
              ).join('')}
            </select>
          </label>
        </div>

        <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f3f4f6;text-align:left;">
                <th style="padding:10px;">Módulo</th>
                <th style="padding:10px;">Ver</th>
                <th style="padding:10px;">Crear</th>
                <th style="padding:10px;">Editar</th>
                <th style="padding:10px;">Borrar</th>
                <th style="padding:10px;">Acción</th>
              </tr>
            </thead>
            <tbody>
              ${MODULE_KEYS.map(([modKey, modLabel]) => {
                const perm = getPermRow(permissionRoleFilter, modKey);
                return `
                  <tr data-perm-module="${esc(modKey)}">
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;font-weight:600;">${esc(modLabel)}</td>
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;"><input type="checkbox" class="perm-view" ${perm.can_view ? 'checked' : ''} /></td>
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;"><input type="checkbox" class="perm-create" ${perm.can_create ? 'checked' : ''} /></td>
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;"><input type="checkbox" class="perm-edit" ${perm.can_edit ? 'checked' : ''} /></td>
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;"><input type="checkbox" class="perm-delete" ${perm.can_delete ? 'checked' : ''} /></td>
                    <td style="padding:9px 10px;border-top:1px solid #f3f4f6;">
                      <button type="button" class="admin-save-perm" style="padding:6px 10px;background:#166534;color:#fff;border:none;border-radius:6px;cursor:pointer;font-weight:600;">Guardar</button>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      `;
    }

    if (subTab === 'settings') {
      const categories = Array.isArray(state.categories) ? state.categories : [];
      return `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:18px;align-items:start;">
          <form id="admin-settings-form" style="display:flex;flex-direction:column;gap:12px;padding:16px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;">
            <h3 style="margin:0;color:#14532d;font-size:15px;">Parámetros de la finca</h3>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
              Nombre de la finca
              <input name="farm_name" value="${esc(farm.name)}" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
              Tasa referencia USD → VES
              <input name="usd_ves_rate" type="number" step="any" value="${esc(farm.usd_ves_rate ?? '')}" placeholder="Ej. 52.5" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
              Catálogo de forrajes (separados por coma)
              <input name="forages" value="${esc(foragesText)}" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
            </label>
            <div>
              <button type="submit" style="padding:9px 16px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-weight:700;cursor:pointer;">Guardar parámetros</button>
            </div>
          </form>

          <section style="padding:16px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;">
            <h3 style="margin:0 0 10px;color:#14532d;font-size:15px;">Categorías de animales (${categories.length})</h3>
            <form id="add-category-form" style="display:flex;gap:8px;margin-bottom:12px;">
              <input
                id="new-category-name"
                type="text"
                required
                placeholder="Ej. Vacona, Maute levante"
                style="flex:1;padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;font-size:13px;"
              />
              <button
                type="submit"
                style="padding:8px 12px;background:#166534;color:#fff;border:none;border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;white-space:nowrap;"
              >
                + Agregar
              </button>
            </form>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:300px;overflow-y:auto;">
              ${categories
                .map(
                  (cat, idx) => `
                <div style="display:flex;gap:6px;align-items:center;background:#fff;padding:6px 8px;border:1px solid #e5e7eb;border-radius:8px;">
                  <input
                    type="text"
                    data-category-input="${idx}"
                    value="${esc(cat)}"
                    style="flex:1;padding:5px 8px;border:1px solid #cbd5e1;border-radius:6px;font-size:13px;"
                  />
                  <button
                    type="button"
                    data-save-category="${esc(cat)}"
                    data-category-idx="${idx}"
                    style="padding:5px 9px;background:#ca8a04;color:#111827;border:none;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;"
                  >
                    Guardar
                  </button>
                  <button
                    type="button"
                    data-delete-category="${esc(cat)}"
                    style="padding:5px 9px;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;"
                  >
                    Quitar
                  </button>
                </div>
              `
                )
                .join('')}
            </div>
          </section>
        </div>
      `;
    }

    if (subTab === 'queue') {
      const ops = state.pendingOps || [];
      return `
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:12px;">
          <button id="admin-clear-db-btn" type="button" style="padding:8px 14px;background:#991b1b;color:#fff;border:none;border-radius:8px;font-weight:600;cursor:pointer;">
            Purgar IndexedDB completa (sanmateo_offline_db)
          </button>
          <span style="font-size:13px;color:#4b5563;">Pendientes actuales: <strong>${ops.length}</strong></span>
        </div>
        <pre style="background:#f9fafb;border:1px solid #e5e7eb;padding:12px;border-radius:8px;font-size:12px;overflow:auto;max-height:280px;">${esc(
          JSON.stringify(ops, null, 2)
        )}</pre>
      `;
    }

    const tableErr = state.tableErrors?.[purgeTable] || '';
    return `
      <section style="margin-bottom:20px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
          <label style="font-size:13px;font-weight:600;">
            Tabla a inspeccionar:
            <select id="admin-purge-table" style="padding:7px 10px;border:1px solid #9ca3af;border-radius:8px;margin-left:6px;background:#fff;">
              ${[
                ['animals', 'Rebaño (animals)'],
                ['milk_records', 'Ordeño (milk_records)'],
                ['finance_transactions', 'Finanzas (finance_transactions)'],
                ['paddocks', 'Potreros (paddocks)'],
                ['health_events', 'Salud (health_events)']
              ]
                .map(
                  ([t, l]) =>
                    `<option value="${t}" ${purgeTable === t ? 'selected' : ''}>${l}</option>`
                )
                .join('')}
            </select>
          </label>
          <span style="font-size:12px;color:#4b5563;">Mostrando ${(purgeRows || []).slice(0, 25).length} de ${(purgeRows || []).length} registro(s)</span>
        </div>

        <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:13px;">
            <thead>
              <tr style="background:#f3f4f6;text-align:left;">
                <th style="padding:9px;">ID</th>
                <th style="padding:9px;">Resumen</th>
                <th style="padding:9px;text-align:right;">Acción</th>
              </tr>
            </thead>
            <tbody>
              ${
                loadingPurge
                  ? `<tr><td colspan="3" style="padding:14px;text-align:center;color:#6b7280;">Cargando registros de ${esc(purgeTable)}...</td></tr>`
                  : tableErr
                    ? `<tr><td colspan="3" style="padding:14px;color:#991b1b;background:#fef2f2;">Error al cargar ${esc(purgeTable)}: ${esc(tableErr)}</td></tr>`
                    : (purgeRows || []).length === 0
                      ? `<tr><td colspan="3" style="padding:14px;text-align:center;color:#6b7280;">No hay registros en <strong>${esc(purgeTable)}</strong>.</td></tr>`
                      : (purgeRows || [])
                          .slice(0, 25)
                          .map(
                            (r) => `
                        <tr>
                          <td style="padding:8px 9px;border-top:1px solid #f3f4f6;font-family:monospace;white-space:nowrap;">${esc(
                            String(r.id).slice(0, 8)
                          )}…</td>
                          <td style="padding:8px 9px;border-top:1px solid #f3f4f6;">${esc(
                            summarizeRecord(purgeTable, r)
                          )}</td>
                          <td style="padding:8px 9px;border-top:1px solid #f3f4f6;text-align:right;white-space:nowrap;">
                            <button type="button" data-delete-id="${esc(
                              r.id
                            )}" style="padding:5px 10px;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:6px;cursor:pointer;font-weight:600;">Eliminar</button>
                          </td>
                        </tr>
                      `
                          )
                          .join('')
              }
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h4 style="margin:0 0 8px;color:#111827;">Bitácora de auditoría reciente (${auditLogs.length})</h4>
        <div style="font-size:12.5px;color:#374151;border:1px solid #e5e7eb;border-radius:8px;padding:10px;max-height:200px;overflow:auto;background:#f9fafb;display:flex;flex-direction:column;gap:6px;">
          ${
            auditLogs.length === 0
              ? '<span style="color:#6b7280;">Sin eventos registrados aún.</span>'
              : auditLogs
                  .map(
                    (log) => `
                  <div style="padding-bottom:6px;border-bottom:1px solid #e5e7eb;">
                    <strong>${esc(log.action || 'evento')}</strong> · <span>${esc(
                      log.target_table || '—'
                    )}</span>
                    ${log.target_id ? ` · <code>${esc(String(log.target_id).slice(0, 8))}</code>` : ''}
                    <div style="font-size:11.5px;color:#6b7280;">${esc(
                      log.created_at ? new Date(log.created_at).toLocaleString('es-VE') : '—'
                    )}</div>
                  </div>
                `
                  )
                  .join('')
          }
        </div>
      </section>
    `;
  }

  function bindSubViewEvents(container, state) {
    container.querySelector('#admin-create-user-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const email = String(fd.get('email') || '').trim();
      const full_name = String(fd.get('full_name') || '').trim();
      const role_id = String(fd.get('role_id') || 'encargado').trim();
      const password = String(fd.get('password') || '').trim();

      try {
        await inviteOrCreateUser(
          { email, full_name, role_id, password: password || undefined },
          state.session?.user?.id
        );
        setFeedback(`Usuario ${email} creado con rol ${role_id}.`);
        e.currentTarget.reset();
        await loadAdminData();
        render(container);
      } catch (err) {
        setFeedback(err?.message || 'No se pudo crear el usuario.');
      }
    });

    container.querySelectorAll('.admin-save-user').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tr = btn.closest('tr');
        const userId = tr?.getAttribute('data-profile-id');
        const role_id = tr?.querySelector('.admin-role-select')?.value;
        const is_active = Boolean(tr?.querySelector('.admin-active-chk')?.checked);
        if (!userId) return;
        try {
          await updateProfileRole(userId, { role_id, is_active }, state.session?.user?.id);
          setFeedback('Perfil actualizado y registrado en auditoría.');
          await loadAdminData();
          render(container);
        } catch (err) {
          setFeedback(`Error al actualizar perfil: ${err.message}`);
        }
      });
    });

    container.querySelector('#admin-perm-role-filter')?.addEventListener('change', (e) => {
      permissionRoleFilter = e.target.value;
      render(container);
    });

    container.querySelectorAll('.admin-save-perm').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tr = btn.closest('tr');
        const module_key = tr?.getAttribute('data-perm-module');
        if (!module_key) return;
        const perm = {
          role_id: permissionRoleFilter,
          module_key,
          can_view: Boolean(tr.querySelector('.perm-view')?.checked),
          can_create: Boolean(tr.querySelector('.perm-create')?.checked),
          can_edit: Boolean(tr.querySelector('.perm-edit')?.checked),
          can_delete: Boolean(tr.querySelector('.perm-delete')?.checked)
        };
        try {
          await saveRolePermission(perm, state.session?.user?.id);
          setFeedback(`Permisos guardados para ${permissionRoleFilter} en ${module_key}.`);
          await loadAdminData();
          render(container);
        } catch (err) {
          setFeedback(`Error al guardar permisos: ${err.message}`);
        }
      });
    });

    container.querySelector('#admin-settings-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const farmConfig = {
        ...(settings.farm_config || {}),
        name: String(fd.get('farm_name') || 'Finca San Mateo').trim(),
        usd_ves_rate: fd.get('usd_ves_rate') ? Number(fd.get('usd_ves_rate')) : null
      };
      const forages = String(fd.get('forages') || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      try {
        await saveAppSetting('farm_config', farmConfig, state.session?.user?.id);
        await saveAppSetting(
          'catalogs',
          { ...(settings.catalogs || {}), forages },
          state.session?.user?.id
        );
        setFeedback('Parámetros y catálogos guardados en Supabase.');
        await loadAdminData();
        render(container);
      } catch (err) {
        setFeedback(`Error al guardar parámetros: ${err.message}`);
      }
    });

    container.querySelector('#add-category-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = container.querySelector('#new-category-name');
      const val = input?.value?.trim() || '';
      if (!val || !onAddCategory) return;
      await onAddCategory(val);
      setFeedback(`Categoría "${val}" agregada.`);
      render(container);
    });

    container.querySelectorAll('[data-save-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const oldName = btn.getAttribute('data-save-category') || '';
        const idx = btn.getAttribute('data-category-idx');
        const input = container.querySelector(`[data-category-input="${idx}"]`);
        const newName = input?.value?.trim() || '';
        if (!newName || !onRenameCategory) return;
        await onRenameCategory(oldName, newName);
        setFeedback(`Categoría actualizada a "${newName}".`);
        render(container);
      });
    });

    container.querySelectorAll('[data-delete-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-delete-category') || '';
        if (!name || !onDeleteCategory) return;
        await onDeleteCategory(name);
        setFeedback(`Categoría "${name}" eliminada.`);
        render(container);
      });
    });

    container.querySelector('#admin-clear-db-btn')?.addEventListener('click', async () => {
      await onClearOfflineDb();
      const refreshedOps = await getPendingOperations().catch(() => []);
      state.pendingOps = Array.isArray(refreshedOps) ? refreshedOps : [];
      setFeedback('Cola offline purgada.');
      render(container);
    });

    container.querySelector('#admin-purge-table')?.addEventListener('change', async (e) => {
      purgeTable = e.target.value;
      loadingPurge = true;
      render(container);
      await onRefreshAll(purgeTable);
      purgeRows = getState().rowsByTable?.[purgeTable] || [];
      loadingPurge = false;
      render(container);
    });

    container.querySelectorAll('[data-delete-id]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-delete-id');
        if (!id) return;
        const confirmed = window.confirm(
          `¿Seguro que deseas eliminar este registro de "${purgeTable}"?`
        );
        if (!confirmed) return;
        try {
          await deleteRemoteRecord(purgeTable, id, state.session?.user?.id);
          setFeedback(`Registro eliminado de ${purgeTable}.`);
          await onRefreshAll(purgeTable);
          purgeRows = getState().rowsByTable?.[purgeTable] || [];
          await loadAdminData();
          render(container);
        } catch (err) {
          setFeedback(`No se pudo eliminar: ${err.message}`);
        }
      });
    });
  }

  return { loadAdminData, render };
}
