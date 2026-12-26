import { enqueueOperation } from '../../core/offlineQueue.js';

export async function hasActiveMilkWithdrawal(supabase, animalId, dateStr) {
  const { data, error } = await supabase
    .from('health_applications')
    .select('id, withdrawal_milk_until')
    .eq('animal_id', animalId)
    .gte('withdrawal_milk_until', dateStr)
    .limit(1);

  if (error) throw error;
  return (data || []).length > 0;
}

export async function recordMilkShift(
  supabase,
  { animalId, milkDate, shift, liters, notes, actorId, channel, isOnline }
) {
  const inWithdrawal = isOnline
    ? await hasActiveMilkWithdrawal(supabase, animalId, milkDate)
    : false;

  const row = {
    client_id: crypto.randomUUID(),
    animal_id: animalId,
    milk_date: milkDate,
    shift, // 'AM' | 'PM'
    liters: Number(liters),
    is_discarded: inWithdrawal,
    notes: notes || null,
    recorded_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'milk',
      table: 'milk_records',
      action: 'upsert',
      deviceChannel: channel,
      payload: row
    });
  }

  const { data, error } = await supabase
    .from('milk_records')
    .upsert(row, { onConflict: 'animal_id,milk_date,shift' })
    .select()
    .single();
  if (error) throw error;
  return data;
}
