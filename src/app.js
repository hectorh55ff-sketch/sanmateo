import { supabase } from './core/supabaseClient.js';
import {
  enqueueOperation,
  getPendingOperations,
  removeOperation,
  markOperationFailed
} from './core/offlineQueue.js';

const MODULES = [
  { id: 'herd', label: 'Rebaño', table: 'animals' },
  { id: 'health', label: 'Salud y Reproducción', table: 'health_events' },
  { id: 'milk', label: 'Ordeño', table: 'milk_logs' },
  { id: 'paddocks', label: 'Potreros', table: 'paddocks' },
  { id: 'finance', label: 'Finanzas', table: 'finance_entries' }
];

const state = {
  session: null,
  profile: null,
  activeModule: 'herd',
  syncing: false,
  lastSyncMessage: ''
};

const appEl =
  document.getElementById('app') ||
  document.querySelector('main') ||
  document.body;
const pendingBadgeEl = document.getElementById('pending-count');
const statusBadgeEl = document.getElementById('net-status');
const syncBtnEl = document.getElementById('sync-now-btn');

function setNetworkBadge() {
  const online = navigator.onLine;
  if (statusBadgeEl) {
    statusBadgeEl.textContent = online ? '● Online' : '● Offline';
    statusBadgeEl.dataset.online = String(online);
  }
}

async function refreshPendingCount() {
  try {
    const queue = await getPendingOperations();
    if (pendingBadgeEl) {
      pendingBadgeEl.textContent = `Pendientes: ${queue.length}`;
    }
    return queue.length;
  } catch (err) {
    console.error('Error leyendo cola offline:', err);
    if (pendingBadgeEl) {
      pendingBadgeEl.textContent = 'Pendientes: ?';
    }
    return 0;
  }
}

async function loadProfile(userId) {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, full_name, role_id, active')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('No se pudo cargar perfil desde Supabase:', error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.warn('Error consultando perfil:', err);
    return null;
  }
}

async function executeOperation(op) {
  const { table, action, payload } = op;
  if (!table || !payload) {
    throw new Error('Operación offline incompleta.');
  }

  if (action === 'upsert') {
    const { error } = await supabase.from(table).upsert(payload);
    if (error) throw new Error(error.message);
    return;
  }

  if (action === 'update' && payload.id) {
    const { id, ...rest } = payload;
    const { error } = await supabase.from(table).update(rest).eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const { error } = await supabase.from(table).insert(payload);
  if (error) throw new Error(error.message);
}

async function syncPendingQueue() {
  if (state.syncing) return;

  if (!navigator.onLine) {
    state.lastSyncMessage = 'Sin conexión: los registros siguen guardados en cola local.';
    renderShell();
    return;
  }

  state.syncing = true;
  state.lastSyncMessage = 'Sincronizando pendientes...';
  renderShell();

  let syncedCount = 0;
  let failedCount = 0;

  try {
    const queue = await getPendingOperations();
    for (const op of queue) {
      try {
        await executeOperation(op);
        await removeOperation(op.id);
        syncedCount += 1;
      } catch (err) {
        failedCount += 1;
        await markOperationFailed(op.id, err?.message || 'Error de sincronización');
        console.error('Error sincronizando operación:', op, err);
      }
    }

    if (queue.length === 0) {
      state.lastSyncMessage = 'No hay operaciones pendientes por sincronizar.';
    } else if (failedCount === 0) {
      state.lastSyncMessage = `Sincronización completa: ${syncedCount} registro(s) enviados.`;
    } else {
      state.lastSyncMessage = `Sincronizados: ${syncedCount}. Con error: ${failedCount}.`;
    }
  } catch (err) {
    state.lastSyncMessage = `Error en sincronización: ${err?.message || err}`;
  } finally {
    state.syncing = false;
    await refreshPendingCount();
    if (state.session) {
      renderShell();
    }
  }
}

function renderLogin(errorMsg = '') {
  appEl.innerHTML = `
    <section
      style="max-width:420px;margin:48px auto;padding:24px;background:#ffffff;border:1px solid #d1d5db;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,0.08);"
    >
      <h2 style="margin:0 0 8px;color:#14532d;">Finca San Mateo — ERP</h2>
      <p style="margin:0 0 18px;color:#4b5563;font-size:14px;">
        Inicia sesión con tu cuenta autorizada para operar online u offline.
      </p>
      <form id="login-form" style="display:flex;flex-direction:column;gap:12px;">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600;">
          Correo electrónico
          <input
            id="login-email"
            type="email"
            required
            autocomplete="email"
            value="hectorh55ff@gmail.com"
            style="padding:10px;border:1px solid #9ca3af;border-radius:8px;font-size:15px;"
          />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600;">
          Contraseña
          <input
            id="login-password"
            type="password"
            required
            autocomplete="current-password"
            placeholder="Tu contraseña"
            style="padding:10px;border:1px solid #9ca3af;border-radius:8px;font-size:15px;"
          />
        </label>
        <button
          id="login-submit"
          type="submit"
          style="padding:12px;background:#166534;color:#ffffff;border:none;border-radius:8px;font-size:15px;font-weight:600;cursor:pointer;"
        >
          Entrar
        </button>
        ${
          errorMsg
            ? `<div style="padding:10px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;font-size:13px;">${errorMsg}</div>`
            : ''
        }
      </form>
    </section>
  `;

  const form = document.getElementById('login-form');
  const submitBtn = document.getElementById('login-submit');

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email')?.value.trim() || '';
    const password = document.getElementById('login-password')?.value || '';

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Ingresando...';
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        renderLogin(error.message);
        return;
      }
      state.session = data.session;
      state.profile = data.user ? await loadProfile(data.user.id) : null;
      await refreshPendingCount();
      renderShell();
    } catch (err) {
      renderLogin(err?.message || 'Error inesperado al iniciar sesión.');
    }
  });
}

