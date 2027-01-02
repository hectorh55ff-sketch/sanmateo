import { enqueueOperation } from '../../core/offlineQueue.js';

const PHOTO_BUCKET = 'animal-photos';

export async function getAnimalProfile(supabase, animalId) {
  if (!animalId) throw new Error('Falta animalId para cargar la ficha.');

  const { data: animal, error: animalErr } = await supabase
    .from('animals')
    .select('*')
    .eq('id', animalId)
    .single();
  if (animalErr) throw animalErr;

  const [photosRes, weaningsRes, offspringRes, logbookRes] = await Promise.allSettled([
    supabase
      .from('animal_photos')
      .select('*')
      .eq('animal_id', animalId)
      .order('created_at', { ascending: false }),
    supabase
      .from('animal_weanings')
      .select('*')
      .eq('animal_id', animalId)
      .order('weaning_date', { ascending: false }),
    supabase
      .from('animals')
      .select('*')
      .or(`dam_id.eq.${animalId},sire_id.eq.${animalId}`)
      .order('created_at', { ascending: false }),
    supabase
      .from('animal_logbook')
      .select('*')
      .eq('animal_id', animalId)
      .order('event_at', { ascending: false })
  ]);

  const rawPhotos =
    photosRes.status === 'fulfilled' && !photosRes.value.error
      ? photosRes.value.data || []
      : [];

  const photos = rawPhotos.map((p) => ({
    ...p,
    photo_url: p.public_url || p.photo_url || null
  }));

  return {
    animal,
    photos,
    weanings:
      weaningsRes.status === 'fulfilled' && !weaningsRes.value.error
        ? weaningsRes.value.data || []
        : [],
    offspring:
      offspringRes.status === 'fulfilled' && !offspringRes.value.error
        ? offspringRes.value.data || []
        : [],
    logbook:
      logbookRes.status === 'fulfilled' && !logbookRes.value.error
        ? logbookRes.value.data || []
        : []
  };
}

export async function setAnimalStatus(
  supabase,
  { animalId, status, isOnline = true }
) {
  if (!animalId || !status) return null;

  if (!isOnline) {
    return enqueueOperation({
      module: 'herd',
      table: 'animals',
      action: 'update',
      payload: {
        id: animalId,
        status,
        updated_at: new Date().toISOString()
      }
    });
  }

  const { data, error } = await supabase
    .from('animals')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', animalId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function recordWeaning(
  supabase,
  {
    animalId,
    weaningDate,
    weaningAgeDays = null,
    weaningWeightKg = null,
    priceUsd = null,
    priceType = 'estimated_market',
    destinationLot = null,
    notes = null,
    actorId = null,
    channel = 'web',
    isOnline = true
  }
) {
  if (!animalId) throw new Error('Falta animalId para registrar el destete.');

  const payload = {
    client_id: crypto.randomUUID(),
    animal_id: animalId,
    weaning_date: weaningDate || new Date().toISOString().slice(0, 10),
    weaning_age_days: weaningAgeDays,
    weaning_weight_kg: weaningWeightKg,
    price_usd: priceUsd,
    price_type: priceType || 'estimated_market',
    destination_lot: destinationLot || null,
    notes: notes || null,
    created_by: actorId || null
  };

  if (!isOnline) {
    await enqueueOperation({
      module: 'herd',
      table: 'animal_weanings',
      action: 'insert',
      deviceChannel: channel,
      payload
    });
    return payload;
  }

  const { data, error } = await supabase
    .from('animal_weanings')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;

  if (weaningWeightKg !== null && Number.isFinite(Number(weaningWeightKg))) {
    await supabase
      .from('animals')
      .update({
        last_weight_kg: Number(weaningWeightKg),
        last_weight_at: new Date().toISOString()
      })
      .eq('id', animalId);
  }

  return data;
}

export async function uploadAnimalPhoto(
  supabase,
  { animalId, file, note = null, actorId = null }
) {
  if (!animalId || !file) throw new Error('Falta animalId o archivo de foto.');

  const ext = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '');
  const path = `${animalId}/${Date.now()}-${crypto.randomUUID()}.${ext || 'jpg'}`;

  const { error: uploadErr } = await supabase.storage
    .from(PHOTO_BUCKET)
    .upload(path, file, { upsert: false });
  if (uploadErr) throw uploadErr;

  const { data: pub } = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path);
  const publicUrl = pub?.publicUrl || null;

  const { data: photoRow, error: dbErr } = await supabase
    .from('animal_photos')
    .insert({
      client_id: crypto.randomUUID(),
      animal_id: animalId,
      storage_path: path,
      public_url: publicUrl,
      taken_at: new Date().toISOString(),
      note: note || null,
      uploaded_by: actorId || null
    })
    .select()
    .single();
  if (dbErr) throw dbErr;

  if (publicUrl) {
    await supabase
      .from('animals')
      .update({ current_photo_url: publicUrl })
      .eq('id', animalId);
  }

  return {
    ...photoRow,
    photo_url: photoRow?.public_url || publicUrl || null
  };
}

export async function deleteAnimalPhoto(
  supabase,
  { animalId, photoId = null, storagePath = null, photoUrl = null }
) {
  if (!animalId) throw new Error('Falta animalId para eliminar la foto.');

  let resolvedPath = storagePath
    ? String(storagePath).replace(/^animal-photos\//, '').trim()
    : '';

  if (!resolvedPath && photoUrl && String(photoUrl).includes('/animal-photos/')) {
    resolvedPath = String(photoUrl).split('/animal-photos/')[1]?.split('?')[0] || '';
  }

  if (resolvedPath) {
    const { error: storageErr } = await supabase.storage
      .from(PHOTO_BUCKET)
      .remove([resolvedPath]);
    if (storageErr) {
      console.warn('No se pudo borrar del bucket:', storageErr.message);
    }
  }

  if (photoId && !String(photoId).startsWith('local-')) {
    const { error: dbErr } = await supabase
      .from('animal_photos')
      .delete()
      .eq('id', photoId);
    if (dbErr) throw dbErr;
  } else if (resolvedPath) {
    await supabase
      .from('animal_photos')
      .delete()
      .eq('animal_id', animalId)
      .eq('storage_path', resolvedPath);
  }

  const { data: animalRow } = await supabase
    .from('animals')
    .select('current_photo_url')
    .eq('id', animalId)
    .maybeSingle();

  const isCurrent =
    animalRow?.current_photo_url &&
    ((photoUrl && animalRow.current_photo_url === photoUrl) ||
      (resolvedPath && String(animalRow.current_photo_url).includes(resolvedPath)));

  if (isCurrent) {
    const { data: remaining } = await supabase
      .from('animal_photos')
      .select('public_url')
      .eq('animal_id', animalId)
      .order('created_at', { ascending: false })
      .limit(1);

    const nextUrl = remaining?.[0]?.public_url || null;
    await supabase
      .from('animals')
      .update({ current_photo_url: nextUrl })
      .eq('id', animalId);
  }

  return true;
}
