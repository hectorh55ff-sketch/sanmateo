import { enqueueOperation } from '../../core/offlineQueue.js';

export async function registerPaddockLog(
  supabase,
  { paddockId, lotId, eventDate, eventType, grassHeightCm, notes, actorId, channel, isOnline }
) {
  const row = {
    client_id: crypto.randomUUID(),
    paddock_id: paddockId,
    lot_id: lotId || null,
    event_date: eventDate,
    event_type: eventType, // 'entrada' | 'salida' | 'rebrote' | 'riego' | ...
    grass_height_cm: grassHeightCm ?? null,
    notes: notes || null,
    recorded_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'paddocks',
      table: 'paddock_logs',
      action: 'insert',
      deviceChannel: channel,
      payload: row
    });
  }

  const { data, error } = await supabase.from('paddock_logs').insert(row).select().single();
  if (error) throw error;

  const nextStatus =
    eventType === 'entrada' ? 'ocupado' : eventType === 'salida' ? 'descanso' : null;
  if (nextStatus) {
    await supabase
      .from('paddocks')
      .update({ status: nextStatus, current_lot_id: nextStatus === 'ocupado' ? lotId : null })
      .eq('id', paddockId);
  }

  return data;
}
