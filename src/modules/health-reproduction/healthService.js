import { enqueueOperation } from '../../core/offlineQueue.js';

export const GESTATION_DAYS = 283;

export const VACCINE_PROTOCOLS = [
  {
    id: 'aftosa_vacas',
    label: 'Fiebre Aftosa (Vacas / Ordeño)',
    targetGroup: 'cow',
    productName: 'Vacuna Antiaftosa Oleosa',
    doseNotes: '2 mL SC / IM por animal',
    withdrawalMilkDays: 0,
    withdrawalMeatDays: 30
  },
  {
    id: 'reproductiva_toros',
    label: 'Reproductiva / IBR-DVB-Lepto (Toros)',
    targetGroup: 'bull',
    productName: 'Vacuna Reproductiva Bovina',
    doseNotes: '5 mL IM por animal',
    withdrawalMilkDays: 0,
    withdrawalMeatDays: 21
  },
  {
    id: 'clostridiales_novillos',
    label: 'Triple / Clostridiales (Novillos / Novillas)',
    targetGroup: 'heifer_steer',
    productName: 'Bacterina Clostridial Polivalente',
    doseNotes: '5 mL SC por animal',
    withdrawalMilkDays: 0,
    withdrawalMeatDays: 21
  },
  {
    id: 'neumo_crias',
    label: 'Neumoenteritis / Refuerzo (Becerras / Becerros)',
    targetGroup: 'calf',
    productName: 'Vacuna Neumoentérica Bovina',
    doseNotes: '2 mL SC por animal',
    withdrawalMilkDays: 0,
    withdrawalMeatDays: 21
  }
];

export function classifyAnimalGroup(animal = {}) {
  const cat = String(animal.category || '').toLowerCase();
  const sex = String(animal.sex || '').toUpperCase();

  if (
    cat.includes('cría') ||
    cat.includes('cria') ||
    cat.includes('becerr') ||
    cat.includes('terner')
  ) {
    return 'calf';
  }
  if (cat.includes('toro') || (sex === 'M' && !cat.includes('novill') && !cat.includes('maut'))) {
    return 'bull';
  }
  if (
    cat.includes('novill') ||
    cat.includes('maut') ||
    cat.includes('levante') ||
    cat.includes('vacona')
  ) {
    return 'heifer_steer';
  }
  return 'cow';
}

export function getAnimalGroupLabel(group) {
  const labels = {
    all: 'Todos los activos',
    cow: 'Vacas / Ordeño',
    bull: 'Toros',
    heifer_steer: 'Novillos / Novillas / Mautes',
    calf: 'Becerras / Becerros / Crías'
  };
  return labels[group] || 'Todos los activos';
}

export function addDaysToIsoDate(isoDate, days) {
  const numDays = Number(days);
  if (!isoDate || !Number.isFinite(numDays) || numDays <= 0) return null;
  const base = new Date(`${String(isoDate).slice(0, 10)}T12:00:00.000Z`);
  if (!Number.isFinite(base.getTime())) return null;
  base.setUTCDate(base.getUTCDate() + Math.round(numDays));
  return base.toISOString().slice(0, 10);
}

export function computeExpectedCalvingDate(eventDate, gestationMonths) {
  const months = Number(gestationMonths);
  if (!eventDate || !Number.isFinite(months) || months < 0) return null;
  const remainingDays = Math.max(0, Math.round(GESTATION_DAYS - months * 30.4375));
  return addDaysToIsoDate(eventDate, remainingDays);
}

