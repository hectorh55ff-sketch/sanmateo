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