function getModuleFields(moduleId) {
  switch (moduleId) {
    case 'herd':
      return [
        { name: 'tag_code', label: 'Arete / Chapa', type: 'text', required: true, placeholder: 'SM-001' },
        { name: 'sex', label: 'Sexo', type: 'text', required: true, placeholder: 'Hembra / Macho' },
        { name: 'category', label: 'Categoría', type: 'text', required: true, placeholder: 'Vaca / Novilla / Maute' }
      ];
    case 'milk':
      return [
        { name: 'tag_code', label: 'Arete / Lote', type: 'text', required: true, placeholder: 'Lote Mañana' },
        { name: 'liters', label: 'Litros', type: 'number', required: true, placeholder: '12.5' },
        { name: 'shift', label: 'Jornada', type: 'text', required: true, placeholder: 'AM / PM' }
      ];
    case 'finance':
      return [
        { name: 'concept', label: 'Concepto', type: 'text', required: true, placeholder: 'Concentrado / Venta leche' },
        { name: 'amount_usd', label: 'Monto USD', type: 'number', required: true, placeholder: '100' },
        { name: 'entry_type', label: 'Tipo', type: 'text', required: true, placeholder: 'ingreso / gasto' }
      ];
    case 'paddocks':
      return [
        { name: 'name', label: 'Potrero', type: 'text', required: true, placeholder: 'Potrero 01' },
        { name: 'forage', label: 'Pasto / Forraje', type: 'text', required: true, placeholder: 'Massai / Cuba 22' },
        { name: 'status', label: 'Estado', type: 'text', required: true, placeholder: 'En descanso / Pastoreo' }
      ];
    default:
      return [
        { name: 'tag_code', label: 'Animal / Referencia', type: 'text', required: true, placeholder: 'SM-001' },
        { name: 'event_type', label: 'Evento', type: 'text', required: true, placeholder: 'Vacunación / Servicio' },
        { name: 'notes', label: 'Observaciones', type: 'text', required: false, placeholder: 'Detalle opcional' }
      ];
  }
}

