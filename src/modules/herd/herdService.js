import { enqueueOperation } from '../../core/offlineQueue.js';

export async function listAnimals(supabase, { status = 'activo' } = {}) {
  let query = supabase.from('animals').select('*').order('code', { ascending: true });
  if (status && status !== 'todos') {
    query = query.eq('status', status);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
}

export async function saveAnimal(
  supabase,
  {
    code,
    name = null,
    sex,
    category,
    breed = null,
    reproductiveStatus = 'vacia',
    birthDate = null,
    birthWeightKg = null,
    lastWeightKg = null,
    originType = 'born_on_farm',
    acquisitionPriceUsd = null,
    acquisitionPriceVes = null,
    damId = null,
    sireId = null,
    actorId,
    channel,
    isOnline
  }
) {
  const now = new Date().toISOString();
  const initialWeight =
    lastWeightKg !== null && lastWeightKg !== ''
      ? Number(lastWeightKg)
      : birthWeightKg !== null && birthWeightKg !== ''
        ? Number(birthWeightKg)
        : null;

  const row = {
    client_id: crypto.randomUUID(),
    code: code.trim().toUpperCase(),
    name: name || null,
    sex,
    category,
    breed: breed || null,
    status: 'activo',
    reproductive_status: reproductiveStatus,
    birth_date: birthDate || null,
    birth_weight_kg: birthWeightKg !== null && birthWeightKg !== '' ? Number(birthWeightKg) : null,
    origin_type: originType || 'born_on_farm',
    acquisition_price_usd:
      acquisitionPriceUsd !== null && acquisitionPriceUsd !== '' ? Number(acquisitionPriceUsd) : null,
    acquisition_price_ves:
      acquisitionPriceVes !== null && acquisitionPriceVes !== '' ? Number(acquisitionPriceVes) : null,
    dam_id: damId || null,
    sire_id: sireId || null,
    last_weight_kg: initialWeight,
    last_weight_at: initialWeight != null ? now : null,
    created_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'herd',
      table: 'animals',
      action: 'insert',
      deviceChannel: channel,
      payload: row
    });
  }

  const { data, error } = await supabase.from('animals').insert(row).select().single();
  if (error) throw error;

  if (initialWeight != null) {
    await supabase.from('weighings').insert({
      client_id: crypto.randomUUID(),
      animal_id: data.id,
      weight_kg: initialWeight,
      weighed_at: birthDate ? `${birthDate}T12:00:00.000Z` : now,
      method: 'bascula',
      notes: originType === 'born_on_farm' ? 'Peso de nacimiento / ingreso' : 'Peso inicial de compra',
      recorded_by: actorId
    });
  }

  return data;
}

export async function recordWeighing(
  supabase,
  { animalId, weightKg, method = 'bascula', notes = null, actorId, channel, isOnline }
) {
  const now = new Date().toISOString();
  const row = {
    client_id: crypto.randomUUID(),
    animal_id: animalId,
    weight_kg: Number(weightKg),
    weighed_at: now,
    method,
    notes: notes || null,
    recorded_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'herd',
      table: 'weighings',
      action: 'insert',
      deviceChannel: channel,
      payload: row
    });
  }

  const { data, error } = await supabase.from('weighings').insert(row).select().single();
  if (error) throw error;

  await supabase
    .from('animals')
    .update({ last_weight_kg: Number(weightKg), last_weight_at: now, updated_at: now })
    .eq('id', animalId);

  return data;
}

export async function recordWeaning(
  supabase,
  {
    animalId,
    weaningDate,
    weaningWeightKg = null,
    weaningAgeDays = null,
    priceUsd = null,
    priceVes = null,
    priceType = 'estimated_market',
    destinationPaddockId = null,
    destinationLot = null,
    notes = null,
    actorId,
    channel,
    isOnline
  }
) {
  const cleanWeight =
    weaningWeightKg !== null && weaningWeightKg !== '' && Number.isFinite(Number(weaningWeightKg))
      ? Number(weaningWeightKg)
      : null;
  const cleanAgeDays =
    weaningAgeDays !== null && weaningAgeDays !== '' && Number.isFinite(Number(weaningAgeDays))
      ? Number(weaningAgeDays)
      : null;
  const cleanPriceUsd =
    priceUsd !== null && priceUsd !== '' && Number.isFinite(Number(priceUsd))
      ? Number(priceUsd)
      : null;
  const cleanPriceVes =
    priceVes !== null && priceVes !== '' && Number.isFinite(Number(priceVes))
      ? Number(priceVes)
      : null;

  const combinedNotes =
    [destinationLot ? `Destino: ${destinationLot}` : null, notes || null]
      .filter(Boolean)
      .join(' · ') || null;

  const row = {
    client_id: crypto.randomUUID(),
    animal_id: animalId,
    weaning_date: weaningDate,
    weaning_weight_kg: cleanWeight,
    weaning_age_days: cleanAgeDays,
    price_usd: cleanPriceUsd,
    price_ves: cleanPriceVes,
    price_type: priceType,
    destination_paddock_id: destinationPaddockId || null,
    notes: combinedNotes,
    created_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'herd',
      table: 'animal_weanings',
      action: 'insert',
      deviceChannel: channel,
      payload: row
    });
  }

  let { data, error } = await supabase.from('animal_weanings').insert(row).select().single();

  // Respaldo si la tabla no tiene destination_paddock_id o notes
  if (error && /column/i.test(error.message || '')) {
    const fallbackRow = {
      client_id: row.client_id,
      animal_id: row.animal_id,
      weaning_date: row.weaning_date,
      weaning_weight_kg: row.weaning_weight_kg,
      weaning_age_days: row.weaning_age_days,
      price_usd: row.price_usd,
      price_ves: row.price_ves,
      price_type: row.price_type,
      created_by: row.created_by
    };
    const retry = await supabase.from('animal_weanings').insert(fallbackRow).select().single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;

  // Actualiza peso/estado del animal destetado si aplica (sin romper si falla)
  const animalPatch = { updated_at: new Date().toISOString() };
  if (cleanWeight != null) {
    animalPatch.last_weight_kg = cleanWeight;
    animalPatch.last_weight_at = new Date().toISOString();
  }
  if (priceType === 'sold') {
    animalPatch.status = 'vendido';
  }
  await supabase.from('animals').update(animalPatch).eq('id', animalId);

  return data;
}