export async function listHealthEvents(supabase, { limit = 100 } = {}) {
  const { data, error } = await supabase
    .from('health_events')
    .select('*')
    .order('event_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

export async function listHealthApplicationsByEvents(supabase, eventIds = []) {
  const ids = Array.from(new Set((eventIds || []).filter(Boolean)));
  if (!ids.length) return [];
  const { data, error } = await supabase
    .from('health_applications')
    .select('*')
    .in('event_id', ids)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveHealthRecord(
  supabase,
  {
    eventType = 'vacuna',
    scope = 'animal',
    eventDate,
    lotId = null,
    vetName = null,
    productName = null,
    doseNotes = null,
    doseApplied = null,
    isEmergency = false,
    withdrawalMilkDays = 0,
    withdrawalMeatDays = 0,
    notes = null,
    animalIds = [],
    palpationResult = null,
    gestationMonths = null,
    expectedCalvingDate = null,
    actorId = null,
    channel = 'web',
    isOnline = true
  }
) {
  const cleanIds = Array.from(new Set((animalIds || []).filter(Boolean)));
  const cleanDate = eventDate || new Date().toISOString().slice(0, 10);
  const cleanMilkDays = Math.max(0, Number(withdrawalMilkDays) || 0);
  const cleanMeatDays = Math.max(0, Number(withdrawalMeatDays) || 0);
  const cleanMonths =
    gestationMonths !== null && gestationMonths !== '' && Number.isFinite(Number(gestationMonths))
      ? Math.min(10, Math.max(0, Number(gestationMonths)))
      : null;

  const computedCalvingDate =
    expectedCalvingDate ||
    (eventType === 'palpacion' && palpationResult === 'prenada' && cleanMonths != null
      ? computeExpectedCalvingDate(cleanDate, cleanMonths)
      : null);

  const normalizedScope =
    scope === 'lot' || cleanIds.length > 1 ? 'lot' : 'animal';

  const eventRow = {
    client_id: crypto.randomUUID(),
    event_date: cleanDate,
    event_type: eventType,
    scope: normalizedScope,
    lot_id: lotId || null,
    vet_name: vetName || null,
    product_name: productName || null,
    dose_notes: doseNotes || doseApplied || null,
    is_emergency: Boolean(isEmergency),
    withdrawal_milk_days: cleanMilkDays,
    withdrawal_meat_days: cleanMeatDays,
    notes: notes || null,
    created_by: actorId || null
  };

  const milkUntil = addDaysToIsoDate(cleanDate, cleanMilkDays);
  const meatUntil = addDaysToIsoDate(cleanDate, cleanMeatDays);

  const buildApplicationsPayload = (eventId) =>
    cleanIds.map((animalId) => ({
      client_id: crypto.randomUUID(),
      event_id: eventId,
      animal_id: animalId,
      palpation_result: eventType === 'palpacion' ? palpationResult || null : null,
      gestation_months: eventType === 'palpacion' ? cleanMonths : null,
      expected_calving_date:
        eventType === 'palpacion' || eventType === 'servicio' ? computedCalvingDate : null,
      dose_applied: doseApplied || doseNotes || null,
      is_emergency: Boolean(isEmergency),
      withdrawal_milk_until: milkUntil,
      withdrawal_meat_until: meatUntil,
      observations: notes || null,
      recorded_by: actorId || null
    }));

  if (!isOnline) {
    const eventOp = await enqueueOperation({
      module: 'health',
      table: 'health_events',
      action: 'insert',
      deviceChannel: channel,
      payload: eventRow
    });

    const appOps = [];
    for (const animalId of cleanIds) {
      const appPayload = {
        client_id: crypto.randomUUID(),
        _pending_event_client_id: eventRow.client_id,
        event_id: null,
        animal_id: animalId,
        palpation_result: eventType === 'palpacion' ? palpationResult || null : null,
        gestation_months: eventType === 'palpacion' ? cleanMonths : null,
        expected_calving_date:
          eventType === 'palpacion' || eventType === 'servicio' ? computedCalvingDate : null,
        dose_applied: doseApplied || doseNotes || null,
        is_emergency: Boolean(isEmergency),
        withdrawal_milk_until: milkUntil,
        withdrawal_meat_until: meatUntil,
        observations: notes || null,
        recorded_by: actorId || null
      };
      appOps.push(
        await enqueueOperation({
          module: 'health',
          table: 'health_applications',
          action: 'insert',
          deviceChannel: channel,
          payload: appPayload
        })
      );
    }

    for (const animalId of cleanIds) {
      const patch = buildAnimalReproductivePatch({
        eventType,
        eventDate: cleanDate,
        palpationResult,
        gestationMonths: cleanMonths,
        expectedCalvingDate: computedCalvingDate
      });
      if (patch) {
        await enqueueOperation({
          module: 'herd',
          table: 'animals',
          action: 'update',
          deviceChannel: channel,
          payload: { id: animalId, ...patch }
        });
      }
    }

    return { queued: true, eventOp, appOps, event: eventRow };
  }

  const { data: createdEvent, error: eventErr } = await supabase
    .from('health_events')
    .insert(eventRow)
    .select()
    .single();
  if (eventErr) throw eventErr;

  const applicationsPayload = buildApplicationsPayload(createdEvent.id);
  let createdApplications = [];
  if (applicationsPayload.length > 0) {
    const { data: appsData, error: appsErr } = await supabase
      .from('health_applications')
      .insert(applicationsPayload)
      .select();
    if (appsErr) throw appsErr;
    createdApplications = appsData || [];
  }

  for (const animalId of cleanIds) {
    const patch = buildAnimalReproductivePatch({
      eventType,
      eventDate: cleanDate,
      palpationResult,
      gestationMonths: cleanMonths,
      expectedCalvingDate: computedCalvingDate
    });
    if (patch) {
      const { error: updErr } = await supabase
        .from('animals')
        .update(patch)
        .eq('id', animalId);
      if (updErr) {
        console.warn('No se pudo actualizar estado reproductivo del animal:', updErr.message);
      }
    }
  }

  return {
    queued: false,
    event: createdEvent,
    applications: createdApplications
  };
}

function buildAnimalReproductivePatch({
  eventType,
  eventDate,
  palpationResult,
  gestationMonths,
  expectedCalvingDate
}) {
  const now = new Date().toISOString();
  if (eventType === 'servicio') {
    return {
      service_date: eventDate,
      expected_calving_date:
        expectedCalvingDate || addDaysToIsoDate(eventDate, GESTATION_DAYS),
      updated_at: now
    };
  }
  if (eventType === 'palpacion') {
    if (palpationResult === 'prenada') {
      return {
        reproductive_status: 'prenada',
        pregnancy_months: gestationMonths,
        expected_calving_date:
          expectedCalvingDate || computeExpectedCalvingDate(eventDate, gestationMonths),
        updated_at: now
      };
    }
    if (palpationResult === 'vacia') {
      return {
        reproductive_status: 'vacia',
        pregnancy_months: null,
        expected_calving_date: null,
        updated_at: now
      };
    }
  }
  return null;
}
```[cite: 15]

---

### 2. `src/modules/health-reproduction/healthView.js`

```javascript
import {
  VACCINE_PROTOCOLS,
  classifyAnimalGroup,
  getAnimalGroupLabel
} from './healthService.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const EVENT_TYPE_LABELS = {
  vacuna: 'Vacunación',
  palpacion: 'Palpación',
  servicio: 'Servicio / Reproducción',
  tratamiento: 'Tratamiento',
  visita_vet: 'Visita veterinaria'
};

const PALPATION_LABELS = {
  prenada: 'Preñada',
  vacia: 'Vacía',
  dudosa: 'Dudosa'
};

const GROUPS = ['all', 'cow', 'bull', 'heifer_steer', 'calf'];

export function renderHealthModule({
  animals = [],
  events = [],
  applications = [],
  canWrite = true,
  selectedEventType = 'vacuna',
  selectedScope = 'animal',
  selectedGroup = 'all',
  selectedProtocolId = VACCINE_PROTOCOLS[0]?.id || 'aftosa_vacas',
  selectedAnimalIds = [],
  animalSearchQuery = '',
  extraMedications = [],
  eventTypeFilter = '',
  searchQuery = '',
  todayDate = new Date().toISOString().slice(0, 10)
} = {}) {
  const selectedSet = new Set((selectedAnimalIds || []).map(String));
  const animalsById = new Map((animals || []).map((a) => [String(a.id), a]));

  const appsByEvent = new Map();
  for (const app of applications || []) {
    const key = String(app.event_id || '');
    if (!key) continue;
    const list = appsByEvent.get(key) || [];
    list.push(app);
    appsByEvent.set(key, list);
  }

  const productSuggestions = Array.from(
    new Set(
      [
        ...VACCINE_PROTOCOLS.map((p) => p.productName),
        ...(events || []).map((ev) => ev.product_name)
      ]
        .flatMap((v) => String(v || '').split('+'))
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b, 'es'));

  const activeProtocol =
    VACCINE_PROTOCOLS.find((p) => p.id === selectedProtocolId) || VACCINE_PROTOCOLS[0];

  const isVaccine = selectedEventType === 'vacuna';
  const isPalpation = selectedEventType === 'palpacion';
  const isService = selectedEventType === 'servicio';

  const filteredAnimals = (animals || []).filter((a) => {
    if (!selectedGroup || selectedGroup === 'all') return true;
    return classifyAnimalGroup(a) === selectedGroup;
  });

  const animalQ = String(animalSearchQuery || '').trim().toLowerCase();

  const q = String(searchQuery || '').trim().toLowerCase();
  const filteredEvents = (events || []).filter((ev) => {
    if (eventTypeFilter && ev.event_type !== eventTypeFilter) return false;
    if (!q) return true;
    const evApps = appsByEvent.get(String(ev.id)) || [];
    const animalText = evApps
      .map((app) => {
        const a = animalsById.get(String(app.animal_id));
        return `${a?.code || ''} ${a?.name || ''}`;
      })
      .join(' ');
    const hay = `${ev.event_type || ''} ${ev.product_name || ''} ${ev.vet_name || ''} ${ev.notes || ''} ${animalText}`.toLowerCase();
    return hay.includes(q);
  });

  const defaultProduct = isVaccine ? activeProtocol?.productName || '' : '';
  const defaultDose = isVaccine ? activeProtocol?.doseNotes || '' : '';
  const defaultMilkWithdrawal = isVaccine ? activeProtocol?.withdrawalMilkDays ?? 0 : 0;
  const defaultMeatWithdrawal = isVaccine ? activeProtocol?.withdrawalMeatDays ?? 0 : 0;

  const extras = Array.isArray(extraMedications) ? extraMedications : [];

  return `
    <div style="display:flex;flex-direction:column;gap:18px;">
      <datalist id="health-products-datalist">
        ${productSuggestions
          .map((prod) => `<option value="${escapeHtml(prod)}"></option>`)
          .join('')}
      </datalist>

      <form
        id="health-event-form"
        style="padding:16px;border:1px solid #d1d5db;border-radius:10px;background:#f9fafb;display:flex;flex-direction:column;gap:14px;"
      >
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <h3 style="margin:0;color:#14532d;">Registrar evento sanitario / reproductivo</h3>
          <span style="font-size:12px;color:#4b5563;">
            Seleccionados: <strong id="health-selected-count">${selectedSet.size}</strong> animal(es)
          </span>
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Tipo de evento
            <select
              id="health-event-type"
              name="event_type"
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            >
              ${Object.entries(EVENT_TYPE_LABELS)
                .map(
                  ([val, label]) =>
                    `<option value="${escapeHtml(val)}" ${
                      selectedEventType === val ? 'selected' : ''
                    }>${escapeHtml(label)}</option>`
                )
                .join('')}
            </select>
          </label>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Alcance
            <select
              id="health-scope"
              name="scope"
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            >
              <option value="animal" ${selectedScope === 'animal' ? 'selected' : ''}>Individual (animal)</option>
              <option value="lot" ${selectedScope === 'lot' ? 'selected' : ''}>Por lote / grupo</option>
            </select>
          </label>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Fecha del evento
            <input
              name="event_date"
              type="date"
              value="${escapeHtml(todayDate)}"
              required
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            />
          </label>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Veterinario / Responsable
            <input
              name="vet_name"
              type="text"
              placeholder="Ej. Dr. Pérez"
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            />
          </label>
        </div>

        ${
          isVaccine
            ? `
              <div style="padding:12px;border:1px solid #bbf7d0;border-radius:8px;background:#f0fdf4;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;align-items:end;">
                <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;color:#14532d;">
                  Protocolo vacunal (autoselección por grupo)
                  <select
                    id="health-vaccine-protocol"
                    name="protocol_id"
                    ${canWrite ? '' : 'disabled'}
                    style="padding:9px 10px;border:1px solid #86efac;border-radius:8px;background:#fff;"
                  >
                    ${VACCINE_PROTOCOLS.map(
                      (p) =>
                        `<option value="${escapeHtml(p.id)}" ${
                          p.id === activeProtocol?.id ? 'selected' : ''
                        }>${escapeHtml(p.label)}</option>`
                    ).join('')}
                  </select>
                </label>
                <div style="font-size:12px;color:#166534;">
                  Grupo objetivo: <strong>${escapeHtml(getAnimalGroupLabel(activeProtocol?.targetGroup))}</strong>
                  · Retiro leche: <strong>${escapeHtml(defaultMilkWithdrawal)}d</strong>
                  · Retiro carne: <strong>${escapeHtml(defaultMeatWithdrawal)}d</strong>
                </div>
              </div>
            `
            : ''
        }

        <div style="border:1px solid #e5e7eb;border-radius:8px;background:#fff;padding:12px;display:flex;flex-direction:column;gap:10px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
            <strong style="font-size:13px;color:#14532d;">Medicamentos / Biológicos en esta bitácora</strong>
            ${
              canWrite
                ? `<button
                    id="health-add-med-btn"
                    type="button"
                    style="padding:5px 11px;border:1px solid #166534;border-radius:6px;background:#f0fdf4;color:#166534;font-size:12px;font-weight:700;cursor:pointer;"
                  >
                    + Agregar medicamento
                  </button>`
                : ''
            }
          </div>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:10px;">
            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
              Producto / Biológico #1
              <input
                name="product_name"
                type="text"
                list="health-products-datalist"
                value="${escapeHtml(defaultProduct)}"
                placeholder="Ej. Diclovet / Antiaftosa"
                ${canWrite ? '' : 'disabled'}
                style="padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
              />
            </label>

            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
              Dosis / Vía
              <input
                name="dose_applied"
                type="text"
                value="${escapeHtml(defaultDose)}"
                placeholder="Ej. 5 ml IM"
                ${canWrite ? '' : 'disabled'}
                style="padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
              />
            </label>

            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
              Retiro leche (días)
              <input
                name="withdrawal_milk_days"
                type="number"
                min="0"
                value="${escapeHtml(defaultMilkWithdrawal)}"
                ${canWrite ? '' : 'disabled'}
                style="padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
              />
            </label>

            <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
              Retiro carne (días)
              <input
                name="withdrawal_meat_days"
                type="number"
                min="0"
                value="${escapeHtml(defaultMeatWithdrawal)}"
                ${canWrite ? '' : 'disabled'}
                style="padding:8px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
              />
            </label>
          </div>

          ${extras
            .map(
              (med, idx) => `
            <div
              data-med-row
              style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr)) auto;gap:8px;align-items:end;padding-top:8px;border-top:1px dashed #e5e7eb;"
            >
              <label style="display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;">
                Medicamento #${idx + 2}
                <input
                  name="med_product"
                  type="text"
                  list="health-products-datalist"
                  value="${escapeHtml(med?.product || '')}"
                  placeholder="Ej. Flunixin / Ivermectina"
                  ${canWrite ? '' : 'disabled'}
                  style="padding:8px 9px;border:1px solid #9ca3af;border-radius:7px;background:#fff;"
                />
              </label>
              <label style="display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;">
                Dosis / Vía
                <input
                  name="med_dose"
                  type="text"
                  value="${escapeHtml(med?.dose || '')}"
                  placeholder="Ej. 10 ml IV"
                  ${canWrite ? '' : 'disabled'}
                  style="padding:8px 9px;border:1px solid #9ca3af;border-radius:7px;background:#fff;"
                />
              </label>
              <label style="display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;">
                Retiro leche (d)
                <input
                  name="med_milk_days"
                  type="number"
                  min="0"
                  value="${escapeHtml(med?.milkDays ?? 0)}"
                  ${canWrite ? '' : 'disabled'}
                  style="padding:8px 9px;border:1px solid #9ca3af;border-radius:7px;background:#fff;"
                />
              </label>
              <label style="display:flex;flex-direction:column;gap:3px;font-size:12px;font-weight:600;">
                Retiro carne (d)
                <input
                  name="med_meat_days"
                  type="number"
                  min="0"
                  value="${escapeHtml(med?.meatDays ?? 0)}"
                  ${canWrite ? '' : 'disabled'}
                  style="padding:8px 9px;border:1px solid #9ca3af;border-radius:7px;background:#fff;"
                />
              </label>
              ${
                canWrite
                  ? `<button
                      type="button"
                      data-remove-med-idx="${idx}"
                      title="Quitar medicamento"
                      style="padding:8px 10px;border:1px solid #fca5a5;border-radius:7px;background:#fef2f2;color:#991b1b;font-weight:700;cursor:pointer;"
                    >
                      ×
                    </button>`
                  : ''
              }
            </div>
          `
            )
            .join('')}
        </div>

        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Urgencia
            <select
              name="is_emergency"
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            >
              <option value="0">Normal</option>
              <option value="1">Emergencia</option>
            </select>
          </label>

          <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Foto lesión / control (opcional)
            <input
              name="photo_file"
              type="file"
              accept="image/*"
              capture="environment"
              ${canWrite ? '' : 'disabled'}
              style="padding:7px 8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;font-size:12px;"
            />
          </label>
        </div>

        ${
          isPalpation || isService
            ? `
              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;padding:12px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;">
                ${
                  isPalpation
                    ? `
                      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
                        Resultado palpación
                        <select
                          name="palpation_result"
                          ${canWrite ? '' : 'disabled'}
                          style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                        >
                          <option value="">Selecciona...</option>
                          <option value="prenada">Preñada</option>
                          <option value="vacia">Vacía</option>
                          <option value="dudosa">Dudosa</option>
                        </select>
                      </label>
                      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
                        Meses de gestación
                        <input
                          name="gestation_months"
                          type="number"
                          min="0"
                          max="10"
                          step="0.5"
                          placeholder="Ej. 4.5"
                          ${canWrite ? '' : 'disabled'}
                          style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                        />
                      </label>
                    `
                    : ''
                }
                <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
                  Fecha probable de parto
                  <input
                    name="expected_calving_date"
                    type="date"
                    ${canWrite ? '' : 'disabled'}
                    style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                  />
                </label>
              </div>
            `
            : ''
        }

        <div style="border:1px solid #e5e7eb;border-radius:8px;background:#fff;padding:12px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;">
              ${GROUPS.map((grp) => {
                const active = selectedGroup === grp;
                return `
                  <button
                    type="button"
                    data-health-group="${escapeHtml(grp)}"
                    style="padding:5px 10px;border-radius:999px;border:1px solid #166534;font-size:12px;font-weight:600;cursor:pointer;background:${
                      active ? '#166534' : '#fff'
                    };color:${active ? '#fff' : '#166534'};"
                  >
                    ${escapeHtml(getAnimalGroupLabel(grp))}
                  </button>
                `;
              }).join('')}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
              <input
                id="health-animal-search"
                type="search"
                value="${escapeHtml(animalSearchQuery)}"
                placeholder="Buscar animal por nombre o arete..."
                style="min-width:210px;padding:6px 10px;border:1px solid #9ca3af;border-radius:6px;font-size:12px;background:#fff;"
              />
              <button
                id="health-select-group-btn"
                type="button"
                style="padding:5px 10px;border:1px solid #9ca3af;border-radius:6px;background:#f3f4f6;font-size:12px;font-weight:600;cursor:pointer;"
              >
                Marcar grupo
              </button>
              <button
                id="health-clear-selection-btn"
                type="button"
                style="padding:5px 10px;border:1px solid #fca5a5;border-radius:6px;background:#fef2f2;color:#991b1b;font-size:12px;font-weight:600;cursor:pointer;"
              >
                Limpiar
              </button>
            </div>
          </div>

          <div style="max-height:185px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;">
            ${
              filteredAnimals.length
                ? filteredAnimals
                    .map((a) => {
                      const idStr = String(a.id);
                      const checked = selectedSet.has(idStr);
                      const searchText = `${a.code || ''} ${a.name || ''} ${a.category || ''}`.trim();
                      const hiddenBySearch =
                        animalQ && !searchText.toLowerCase().includes(animalQ);
                      return `
                        <label
                          data-health-animal-card
                          data-search-text="${escapeHtml(searchText)}"
                          style="display:${hiddenBySearch ? 'none' : 'flex'};align-items:center;gap:6px;padding:6px 8px;border:1px solid #e5e7eb;border-radius:6px;font-size:12.5px;cursor:pointer;background:${
                            checked ? '#f0fdf4' : '#fff'
                          };"
                        >
                          <input
                            type="checkbox"
                            data-health-animal-id="${escapeHtml(idStr)}"
                            ${checked ? 'checked' : ''}
                            ${canWrite ? '' : 'disabled'}
                          />
                          <span><strong>${escapeHtml(a.code || '—')}</strong>${
                            a.name ? ` · ${escapeHtml(a.name)}` : ''
                          }${a.category ? ` <small style="color:#6b7280;">(${escapeHtml(a.category)})</small>` : ''}</span>
                        </label>
                      `;
                    })
                    .join('')
                : '<div style="color:#6b7280;font-size:12.5px;">No hay animales activos en este grupo.</div>'
            }
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:12px;align-items:end;">
          <label style="flex:1;min-width:240px;display:flex;flex-direction:column;gap:4px;font-size:13px;font-weight:600;">
            Observaciones / Notas (ej. picadura, hinchazón, evolución)
            <input
              name="notes"
              type="text"
              placeholder="Detalles del lote, hinchazón, reacción, diagnóstico..."
              ${canWrite ? '' : 'disabled'}
              style="padding:9px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
            />
          </label>
          ${
            canWrite
              ? `
                <button
                  type="submit"
                  style="padding:11px 18px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-weight:700;cursor:pointer;"
                >
                  Guardar evento sanitario
                </button>
              `
              : ''
          }
        </div>
      </form>

      <section style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
          <strong style="color:#111827;">Historial sanitario y reproductivo (${filteredEvents.length})</strong>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <select
              id="health-type-filter"
              style="padding:7px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;font-size:13px;"
            >
              <option value="">Todos los tipos</option>
              ${Object.entries(EVENT_TYPE_LABELS)
                .map(
                  ([val, label]) =>
                    `<option value="${escapeHtml(val)}" ${
                      eventTypeFilter === val ? 'selected' : ''
                    }>${escapeHtml(label)}</option>`
                )
                .join('')}
            </select>
            <input
              id="health-search"
              type="search"
              value="${escapeHtml(searchQuery)}"
              placeholder="Buscar arete, producto, vet..."
              style="min-width:210px;padding:7px 10px;border:1px solid #9ca3af;border-radius:8px;font-size:13px;"
            />
          </div>
        </div>

        <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
          <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
            <thead>
              <tr style="background:#f3f4f6;text-align:left;">
                <th style="padding:9px 10px;border-bottom:1px solid #e5e7eb;">Fecha</th>
                <th style="padding:9px 10px;border-bottom:1px solid #e5e7eb;">Tipo</th>
                <th style="padding:9px 10px;border-bottom:1px solid #e5e7eb;">Producto / Detalle</th>
                <th style="padding:9px 10px;border-bottom:1px solid #e5e7eb;">Animales</th>
                <th style="padding:9px 10px;border-bottom:1px solid #e5e7eb;">Vet / Retiro</th>
              </tr>
            </thead>
            <tbody>
              ${
                filteredEvents.length
                  ? filteredEvents
                      .map((ev) => {
                        const evApps = appsByEvent.get(String(ev.id)) || [];
                        const animalBadges = evApps
                          .map((app) => {
                            const a = animalsById.get(String(app.animal_id));
                            const code = a?.code || String(app.animal_id || '').slice(0, 6);
                            const palp = app.palpation_result
                              ? ` (${PALPATION_LABELS[app.palpation_result] || app.palpation_result})`
                              : '';
                            return `<span style="display:inline-block;margin:1px 2px;padding:1px 6px;border-radius:999px;background:#e5e7eb;font-size:11px;">${escapeHtml(
                              code + palp
                            )}</span>`;
                          })
                          .join('');

                        const withdrawal =
                          ev.withdrawal_milk_days || ev.withdrawal_meat_days
                            ? `L:${ev.withdrawal_milk_days || 0}d / C:${ev.withdrawal_meat_days || 0}d`
                            : 'Sin retiro';

                        return `
                          <tr style="background:${ev.is_emergency ? '#fef2f2' : '#fff'};">
                            <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">${escapeHtml(
                              ev.event_date || '—'
                            )}</td>
                            <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">
                              <strong>${escapeHtml(EVENT_TYPE_LABELS[ev.event_type] || ev.event_type || '—')}</strong>
                              ${
                                ev.is_emergency
                                  ? '<span style="margin-left:4px;padding:1px 6px;border-radius:999px;background:#dc2626;color:#fff;font-size:10px;">URG</span>'
                                  : ''
                              }
                            </td>
                            <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">
                              <div>${escapeHtml(ev.product_name || ev.notes || '—')}</div>
                              ${
                                ev.dose_notes
                                  ? `<small style="color:#6b7280;">${escapeHtml(ev.dose_notes)}</small>`
                                  : ''
                              }
                            </td>
                            <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">${
                              animalBadges || '<span style="color:#9ca3af;">—</span>'
                            }</td>
                            <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;color:#4b5563;">
                              <div>${escapeHtml(ev.vet_name || '—')}</div>
                              <small>${escapeHtml(withdrawal)}</small>
                            </td>
                          </tr>
                        `;
                      })
                      .join('')
                  : `
                    <tr>
                      <td colspan="5" style="padding:16px;text-align:center;color:#6b7280;">
                        No hay eventos sanitarios registrados todavía.
                      </td>
                    </tr>
                  `
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}
