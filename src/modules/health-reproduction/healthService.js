import { enqueueOperation } from '../../core/offlineQueue.js';

function addDays(dateStr, days) {
  if (!days || days <= 0) return null;
  const d = new Date(`${dateStr}T00:00:00`);
  d.setDate(d.getDate() + Number(days));
  return d.toISOString().slice(0, 10);
}

/**
 * Registra una vacuna, desparasitante, baño de mosca o palpación para un lote completo
 * o un grupo de animales seleccionados.
 */
export async function registerBatchHealthEvent(
  supabase,
  {
    eventDate,
    eventType,
    lotId,
    vetName,
    productName,
    doseNotes,
    withdrawalMilkDays = 0,
    withdrawalMeatDays = 0,
    notes,
    animals = [], // [{ animalId, palpationResult?, gestationMonths?, expectedCalvingDate?, observations? }]
    actorId,
    channel,
    isOnline
  }
) {
  const milkUntil = addDays(eventDate, withdrawalMilkDays);
  const meatUntil = addDays(eventDate, withdrawalMeatDays);

  const eventPayload = {
    event_date: eventDate,
    event_type: eventType,
    scope: animals.length === 1 ? 'animal' : 'lot',
    lot_id: lotId || null,
    vet_name: vetName || null,
    product_name: productName || null,
    dose_notes: doseNotes || null,
    is_emergency: false,
    withdrawal_milk_days: withdrawalMilkDays,
    withdrawal_meat_days: withdrawalMeatDays,
    notes: notes || null,
    created_by: actorId
  };

  if (!isOnline) {
    // En cola offline se guarda el evento; las aplicaciones se vinculan al sincronizar
    return enqueueOperation({
      module: 'health-reproduction',
      table: 'health_events',
      action: 'insert',
      deviceChannel: channel,
      payload: { ...eventPayload, _batch_animals: animals }
    });
  }

  const { data: eventRow, error: eErr } = await supabase
    .from('health_events')
    .insert(eventPayload)
    .select()
    .single();
  if (eErr) throw eErr;

  const appRows = animals.map((a) => ({
    event_id: eventRow.id,
    animal_id: a.animalId,
    palpation_result: a.palpationResult || null,
    gestation_months: a.gestationMonths ?? null,
    expected_calving_date: a.expectedCalvingDate || null,
    dose_applied: a.doseApplied || doseNotes || null,
    is_emergency: false,
    withdrawal_milk_until: milkUntil,
    withdrawal_meat_until: meatUntil,
    observations: a.observations || null,
    recorded_by: actorId
  }));

  const { data: savedApps, error: aErr } = await supabase
    .from('health_applications')
    .insert(appRows)
    .select();
  if (aErr) throw aErr;

  return { event: eventRow, applications: savedApps };
}

/**
 * Registra un medicamento de emergencia individual y lo anexa al historial del animal.
 */
export async function registerEmergencyMedication(
  supabase,
  {
    animalId,
    eventDate,
    productName,
    doseApplied,
    withdrawalMilkDays = 0,
    withdrawalMeatDays = 0,
    observations,
    actorId,
    channel,
    isOnline
  }
) {
  const milkUntil = addDays(eventDate, withdrawalMilkDays);
  const meatUntil = addDays(eventDate, withdrawalMeatDays);

  if (!isOnline) {
    return enqueueOperation({
      module: 'health-reproduction',
      table: 'health_events',
      action: 'insert',
      deviceChannel: channel,
      payload: {
        event_date: eventDate,
        event_type: 'emergencia',
        scope: 'animal',
        product_name: productName,
        dose_notes: doseApplied,
        is_emergency: true,
        withdrawal_milk_days: withdrawalMilkDays,
        withdrawal_meat_days: withdrawalMeatDays,
        notes: observations || null,
        created_by: actorId,
        _emergency_animal_id: animalId
      }
    });
  }

  const { data: eventRow, error: eErr } = await supabase
    .from('health_events')
    .insert({
      event_date: eventDate,
      event_type: 'emergencia',
      scope: 'animal',
      product_name: productName,
      dose_notes: doseApplied,
      is_emergency: true,
      withdrawal_milk_days: withdrawalMilkDays,
      withdrawal_meat_days: withdrawalMeatDays,
      notes: observations || null,
      created_by: actorId
    })
    .select()
    .single();
  if (eErr) throw eErr;

  const { data: appRow, error: aErr } = await supabase
    .from('health_applications')
    .insert({
      event_id: eventRow.id,
      animal_id: animalId,
      dose_applied: doseApplied,
      is_emergency: true,
      withdrawal_milk_until: milkUntil,
      withdrawal_meat_until: meatUntil,
      observations: observations || null,
      recorded_by: actorId
    })
    .select()
    .single();
  if (aErr) throw aErr;

  return { event: eventRow, application: appRow };
}

/**
 * Obtiene el historial médico completo de un animal para mostrarlo en su ficha.
 */
export async function fetchAnimalHealthHistory(supabase, animalId) {
  const { data, error } = await supabase
    .from('health_applications')
    .select(`
      id,
      palpation_result,
      gestation_months,
      expected_calving_date,
      dose_applied,
      is_emergency,
      withdrawal_milk_until,
      withdrawal_meat_until,
      observations,
      created_at,
      health_events (
        event_date,
        event_type,
        product_name,
        vet_name,
        notes
      )
    `)
    .eq('animal_id', animalId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}
