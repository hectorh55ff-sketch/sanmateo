const DB_NAME = 'sanmateo_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'pending_operations';

function openQueueDB() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no está disponible en este navegador.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true
        });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Error abriendo IndexedDB.'));
  });
}

function withStore(mode, callback) {
  return openQueueDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, mode);
        const store = tx.objectStore(STORE_NAME);
        let result;

        try {
          result = callback(store);
        } catch (err) {
          reject(err);
          return;
        }

        tx.oncomplete = () => resolve(result);
        tx.onerror = () => reject(tx.error || new Error('Error en transacción IndexedDB.'));
        tx.onabort = () => reject(tx.error || new Error('Transacción IndexedDB abortada.'));
      })
  );
}

export async function enqueueOperation(operation) {
  const record = {
    module: operation.module || 'general',
    table: operation.table || null,
    action: operation.action || 'insert',
    payload: operation.payload ?? null,
    status: 'pending',
    retries: 0,
    lastError: null,
    createdAt: operation.createdAt || new Date().toISOString()
  };

  return withStore('readwrite', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.add(record);
      req.onsuccess = () => resolve({ ...record, id: req.result });
      req.onerror = () => reject(req.error);
    });
  });
}

export async function getPendingOperations() {
  return withStore('readonly', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        items.sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  });
}

export async function countPendingOperations() {
  const items = await getPendingOperations();
  return items.length;
}

export async function removeOperation(id) {
  return withStore('readwrite', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  });
}

export async function markOperationFailed(id, errorMessage = 'Error de sincronización') {
  return withStore('readwrite', (store) => {
    return new Promise((resolve, reject) => {
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const current = getReq.result;
        if (!current) {
          resolve(null);
          return;
        }
        const updated = {
          ...current,
          status: 'error',
          retries: (current.retries || 0) + 1,
          lastError: String(errorMessage),
          updatedAt: new Date().toISOString()
        };
        const putReq = store.put(updated);
        putReq.onsuccess = () => resolve(updated);
        putReq.onerror = () => reject(putReq.error);
      };
      getReq.onerror = () => reject(getReq.error);
    });
  });
}

export async function clearQueue() {
  return withStore('readwrite', (store) => {
    return new Promise((resolve, reject) => {
      const req = store.clear();
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  });
}

export async function syncOfflineQueue(supabaseClient, handlers = {}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { synced: 0, failed: 0, offline: true };
  }

  const queue = await getPendingOperations();
  let synced = 0;
  let failed = 0;

  for (const op of queue) {
    try {
      if (typeof handlers.execute === 'function') {
        await handlers.execute(op);
      } else if (supabaseClient && op.table && op.payload) {
        if (op.action === 'upsert') {
          const { error } = await supabaseClient.from(op.table).upsert(op.payload);
          if (error) throw new Error(error.message);
        } else if (op.action === 'update' && op.payload.id) {
          const { id, ...rest } = op.payload;
          const { error } = await supabaseClient.from(op.table).update(rest).eq('id', id);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await supabaseClient.from(op.table).insert(op.payload);
          if (error) throw new Error(error.message);
        }
      }
      await removeOperation(op.id);
      synced += 1;
    } catch (err) {
      failed += 1;
      await markOperationFailed(op.id, err?.message || 'Error de sincronización');
    }
  }

  return { synced, failed, offline: false };
}
