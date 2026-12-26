import { enqueueOperation } from '../../core/offlineQueue.js';

export async function listAnimals(supabase, { status = 'activo' } = {}) {
  const { data, error } = await supabase
    .from('animals')
    .select('*')
    .eq('status', status)
    .order('code', { ascending: true });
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
    reproductiveStatus = 'vacia',
    birthDate = null,
    damId = null,
    sireId = null,
    actorId,
    channel,
    isOnline
  }
) {
  const row = {
    client_id: crypto.randomUUID(),
    code: code.trim().toUpperCase(),
    name: name || null,
    sex,
    category,
    status: 'activo',
    reproductive_status: reproductiveStatus,
    birth_date: birthDate || null,
    dam_id: damId || null,
    sire_id: sireId || null,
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

  const { data, error } = await supabase
    .from('animals')
    .insert(row)
    .select()
    .single();
  if (error) throw error;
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

  const { data, error } = await supabase
    .from('weighings')
    .insert(row)
    .select()
    .single();
  if (error) throw error;

  await supabase
    .from('animals')
    .update({ last_weight_kg: Number(weightKg), last_weight_at: now, updated_at: now })
    .eq('id', animalId);

  return data;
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

  const { data: urlData } = supabase.storage
    .from('animal-photos')
    .getPublicUrl(path);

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
