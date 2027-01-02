import { supabase } from './core/supabaseClient.js';
import {
  enqueueOperation,
  getPendingOperations,
  syncOfflineQueue
} from './core/offlineQueue.js';
import {
  buildPermissionActor,
  canPerform,
  getModuleReadPermission,
  getModuleWritePermission
} from './core/permissions.js';
import { createAdminController } from './modules/admin.js';
import {
  getAnimalProfile,
  recordWeaning,
  setAnimalStatus,
  uploadAnimalPhoto
} from './modules/herd/herdService.js';
import { renderAnimalDrawer } from './modules/herd/herdView.js';
import {
  VACCINE_PROTOCOLS,
  classifyAnimalGroup,
  listHealthApplicationsByEvents,
  listHealthEvents,
  saveHealthRecord
} from './modules/health-reproduction/healthService.js';
import { renderHealthModule } from './modules/health-reproduction/healthView.js';

const HEALTH_EVENT_TYPES = [
  { value: 'visita_vet', label: 'Visita veterinaria' },
  { value: 'palpacion', label: 'Palpación' },
  { value: 'vacuna', label: 'Vacunación' },
  { value: 'tratamiento', label: 'Tratamiento' },
  { value: 'servicio', label: 'Servicio / Reproducción' }
];

const DEFAULT_CATEGORIES = [
  'Vaca en ordeño',
  'Novilla',
  'Maute',
  'Cría / Becerro',
  'Toro'
];

const CATEGORIES_STORAGE_KEY = 'sanmateo_animal_categories_v1';
const PREGNANCY_META_STORAGE_KEY = 'sanmateo_pregnancy_meta_v1';
const AUDIT_LOG_STORAGE_KEY = 'sanmateo_animal_audit_log_v1';
const GESTATION_DAYS = 283;
const ANIMAL_PHOTOS_BUCKET_BASE =
  'https://drsckrzbuwtfqayceqrd.supabase.co/storage/v1/object/public/animal-photos/';

const MODULES = [
  {
    id: 'herd',
    label: 'Rebaño',
    table: 'animals',
    searchKeys: ['code', 'name', 'category', 'breed', 'sex', 'status', 'reproductive_status', 'origin_type'],
    fields: [
      { name: 'code', label: 'Arete / ID *', type: 'text', required: true, placeholder: 'SM-015' },
      { name: 'name', label: 'Nombre *', type: 'text', required: false, placeholder: 'Lucera' },
      {
        name: 'origin_type',
        label: 'Origen en finca',
        type: 'select',
        required: true,
        options: [
          { value: 'born_on_farm', label: 'Nacimiento en finca' },
          { value: 'purchased', label: 'Compra' }
        ]
      },
      {
        name: 'sex',
        label: 'Sexo',
        type: 'select',
        required: true,
        options: [
          { value: 'F', label: 'Hembra (F)' },
          { value: 'M', label: 'Macho (M)' }
        ]
      },
      { name: 'category', label: 'Categoría', type: 'select-categories', required: true },
      { name: 'breed', label: 'Raza', type: 'text', required: false, placeholder: 'Girolando' },
      {
        name: 'reproductive_status',
        label: 'Estado Reprod.',
        type: 'select',
        required: false,
        options: [
          { value: 'vacia', label: 'Vacía' },
          { value: 'prenada', label: 'Preñada' },
          { value: 'lactando', label: 'Lactando' },
          { value: 'seca', label: 'Seca' },
          { value: 'no_aplica', label: 'No aplica' }
        ]
      },
      {
        name: 'pregnancy_months',
        label: 'Meses aprox. preñez',
        type: 'number',
        required: false,
        min: 0,
        max: 10,
        step: '0.5',
        placeholder: 'Ej. 4.5'
      },
      { name: 'birth_date', label: 'Fecha nacimiento', type: 'date', required: false },
      { name: 'birth_weight_kg', label: 'Peso nac. / inicial (kg)', type: 'number', required: false, placeholder: '35' },
      { name: 'acquisition_price_usd', label: 'Precio compra USD (si aplica)', type: 'number', required: false, placeholder: '0' },
      { name: 'dam_id', label: 'Madre (Arete / Genealogía)', type: 'search-animals', required: false, placeholder: 'Escribe arete o nombre...' },
      { name: 'sire_id', label: 'Padre (Arete / Genealogía)', type: 'search-animals', required: false, placeholder: 'Escribe arete o nombre...' },
      { name: 'photo_file', label: 'Foto del animal (opcional)', type: 'file', required: false, accept: 'image/*' }
    ]
  },
  {
    id: 'milk',
    label: 'Ordeño',
    table: 'milk_records',
    searchKeys: ['animal_id', 'milk_date', 'shift', 'notes', 'recorded_by'],
    fields: [
      { name: 'animal_id', label: 'Animal', type: 'select-animals', required: true },
      { name: 'milk_date', label: 'Fecha', type: 'date', required: true },
      { name: 'liters', label: 'Litros', type: 'number', required: true, placeholder: '12.5' },
      {
        name: 'shift',
        label: 'Jornada',
        type: 'select',
        required: true,
        options: [
          { value: 'AM', label: 'AM' },
          { value: 'PM', label: 'PM' }
        ]
      },
      { name: 'notes', label: 'Lote / Notas', type: 'text', required: false, placeholder: 'Lote diurno' }
    ]
  },
  {
    id: 'finance',
    label: 'Finanzas',
    table: 'finance_transactions',
    searchKeys: ['description', 'category', 'tx_type', 'payment_method'],
    fields: [
      { name: 'description', label: 'Descripción', type: 'text', required: true, placeholder: 'Mantenimiento / Venta leche' },
      { name: 'category', label: 'Categoría', type: 'text', required: true, placeholder: 'Concentrado / Taller' },
      { name: 'amount_usd', label: 'Monto USD', type: 'number', required: true, placeholder: '100' },
      {
        name: 'tx_type',
        label: 'Tipo',
        type: 'select',
        required: true,
        options: [
          { value: 'ingreso', label: 'Ingreso' },
          { value: 'egreso', label: 'Egreso' }
        ]
      }
    ]
  },
  {
    id: 'paddocks',
    label: 'Potreros',
    table: 'paddocks',
    searchKeys: ['name', 'forage_type', 'status', 'notes'],
    fields: [
      { name: 'name', label: 'Potrero', type: 'text', required: true, placeholder: 'Potrero 01' },
      { name: 'forage_type', label: 'Pasto / Forraje', type: 'text', required: false, placeholder: 'Massai / Cuba 22' },
      {
        name: 'status',
        label: 'Estado',
        type: 'select',
        required: true,
        options: [
          { value: 'descanso', label: 'Descanso' },
          { value: 'ocupado', label: 'Ocupado' },
          { value: 'mantenimiento', label: 'Mantenimiento' }
        ]
      }
    ]
  },
  {
    id: 'health',
    label: 'Salud y Reproducción',
    table: 'health_events',
    searchKeys: ['event_type', 'scope', 'product_name', 'vet_name', 'notes'],
    fields: []
  },
  {
    id: 'admin',
    label: 'Administración',
    table: null,
    adminOnly: true,
    fields: []
  }
];

const state = {
  session: null,
  profile: null,
  activeModule: 'herd',
  searchQuery: '',
  categoryFilter: '',
  onlyNearCalving: false,
  syncing: false,
  loadingData: false,
  lastSyncMessage: '',
  rowsByTable: {},
  tableErrors: {},
  animalsOptions: [],
  categories: loadLocalCategories(),
  pregnancyMeta: loadPregnancyMeta(),
  auditLogByAnimal: loadAuditLog(),
  showAddAnimalModal: false,
  selectedAnimalProfile: null,
  selectedAnimalTab: 'logbook',
  loadingAnimalProfile: false,
  editingAnimal: false,
  weaningDetail: null,
  lightboxPhoto: null,
  healthEvents: [],
  healthApplications: [],
  healthFormState: {
    eventType: 'vacuna',
    scope: 'animal',
    group: 'all',
    protocolId: VACCINE_PROTOCOLS[0].id,
    selectedAnimalIds: [],
    animalSearchQuery: '',
    extraMedications: [],
    eventTypeFilter: '',
    searchQuery: ''
  },
  kpis: {
    animalsCount: null,
    milkLiters: null,
    financeBalanceUsd: null
  },
  pendingOps: []
};

const pendingEventIdByClientId = new Map();

const appEl =
  document.getElementById('app') ||
  document.querySelector('main') ||
  document.body;
const pendingBadgeEl = document.getElementById('pending-count');
const statusBadgeEl = document.getElementById('net-status');
const syncBtnEl = document.getElementById('sync-now-btn');

const adminController = createAdminController({
  getState: () => state,
  setFeedback: (msg) => {
    state.lastSyncMessage = msg;
    const feedbackEl = document.getElementById('module-feedback');
    if (feedbackEl) {
      feedbackEl.innerHTML = `<p style="margin:0;font-weight:600;">${escapeHtml(msg)}</p>`;
    }
  },
  onRefreshAll: async (tableToLoad = 'animals') => {
    await refreshPendingCount();
    await loadCategories();
    await loadDashboardData(tableToLoad, { skipRender: true });
  },
  onClearOfflineDb: async () => {
    await deleteOfflineDatabase();
    pendingEventIdByClientId.clear();
    state.pendingOps = [];
    if (pendingBadgeEl) {
      pendingBadgeEl.textContent = 'Pendientes: 0';
    }
  }
});

function loadJsonStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function saveJsonStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignorar errores de almacenamiento local
  }
}