function renderShell() {
  const currentModule = MODULES.find((m) => m.id === state.activeModule) || MODULES[0];
  const fields = getModuleFields(currentModule.id);
  const displayName = state.profile?.full_name || state.session?.user?.email || 'Usuario';
  const roleLabel = state.profile?.role_id || 'sin rol';

  appEl.innerHTML = `
    <section style="max-width:980px;margin:24px auto;padding:20px;background:#ffffff;border:1px solid #d1d5db;border-radius:12px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
        <div>
          <h2 style="margin:0;color:#14532d;">Finca San Mateo — ${currentModule.label}</h2>
          <small style="color:#4b5563;">Usuario: ${displayName} (${roleLabel})</small>
        </div>
        <button
          id="logout-btn"
          type="button"
          style="padding:8px 14px;background:#e5e7eb;color:#111827;border:none;border-radius:8px;cursor:pointer;font-weight:600;"
        >
          Cerrar sesión
        </button>
      </div>

      <nav style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px;">
        ${MODULES.map((m) => {
          const active = m.id === currentModule.id;
          return `
            <button
              type="button"
              data-module="${m.id}"
              style="padding:8px 14px;border-radius:8px;border:1px solid #166534;cursor:pointer;font-weight:600;background:${active ? '#166534' : '#ffffff'};color:${active ? '#ffffff' : '#166534'};"
            >
              ${m.label}
            </button>
          `;
        }).join('')}
      </nav>

      <form id="module-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;align-items:end;">
        ${fields
          .map(
            (f) => `
          <label style="display:flex;flex-direction:column;gap:4px;font-size:14px;font-weight:600;">
            ${f.label}
            <input
              name="${f.name}"
              type="${f.type}"
              step="${f.type === 'number' ? 'any' : ''}"
              ${f.required ? 'required' : ''}
              placeholder="${f.placeholder}"
              style="padding:10px;border:1px solid #9ca3af;border-radius:8px;"
            />
          </label>
        `
          )
          .join('')}
        <button
          id="save-record-btn"
          type="submit"
          style="padding:11px 16px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-weight:700;cursor:pointer;"
        >
          Guardar registro
        </button>
      </form>

      <div id="module-feedback" style="margin-top:16px;font-size:14px;color:#1f2937;">
        ${state.lastSyncMessage ? `<p style="margin:0;">${state.lastSyncMessage}</p>` : ''}
      </div>
    </section>
  `;

  document.querySelectorAll('[data-module]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeModule = btn.getAttribute('data-module') || 'herd';
      state.lastSyncMessage = '';
      renderShell();
    });
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    state.session = null;
    state.profile = null;
    renderLogin();
  });

  document.getElementById('module-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const payload = {
      created_by: state.session?.user?.id || null,
      created_at: new Date().toISOString()
    };

    for (const [key, value] of formData.entries()) {
      const trimmed = String(value).trim();
      if (trimmed === '') continue;
      const numeric = Number(trimmed);
      payload[key] =
        formEl.querySelector(`[name="${key}"]`)?.getAttribute('type') === 'number' &&
        !Number.isNaN(numeric)
          ? numeric
          : trimmed;
    }

    const feedbackEl = document.getElementById('module-feedback');

    if (!navigator.onLine) {
      await enqueueOperation({
        module: currentModule.id,
        table: currentModule.table,
        action: 'insert',
        payload
      });
      await refreshPendingCount();
      formEl.reset();
      if (feedbackEl) {
        feedbackEl.innerHTML =
          '<p style="margin:0;color:#92400e;font-weight:600;">Guardado en cola offline (IndexedDB). Se enviará al reconectar.</p>';
      }
      return;
    }

    try {
      const { error } = await supabase.from(currentModule.table).insert(payload);
      if (error) {
        throw new Error(error.message);
      }
      formEl.reset();
      if (feedbackEl) {
        feedbackEl.innerHTML =
          '<p style="margin:0;color:#166534;font-weight:600;">Registro guardado en Supabase.</p>';
      }
    } catch (err) {
      await enqueueOperation({
        module: currentModule.id,
        table: currentModule.table,
        action: 'insert',
        payload
      });
      await refreshPendingCount();
      formEl.reset();
      if (feedbackEl) {
        feedbackEl.innerHTML = `<p style="margin:0;color:#92400e;font-weight:600;">Sin respuesta remota (${err?.message || err}). Guardado en cola offline.</p>`;
      }
    }
  });
}

async function initApp() {
  setNetworkBadge();
  await refreshPendingCount();

  window.addEventListener('online', async () => {
    setNetworkBadge();
    await refreshPendingCount();
    if (state.session) {
      await syncPendingQueue();
    }
  });

  window.addEventListener('offline', () => {
    setNetworkBadge();
    refreshPendingCount();
  });

  syncBtnEl?.addEventListener('click', () => {
    syncPendingQueue();
  });

  supabase.auth.onAuthStateChange(async (_event, session) => {
    state.session = session;
    if (!session) {
      state.profile = null;
      renderLogin();
      return;
    }
    state.profile = await loadProfile(session.user.id);
    await refreshPendingCount();
    renderShell();
  });

  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data?.session) {
      renderLogin();
      return;
    }
    state.session = data.session;
    state.profile = await loadProfile(data.session.user.id);
    renderShell();
  } catch (err) {
    console.error('Error al inicializar sesión:', err);
    renderLogin('No se pudo verificar la sesión. Intenta ingresar manualmente.');
  }
}

initApp();
