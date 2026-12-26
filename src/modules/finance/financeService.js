import { enqueueOperation } from '../../core/offlineQueue.js';

export async function recordTransaction(
  supabase,
  {
    txDate,
    txType, // 'ingreso' | 'egreso'
    category,
    description,
    amountUsd,
    amountVes = null,
    exchangeRate = null,
    paymentMethod = null,
    lotId = null,
    animalId = null,
    paddockId = null,
    actorId,
    channel,
    isOnline
  }
) {
  const row = {
    client_id: crypto.randomUUID(),
    tx_date: txDate,
    tx_type: txType,
    category,
    description,
    amount_usd: Number(amountUsd),
    amount_ves: amountVes !== null ? Number(amountVes) : null,
    exchange_rate: exchangeRate !== null ? Number(exchangeRate) : null,
    payment_method: paymentMethod,
    lot_id: lotId,
    animal_id: animalId,
    paddock_id: paddockId,
    recorded_by: actorId
  };

  if (!isOnline) {
    return enqueueOperation({
      module: 'finance',
      table: 'finance_transactions',
      action: 'insert',
      deviceChannel: channel,
      payload: row
    });
  }

  const { data, error } = await supabase
    .from('finance_transactions')
    .insert(row)
    .select()
    .single();
  if (error) throw error;
  return data;
}