function loadPregnancyMeta() {
  const data = loadJsonStorage(PREGNANCY_META_STORAGE_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

function savePregnancyMeta(map) {
  saveJsonStorage(PREGNANCY_META_STORAGE_KEY, map);
}

function loadAuditLog() {
  const data = loadJsonStorage(AUDIT_LOG_STORAGE_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

function saveAuditLog(map) {
  saveJsonStorage(AUDIT_LOG_STORAGE_KEY, map);
}

function resolvePhotoUrlFromRecord(record) {
  if (!record) return null;
  if (typeof record === 'string') return record;
  const direct =
    record.photo_url ||
    record.public_url ||
    record.publicUrl ||
    record.url ||
    record.signedUrl ||
    record.image_url ||
    record.photoUrl ||
    null;
  if (direct) return direct;
  const storagePath = record.storage_path || record.path || null;
  if (storagePath) {
    return `${ANIMAL_PHOTOS_BUCKET_BASE}${String(storagePath).replace(/^animal-photos\//, '')}`;
  }
  return null;
}

function extractPhotoUrl(uploadResult) {
  return resolvePhotoUrlFromRecord(uploadResult);
}

function normalizePhotoKey(item) {
  if (!item) return '';
  const storagePath = String(item.storage_path || item.path || '')
    .replace(/^animal-photos\//, '')
    .trim()
    .toLowerCase();
  if (storagePath) return storagePath;

  const rawUrl = resolvePhotoUrlFromRecord(item) || '';
  if (rawUrl.startsWith('data:')) return rawUrl;
  const cleanUrl = rawUrl.split('?')[0].trim().toLowerCase();
  if (cleanUrl) return cleanUrl;

  return String(item.id || '').trim().toLowerCase();
}

function getAnimalKey(row) {
  return String(row?.id || row?.client_id || row?.code || '').trim();
}

function computeCalvingInfo(row) {
  if (!row || row.reproductive_status !== 'prenada') {
    return { isPregnant: false, daysLeft: null, estimatedDate: null, currentMonths: null };
  }

  if (row.expected_calving_date) {
    const targetMs = new Date(`${String(row.expected_calving_date).slice(0, 10)}T12:00:00.000Z`).getTime();
    if (Number.isFinite(targetMs)) {
      const daysLeft = Math.round((targetMs - Date.now()) / 86400000);
      const daysPregnantNow = Math.max(0, Math.min(10.5, (GESTATION_DAYS - daysLeft) / 30.4375));
      return {
        isPregnant: true,
        daysLeft,
        estimatedDate: String(row.expected_calving_date).slice(0, 10),
        currentMonths: Number(daysPregnantNow.toFixed(1))
      };
    }
  }

  const key = getAnimalKey(row);
  const meta = key ? state.pregnancyMeta[key] : null;
  const rawMonths = Number(row.pregnancy_months);

  let estimatedDateMs = null;
  if (meta?.estimated_calving_at) {
    const parsed = new Date(meta.estimated_calving_at).getTime();
    if (Number.isFinite(parsed)) estimatedDateMs = parsed;
  }

  if (estimatedDateMs === null && Number.isFinite(rawMonths) && rawMonths >= 0) {
    const baseMs = meta?.recorded_at
      ? new Date(meta.recorded_at).getTime()
      : row.updated_at
        ? new Date(row.updated_at).getTime()
        : row.created_at
          ? new Date(row.created_at).getTime()
          : Date.now();
    const elapsedDays = Math.max(0, (Date.now() - baseMs) / 86400000);
    const initialDaysPregnant = rawMonths * 30.4375;
    const remainingDays = GESTATION_DAYS - (initialDaysPregnant + elapsedDays);
    estimatedDateMs = Date.now() + remainingDays * 86400000;
  }

  if (estimatedDateMs === null) {
    return {
      isPregnant: true,
      daysLeft: null,
      estimatedDate: null,
      currentMonths: Number.isFinite(rawMonths) ? rawMonths : null
    };
  }

  const daysLeft = Math.round((estimatedDateMs - Date.now()) / 86400000);
  const daysPregnantNow = Math.max(0, Math.min(10.5, (GESTATION_DAYS - daysLeft) / 30.4375));
  const estimatedDate = new Date(estimatedDateMs).toISOString().slice(0, 10);

  return {
    isPregnant: true,
    daysLeft,
    estimatedDate,
    currentMonths: Number(daysPregnantNow.toFixed(1))
  };
}

function recordPregnancyMeta(animalIdOrRow, months) {
  const key = typeof animalIdOrRow === 'string' ? animalIdOrRow : getAnimalKey(animalIdOrRow);
  if (!key) return;
  const numMonths = Number(months);
  if (!Number.isFinite(numMonths) || numMonths < 0) {
    const next = { ...state.pregnancyMeta };
    delete next[key];
    state.pregnancyMeta = next;
    savePregnancyMeta(next);
    return;
  }
  const now = new Date();
  const remainingDays = Math.max(0, GESTATION_DAYS - numMonths * 30.4375);
  const estimatedCalvingAt = new Date(now.getTime() + remainingDays * 86400000).toISOString();
  const next = {
    ...state.pregnancyMeta,
    [key]: {
      initial_months: numMonths,
      recorded_at: now.toISOString(),
      estimated_calving_at: estimatedCalvingAt
    }
  };
  state.pregnancyMeta = next;
  savePregnancyMeta(next);
}

function clearPregnancyMeta(animalIdOrRow) {
  const key = typeof animalIdOrRow === 'string' ? animalIdOrRow : getAnimalKey(animalIdOrRow);
  if (!key || !state.pregnancyMeta[key]) return;
  const next = { ...state.pregnancyMeta };
  delete next[key];
  state.pregnancyMeta = next;
  savePregnancyMeta(next);
}

function isNearCalvingRow(row) {
  if (row?.reproductive_status !== 'prenada') return false;
  const info = computeCalvingInfo(row);
  if (info.daysLeft !== null && info.daysLeft <= 45) return true;
  const months = Number(row?.pregnancy_months);
  return Number.isFinite(months) && months >= 7.5;
}

function getCalvingSortRank(row) {
  if (row?.reproductive_status !== 'prenada') return 2;
  const info = computeCalvingInfo(row);
  if (info.daysLeft !== null && Number.isFinite(info.daysLeft)) {
    return 0;
  }
  return 1;
}

function appendAuditEntry(animalId, { title, details, eventAt, photoUrl = null, category = 'edición' }) {
  if (!animalId) return;
  const entry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    title: title || 'Ficha actualizada',
    details: details || '',
    photo_url: photoUrl || null,
    event_at: eventAt || new Date().toISOString()
  };
  const current = Array.isArray(state.auditLogByAnimal[animalId])
    ? state.auditLogByAnimal[animalId]
    : [];
  const updated = {
    ...state.auditLogByAnimal,
    [animalId]: [entry, ...current].slice(0, 50)
  };
  state.auditLogByAnimal = updated;
  saveAuditLog(updated);
  return entry;
}

function buildAnimalDiffSummary(beforeRow, afterPatch) {
  const fieldLabels = {
    code: 'Arete',
    name: 'Nombre',
    origin_type: 'Origen',
    sex: 'Sexo',
    category: 'Categoría',
    breed: 'Raza',
    reproductive_status: 'Estado reprod.',
    pregnancy_months: 'Meses preñez',
    birth_date: 'Fecha nac.',
    birth_weight_kg: 'Peso nac.',
    last_weight_kg: 'Último peso',
    acquisition_price_usd: 'Precio compra USD',
    dam_id: 'Madre',
    sire_id: 'Padre',
    status: 'Estado',
    current_photo_url: 'Foto perfil'
  };

  const changes = [];
  for (const [key, label] of Object.entries(fieldLabels)) {
    if (!(key in afterPatch)) continue;
    const oldVal = beforeRow?.[key] ?? null;
    const newVal = afterPatch[key] ?? null;
    if (String(oldVal ?? '') === String(newVal ?? '')) continue;
    changes.push(`${label}: "${oldVal ?? '—'}" → "${newVal ?? '—'}"`);
  }
  return changes;
}

async function persistAuditLogbookEntry(
  animalId,
  changes,
  actorId,
  { title = 'Cambios en ficha del animal', photoUrl = null, category = 'edición' } = {}
) {
  if (!animalId || (!changes.length && !photoUrl)) return;
  const details = changes.join(' · ') || 'Control fotográfico';
  const entry = appendAuditEntry(animalId, {
    category,
    title,
    details,
    photoUrl,
    eventAt: new Date().toISOString()
  });

  if (!navigator.onLine) return entry;

  try {
    const payload = {
      animal_id: animalId,
      category,
      title,
      details,
      event_at: entry.event_at,
      created_by: actorId || null
    };
    if (photoUrl && !photoUrl.startsWith('data:')) payload.photo_url = photoUrl;
    await supabase.from('animal_logbook').insert(payload);
  } catch {
    // Fallback silencioso si animal_logbook no existe en el esquema
  }
  return entry;
}

async function fetchAnimalHealthLogbook(animalId) {
  if (!animalId) return [];

  const typeLabels = {
    vacuna: 'Vacunación',
    palpacion: 'Palpación',
    servicio: 'Servicio / Reproducción',
    tratamiento: 'Tratamiento',
    visita_vet: 'Visita veterinaria'
  };

  const entries = [];
  const seenKeys = new Set();

  if (navigator.onLine) {
    try {
      const { data: apps, error: appsErr } = await supabase
        .from('health_applications')
        .select('*')
        .eq('animal_id', animalId)
        .order('created_at', { ascending: false });

      if (!appsErr && Array.isArray(apps) && apps.length > 0) {
        const eventIds = Array.from(new Set(apps.map((a) => a.event_id).filter(Boolean)));
        let eventsById = new Map();

        if (eventIds.length > 0) {
          const { data: events, error: evErr } = await supabase
            .from('health_events')
            .select('*')
            .in('id', eventIds);
          if (!evErr && Array.isArray(events)) {
            eventsById = new Map(events.map((e) => [String(e.id), e]));
          }
        }

        for (const app of apps) {
          const ev = eventsById.get(String(app.event_id)) || {};
          const baseTitle = typeLabels[ev.event_type] || ev.event_type || 'Evento sanitario';
          const urgTag = app.is_emergency || ev.is_emergency ? ' [URG]' : '';
          const product = ev.product_name || '';
          const dose = app.dose_applied || ev.dose_notes || '';
          const vet = ev.vet_name ? `Vet: ${ev.vet_name}` : '';
          const details = [product, dose, vet, app.observations || ev.notes]
            .filter(Boolean)
            .join(' · ');
          const eventAt = ev.event_date
            ? `${String(ev.event_date).slice(0, 10)}T12:00:00.000Z`
            : app.created_at;

          const dedupKey = app.client_id || `app-${app.id}`;
          if (seenKeys.has(dedupKey)) continue;
          seenKeys.add(dedupKey);

          entries.push({
            id: `health-app-${app.id}`,
            category: 'salud',
            title: `${baseTitle}${urgTag}`,
            details: details || 'Aplicación registrada',
            photo_url: resolvePhotoUrlFromRecord(app) || resolvePhotoUrlFromRecord(ev),
            event_at: eventAt
          });
        }
      }
    } catch {
      // Fallback a cola local
    }
  }

  const pendingEventByClientId = new Map(
    state.pendingOps
      .filter((op) => op.table === 'health_events' && op.payload?.client_id)
      .map((op) => [String(op.payload.client_id), op.payload])
  );

  for (const op of state.pendingOps) {
    if (op.table !== 'health_applications') continue;
    const payload = op.payload || {};
    if (String(payload.animal_id || '') !== String(animalId)) continue;

    const dedupKey = payload.client_id || `queue-${op.id}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    const ev = payload._pending_event_client_id
      ? pendingEventByClientId.get(String(payload._pending_event_client_id)) || {}
      : {};
    const baseTitle = typeLabels[ev.event_type] || ev.event_type || 'Evento sanitario';
    const urgTag = payload.is_emergency || ev.is_emergency ? ' [URG]' : '';
    const details = [
      ev.product_name || '',
      payload.dose_applied || ev.dose_notes || '',
      payload.observations || ev.notes || '',
      'Pendiente sync'
    ]
      .filter(Boolean)
      .join(' · ');

    entries.push({
      id: `health-queue-${op.id}`,
      category: 'salud',
      title: `${baseTitle}${urgTag}`,
      details,
      photo_url: resolvePhotoUrlFromRecord(payload) || resolvePhotoUrlFromRecord(ev),
      event_at: ev.event_date
        ? `${String(ev.event_date).slice(0, 10)}T12:00:00.000Z`
        : op.created_at || new Date().toISOString()
    });
  }

  return entries;
}

async function fetchAnimalPhotosRows(animalId) {
  if (!animalId || !navigator.onLine) return [];
  try {
    const { data, error } = await supabase
      .from('animal_photos')
      .select('id, client_id, animal_id, storage_path, public_url, taken_at, note, created_at')
      .eq('animal_id', animalId)
      .order('created_at', { ascending: false });
    if (error || !Array.isArray(data)) return [];
    return data;
  } catch {
    return [];
  }
}

function enrichProfileWithAudit(profile) {
  if (!profile?.animal?.id) return profile;
  const animalId = profile.animal.id;
  const localEntries = Array.isArray(state.auditLogByAnimal[animalId])
    ? state.auditLogByAnimal[animalId]
    : [];
  const remoteEntries = (Array.isArray(profile.logbook) ? profile.logbook : []).map((e) => ({
    ...e,
    photo_url: resolvePhotoUrlFromRecord(e)
  }));

  const seen = new Set(
    remoteEntries.map(
      (e) =>
        `${e.category || ''}|${e.title || ''}|${e.details || ''}|${String(e.event_at || '').slice(0, 16)}`
    )
  );
  const merged = [...remoteEntries];
  for (const le of localEntries) {
    const sig = `${le.category || ''}|${le.title || ''}|${le.details || ''}|${String(le.event_at || '').slice(0, 16)}`;
    if (!seen.has(sig)) {
      seen.add(sig);
      merged.push({
        ...le,
        photo_url: resolvePhotoUrlFromRecord(le)
      });
    }
  }
  merged.sort((a, b) => new Date(b.event_at || 0) - new Date(a.event_at || 0));

  const remotePhotos = (Array.isArray(profile.photos) ? profile.photos : []).map((p) => ({
    ...p,
    photo_url: resolvePhotoUrlFromRecord(p),
    note: p?.note || p?.caption || 'Foto del animal',
    created_at: p?.created_at || p?.taken_at || null
  }));

  const localPhotos = localEntries
    .map((e, idx) => ({
      id: e.id || `local-photo-${idx}`,
      photo_url: resolvePhotoUrlFromRecord(e),
      note: e.details || e.title || 'Control post-tratamiento',
      created_at: e.event_at
    }))
    .filter((p) => Boolean(p.photo_url));

  const seenPhotoKeys = new Set();
  const mergedPhotos = [];
  for (const p of [...remotePhotos, ...localPhotos]) {
    if (!p.photo_url) continue;
    const key = normalizePhotoKey(p);
    if (!key || seenPhotoKeys.has(key)) continue;
    seenPhotoKeys.add(key);
    mergedPhotos.push(p);
  }

  const calving = computeCalvingInfo(profile.animal);
  return {
    ...profile,
    animal: {
      ...profile.animal,
      estimated_calving_date: profile.animal.expected_calving_date || calving.estimatedDate,
      calving_days_left: calving.daysLeft
    },
    logbook: merged,
    photos: mergedPhotos
  };
}

function enhanceLogbookDrawerWithPhotos() {
  const profile = state.selectedAnimalProfile;
  if (!profile?.animal?.id) return;

  const animalId = profile.animal.id;
  const canWriteHerd = can('herd.write');
  const logbookEntries = Array.isArray(profile.logbook) ? profile.logbook : [];
  const profilePhotos = Array.isArray(profile.photos) ? profile.photos : [];

  const logPhotoEntries = logbookEntries
    .map((e) => ({ ...e, photo_url: resolvePhotoUrlFromRecord(e) }))
    .filter((e) => Boolean(e.photo_url));

  const seenKeys = new Set(logPhotoEntries.map((e) => normalizePhotoKey(e)).filter(Boolean));
  const extraGalleryEntries = profilePhotos
    .map((p) => ({
      id: p.id,
      storage_path: p.storage_path,
      title: 'Foto del animal',
      details: p.note || 'Foto registrada',
      photo_url: resolvePhotoUrlFromRecord(p)
    }))
    .filter((p) => {
      if (!p.photo_url) return false;
      const key = normalizePhotoKey(p);
      if (!key || seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

  const photoEntries = [...logPhotoEntries, ...extraGalleryEntries];

  const drawer = document.getElementById('herd-drawer');
  if (!drawer) return;

  const cardContainer =
    drawer.querySelector('div[style*="border: 2px solid"], div[style*="border:2px solid"]') ||
    drawer;

  if (state.selectedAnimalTab === 'logbook') {
    const oldStrip = document.getElementById('followup-photo-strip');
    if (oldStrip) oldStrip.remove();

    if (photoEntries.length) {
      const stripHtml = `
        <div id="followup-photo-strip" style="margin-top:12px;padding:10px;border:1px solid #d1d5db;border-radius:8px;background:#f8fafc;">
          <div style="font-size:12px;font-weight:700;color:#14532d;margin-bottom:8px;">
            Fotos de control post-tratamiento (${photoEntries.length})
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            ${photoEntries
              .map((entry) => {
                const caption = `${entry.title || 'Control'} — ${entry.details || ''}`;
                return `
                  <figure style="margin:0;width:120px;display:flex;flex-direction:column;gap:4px;">
                    <img
                      src="${escapeHtml(entry.photo_url)}"
                      alt="${escapeHtml(entry.title || 'Control')}"
                      data-logbook-photo-url="${escapeHtml(entry.photo_url)}"
                      data-logbook-photo-caption="${escapeHtml(caption)}"
                      title="Clic para ampliar"
                      style="width:120px;height:86px;object-fit:cover;border-radius:6px;border:1px solid #cbd5e1;cursor:zoom-in;"
                    />
                    <figcaption style="font-size:10.5px;color:#334155;line-height:1.25;">
                      ${escapeHtml(entry.details || entry.title || '')}
                    </figcaption>
                  </figure>
                `;
              })
              .join('')}
          </div>
        </div>
      `;
      cardContainer.insertAdjacentHTML('beforeend', stripHtml);
    }

    if (canWriteHerd && !document.getElementById('followup-photo-form')) {
      const formHtml = `
        <form
          id="followup-photo-form"
          style="margin-top:12px;padding:12px;border:1px solid #bbf7d0;border-radius:8px;background:#f0fdf4;display:flex;flex-wrap:wrap;gap:8px;align-items:end;"
        >
          <label style="flex:1;min-width:190px;display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#14532d;">
            Nota de control post-tratamiento
            <input
              name="followup_note"
              type="text"
              required
              placeholder="Ej. Día 2: bajó hinchazón en miembro delantero"
              style="padding:7px 9px;border:1px solid #86efac;border-radius:6px;background:#fff;"
            />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:700;color:#14532d;">
            Foto evolución
            <input
              name="followup_photo"
              type="file"
              accept="image/*"
              capture="environment"
              required
              style="padding:5px 7px;border:1px solid #86efac;border-radius:6px;background:#fff;font-size:11.5px;"
            />
          </label>
          <button
            type="submit"
            style="padding:8px 12px;background:#166534;color:#fff;border:none;border-radius:6px;font-weight:700;font-size:12px;cursor:pointer;"
          >
            + Guardar foto control
          </button>
        </form>
      `;
      cardContainer.insertAdjacentHTML('beforeend', formHtml);
    }
  }

  drawer.querySelectorAll('[data-logbook-photo-url]').forEach((img) => {
    img.addEventListener('click', async (e) => {
      e.stopPropagation();
      state.lightboxPhoto = {
        url: img.getAttribute('data-logbook-photo-url') || '',
        caption: img.getAttribute('data-logbook-photo-caption') || ''
      };
      await renderShell();
    });
  });

  const followupForm = document.getElementById('followup-photo-form');
  followupForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canWriteHerd) return;

    const fd = new FormData(e.currentTarget);
    const note = String(fd.get('followup_note') || '').trim();
    const file = fd.get('followup_photo');
    if (!(file instanceof File) || file.size === 0) return;

    if (!navigator.onLine) {
      state.lastSyncMessage = 'Sin conexión: sube la foto de control post-tratamiento al reconectar.';
      await renderShell();
      return;
    }

    try {
      const uploadRes = await uploadAnimalPhoto(supabase, {
        animalId,
        file,
        note: `Control post-tratamiento: ${note}`,
        actorId: state.session?.user?.id || null
      });
      const photoUrl = extractPhotoUrl(uploadRes);

      if (!photoUrl) {
        const reader = new FileReader();
        const dataUrl = await new Promise((resolve) => {
          reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });
        await persistAuditLogbookEntry(
          animalId,
          [note, 'Vista local (revisar bucket/URL pública)'],
          state.session?.user?.id || null,
          {
            title: 'Control post-tratamiento (foto)',
            photoUrl: dataUrl,
            category: 'salud'
          }
        );
        state.lastSyncMessage = 'Foto guardada en vista local; verifica el retorno de URL en uploadAnimalPhoto.';
      } else {
        await persistAuditLogbookEntry(
          animalId,
          [note],
          state.session?.user?.id || null,
          {
            title: 'Control post-tratamiento (foto)',
            photoUrl,
            category: 'salud'
          }
        );
        state.lastSyncMessage = 'Foto de control guardada en la bitácora.';
      }

      await openAnimalProfile(animalId, 'logbook');
    } catch (err) {
      state.lastSyncMessage = `No se pudo subir la foto de control: ${err?.message || err}`;
      await renderShell();
    }
  });
}

function loadLocalCategories() {
  const parsed = loadJsonStorage(CATEGORIES_STORAGE_KEY, DEFAULT_CATEGORIES);
  return Array.isArray(parsed) && parsed.length ? parsed : [...DEFAULT_CATEGORIES];
}

function saveLocalCategories(list) {
  saveJsonStorage(CATEGORIES_STORAGE_KEY, list);
}

async function loadCategories() {
  const local = loadLocalCategories();
  state.categories = local;
  if (!navigator.onLine) return local;

  try {
    const { data, error } = await supabase
      .from('animal_categories')
      .select('id, name, sort_order')
      .order('sort_order', { ascending: true })
      .order('name', { ascending: true });

    if (!error && Array.isArray(data) && data.length > 0) {
      const names = data.map((r) => String(r.name || '').trim()).filter(Boolean);
      state.categories = names;
      saveLocalCategories(names);
    }
  } catch {
    // Conserva locales
  }
  return state.categories;
}

async function addCategory(name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  if (!state.categories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
    state.categories = [...state.categories, clean];
    saveLocalCategories(state.categories);
  }
  if (navigator.onLine) {
    try {
      await supabase.from('animal_categories').upsert(
        { name: clean, sort_order: state.categories.length },
        { onConflict: 'name' }
      );
    } catch {}
  }
}

async function renameCategory(oldName, newName) {
  const cleanNew = String(newName || '').trim();
  if (!oldName || !cleanNew) return;
  state.categories = state.categories.map((c) => (c === oldName ? cleanNew : c));
  saveLocalCategories(state.categories);
  if (navigator.onLine) {
    try {
      await supabase.from('animal_categories').update({ name: cleanNew }).eq('name', oldName);
    } catch {}
  }
}

async function deleteCategory(name) {
  if (!name) return;
  state.categories = state.categories.filter((c) => c !== name);
  saveLocalCategories(state.categories);
  if (navigator.onLine) {
    try {
      await supabase.from('animal_categories').delete().eq('name', name);
    } catch {}
  }
}

function resolveAnimalIdFromInput(rawValue) {
  const val = String(rawValue || '').trim();
  if (!val) return null;

  const byId = state.animalsOptions.find((o) => String(o.id) === val);
  if (byId) return byId.id;

  const lower = val.toLowerCase();
  const byCode = state.animalsOptions.find(
    (o) => String(o.code || '').toLowerCase() === lower
  );
  if (byCode) return byCode.id;

  const byLabel = state.animalsOptions.find(
    (o) => String(o.label || '').toLowerCase() === lower
  );
  if (byLabel) return byLabel.id;

  const byPrefix = state.animalsOptions.find((o) =>
    lower.startsWith(`${String(o.code || '').toLowerCase()} `)
  );
  return byPrefix ? byPrefix.id : null;
}

function getActor() {
  return buildPermissionActor(state.session, state.profile);
}

function can(permission, extra = {}) {
  return canPerform(getActor(), permission, {
    isOnline: navigator.onLine,
    ...extra
  });
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatUsd(amount) {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return '—';
  const num = Number(amount);
  return num < 0 ? `-$${Math.abs(num).toFixed(2)}` : `$${num.toFixed(2)}`;
}

function normalizeSex(value) {
  const s = String(value ?? '').trim().toUpperCase();
  if (s.startsWith('M') || s.startsWith('MACH')) return 'M';
  return 'F';
}

function normalizeHealthEventType(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  const allowed = new Set(HEALTH_EVENT_TYPES.map((o) => o.value));
  if (allowed.has(raw)) return raw;
  if (raw.includes('vacun')) return 'vacuna';
  if (raw.includes('palp')) return 'palpacion';
  if (raw.includes('vet')) return 'visita_vet';
  if (raw.includes('serv') || raw.includes('reprod')) return 'servicio';
  return 'tratamiento';
}

function collectHealthMedications(formEl) {
  if (!formEl) return [];
  const items = [];
  const mainProduct = String(formEl.querySelector('[name="product_name"]')?.value || '').trim();
  const mainDose = String(formEl.querySelector('[name="dose_applied"]')?.value || '').trim();
  const mainMilk = Number(formEl.querySelector('[name="withdrawal_milk_days"]')?.value || 0);
  const mainMeat = Number(formEl.querySelector('[name="withdrawal_meat_days"]')?.value || 0);

  if (mainProduct || mainDose) {
    items.push({
      product: mainProduct,
      dose: mainDose,
      milkDays: Number.isFinite(mainMilk) ? mainMilk : 0,
      meatDays: Number.isFinite(mainMeat) ? mainMeat : 0
    });
  }

  formEl.querySelectorAll('[data-med-row]').forEach((row) => {
    const product = String(row.querySelector('[name="med_product"]')?.value || '').trim();
    const dose = String(row.querySelector('[name="med_dose"]')?.value || '').trim();
    const milkDays = Number(row.querySelector('[name="med_milk_days"]')?.value || 0);
    const meatDays = Number(row.querySelector('[name="med_meat_days"]')?.value || 0);
    if (product || dose) {
      items.push({
        product,
        dose,
        milkDays: Number.isFinite(milkDays) ? milkDays : 0,
        meatDays: Number.isFinite(meatDays) ? meatDays : 0
      });
    }
  });

  return items;
}

function normalizePayloadForTable(table, payload, userId) {
  const clean = { ...(payload || {}) };
  delete clean.tag_code;
  delete clean.forage;
  delete clean.photo_file;

  if (table === 'finance_transactions') {
    delete clean.created_by;
    return {
      ...clean,
      recorded_by: clean.recorded_by ?? userId ?? null,
      tx_date: clean.tx_date || todayIsoDate(),
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'milk_records') {
    delete clean.created_by;
    const shiftVal = String(clean.shift || 'AM').trim().toUpperCase();
    return {
      ...clean,
      milk_date: clean.milk_date || todayIsoDate(),
      shift: shiftVal === 'PM' ? 'PM' : 'AM',
      recorded_by: clean.recorded_by ?? userId ?? null,
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'animals') {
    const birthWeight =
      clean.birth_weight_kg !== undefined && clean.birth_weight_kg !== '' && clean.birth_weight_kg !== null
        ? Number(clean.birth_weight_kg)
        : null;
    const lastWeight =
      clean.last_weight_kg !== undefined && clean.last_weight_kg !== '' && clean.last_weight_kg !== null
        ? Number(clean.last_weight_kg)
        : null;
    const originType = clean.origin_type === 'purchased' ? 'purchased' : 'born_on_farm';
    const priceUsd =
      clean.acquisition_price_usd !== undefined && clean.acquisition_price_usd !== '' && clean.acquisition_price_usd !== null
        ? Number(clean.acquisition_price_usd)
        : null;
    const reproStatus = clean.reproductive_status || 'vacia';
    const rawMonths =
      clean.pregnancy_months !== undefined && clean.pregnancy_months !== '' && clean.pregnancy_months !== null
        ? Number(clean.pregnancy_months)
        : null;
    const pregnancyMonths =
      reproStatus === 'prenada' && Number.isFinite(rawMonths) && rawMonths >= 0
        ? Math.min(10, rawMonths)
        : null;

    return {
      ...clean,
      code: clean.code ? String(clean.code).trim().toUpperCase() : clean.code,
      name: clean.name || null,
      breed: clean.breed || null,
      sex: normalizeSex(clean.sex),
      status: clean.status || 'activo',
      reproductive_status: reproStatus,
      pregnancy_months: pregnancyMonths,
      birth_date: clean.birth_date || null,
      birth_weight_kg: Number.isFinite(birthWeight) ? birthWeight : null,
      last_weight_kg:
        Number.isFinite(lastWeight)
          ? lastWeight
          : Number.isFinite(birthWeight)
            ? birthWeight
            : null,
      last_weight_at:
        clean.last_weight_at ??
        (Number.isFinite(lastWeight) || Number.isFinite(birthWeight)
          ? new Date().toISOString()
          : null),
      origin_type: originType,
      acquisition_price_usd:
        originType === 'purchased' && Number.isFinite(priceUsd) ? priceUsd : null,
      dam_id: resolveAnimalIdFromInput(clean.dam_id),
      sire_id: resolveAnimalIdFromInput(clean.sire_id),
      client_id: clean.client_id || crypto.randomUUID(),
      created_by: clean.created_by ?? userId ?? null,
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'animal_weanings') {
    const allowedPriceTypes = new Set(['sold', 'estimated_market', 'internal_transfer']);
    const priceType = String(clean.price_type || 'estimated_market').trim();
    return {
      ...clean,
      weaning_date: clean.weaning_date || todayIsoDate(),
      price_type: allowedPriceTypes.has(priceType) ? priceType : 'estimated_market',
      client_id: clean.client_id || crypto.randomUUID(),
      created_by: clean.created_by ?? userId ?? null,
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'paddocks') {
    delete clean.created_by;
    delete clean.recorded_by;
    const allowedStatus = new Set(['ocupado', 'descanso', 'mantenimiento']);
    const statusVal = String(clean.status || 'descanso').trim().toLowerCase();
    return {
      ...clean,
      status: allowedStatus.has(statusVal) ? statusVal : 'descanso',
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'health_events') {
    const scopeMap = { lote: 'lot', general: 'lot', herd: 'lot', animal: 'animal', lot: 'lot' };
    const rawScope = String(clean.scope || 'lot').trim().toLowerCase();
    const normalizedScope = scopeMap[rawScope] || 'lot';
    return {
      ...clean,
      event_date: clean.event_date || todayIsoDate(),
      event_type: normalizeHealthEventType(clean.event_type),
      scope: normalizedScope,
      is_emergency: Boolean(clean.is_emergency),
      withdrawal_milk_days: Math.max(0, Number(clean.withdrawal_milk_days) || 0),
      withdrawal_meat_days: Math.max(0, Number(clean.withdrawal_meat_days) || 0),
      client_id: clean.client_id || crypto.randomUUID(),
      created_by: clean.created_by ?? userId ?? null,
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  if (table === 'health_applications') {
    return {
      ...clean,
      is_emergency: Boolean(clean.is_emergency),
      client_id: clean.client_id || crypto.randomUUID(),
      recorded_by: clean.recorded_by ?? userId ?? null,
      created_at: clean.created_at || new Date().toISOString()
    };
  }

  return clean;
}

function deleteOfflineDatabase(dbName = 'sanmateo_offline_db') {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(false);
      return;
    }
    const req = indexedDB.deleteDatabase(dbName);
    req.onsuccess = () => resolve(true);
    req.onerror = () => resolve(false);
    req.onblocked = () => resolve(false);
  });
}

function getVisibleModules() {
  const actor = getActor();
  const isAdmin = actor?.role_id === 'admin';
  return MODULES.filter((m) => {
    if (m.adminOnly) return isAdmin;
    const readPerm = getModuleReadPermission(m.id);
    return !readPerm || canPerform(actor, readPerm, { isOnline: navigator.onLine });
  });
}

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
    state.pendingOps = Array.isArray(queue) ? queue : [];
    if (pendingBadgeEl) {
      pendingBadgeEl.textContent = `Pendientes: ${state.pendingOps.length}`;
    }
    return state.pendingOps.length;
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
      .select('id, full_name, role_id, is_active, custom_permissions')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      console.warn('No se pudo cargar perfil:', error.message);
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

async function fetchTableRows(table) {
  const { data, error } = await supabase.from(table).select('*').limit(100);
  if (error) throw new Error(error.message);
  return Array.isArray(data) ? data : [];
}

async function loadDashboardData(activeTable, { skipRender = false } = {}) {
  state.loadingData = true;
  if (!skipRender) await renderShell();

  try {
    if (navigator.onLine) {
      await loadCategories();
      const results = await Promise.allSettled([
        fetchTableRows('animals'),
        fetchTableRows('milk_records'),
        fetchTableRows('finance_transactions'),
        activeTable &&
        activeTable !== 'animals' &&
        activeTable !== 'milk_records' &&
        activeTable !== 'finance_transactions' &&
        activeTable !== 'health_events'
          ? fetchTableRows(activeTable)
          : Promise.resolve(null)
      ]);

      const [animalsRes, milkRes, financeRes, activeRes] = results;

      if (animalsRes.status === 'fulfilled') {
        state.rowsByTable.animals = animalsRes.value;
        state.tableErrors.animals = '';
        state.kpis.animalsCount = animalsRes.value.length;
        state.animalsOptions = animalsRes.value.map((a) => ({
          id: a.id,
          code: a.code || '',
          sex: a.sex || '',
          category: a.category || '',
          status: a.status || 'activo',
          label: `${a.code || a.id}${a.name ? ` · ${a.name}` : ''}${a.category ? ` (${a.category})` : ''}`
        }));
      } else {
        state.tableErrors.animals = animalsRes.reason?.message || 'Error en animals';
      }

      if (milkRes.status === 'fulfilled') {
        state.rowsByTable.milk_records = milkRes.value;
        state.tableErrors.milk_records = '';
        state.kpis.milkLiters = milkRes.value.reduce((sum, row) => {
          if (row.is_discarded) return sum;
          const val = Number(row.liters ?? row.volume_liters ?? row.quantity ?? 0);
          return sum + (Number.isFinite(val) ? val : 0);
        }, 0);
      } else {
        state.tableErrors.milk_records = milkRes.reason?.message || 'Error en milk_records';
      }

      if (financeRes.status === 'fulfilled') {
        state.rowsByTable.finance_transactions = financeRes.value;
        state.tableErrors.finance_transactions = '';
        state.kpis.financeBalanceUsd = financeRes.value.reduce((sum, row) => {
          const amount = Number(row.amount_usd ?? row.amount ?? 0);
          if (!Number.isFinite(amount)) return sum;
          const kind = String(row.tx_type ?? row.entry_type ?? row.type ?? '').toLowerCase();
          if (kind.includes('gasto') || kind.includes('expense') || kind.includes('egreso')) {
            return sum - Math.abs(amount);
          }
          return sum + amount;
        }, 0);
      } else {
        state.tableErrors.finance_transactions =
          financeRes.reason?.message || 'Error en finance_transactions';
      }

      if (activeTable === 'health_events') {
        try {
          const evs = await listHealthEvents(supabase, { limit: 100 });
          state.healthEvents = evs;
          state.rowsByTable.health_events = evs;
          state.healthApplications = await listHealthApplicationsByEvents(
            supabase,
            evs.map((e) => e.id)
          );
          state.tableErrors.health_events = '';
        } catch (err) {
          state.tableErrors.health_events = err?.message || 'Error en health_events';
        }
      } else if (activeRes.status === 'fulfilled' && Array.isArray(activeRes.value)) {
        state.rowsByTable[activeTable] = activeRes.value;
        state.tableErrors[activeTable] = '';
      } else if (activeRes.status === 'rejected') {
        state.tableErrors[activeTable] = activeRes.reason?.message || `Error en ${activeTable}`;
      }
    }
  } finally {
    state.loadingData = false;
    if (!skipRender) await renderShell();
  }
}

async function insertOrUpsert(table, payload) {
  if (table === 'milk_records') {
    const { data, error } = await supabase
      .from(table)
      .upsert(payload, { onConflict: 'animal_id,milk_date,shift' })
      .select()
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data;
  }

  let { data, error } = await supabase.from(table).insert(payload).select().maybeSingle();
  if (error && table === 'animals' && /pregnancy_months/i.test(error.message || '')) {
    const fallback = { ...payload };
    delete fallback.pregnancy_months;
    const retry = await supabase.from(table).insert(fallback).select().maybeSingle();
    data = retry.data;
    error = retry.error;
  }
  if (error) throw new Error(error.message);
  return data;
}

async function executeOperation(op) {
  const { table, action, payload } = op;
  if (!table || !payload) throw new Error('Operación offline incompleta.');

  const rawPayload = { ...payload };
  const pendingEventClientId = rawPayload._pending_event_client_id || null;
  delete rawPayload._pending_event_client_id;

  const normalizedPayload = normalizePayloadForTable(
    table,
    rawPayload,
    state.session?.user?.id || null
  );

  if (table === 'milk_records' && !normalizedPayload.animal_id) {
    throw new Error('Falta animal_id en registro de ordeño.');
  }

  if (table === 'health_applications' && !normalizedPayload.event_id && pendingEventClientId) {
    const resolvedEventId = pendingEventIdByClientId.get(pendingEventClientId);
    if (resolvedEventId) {
      normalizedPayload.event_id = resolvedEventId;
    } else {
      const { data: evRow } = await supabase
        .from('health_events')
        .select('id')
        .eq('client_id', pendingEventClientId)
        .maybeSingle();
      if (evRow?.id) {
        normalizedPayload.event_id = evRow.id;
        pendingEventIdByClientId.set(pendingEventClientId, evRow.id);
      }
    }
  }

  if (action === 'upsert') {
    const { error } = await supabase.from(table).upsert(normalizedPayload);
    if (error) throw new Error(error.message);
    return;
  }

  if (action === 'update' && normalizedPayload.id) {
    const { id, ...rest } = normalizedPayload;
    let { error } = await supabase.from(table).update(rest).eq('id', id);
    if (error && table === 'animals' && /pregnancy_months/i.test(error.message || '')) {
      const fallback = { ...rest };
      delete fallback.pregnancy_months;
      const retry = await supabase.from(table).update(fallback).eq('id', id);
      error = retry.error;
    }
    if (error) throw new Error(error.message);
    return;
  }

  const created = await insertOrUpsert(table, normalizedPayload);
  if (table === 'health_events' && normalizedPayload.client_id && created?.id) {
    pendingEventIdByClientId.set(normalizedPayload.client_id, created.id);
  }
}

async function syncPendingQueue() {
  if (state.syncing) return;

  if (!navigator.onLine) {
    state.lastSyncMessage = 'Sin conexión: los registros siguen guardados en cola local.';
    if (state.session) await renderShell();
    return;
  }

  state.syncing = true;
  state.lastSyncMessage = 'Sincronizando pendientes...';
  if (state.session) await renderShell();

  try {
    pendingEventIdByClientId.clear();
    const result = await syncOfflineQueue(supabase, { execute: executeOperation });
    if (result.offline) {
      state.lastSyncMessage = 'Sin conexión: los registros siguen guardados en cola local.';
    } else if (result.synced === 0 && result.failed === 0) {
      state.lastSyncMessage = 'No hay operaciones pendientes por sincronizar.';
    } else if (result.failed === 0) {
      state.lastSyncMessage = `Sincronización completa: ${result.synced} registro(s) enviados.`;
    } else {
      state.lastSyncMessage = `Sincronizados: ${result.synced}. Con error: ${result.failed}.`;
    }
  } catch (err) {
    state.lastSyncMessage = `Error en sincronización: ${err?.message || err}`;
  } finally {
    state.syncing = false;
    await refreshPendingCount();
    const currentModule = MODULES.find((m) => m.id === state.activeModule) || MODULES[0];
    if (state.session) {
      await loadDashboardData(currentModule.table);
    }
  }
}

function getAnimalIdsForGroup(group) {
  const activeAnimals = (state.rowsByTable.animals || []).filter(
    (a) => (a.status || 'activo') === 'activo'
  );
  if (!group || group === 'all') return activeAnimals.map((a) => String(a.id));
  return activeAnimals
    .filter((a) => classifyAnimalGroup(a) === group)
    .map((a) => String(a.id));
}

function applyVaccineAutoselection(protocolId) {
  const protocol =
    VACCINE_PROTOCOLS.find((p) => p.id === protocolId) || VACCINE_PROTOCOLS[0];
  state.healthFormState.protocolId = protocol.id;
  state.healthFormState.group = protocol.targetGroup;
  state.healthFormState.scope = 'lot';
  state.healthFormState.selectedAnimalIds = getAnimalIdsForGroup(protocol.targetGroup);
}

async function buildWeaningDetail(targetId, weaningId = null, fallbackWeaning = null) {
  if (!targetId) return null;
  const profile = state.selectedAnimalProfile;
  const weaning =
    fallbackWeaning ||
    (profile?.weanings || []).find((w) =>
      weaningId ? String(w.id) === String(weaningId) : String(w.animal_id) === String(targetId)
    ) ||
    null;

  let animalRow =
    (profile?.offspring || []).find((c) => String(c.id) === String(targetId)) ||
    (profile?.animal && String(profile.animal.id) === String(targetId) ? profile.animal : null) ||
    (state.rowsByTable.animals || []).find((a) => String(a.id) === String(targetId)) ||
    null;

  if (!animalRow && navigator.onLine) {
    try {
      const { data } = await supabase.from('animals').select('*').eq('id', targetId).maybeSingle();
      animalRow = data || null;
    } catch {}
  }

  return {
    animal: animalRow || { id: targetId, code: weaning?.calf_code || targetId },
    weaning
  };
}

async function openAnimalProfile(animalId, tab = 'logbook') {
  if (!animalId) return;
  state.showAddAnimalModal = false;
  state.loadingAnimalProfile = true;
  state.selectedAnimalTab = tab;
  state.editingAnimal = false;
  state.weaningDetail = null;
  await renderShell();

  try {
    let rawProfile = null;
    try {
      rawProfile = await getAnimalProfile(supabase, animalId);
    } catch {
      const { data: animalRow } = await supabase
        .from('animals')
        .select('*')
        .eq('id', animalId)
        .maybeSingle();
      rawProfile = { animal: animalRow || { id: animalId }, logbook: [], photos: [], weanings: [], offspring: [] };
    }

    const [healthEntries, photoRows] = await Promise.all([
      fetchAnimalHealthLogbook(animalId),
      fetchAnimalPhotosRows(animalId)
    ]);

    const combinedPhotos = [
      ...(Array.isArray(rawProfile?.photos) ? rawProfile.photos : []),
      ...photoRows
    ];

    const photoMap = new Map();
    for (const p of combinedPhotos) {
      const key = normalizePhotoKey(p);
      if (!key) continue;
      if (!photoMap.has(key)) {
        photoMap.set(key, p);
      }
    }

    const mergedProfile = {
      ...rawProfile,
      logbook: [...(rawProfile?.logbook || []), ...healthEntries],
      photos: Array.from(photoMap.values())
    };
    state.selectedAnimalProfile = enrichProfileWithAudit(mergedProfile);
  } catch (err) {
    state.lastSyncMessage = `No se pudo cargar la bitácora: ${err?.message || err}`;
    state.selectedAnimalProfile = null;
  } finally {
    state.loadingAnimalProfile = false;
    await renderShell();
  }
}

function renderLightboxModal() {
  if (!state.lightboxPhoto?.url) return '';
  return `
    <div
      id="photo-lightbox"
      style="position:fixed;inset:0;background:rgba(15,23,42,0.84);z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;"
    >
      <div style="max-width:92vw;max-height:90vh;display:flex;flex-direction:column;gap:10px;align-items:center;">
        <img
          src="${escapeHtml(state.lightboxPhoto.url)}"
          alt="${escapeHtml(state.lightboxPhoto.caption || 'Foto del animal')}"
          style="max-width:92vw;max-height:78vh;object-fit:contain;border-radius:10px;background:#000;box-shadow:0 20px 50px rgba(0,0,0,0.5);"
        />
        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:center;color:#f8fafc;font-size:13px;">
          <span>${escapeHtml(state.lightboxPhoto.caption || '')}</span>
          <button
            id="close-lightbox-btn"
            type="button"
            style="padding:6px 14px;border:none;border-radius:8px;background:#ffffff;color:#0f172a;font-weight:700;cursor:pointer;"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderAddAnimalModal(currentModule, canWriteCurrent) {
  if (!state.showAddAnimalModal || currentModule.id !== 'herd' || !canWriteCurrent) {
    return '';
  }

  return `
    <div
      id="add-animal-modal"
      style="position:fixed;inset:0;background:rgba(15,23,42,0.68);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;"
    >
      <div
        style="width:100%;max-width:860px;max-height:90vh;overflow-y:auto;background:#ffffff;border-radius:12px;border:1px solid #cbd5e1;box-shadow:0 24px 60px rgba(15,23,42,0.35);padding:20px;"
      >
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px;border-bottom:1px solid #e5e7eb;padding-bottom:10px;">
          <div>
            <h3 style="margin:0;color:#14532d;">Nuevo animal — Finca San Mateo</h3>
            <small style="color:#6b7280;">Registra el animal sin perder tu posición en la tabla.</small>
          </div>
          <button
            id="close-add-animal-modal"
            type="button"
            aria-label="Cerrar"
            style="width:34px;height:34px;border:1px solid #cbd5e1;border-radius:8px;background:#ffffff;color:#111827;font-size:18px;font-weight:700;cursor:pointer;"
          >
            ×
          </button>
        </div>

        <form id="module-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px;align-items:end;">
          ${currentModule.fields
            .map(
              (f) => `
            <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
              ${escapeHtml(f.label)}
              ${renderFieldInput(f)}
            </label>
          `
            )
            .join('')}
          <div style="grid-column:1 / -1;display:flex;justify-content:flex-end;gap:8px;margin-top:6px;">
            <button
              id="cancel-add-animal-btn"
              type="button"
              style="padding:10px 14px;background:#f3f4f6;color:#111827;border:1px solid #d1d5db;border-radius:8px;font-weight:600;cursor:pointer;"
            >
              Cancelar
            </button>
            <button
              id="save-record-btn"
              type="submit"
              style="padding:10px 18px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-weight:700;cursor:pointer;"
            >
              Guardar registro
            </button>
          </div>
        </form>
      </div>
    </div>
  `;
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
            ? `<div style="padding:10px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;font-size:13px;">${escapeHtml(errorMsg)}</div>`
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
      const currentModule = MODULES.find((m) => m.id === state.activeModule) || MODULES[0];
      await loadDashboardData(currentModule.table);
    } catch (err) {
      renderLogin(err?.message || 'Error inesperado al iniciar sesión.');
    }
  });
}

function buildCombinedRows(currentModule) {
  if (!currentModule.table) return [];
  const remoteRows = Array.isArray(state.rowsByTable[currentModule.table])
    ? state.rowsByTable[currentModule.table].map((row) => ({
        ...row,
        _sync_status: 'Supabase'
      }))
    : [];

  const localPendingRows = state.pendingOps
    .filter((op) => op.table === currentModule.table)
    .map((op) => ({
      id: `queue-${op.id}`,
      ...(op.payload || {}),
      _sync_status: 'Pendiente sync'
    }));

  let combined = [...localPendingRows, ...remoteRows];

  if (currentModule.id === 'herd') {
    if (state.categoryFilter) {
      const targetCat = state.categoryFilter.toLowerCase();
      combined = combined.filter(
        (row) => String(row.category || '').trim().toLowerCase() === targetCat
      );
    }
    if (state.onlyNearCalving) {
      combined = combined.filter(isNearCalvingRow);
    }
  }

  const q = state.searchQuery.trim().toLowerCase();
  if (q) {
    combined = combined.filter((row) =>
      Object.values(row).some((val) => String(val ?? '').toLowerCase().includes(q))
    );
  }

  if (currentModule.id === 'herd') {
    combined = combined
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const rankA = getCalvingSortRank(a.row);
        const rankB = getCalvingSortRank(b.row);
        if (rankA !== rankB) return rankA - rankB;

        if (rankA === 0) {
          const daysA = computeCalvingInfo(a.row).daysLeft;
          const daysB = computeCalvingInfo(b.row).daysLeft;
          if (daysA !== daysB) return daysA - daysB;
        }

        if (rankA === 1) {
          const monthsA = Number(a.row.pregnancy_months ?? -1);
          const monthsB = Number(b.row.pregnancy_months ?? -1);
          if (monthsA !== monthsB) return monthsB - monthsA;
        }

        return a.index - b.index;
      })
      .map((entry) => entry.row);
  }

  return combined;
}

function bindTableRowEvents() {
  document.querySelectorAll('[data-open-animal]').forEach((btn) => {
    btn.onclick = async () => {
      const animalId = btn.getAttribute('data-open-animal');
      await openAnimalProfile(animalId, 'logbook');
    };
  });

  document.querySelectorAll('[data-lightbox-url]').forEach((img) => {
    img.onclick = async (e) => {
      e.stopPropagation();
      state.lightboxPhoto = {
        url: img.getAttribute('data-lightbox-url') || '',
        caption: img.getAttribute('data-lightbox-caption') || ''
      };
      await renderShell();
    };
  });
}

function refreshTableOnly(currentModule) {
  const rows = buildCombinedRows(currentModule);
  const countEl = document.getElementById('records-count-label');
  if (countEl) {
    countEl.textContent = `Registros (${rows.length})`;
  }
  const hostEl = document.getElementById('module-table-host');
  if (hostEl) {
    hostEl.innerHTML = renderTable(currentModule, rows);
    bindTableRowEvents();
  }
}

function renderTable(currentModule, rows) {
  const tableErr = state.tableErrors[currentModule.table];
  if (tableErr && rows.length === 0) {
    return `
      <div style="padding:14px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;font-size:13px;">
        No se pudo leer <strong>public.${escapeHtml(currentModule.table)}</strong>: ${escapeHtml(tableErr)}
      </div>
    `;
  }

  if (rows.length === 0) {
    return `
      <div style="padding:18px;text-align:center;color:#6b7280;background:#f9fafb;border:1px dashed #d1d5db;border-radius:8px;">
        No hay registros en <strong>${escapeHtml(currentModule.table)}</strong> que coincidan con el filtro.
      </div>
    `;
  }

  if (currentModule.id === 'herd') {
    return `
      <div style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead>
            <tr style="background:#f3f4f6;text-align:left;">
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Estado</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Animal</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Sexo / Categoría</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Reprod. / Origen</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Peso</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;text-align:right;">Bitácora</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((row) => {
                const isPending = row._sync_status === 'Pendiente sync';
                const canOpenProfile = !isPending && Boolean(row.id);
                const origin = row.origin_type === 'purchased' ? 'Compra' : 'Nacimiento';
                const weight = row.last_weight_kg ?? row.birth_weight_kg;
                const caption = `${row.code || ''}${row.name ? ` · ${row.name}` : ''}`;

                const calving = computeCalvingInfo(row);
                const isPregnant = row.reproductive_status === 'prenada';
                const isNearCalving = isNearCalvingRow(row);
                const isDryWindow =
                  isPregnant &&
                  !isNearCalving &&
                  ((calving.daysLeft !== null && calving.daysLeft <= 90) ||
                    (Number(row.pregnancy_months) >= 6 && Number(row.pregnancy_months) < 7.5));

                const reproBadgeStyle = isNearCalving
                  ? 'background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;'
                  : isDryWindow
                    ? 'background:#ffedd5;color:#9a3412;border:1px solid #fdba74;'
                    : isPregnant
                      ? 'background:#e0e7ff;color:#1e40af;border:1px solid #a5b4fc;'
                      : 'background:#f3f4f6;color:#374151;border:1px solid #e5e7eb;';

                const daysText =
                  calving.daysLeft === null
                    ? ''
                    : calving.daysLeft < 0
                      ? ` · Vencido +${Math.abs(calving.daysLeft)}d`
                      : calving.daysLeft === 0
                        ? ' · Parto hoy'
                        : ` · ~${calving.daysLeft}d`;

                const reproText = isNearCalving
                  ? `PRÓX. PARTO (${calving.currentMonths ?? row.pregnancy_months ?? '?'} m)${daysText}`
                  : isPregnant
                    ? `prenada (${calving.currentMonths ?? row.pregnancy_months ?? '?'} m)${daysText}`
                    : (row.reproductive_status || '—');

                const rowBg = isNearCalving ? '#fff7ed' : isPending ? '#fffbeb' : '#ffffff';
                const rowShadow = isNearCalving ? 'box-shadow:inset 4px 0 0 #dc2626;' : '';

                return `
                  <tr style="background:${rowBg};${rowShadow}">
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">
                      <span style="padding:2px 7px;border-radius:999px;font-weight:700;font-size:10.5px;background:${
                        isPending ? '#fef3c7' : '#dcfce7'
                      };color:${isPending ? '#92400e' : '#166534'};">${escapeHtml(row._sync_status)}</span>
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${
                          row.current_photo_url
                            ? `<img
                                src="${escapeHtml(row.current_photo_url)}"
                                alt="${escapeHtml(row.code || 'Animal')}"
                                data-lightbox-url="${escapeHtml(row.current_photo_url)}"
                                data-lightbox-caption="${escapeHtml(caption)}"
                                title="Clic para ver en grande"
                                style="width:34px;height:34px;object-fit:cover;border-radius:6px;border:1px solid #d1d5db;flex-shrink:0;cursor:zoom-in;"
                              />`
                            : ''
                        }
                        <div>
                          <div style="font-weight:700;color:#111827;">${escapeHtml(row.code || '—')}</div>
                          ${row.name ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(row.name)}</div>` : ''}
                        </div>
                      </div>
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;">
                      <div><strong>${escapeHtml(row.sex || '—')}</strong> · ${escapeHtml(row.category || '—')}</div>
                      ${row.breed ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(row.breed)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;">
                      <span style="display:inline-block;padding:2px 7px;border-radius:999px;font-size:11px;font-weight:700;${reproBadgeStyle}">
                        ${escapeHtml(reproText)}
                      </span>
                      <div style="font-size:11px;color:#6b7280;margin-top:2px;">
                        ${escapeHtml(origin)}${calving.estimatedDate ? ` · Est. ${escapeHtml(calving.estimatedDate)}` : ''}
                      </div>
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;white-space:nowrap;">
                      ${weight != null ? `${escapeHtml(weight)} kg` : '—'}
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;text-align:right;white-space:nowrap;">
                      ${
                        canOpenProfile
                          ? `<button type="button" data-open-animal="${escapeHtml(row.id)}" style="padding:4px 9px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:12px;font-weight:600;cursor:pointer;">Ver bitácora</button>`
                          : '<span style="color:#9ca3af;font-size:11px;">Pendiente</span>'
                      }
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  const preferredCols = ['_sync_status', ...currentModule.fields.map((f) => f.name), 'created_at'];
  const extraKeys = Object.keys(rows[0]).filter(
    (k) => !preferredCols.includes(k) && k !== 'created_by' && k !== 'recorded_by' && k !== 'id'
  );
  const columns = [...preferredCols, ...extraKeys.slice(0, 2)];

  return `
    <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;">
            ${columns
              .map(
                (col) =>
                  `<th style="padding:10px 12px;border-bottom:1px solid #e5e7eb;color:#111827;white-space:nowrap;">${escapeHtml(
                    col === '_sync_status' ? 'Estado' : col
                  )}</th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((row) => {
              const isPending = row._sync_status === 'Pendiente sync';
              return `
                <tr style="background:${isPending ? '#fffbeb' : '#ffffff'};">
                  ${columns
                    .map((col) => {
                      const val = row[col];
                      if (col === '_sync_status') {
                        return `<td style="padding:9px 12px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">
                          <span style="padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;background:${
                            isPending ? '#fef3c7' : '#dcfce7'
                          };color:${isPending ? '#92400e' : '#166534'};">${escapeHtml(val)}</span>
                        </td>`;
                      }
                      const formatted =
                        col === 'created_at' && val
                          ? new Date(val).toLocaleString('es-VE')
                          : val ?? '—';
                      return `<td style="padding:9px 12px;border-bottom:1px solid #f3f4f6;color:#374151;">${escapeHtml(formatted)}</td>`;
                    })
                    .join('')}
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}

function renderFieldInput(field) {
  if (field.type === 'file') {
    return `
      <input
        name="${field.name}"
        type="file"
        accept="${escapeHtml(field.accept || 'image/*')}"
        style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#ffffff;font-size:12px;"
      />
    `;
  }

  if (field.type === 'select-categories') {
    const cats = state.categories.length ? state.categories : DEFAULT_CATEGORIES;
    return `
      <select
        name="${field.name}"
        ${field.required ? 'required' : ''}
        style="padding:10px;border:1px solid #9ca3af;border-radius:8px;background:#ffffff;"
      >
        <option value="">Selecciona una categoría...</option>
        ${cats
          .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
          .join('')}
      </select>
    `;
  }

  if (field.type === 'search-animals') {
    return `
      <input
        name="${field.name}"
        type="text"
        list="animals-datalist"
        autocomplete="off"
        ${field.required ? 'required' : ''}
        placeholder="${escapeHtml(field.placeholder || 'Escribe el arete...')}"
        style="padding:10px;border:1px solid #9ca3af;border-radius:8px;background:#ffffff;"
      />
    `;
  }

  if (field.type === 'select-animals') {
    const opts = state.animalsOptions;
    return `
      <select
        name="${field.name}"
        ${field.required ? 'required' : ''}
        style="padding:10px;border:1px solid #9ca3af;border-radius:8px;background:#ffffff;"
      >
        <option value="">Selecciona un animal...</option>
        ${opts
          .map(
            (opt) =>
              `<option value="${escapeHtml(opt.id)}">${escapeHtml(opt.label)}</option>`
          )
          .join('')}
      </select>
    `;
  }

  if (field.type === 'select' && Array.isArray(field.options)) {
    return `
      <select
        name="${field.name}"
        ${field.required ? 'required' : ''}
        style="padding:10px;border:1px solid #9ca3af;border-radius:8px;background:#ffffff;"
      >
        ${field.options
          .map(
            (opt) =>
              `<option value="${escapeHtml(opt.value)}">${escapeHtml(opt.label)}</option>`
          )
          .join('')}
      </select>
    `;
  }

  const defaultValue = field.type === 'date' ? todayIsoDate() : '';
  const minAttr = field.min !== undefined ? `min="${escapeHtml(field.min)}"` : '';
  const maxAttr = field.max !== undefined ? `max="${escapeHtml(field.max)}"` : '';
  const stepAttr = field.type === 'number' ? `step="${escapeHtml(field.step || 'any')}"` : '';

  return `
    <input
      name="${field.name}"
      type="${field.type}"
      value="${escapeHtml(defaultValue)}"
      ${minAttr}
      ${maxAttr}
      ${stepAttr}
      ${field.required ? 'required' : ''}
      placeholder="${escapeHtml(field.placeholder || '')}"
      style="padding:10px;border:1px solid #9ca3af;border-radius:8px;"
    />
  `;
}

function renderCategoriesManager() {
  return `
    <section style="margin-top:20px;padding:16px;border:1px solid #d1d5db;border-radius:10px;background:#f9fafb;">
      <h3 style="margin:0 0 8px;color:#14532d;">Categorías de animales (desplegable en Rebaño)</h3>
      <form id="add-category-form" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
        <input
          id="new-category-name"
          type="text"
          required
          placeholder="Nueva categoría (ej. Vacona, Maute levante)"
          style="flex:1;min-width:220px;padding:9px 12px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
        />
        <button
          type="submit"
          style="padding:9px 14px;background:#166534;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;"
        >
          Agregar categoría
        </button>
      </form>
      <div style="display:flex;flex-direction:column;gap:8px;">
        ${state.categories
          .map(
            (cat, idx) => `
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:#fff;padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px;">
            <input
              type="text"
              data-category-input="${idx}"
              value="${escapeHtml(cat)}"
              style="flex:1;min-width:180px;padding:6px 10px;border:1px solid #cbd5e1;border-radius:6px;"
            />
            <button
              type="button"
              data-save-category="${escapeHtml(cat)}"
              data-category-idx="${idx}"
              style="padding:6px 10px;background:#ca8a04;color:#111827;border:none;border-radius:6px;font-weight:600;cursor:pointer;"
            >
              Guardar
            </button>
            <button
              type="button"
              data-delete-category="${escapeHtml(cat)}"
              style="padding:6px 10px;background:#fee2e2;color:#991b1b;border:1px solid #fecaca;border-radius:6px;font-weight:600;cursor:pointer;"
            >
              Quitar
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    </section>
  `;
}

function resetModuleFormDefaults(formEl) {
  formEl.reset();
  const dateInput = formEl.querySelector('input[type="date"]');
  if (dateInput) {
    dateInput.value = todayIsoDate();
  }
  syncPregnancyMonthsVisibility(formEl);
}

function syncPregnancyMonthsVisibility(formEl) {
  if (!formEl) return;
  const reproSelect = formEl.querySelector('[name="reproductive_status"]');
  const monthsInput = formEl.querySelector('[name="pregnancy_months"]');
  if (!reproSelect || !monthsInput) return;

  const isPregnant = reproSelect.value === 'prenada';
  const labelEl = monthsInput.closest('label');
  if (labelEl) {
    labelEl.style.opacity = isPregnant ? '1' : '0.55';
  }
  monthsInput.disabled = !isPregnant;
  if (!isPregnant) {
    monthsInput.value = '';
  }
}

async function renderShell() {
  const visibleModules = getVisibleModules();
  const currentModule =
    visibleModules.find((m) => m.id === state.activeModule) || visibleModules[0];
  state.activeModule = currentModule.id;

  const displayName = state.profile?.full_name || state.session?.user?.email || 'Usuario';
  const roleLabel = state.profile?.role_id || 'sin rol';
  const isAdminModule = currentModule.id === 'admin';
  const isHealthModule = currentModule.id === 'health';
  const rows = isAdminModule || isHealthModule ? [] : buildCombinedRows(currentModule);

  const nearCalvingCount =
    currentModule.id === 'herd'
      ? (state.rowsByTable.animals || []).filter(isNearCalvingRow).length
      : 0;

  const herdCategoryOptions =
    currentModule.id === 'herd'
      ? Array.from(
          new Set(
            [
              ...(state.categories || []),
              ...(state.rowsByTable.animals || []).map((r) => r.category),
              ...state.pendingOps
                .filter((op) => op.table === 'animals')
                .map((op) => op.payload?.category)
            ]
              .map((c) => String(c || '').trim())
              .filter(Boolean)
          )
        ).sort((a, b) => a.localeCompare(b, 'es'))
      : [];

  const writePerm = getModuleWritePermission(currentModule.id);
  const canWriteCurrent = !writePerm || can(writePerm);

  const animalsKpi = state.kpis.animalsCount ?? '—';
  const milkKpi =
    state.kpis.milkLiters === null ? '—' : `${state.kpis.milkLiters.toFixed(1)} L`;
  const financeKpi = formatUsd(state.kpis.financeBalanceUsd);
  const tableSubtitle = currentModule.table
    ? `Tabla: public.${escapeHtml(currentModule.table)}`
    : 'Control centralizado';

  const herdDrawerHtml =
    currentModule.id === 'herd'
      ? state.loadingAnimalProfile
        ? `
          <div style="position:fixed;inset:0;background:rgba(15,23,42,0.55);z-index:9100;display:flex;align-items:center;justify-content:center;padding:16px;">
            <div style="background:#ffffff;padding:18px 24px;border-radius:10px;font-weight:600;color:#14532d;box-shadow:0 20px 45px rgba(15,23,42,0.25);">
              Cargando bitácora del animal...
            </div>
          </div>
        `
        : state.selectedAnimalProfile
          ? `
            <div
              id="herd-drawer-modal"
              style="position:fixed;inset:0;background:rgba(15,23,42,0.68);z-index:9100;display:flex;align-items:center;justify-content:center;padding:16px;"
            >
              <div
                id="herd-drawer"
                style="width:100%;max-width:960px;max-height:90vh;overflow-y:auto;background:#ffffff;border-radius:12px;border:1px solid #cbd5e1;box-shadow:0 24px 60px rgba(15,23,42,0.35);padding:18px;"
              >
                ${renderAnimalDrawer(state.selectedAnimalProfile, {
                  activeTab: state.selectedAnimalTab,
                  canWrite: can('herd.write'),
                  isEditing: state.editingAnimal,
                  categories: state.categories,
                  animalsOptions: state.animalsOptions,
                  weaningDetail: state.weaningDetail
                })}
              </div>
            </div>
          `
          : ''
      : '';

  const addAnimalModalHtml = renderAddAnimalModal(currentModule, canWriteCurrent);

  const healthHtml = isHealthModule
    ? renderHealthModule({
        animals: (state.rowsByTable.animals || []).filter(
          (a) => (a.status || 'activo') === 'activo'
        ),
        events: state.healthEvents,
        applications: state.healthApplications,
        canWrite: canWriteCurrent,
        selectedEventType: state.healthFormState.eventType,
        selectedScope: state.healthFormState.scope,
        selectedGroup: state.healthFormState.group,
        selectedProtocolId: state.healthFormState.protocolId,
        selectedAnimalIds: state.healthFormState.selectedAnimalIds,
        animalSearchQuery: state.healthFormState.animalSearchQuery,
        extraMedications: state.healthFormState.extraMedications,
        eventTypeFilter: state.healthFormState.eventTypeFilter,
        searchQuery: state.healthFormState.searchQuery,
        todayDate: todayIsoDate()
      })
    : '';

  appEl.innerHTML = `
    <datalist id="animals-datalist">
      ${state.animalsOptions
        .map(
          (opt) =>
            `<option value="${escapeHtml(opt.code || opt.id)}" label="${escapeHtml(opt.label)}"></option>`
        )
        .join('')}
    </datalist>

    <section style="max-width:1120px;margin:24px auto;padding:20px;background:#ffffff;border:1px solid #d1d5db;border-radius:12px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px;">
        <div>
          <h2 style="margin:0;color:#14532d;">Finca San Mateo — ${escapeHtml(currentModule.label)}</h2>
          <small style="color:#4b5563;">Usuario: ${escapeHtml(displayName)} (${escapeHtml(roleLabel)}) · ${tableSubtitle}</small>
        </div>
        <div style="display:flex;gap:8px;">
          <button
            id="refresh-data-btn"
            type="button"
            style="padding:8px 12px;background:#f3f4f6;color:#111827;border:1px solid #d1d5db;border-radius:8px;cursor:pointer;font-weight:600;"
          >
            ${state.loadingData ? 'Cargando...' : 'Actualizar'}
          </button>
          <button
            id="logout-btn"
            type="button"
            style="padding:8px 14px;background:#e5e7eb;color:#111827;border:none;border-radius:8px;cursor:pointer;font-weight:600;"
          >
            Cerrar sesión
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:18px;">
        <div style="padding:14px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;">
          <div style="font-size:12px;color:#4b5563;font-weight:600;">Rebaño registrado</div>
          <div style="font-size:22px;font-weight:800;color:#14532d;margin-top:4px;">${escapeHtml(animalsKpi)}</div>
        </div>
        <div style="padding:14px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;">
          <div style="font-size:12px;color:#4b5563;font-weight:600;">Leche acumulada</div>
          <div style="font-size:22px;font-weight:800;color:#14532d;margin-top:4px;">${escapeHtml(milkKpi)}</div>
        </div>
        <div style="padding:14px;border:1px solid #e5e7eb;border-radius:10px;background:#f9fafb;">
          <div style="font-size:12px;color:#4b5563;font-weight:600;">Balance USD</div>
          <div style="font-size:22px;font-weight:800;color:#14532d;margin-top:4px;">${escapeHtml(financeKpi)}</div>
        </div>
        <div style="padding:14px;border:1px solid #e5e7eb;border-radius:10px;background:#fffbeb;">
          <div style="font-size:12px;color:#92400e;font-weight:600;">Cola offline</div>
          <div style="font-size:22px;font-weight:800;color:#92400e;margin-top:4px;">${state.pendingOps.length}</div>
        </div>
      </div>

      <nav style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px;">
        ${visibleModules.map((m) => {
          const active = m.id === currentModule.id;
          return `
            <button
              type="button"
              data-module="${m.id}"
              style="padding:8px 14px;border-radius:8px;border:1px solid #166534;cursor:pointer;font-weight:600;background:${
                active ? '#166534' : '#ffffff'
              };color:${active ? '#ffffff' : '#166534'};"
            >
              ${escapeHtml(m.label)}
            </button>
          `;
        }).join('')}
      </nav>

      <div id="module-feedback" style="margin-bottom:14px;font-size:14px;color:#1f2937;">
        ${state.lastSyncMessage ? `<p style="margin:0;font-weight:600;">${escapeHtml(state.lastSyncMessage)}</p>` : ''}
      </div>

      ${
        isAdminModule
          ? `<div id="admin-mount"></div>${renderCategoriesManager()}`
          : isHealthModule
            ? `${
                !canWriteCurrent
                  ? `<div style="padding:10px 12px;margin-bottom:14px;background:#f3f4f6;color:#4b5563;border-radius:8px;font-size:13px;">Modo lectura para tu rol en <strong>${escapeHtml(currentModule.label)}</strong>.</div>`
                  : ''
              }${healthHtml}`
            : `
            ${
              currentModule.id !== 'herd' && canWriteCurrent
                ? `
                  <form id="module-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;align-items:end;margin-bottom:16px;">
                    ${currentModule.fields
                      .map(
                        (f) => `
                      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
                        ${escapeHtml(f.label)}
                        ${renderFieldInput(f)}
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
                `
                : !canWriteCurrent
                  ? `<div style="padding:10px 12px;margin-bottom:14px;background:#f3f4f6;color:#4b5563;border-radius:8px;font-size:13px;">Modo lectura para tu rol en <strong>${escapeHtml(currentModule.label)}</strong>.</div>`
                  : ''
            }

            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                <strong id="records-count-label" style="color:#111827;">Registros (${rows.length})</strong>
                ${
                  currentModule.id === 'herd'
                    ? `<button
                        id="toggle-near-calving-btn"
                        type="button"
                        style="padding:4px 10px;border-radius:999px;border:1px solid #dc2626;font-size:12px;font-weight:700;cursor:pointer;background:${
                          state.onlyNearCalving ? '#dc2626' : '#fef2f2'
                        };color:${state.onlyNearCalving ? '#ffffff' : '#991b1b'};"
                      >
                        Próximas a parto (${nearCalvingCount})
                      </button>`
                    : ''
                }
              </div>
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;">
                ${
                  currentModule.id === 'herd' && canWriteCurrent
                    ? `<button
                        id="open-add-animal-modal-btn"
                        type="button"
                        style="padding:8px 14px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-size:13px;font-weight:700;cursor:pointer;"
                      >
                        + Nuevo animal
                      </button>`
                    : ''
                }
                ${
                  currentModule.id === 'herd'
                    ? `<select
                        id="category-filter"
                        aria-label="Filtrar por categoría"
                        style="min-width:185px;padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;font-size:13px;background:#ffffff;color:#111827;"
                      >
                        <option value="">Todas las categorías</option>
                        ${herdCategoryOptions
                          .map(
                            (cat) =>
                              `<option value="${escapeHtml(cat)}" ${
                                state.categoryFilter.toLowerCase() === cat.toLowerCase() ? 'selected' : ''
                              }>${escapeHtml(cat)}</option>`
                          )
                          .join('')}
                      </select>`
                    : ''
                }
                <input
                  id="table-search"
                  type="search"
                  value="${escapeHtml(state.searchQuery)}"
                  placeholder="Buscar en ${escapeHtml(currentModule.label)}..."
                  style="min-width:240px;padding:8px 12px;border:1px solid #9ca3af;border-radius:8px;font-size:13px;"
                />
              </div>
            </div>

            <div id="module-table-host">
              ${renderTable(currentModule, rows)}
            </div>
            ${addAnimalModalHtml}
            ${herdDrawerHtml}
          `
      }
    </section>

    ${renderLightboxModal()}
  `;

  if (currentModule.id === 'herd') {
    enhanceLogbookDrawerWithPhotos();
  }

  bindTableRowEvents();

  document.getElementById('open-add-animal-modal-btn')?.addEventListener('click', async () => {
    state.showAddAnimalModal = true;
    await renderShell();
  });

  document.getElementById('close-add-animal-modal')?.addEventListener('click', async () => {
    state.showAddAnimalModal = false;
    await renderShell();
  });

  document.getElementById('cancel-add-animal-btn')?.addEventListener('click', async () => {
    state.showAddAnimalModal = false;
    await renderShell();
  });

  document.getElementById('add-animal-modal')?.addEventListener('click', async (e) => {
    if (e.target.id === 'add-animal-modal') {
      state.showAddAnimalModal = false;
      await renderShell();
    }
  });

  document.getElementById('herd-drawer-modal')?.addEventListener('click', async (e) => {
    if (e.target.id === 'herd-drawer-modal') {
      state.selectedAnimalProfile = null;
      state.editingAnimal = false;
      state.weaningDetail = null;
      await renderShell();
    }
  });

  const moduleFormEl = document.getElementById('module-form');
  if (moduleFormEl && currentModule.id === 'herd') {
    syncPregnancyMonthsVisibility(moduleFormEl);
    moduleFormEl
      .querySelector('[name="reproductive_status"]')
      ?.addEventListener('change', () => syncPregnancyMonthsVisibility(moduleFormEl));
  }

  document.getElementById('toggle-near-calving-btn')?.addEventListener('click', async () => {
    state.onlyNearCalving = !state.onlyNearCalving;
    await renderShell();
  });

  document.getElementById('category-filter')?.addEventListener('change', (e) => {
    state.categoryFilter = e.target.value || '';
    refreshTableOnly(currentModule);
  });

  document.getElementById('photo-lightbox')?.addEventListener('click', async (e) => {
    if (e.target.id === 'photo-lightbox' || e.target.id === 'close-lightbox-btn') {
      state.lightboxPhoto = null;
      await renderShell();
    }
  });

  document.querySelectorAll('[data-module]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.activeModule = btn.getAttribute('data-module') || 'herd';
      state.categoryFilter = '';
      state.onlyNearCalving = false;
      state.showAddAnimalModal = false;
      state.selectedAnimalProfile = null;
      state.editingAnimal = false;
      state.weaningDetail = null;
      state.lastSyncMessage = '';
      const nextMod = getVisibleModules().find((m) => m.id === state.activeModule) || MODULES[0];
      if (nextMod.id === 'admin') {
        await renderShell();
        return;
      }
      if (nextMod.id === 'health' && state.healthFormState.eventType === 'vacuna' && !state.healthFormState.selectedAnimalIds.length) {
        applyVaccineAutoselection(state.healthFormState.protocolId);
      }
      await loadDashboardData(nextMod.table);
    });
  });

  document.getElementById('refresh-data-btn')?.addEventListener('click', async () => {
    await refreshPendingCount();
    if (currentModule.id === 'admin') {
      await loadCategories();
      await adminController.loadAdminData();
      await renderShell();
      return;
    }
    await loadDashboardData(currentModule.table);
    if (state.selectedAnimalProfile?.animal?.id) {
      await openAnimalProfile(state.selectedAnimalProfile.animal.id, state.selectedAnimalTab);
    }
  });

  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    await supabase.auth.signOut();
    state.session = null;
    state.profile = null;
    state.categoryFilter = '';
    state.onlyNearCalving = false;
    state.showAddAnimalModal = false;
    state.selectedAnimalProfile = null;
    state.editingAnimal = false;
    state.weaningDetail = null;
    state.lightboxPhoto = null;
    renderLogin();
  });

  if (isAdminModule) {
    const adminMount = document.getElementById('admin-mount');
    if (adminMount) {
      await adminController.loadAdminData();
      adminController.render(adminMount);
    }

    document.getElementById('add-category-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = document.getElementById('new-category-name');
      const val = input?.value?.trim() || '';
      if (!val) return;
      await addCategory(val);
      state.lastSyncMessage = `Categoría "${val}" agregada.`;
      await renderShell();
    });

    document.querySelectorAll('[data-save-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const oldName = btn.getAttribute('data-save-category') || '';
        const idx = btn.getAttribute('data-category-idx');
        const input = document.querySelector(`[data-category-input="${idx}"]`);
        const newName = input?.value?.trim() || '';
        if (!newName) return;
        await renameCategory(oldName, newName);
        state.lastSyncMessage = `Categoría actualizada a "${newName}".`;
        await renderShell();
      });
    });

    document.querySelectorAll('[data-delete-category]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-delete-category') || '';
        await deleteCategory(name);
        state.lastSyncMessage = `Categoría "${name}" eliminada.`;
        await renderShell();
      });
    });

    return;
  }

  if (isHealthModule) {
    document.getElementById('health-event-type')?.addEventListener('change', async (e) => {
      const nextType = e.target.value || 'vacuna';
      state.healthFormState.eventType = nextType;
      if (nextType === 'vacuna') {
        applyVaccineAutoselection(state.healthFormState.protocolId);
      }
      await renderShell();
    });

    document.getElementById('health-scope')?.addEventListener('change', async (e) => {
      state.healthFormState.scope = e.target.value || 'animal';
      await renderShell();
    });

    document.querySelectorAll('[data-health-group]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const grp = btn.getAttribute('data-health-group') || 'all';
        state.healthFormState.group = grp;
        state.healthFormState.selectedAnimalIds = getAnimalIdsForGroup(grp);
        await renderShell();
      });
    });

    document.getElementById('health-vaccine-protocol')?.addEventListener('change', async (e) => {
      const protoId = e.target.value || VACCINE_PROTOCOLS[0].id;
      applyVaccineAutoselection(protoId);
      await renderShell();
    });

    const animalSearchInput = document.getElementById('health-animal-search');
    if (animalSearchInput) {
      let composingAnimals = false;
      const filterAnimalCards = () => {
        const q = (animalSearchInput.value || '').trim().toLowerCase();
        state.healthFormState.animalSearchQuery = animalSearchInput.value || '';
        document.querySelectorAll('[data-health-animal-card]').forEach((card) => {
          const text = (card.getAttribute('data-search-text') || '').toLowerCase();
          card.style.display = !q || text.includes(q) ? 'flex' : 'none';
        });
      };
      animalSearchInput.addEventListener('compositionstart', () => {
        composingAnimals = true;
      });
      animalSearchInput.addEventListener('compositionend', () => {
        composingAnimals = false;
        filterAnimalCards();
      });
      animalSearchInput.addEventListener('input', () => {
        if (!composingAnimals) filterAnimalCards();
      });
    }

    document.getElementById('health-add-med-btn')?.addEventListener('click', async () => {
      const form = document.getElementById('health-event-form');
      const meds = collectHealthMedications(form);
      state.healthFormState.extraMedications = [
        ...meds.slice(1),
        { product: '', dose: '', milkDays: 0, meatDays: 0 }
      ];
      await renderShell();
    });

    document.querySelectorAll('[data-remove-med-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const idx = Number(btn.getAttribute('data-remove-med-idx'));
        const form = document.getElementById('health-event-form');
        const meds = collectHealthMedications(form);
        state.healthFormState.extraMedications = meds
          .slice(1)
          .filter((_, i) => i !== idx);
        await renderShell();
      });
    });

    document.getElementById('health-select-group-btn')?.addEventListener('click', async () => {
      state.healthFormState.selectedAnimalIds = getAnimalIdsForGroup(state.healthFormState.group);
      await renderShell();
    });

    document.getElementById('health-clear-selection-btn')?.addEventListener('click', async () => {
      state.healthFormState.selectedAnimalIds = [];
      await renderShell();
    });

    document.querySelectorAll('[data-health-animal-id]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = String(chk.getAttribute('data-health-animal-id') || '');
        const current = new Set((state.healthFormState.selectedAnimalIds || []).map(String));
        if (chk.checked) current.add(id);
        else current.delete(id);
        state.healthFormState.selectedAnimalIds = Array.from(current);
        const countEl = document.getElementById('health-selected-count');
        if (countEl) countEl.textContent = String(state.healthFormState.selectedAnimalIds.length);
      });
    });

    document.getElementById('health-type-filter')?.addEventListener('change', async (e) => {
      state.healthFormState.eventTypeFilter = e.target.value || '';
      await renderShell();
    });

    document.getElementById('health-search')?.addEventListener('input', (e) => {
      state.healthFormState.searchQuery = e.target.value || '';
      renderShell();
    });

    document.getElementById('health-event-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!canWriteCurrent) {
        state.lastSyncMessage = 'No tienes permiso para guardar eventos sanitarios.';
        await renderShell();
        return;
      }

      const fd = new FormData(e.currentTarget);
      const checkedIds = Array.from(
        document.querySelectorAll('[data-health-animal-id]:checked')
      ).map((el) => String(el.getAttribute('data-health-animal-id') || ''));

      const animalIds = checkedIds.length
        ? checkedIds
        : state.healthFormState.selectedAnimalIds;

      const eventType = String(fd.get('event_type') || state.healthFormState.eventType || 'vacuna');
      const scope = String(fd.get('scope') || (animalIds.length > 1 ? 'lot' : 'animal'));
      const eventDate = String(fd.get('event_date') || todayIsoDate());
      const vetName = String(fd.get('vet_name') || '').trim() || null;

      const meds = collectHealthMedications(e.currentTarget);
      const productName =
        meds.length > 0
          ? meds.map((m) => m.product || 'Medicamento').join(' + ')
          : String(fd.get('product_name') || '').trim() || null;
      const doseApplied =
        meds.length > 0
          ? meds
              .map((m) =>
                m.product && m.dose ? `${m.product}: ${m.dose}` : m.dose || ''
              )
              .filter(Boolean)
              .join(' | ') || null
          : String(fd.get('dose_applied') || '').trim() || null;
      const withdrawalMilkDays = Math.max(
        Number(fd.get('withdrawal_milk_days') || 0),
        ...meds.map((m) => m.milkDays || 0)
      );
      const withdrawalMeatDays = Math.max(
        Number(fd.get('withdrawal_meat_days') || 0),
        ...meds.map((m) => m.meatDays || 0)
      );

      const isEmergency = fd.get('is_emergency') === '1';
      const palpationResult = String(fd.get('palpation_result') || '').trim() || null;
      const gestationRaw = String(fd.get('gestation_months') || '').trim();
      const gestationMonths = gestationRaw === '' ? null : Number(gestationRaw);
      const expectedCalvingDate = String(fd.get('expected_calving_date') || '').trim() || null;

      const baseNotes = String(fd.get('notes') || '').trim();
      const medsSummary =
        meds.length > 1
          ? `Meds: ${meds
              .map((m) => `${m.product || 'Med'}${m.dose ? ` (${m.dose})` : ''}`)
              .join('; ')}`
          : '';
      const notes = [baseNotes, medsSummary].filter(Boolean).join(' · ') || null;

      const photoFile = fd.get('photo_file');
      const hasHealthPhoto = photoFile instanceof File && photoFile.size > 0;

      try {
        const res = await saveHealthRecord(supabase, {
          eventType,
          scope,
          eventDate,
          vetName,
          productName,
          doseNotes: doseApplied,
          doseApplied,
          isEmergency,
          withdrawalMilkDays,
          withdrawalMeatDays,
          notes,
          animalIds,
          palpationResult,
          gestationMonths,
          expectedCalvingDate,
          actorId: state.session?.user?.id || null,
          channel: 'web',
          isOnline: navigator.onLine
        });

        let photoWarning = '';
        if (hasHealthPhoto && navigator.onLine && animalIds.length) {
          for (const aid of animalIds) {
            try {
              const uploadRes = await uploadAnimalPhoto(supabase, {
                animalId: aid,
                file: photoFile,
                note: `Control ${eventType}${productName ? ` · ${productName}` : ''}`,
                actorId: state.session?.user?.id || null
              });
              const photoUrl = extractPhotoUrl(uploadRes);
              await persistAuditLogbookEntry(
                aid,
                [productName, doseApplied, notes].filter(Boolean),
                state.session?.user?.id || null,
                {
                  title: `Control fotográfico · ${eventType}`,
                  photoUrl,
                  category: 'salud'
                }
              );
            } catch (photoErr) {
              photoWarning = ` (foto no subida: ${photoErr?.message || photoErr})`;
            }
          }
        } else if (hasHealthPhoto && !navigator.onLine) {
          photoWarning = ' (foto no subida offline; súbela en bitácora al reconectar)';
        }

        await refreshPendingCount();
        state.healthFormState.selectedAnimalIds = [];
        state.healthFormState.extraMedications = [];
        state.lastSyncMessage = res.queued
          ? `Evento sanitario (${animalIds.length} animal(es)) guardado en cola offline.${photoWarning}`
          : `Evento sanitario guardado en Supabase (${animalIds.length} aplicación(es)).${photoWarning}`;
        await loadDashboardData('health_events');
      } catch (err) {
        state.lastSyncMessage = `Error al guardar evento sanitario: ${err?.message || err}`;
        await renderShell();
      }
    });

    return;
  }

  document.querySelectorAll('[data-set-profile-photo]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!can('herd.write')) return;
      const beforeAnimal = state.selectedAnimalProfile?.animal || {};
      const animalId = beforeAnimal.id;
      const photoUrl = btn.getAttribute('data-set-profile-photo');
      if (!animalId || !photoUrl) return;

      if (!navigator.onLine) {
        await enqueueOperation({
          module: 'herd',
          table: 'animals',
          action: 'update',
          payload: { id: animalId, current_photo_url: photoUrl }
        });
        await persistAuditLogbookEntry(
          animalId,
          [`Foto perfil: "${beforeAnimal.current_photo_url || '—'}" → "${photoUrl}"`],
          state.session?.user?.id || null
        );
        await refreshPendingCount();
        state.lastSyncMessage = 'Cambio de foto de perfil en cola offline.';
        await renderShell();
        return;
      }

      const { error } = await supabase
        .from('animals')
        .update({ current_photo_url: photoUrl })
        .eq('id', animalId);

      if (error) {
        state.lastSyncMessage = `No se pudo cambiar la foto de perfil: ${error.message}`;
        await renderShell();
        return;
      }

      await persistAuditLogbookEntry(
        animalId,
        [`Foto perfil: "${beforeAnimal.current_photo_url || '—'}" → "${photoUrl}"`],
        state.session?.user?.id || null
      );
      state.lastSyncMessage = 'Foto de perfil actualizada y registrada en bitácora.';
      await loadDashboardData('animals', { skipRender: true });
      await openAnimalProfile(animalId, 'photos');
    });
  });

  document.querySelector('[data-edit-animal]')?.addEventListener('click', async () => {
    state.editingAnimal = !state.editingAnimal;
    await renderShell();
  });

  const editAnimalForm = document.getElementById('edit-animal-form');
  if (editAnimalForm) {
    const syncEditMonths = () => syncPregnancyMonthsVisibility(editAnimalForm);
    syncEditMonths();
    editAnimalForm
      .querySelector('[name="reproductive_status"]')
      ?.addEventListener('change', syncEditMonths);
  }

  editAnimalForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!can('herd.write')) {
      state.lastSyncMessage = 'No tienes permiso para editar animales.';
      await renderShell();
      return;
    }
    const beforeAnimal = state.selectedAnimalProfile?.animal || {};
    const animalId = beforeAnimal.id;
    if (!animalId) return;

    const fd = new FormData(e.currentTarget);
    const photoFile = fd.get('photo_file');
    const hasNewPhoto = photoFile instanceof File && photoFile.size > 0;

    const raw = {};
    for (const [k, v] of fd.entries()) {
      if (k === 'photo_file') continue;
      const trimmed = String(v).trim();
      if (trimmed === '') {
        raw[k] = null;
      } else if (
        ['birth_weight_kg', 'last_weight_kg', 'acquisition_price_usd', 'pregnancy_months'].includes(k)
      ) {
        const num = Number(trimmed);
        raw[k] = Number.isFinite(num) ? num : null;
      } else {
        raw[k] = trimmed;
      }
    }

    const patch = normalizePayloadForTable(
      'animals',
      { ...raw, id: animalId },
      state.session?.user?.id || null
    );
    delete patch.created_at;
    delete patch.created_by;
    delete patch.client_id;
    delete patch.id;

    const diffChanges = buildAnimalDiffSummary(beforeAnimal, patch);
    if (hasNewPhoto) {
      diffChanges.push(`Foto galería: nueva (${photoFile.name})`);
    }

    if (patch.reproductive_status === 'prenada' && patch.pregnancy_months != null) {
      recordPregnancyMeta(animalId, patch.pregnancy_months);
    } else if (patch.reproductive_status && patch.reproductive_status !== 'prenada') {
      clearPregnancyMeta(animalId);
    }

    if (!navigator.onLine) {
      await enqueueOperation({
        module: 'herd',
        table: 'animals',
        action: 'update',
        payload: { id: animalId, ...patch }
      });
      if (diffChanges.length) {
        await persistAuditLogbookEntry(animalId, diffChanges, state.session?.user?.id || null);
      }
      await refreshPendingCount();
      state.editingAnimal = false;
      state.lastSyncMessage = hasNewPhoto
        ? 'Cambios y bitácora en cola offline. Sube la foto nueva al reconectar.'
        : 'Cambios y bitácora guardados en cola offline.';
      await renderShell();
      return;
    }

    try {
      let { error } = await supabase.from('animals').update(patch).eq('id', animalId);
      if (error && /pregnancy_months/i.test(error.message || '')) {
        const fallback = { ...patch };
        delete fallback.pregnancy_months;
        const retry = await supabase.from('animals').update(fallback).eq('id', animalId);
        error = retry.error;
      }
      if (error) throw new Error(error.message);

      let photoWarning = '';
      if (hasNewPhoto) {
        try {
          await uploadAnimalPhoto(supabase, {
            animalId,
            file: photoFile,
            note: 'Foto agregada desde ficha',
            actorId: state.session?.user?.id || null
          });
        } catch (photoErr) {
          photoWarning = ` (foto no subida: ${photoErr?.message || photoErr})`;
        }
      }

      if (diffChanges.length) {
        await persistAuditLogbookEntry(animalId, diffChanges, state.session?.user?.id || null);
      }

      state.editingAnimal = false;
      state.lastSyncMessage = diffChanges.length
        ? `Animal actualizado y guardado en bitácora.${photoWarning}`
        : `Animal actualizado.${photoWarning}`;
      await loadDashboardData('animals', { skipRender: true });
      await openAnimalProfile(animalId, 'logbook');
    } catch (err) {
      state.lastSyncMessage = `Error al actualizar: ${err?.message || err}`;
      await renderShell();
    }
  });

  document.getElementById('close-herd-drawer')?.addEventListener('click', async () => {
    state.selectedAnimalProfile = null;
    state.editingAnimal = false;
    state.weaningDetail = null;
    await renderShell();
  });

  document.querySelectorAll('[data-herd-tab]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      state.selectedAnimalTab = btn.getAttribute('data-herd-tab') || 'logbook';
      state.weaningDetail = null;
      await renderShell();
    });
  });

  document.querySelectorAll('[data-select-calf-wean]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const form = document.getElementById('weaning-form');
      if (!form) return;
      const targetInput = form.querySelector('[name="target_animal_id"]');
      const daysInput = form.querySelector('[name="weaning_age_days"]');
      const weightInput = form.querySelector('[name="weaning_weight_kg"]');

      if (targetInput) targetInput.value = btn.getAttribute('data-select-calf-wean') || '';
      const days = btn.getAttribute('data-calf-days');
      const weight = btn.getAttribute('data-calf-weight');
      if (daysInput && days !== null && days !== '') daysInput.value = days;
      if (weightInput && weight !== null && weight !== '') weightInput.value = weight;
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  });

  document.querySelectorAll('[data-view-weaning-animal]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const targetId = btn.getAttribute('data-view-weaning-animal');
      const weaningId = btn.getAttribute('data-view-weaning-id');
      if (!targetId) return;

      state.weaningDetail = await buildWeaningDetail(targetId, weaningId);
      await renderShell();
      document
        .querySelector('[data-close-weaning-detail]')
        ?.parentElement?.parentElement?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  document.querySelector('[data-close-weaning-detail]')?.addEventListener('click', async () => {
    state.weaningDetail = null;
    await renderShell();
  });

  document.getElementById('weaning-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!can('herd.write')) {
      state.lastSyncMessage = 'No tienes permiso para registrar destetes.';
      await renderShell();
      return;
    }
    const animalId = state.selectedAnimalProfile?.animal?.id;
    if (!animalId) return;

    const fd = new FormData(e.currentTarget);
    const targetAnimalId = String(fd.get('target_animal_id') || animalId);
    const ageRaw = String(fd.get('weaning_age_days') ?? '').trim();
    const weightRaw = String(fd.get('weaning_weight_kg') ?? '').trim();
    const priceRaw = String(fd.get('price_usd') ?? '').trim();
    const destinationLot = String(fd.get('destination_lot') ?? '').trim() || null;
    const notes = String(fd.get('notes') ?? '').trim() || null;

    try {
      const createdWeaning = await recordWeaning(supabase, {
        animalId: targetAnimalId,
        weaningDate: String(fd.get('weaning_date') || todayIsoDate()),
        weaningAgeDays: ageRaw === '' ? null : Number(ageRaw),
        weaningWeightKg: weightRaw === '' ? null : Number(weightRaw),
        priceUsd: priceRaw === '' ? null : Number(priceRaw),
        priceType: String(fd.get('price_type') || 'estimated_market'),
        destinationLot,
        notes,
        actorId: state.session?.user?.id || null,
        channel: 'web',
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      state.lastSyncMessage = navigator.onLine
        ? 'Destete guardado en Supabase.'
        : 'Destete guardado en cola offline.';
      await loadDashboardData('animals', { skipRender: true });
      await openAnimalProfile(animalId, 'weaning');
      state.weaningDetail = await buildWeaningDetail(
        targetAnimalId,
        createdWeaning?.id || null,
        createdWeaning && typeof createdWeaning === 'object' && createdWeaning.weaning_date
          ? createdWeaning
          : null
      );
      await renderShell();
    } catch (err) {
      state.lastSyncMessage = `Error al guardar destete: ${err?.message || err}`;
      await renderShell();
      document.getElementById('module-feedback')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  document.querySelectorAll('[data-animal-status]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!can('herd.write')) return;
      const beforeAnimal = state.selectedAnimalProfile?.animal || {};
      const animalId = beforeAnimal.id;
      const nextStatus = btn.getAttribute('data-animal-status');
      if (!animalId || !nextStatus) return;

      await setAnimalStatus(supabase, {
        animalId,
        status: nextStatus,
        isOnline: navigator.onLine
      });
      if (beforeAnimal.status !== nextStatus) {
        await persistAuditLogbookEntry(
          animalId,
          [`Estado: "${beforeAnimal.status || 'activo'}" → "${nextStatus}"`],
          state.session?.user?.id || null
        );
      }
      await refreshPendingCount();
      await loadDashboardData('animals', { skipRender: true });
      await openAnimalProfile(animalId, state.selectedAnimalTab);
    });
  });

  const searchInput = document.getElementById('table-search');
  if (searchInput) {
    let isComposing = false;

    searchInput.addEventListener('compositionstart', () => {
      isComposing = true;
    });

    searchInput.addEventListener('compositionend', (e) => {
      isComposing = false;
      state.searchQuery = e.target.value || '';
      refreshTableOnly(currentModule);
    });

    searchInput.addEventListener('input', (e) => {
      if (isComposing) return;
      state.searchQuery = e.target.value || '';
      refreshTableOnly(currentModule);
    });
  }

  document.getElementById('module-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!canWriteCurrent) {
      state.lastSyncMessage = 'No tienes permiso para guardar registros en este módulo.';
      await renderShell();
      return;
    }

    const formEl = e.currentTarget;
    const formData = new FormData(formEl);
    const rawPayload = {};

    for (const [key, value] of formData.entries()) {
      if (value instanceof File) continue;
      const trimmed = String(value).trim();
      if (trimmed === '') continue;
      const isNumber = formEl.querySelector(`[name="${key}"]`)?.getAttribute('type') === 'number';
      const numeric = Number(trimmed);
      rawPayload[key] = isNumber && !Number.isNaN(numeric) ? numeric : trimmed;
    }

    const photoInput = formEl.querySelector('input[type="file"][name="photo_file"]');
    const photoFile = photoInput?.files?.[0] || null;

    const payload = normalizePayloadForTable(
      currentModule.table,
      rawPayload,
      state.session?.user?.id || null
    );

    if (!navigator.onLine) {
      await enqueueOperation({
        module: currentModule.id,
        table: currentModule.table,
        action: 'insert',
        payload
      });
      if (currentModule.table === 'animals' && payload.reproductive_status === 'prenada' && payload.pregnancy_months != null) {
        recordPregnancyMeta(payload.client_id, payload.pregnancy_months);
      }
      await refreshPendingCount();
      resetModuleFormDefaults(formEl);
      state.showAddAnimalModal = false;
      const photoNote =
        currentModule.table === 'animals' && photoFile
          ? ' La foto no se guarda en cola offline; súbela al reconectar.'
          : '';
      state.lastSyncMessage = `Guardado en cola offline (IndexedDB). Aparece como Pendiente sync.${photoNote}`;
      await renderShell();
      return;
    }

    try {
      const createdRecord = await insertOrUpsert(currentModule.table, payload);
      if (currentModule.table === 'animals' && createdRecord?.id) {
        if (payload.reproductive_status === 'prenada' && payload.pregnancy_months != null) {
          recordPregnancyMeta(createdRecord.id, payload.pregnancy_months);
        }
        appendAuditEntry(createdRecord.id, {
          title: 'Registro inicial del animal',
          details: `Arete ${createdRecord.code || payload.code || ''} · Categoría ${createdRecord.category || payload.category || '—'}`,
          eventAt: createdRecord.created_at || new Date().toISOString()
        });
      }

      let photoWarning = '';
      if (currentModule.table === 'animals' && photoFile && createdRecord?.id) {
        try {
          await uploadAnimalPhoto(supabase, {
            animalId: createdRecord.id,
            file: photoFile,
            note: 'Foto inicial al registrar',
            actorId: state.session?.user?.id || null
          });
        } catch (photoErr) {
          photoWarning = ` (foto no subida: ${photoErr?.message || photoErr})`;
        }
      }

      resetModuleFormDefaults(formEl);
      state.showAddAnimalModal = false;
      state.lastSyncMessage = `Registro guardado en Supabase.${photoWarning}`;
      await loadDashboardData(currentModule.table);
    } catch (err) {
      await enqueueOperation({
        module: currentModule.id,
        table: currentModule.table,
        action: 'insert',
        payload
      });
      if (currentModule.table === 'animals' && payload.reproductive_status === 'prenada' && payload.pregnancy_months != null) {
        recordPregnancyMeta(payload.client_id, payload.pregnancy_months);
      }
      await refreshPendingCount();
      resetModuleFormDefaults(formEl);
      state.showAddAnimalModal = false;
      const photoNote =
        currentModule.table === 'animals' && photoFile
          ? ' La foto no se guardó en cola offline; súbela al reconectar.'
          : '';
      state.lastSyncMessage = `Sin respuesta remota (${err?.message || err}). Guardado en cola offline.${photoNote}`;
      await renderShell();
    }
  });
}

