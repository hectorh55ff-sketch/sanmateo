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
    notes = null,
    actorId,
    channel,
    isOnline
  }
) {
  const row = {
    client_id: crypto.randomUUID(),
    animal_id: animalId,
    weaning_date: weaningDate,
    weaning_weight_kg: weaningWeightKg !== null && weaningWeightKg !== '' ? Number(weaningWeightKg) : null,
    weaning_age_days: weaningAgeDays !== null && weaningAgeDays !== '' ? Number(weaningAgeDays) : null,
    price_usd: priceUsd !== null && priceUsd !== '' ? Number(priceUsd) : null,
    price_ves: priceVes !== null && priceVes !== '' ? Number(priceVes) : null,
    price_type: priceType,
    destination_paddock_id: destinationPaddockId || null,
    notes: notes || null,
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

  const { data, error } = await supabase.from('animal_weanings').insert(row).select().single();
  if (error) throw error;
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
  const weanings = weaningsRes.status === 'fulfilled' ? weaningsRes.value.data || [] : [];
  const rawOffspring = offspringRes.status === 'fulfilled' ? offspringRes.value.data || [] : [];
  const healthApplications = healthRes.status === 'fulfilled' ? healthRes.value.data || [] : [];
  const financeTx = financeRes.status === 'fulfilled' ? financeRes.value.data || [] : [];
  const photos = photosRes.status === 'fulfilled' ? photosRes.value.data || [] : [];
  const logbook = logbookRes.status === 'fulfilled' ? logbookRes.value.data || [] : [];

  // Consultar si las crías ya tienen registro en animal_weanings
  let weanedMap = new Map();
  if (rawOffspring.length > 0) {
    const offspringIds = rawOffspring.map((c) => c.id);
    const { data: offWeanings } = await supabase
      .from('animal_weanings')
      .select('*')
      .in('animal_id', offspringIds);
    (offWeanings || []).forEach((w) => weanedMap.set(w.animal_id, w));
  }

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
    // Primero las crías SIN destetar (más recientes arriba), luego las destetadas
    .sort((a, b) => {
      if (a.isWeaned !== b.isWeaned) return a.isWeaned ? 1 : -1;
      const ta = a.birth_date ? new Date(a.birth_date).getTime() : 0;
      const tb = b.birth_date ? new Date(b.birth_date).getTime() : 0;
      return tb - ta;
    });

  return {
    animal,
    weighings,
    weanings,
    weaningStats: computeWeaningStats(animal, weighings, weanings),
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