export async function setAnimalStatus(
  supabase,
  { animalId, status, isOnline }
) {
  const payload = {
    id: animalId,
    status,
    updated_at: new Date().toISOString()
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'herd',
      table: 'animals',
      action: 'update',
      payload
    });
  }

  const { data, error } = await supabase
    .from('animals')
    .update({ status, updated_at: payload.updated_at })
    .eq('id', animalId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getAnimalProfile(supabase, animalId) {
  const [
    animalRes,
    weighingsRes,
    weaningsRes,
    offspringRes,
    healthRes,
    financeRes,
    photosRes,
    logbookRes
  ] = await Promise.allSettled([
    supabase.from('animals').select('*').eq('id', animalId).single(),
    supabase.from('weighings').select('*').eq('animal_id', animalId).order('weighed_at', { ascending: false }),
    supabase.from('animal_weanings').select('*').eq('animal_id', animalId).order('weaning_date', { ascending: false }),
    supabase
      .from('animals')
      .select('id, code, name, sex, category, status, birth_date, birth_weight_kg, last_weight_kg, origin_type')
      .or(`dam_id.eq.${animalId},sire_id.eq.${animalId}`)
      .order('birth_date', { ascending: false }),
    supabase.from('health_applications').select('*, health_events(*)').eq('animal_id', animalId).order('created_at', { ascending: false }),
    supabase.from('finance_transactions').select('*').eq('animal_id', animalId).order('tx_date', { ascending: false }),
    supabase.from('animal_photos').select('*').eq('animal_id', animalId).order('taken_at', { ascending: false }),
    supabase.from('animal_logbook_view').select('*').eq('animal_id', animalId).order('event_at', { ascending: false }).limit(100)
  ]);

  const animal = animalRes.status === 'fulfilled' ? animalRes.value.data : null;
  if (!animal) {
    throw animalRes.reason || animalRes.value?.error || new Error('Animal no encontrado.');
  }

  const weighings = weighingsRes.status === 'fulfilled' ? weighingsRes.value.data || [] : [];
  const ownWeanings = weaningsRes.status === 'fulfilled' ? weaningsRes.value.data || [] : [];
  const rawOffspring = offspringRes.status === 'fulfilled' ? offspringRes.value.data || [] : [];
  const healthApplications = healthRes.status === 'fulfilled' ? healthRes.value.data || [] : [];
  const financeTx = financeRes.status === 'fulfilled' ? financeRes.value.data || [] : [];
  const photos = photosRes.status === 'fulfilled' ? photosRes.value.data || [] : [];
  const logbook = logbookRes.status === 'fulfilled' ? logbookRes.value.data || [] : [];

  const offspringCodeMap = new Map(rawOffspring.map((c) => [c.id, c.code || '']));
  const weanedMap = new Map();
  let offspringWeanings = [];

  if (rawOffspring.length > 0) {
    const offspringIds = rawOffspring.map((c) => c.id);
    const { data: offWeanings } = await supabase
      .from('animal_weanings')
      .select('*')
      .in('animal_id', offspringIds)
      .order('weaning_date', { ascending: false });

    offspringWeanings = (offWeanings || []).map((w) => ({
      ...w,
      calf_code: offspringCodeMap.get(w.animal_id) || null
    }));
    offspringWeanings.forEach((w) => weanedMap.set(w.animal_id, w));
  }

  // Combina destetes propios y de crías vinculadas sin duplicar IDs
  const weaningsById = new Map();
  [...ownWeanings, ...offspringWeanings].forEach((w) => {
    if (!weaningsById.has(w.id)) {
      weaningsById.set(w.id, {
        ...w,
        calf_code: w.calf_code || (w.animal_id === animal.id ? animal.code : null)
      });
    }
  });

  // Solo animales con crías vinculadas muestran historial de destetes de camada
  const weanings =
    rawOffspring.length > 0
      ? Array.from(weaningsById.values()).sort(
          (a, b) => new Date(b.weaning_date || b.created_at || 0) - new Date(a.weaning_date || a.created_at || 0)
        )
      : [];

  const offspring = rawOffspring
    .map((c) => {
      const weaningRecord = weanedMap.get(c.id) || null;
      const ageDays = c.birth_date
        ? Math.max(0, Math.round((Date.now() - new Date(c.birth_date).getTime()) / 86400000))
        : null;
      return {
        ...c,
        isWeaned: Boolean(weaningRecord),
        weaningRecord,
        ageDays
      };
    })
    .sort((a, b) => {
      if (a.isWeaned !== b.isWeaned) return a.isWeaned ? 1 : -1;
      const ta = a.birth_date ? new Date(a.birth_date).getTime() : 0;
      const tb = b.birth_date ? new Date(b.birth_date).getTime() : 0;
      return tb - ta;
    });

  const weaningStats =
    rawOffspring.length > 0
      ? computeWeaningStats(animal, weighings, weanings)
      : {
          count: 0,
          avgAgeDays: null,
          avgWeightKg: null,
          avgAdgKgDay: null,
          avgPriceUsd: null,
          totalPriceUsd: 0,
          latest: ownWeanings[0] || null
        };

  return {
    animal,
    weighings,
    ownWeanings,
    weanings,
    weaningStats,
    offspring,
    healthApplications,
    financeTx,
    photos,
    logbook
  };
}

export function computeWeaningStats(animal, weighings = [], weanings = []) {
  if (!weanings.length) {
    return {
      count: 0,
      avgAgeDays: null,
      avgWeightKg: null,
      avgAdgKgDay: null,
      avgPriceUsd: null,
      totalPriceUsd: 0,
      latest: null
    };
  }

  const birthMs = animal?.birth_date ? new Date(animal.birth_date).getTime() : null;
  const birthWeight =
    animal?.birth_weight_kg != null
      ? Number(animal.birth_weight_kg)
      : weighings.length
        ? Number(weighings[weighings.length - 1].weight_kg)
        : null;

  const enriched = weanings.map((w) => {
    const weaningMs = w.weaning_date ? new Date(w.weaning_date).getTime() : null;
    const computedDays =
      w.weaning_age_days ??
      (birthMs && weaningMs ? Math.max(0, Math.round((weaningMs - birthMs) / 86400000)) : null);
    const weight = w.weaning_weight_kg != null ? Number(w.weaning_weight_kg) : null;
    const adg =
      computedDays && computedDays > 0 && weight != null && birthWeight != null
        ? (weight - birthWeight) / computedDays
        : null;
    const priceUsd = w.price_usd != null ? Number(w.price_usd) : null;
    const pricePerKgUsd = priceUsd != null && weight ? priceUsd / weight : null;

    return { ...w, computedDays, weight, adg, priceUsd, pricePerKgUsd };
  });

  const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  return {
    count: enriched.length,
    avgAgeDays: avg(enriched.map((x) => x.computedDays).filter((v) => v != null)),
    avgWeightKg: avg(enriched.map((x) => x.weight).filter((v) => v != null)),
    avgAdgKgDay: avg(enriched.map((x) => x.adg).filter((v) => v != null)),
    avgPriceUsd: avg(enriched.map((x) => x.priceUsd).filter((v) => v != null)),
    totalPriceUsd: enriched.reduce((sum, x) => sum + (x.priceUsd || 0), 0),
    latest: enriched[0]
  };
}

export async function uploadAnimalPhoto(
  supabase,
  { animalId, file, note = null, actorId }
) {
  const ext = file.name.split('.').pop() || 'jpg';
  const path = `${animalId}/${Date.now()}.${ext}`;

  const { error: uploadErr } = await supabase.storage
    .from('animal-photos')
    .upload(path, file, { upsert: false });
  if (uploadErr) throw uploadErr;

  const { data: urlData } = supabase.storage.from('animal-photos').getPublicUrl(path);
  const publicUrl = urlData?.publicUrl || null;
  const now = new Date().toISOString();

  const { data: photoRow, error: dbErr } = await supabase
    .from('animal_photos')
    .insert({
      client_id: crypto.randomUUID(),
      animal_id: animalId,
      storage_path: path,
      public_url: publicUrl,
      taken_at: now,
      note: note || null,
      uploaded_by: actorId
    })
    .select()
    .single();
  if (dbErr) throw dbErr;

  await supabase
    .from('animals')
    .update({ current_photo_url: publicUrl, updated_at: now })
    .eq('id', animalId);

  return photoRow;
}
```[cite: 15]