async function initApp() {
  setNetworkBadge();
  await loadCategories();
  await refreshPendingCount();

  window.addEventListener('keydown', async (e) => {
    if (e.key !== 'Escape' || !state.session) return;
    if (state.lightboxPhoto) {
      state.lightboxPhoto = null;
      await renderShell();
      return;
    }
    if (state.selectedAnimalProfile) {
      state.selectedAnimalProfile = null;
      state.editingAnimal = false;
      state.weaningDetail = null;
      await renderShell();
      return;
    }
    if (state.showAddAnimalModal) {
      state.showAddAnimalModal = false;
      await renderShell();
    }
  });

  window.addEventListener('online', async () => {
    setNetworkBadge();
    await syncPendingQueue();
  });

  window.addEventListener('offline', async () => {
    setNetworkBadge();
    state.lastSyncMessage = 'Sin conexión: los nuevos registros irán a la cola offline.';
    if (state.session) await renderShell();
  });

  syncBtnEl?.addEventListener('click', async () => {
    await syncPendingQueue();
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
    const currentModule = MODULES.find((m) => m.id === state.activeModule) || MODULES[0];
    await loadDashboardData(currentModule.table);
  });

  const { data } = await supabase.auth.getSession();
  if (!data?.session) {
    renderLogin();
    return;
  }

  state.session = data.session;
  state.profile = await loadProfile(data.session.user.id);
  const currentModule = MODULES.find((m) => m.id === state.activeModule) || MODULES[0];
  await loadDashboardData(currentModule.table);
}

initApp();
