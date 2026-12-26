const DB_NAME = 'finca_san_mateo_offline';
const DB_VERSION = 1;
const STORE = 'sync_queue';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'client_id' });
        store.createIndex('status', 'status', { unique: false });
        store.createIndex('created_at', 'created_at', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOperation({ module, table, action, payload, deviceChannel }) {
  const db = await openDB();
  const item = {
    client_id: crypto.randomUUID(),
    module,
    table,
    action, // 'insert' | 'update'
    payload,
    device_channel: deviceChannel,
    status: 'pending', // 'pending' | 'syncing' | 'failed'
    attempts: 0,
    last_error: null,
    created_at: new Date().toISOString()
  };

  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(item);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });

  return item;
}

export async function listPendingOperations() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => {
      const items = (req.result || []).filter((x) => x.status !== 'synced');
      items.sort((a, b) => a.created_at.localeCompare(b.created_at));
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function flushQueue(supabase, onProgress) {
  if (!navigator.onLine) return { synced: 0, pending: (await listPendingOperations()).length };

  const db = await openDB();
  const items = await listPendingOperations();
  let synced = 0;

  for (const item of items) {
    try {
      item.status = 'syncing';
      item.attempts += 1;

      const row = { ...item.payload, client_id: item.client_id };
      const { error } =
        item.action === 'update'
          ? await supabase.from(item.table).update(row).eq('id', row.id)
          : await supabase.from(item.table).upsert(row, { onConflict: 'client_id' });

      if (error) throw error;

      await supabase.from('audit_logs').insert({
        module: item.module,
        action: 'sync',
        client_id: item.client_id,
        device_channel: item.device_channel,
        payload: { table: item.table, op: item.action }
      });

      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(item.client_id);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });

      synced += 1;
      onProgress?.({ synced, total: items.length, current: item.client_id });
    } catch (err) {
      item.status = 'failed';
      item.last_error = err?.message || 'Error de red';
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(item);
    }
  }

  const remaining = (await listPendingOperations()).length;
  return { synced, pending: remaining };
}
