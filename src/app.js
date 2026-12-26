import { supabase } from './core/supabaseClient.js';
import { getPendingOperations, syncOfflineQueue } from './core/offlineQueue.js';
import { listAnimals, saveAnimal } from './modules/herd/herdService.js';
import { registerEmergencyMedication } from './modules/health-reproduction/healthService.js';
import { recordMilkShift } from './modules/milk/milkService.js';
import { registerPaddockLog } from './modules/paddocks/paddockService.js';
import { recordTransaction } from './modules/finance/financeService.js';

const root = document.getElementById('app-root');
const nav = document.getElementById('main-nav');
const statusBadge = document.getElementById('status-badge');
const pendingCountEl = document.getElementById('pending-count');
const userLabel = document.getElementById('user-label');
const btnSync = document.getElementById('btn-sync');
const btnLogout = document.getElementById('btn-logout');

let currentSession = null;
let currentRoute = 'herd';

function detectChannel() {
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
  const ua = navigator.userAgent.toLowerCase();
  if (isStandalone && /iphone|ipad|ipod/.test(ua)) return 'ios_pwa';
  if (isStandalone) return 'android_pwa';
  if (/android|iphone|ipad|mobile/.test(ua)) return 'tablet';
  return 'web_desktop';
}

function updateNetworkBadge() {
  const online = navigator.onLine;
  statusBadge.textContent = online ? '● Online' : '● Offline';
  statusBadge.className = online ? 'badge badge--online' : 'badge badge--offline';
}

async function refreshPendingCount() {
  const pending = await getPendingOperations();
  pendingCountEl.textContent = `Pendientes: ${pending.length}`;
  pendingCountEl.className = pending.length > 0 ? 'badge badge--offline' : 'badge badge--online';
}

async function runSync() {
  if (!currentSession || !navigator.onLine) return;
  btnSync.disabled = true;
  try {
    const res = await syncOfflineQueue(supabase, currentSession.user.id);
    await refreshPendingCount();
    if (res.synced > 0) await renderRoute(currentRoute);
  } finally {
    btnSync.disabled = false;
  }
}

function renderLogin() {
  nav.style.display = 'none';
  btnLogout.style.display = 'none';
  userLabel.textContent = '';

  root.innerHTML = `
    <div class="card" style="max-width: 420px; margin: 40px auto;">
      <h2>Iniciar sesión</h2>
      <form id="login-form" class="stack">
        <input id="email" type="email" placeholder="Correo" required />
        <input id="password" type="password" placeholder="Contraseña" required />
        <button type="submit" class="btn-primary">Entrar</button>
        <p id="login-error" class="error-text"></p>
      </form>
    </div>
  `;

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('email').value.trim();
    const password = document.getElementById('password').value;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      document.getElementById('login-error').textContent = error.message;
    }
  });
}

async function renderHerd() {
  const animals = navigator.onLine ? await listAnimals(supabase).catch(() => []) : [];
  root.innerHTML = `
    <div class="card">
      <h2>Rebaño — Alta rápida</h2>
      <form id="animal-form" class="row">
        <input name="code" placeholder="Arete / Chapa" required />
        <input name="name" placeholder="Nombre (opcional)" />
        <select name="sex">
          <option value="F">Hembra</option>
          <option value="M">Macho</option>
        </select>
        <select name="category">
          <option value="vaca_ordeno">Vaca ordeño</option>
          <option value="horra">Horra</option>
          <option value="novilla">Novilla</option>
          <option value="becerro">Becerro</option>
          <option value="toro">Toro</option>
        </select>
        <button type="submit" class="btn-primary">Guardar</button>
      </form>
      <p id="herd-msg" class="success-text" style="margin-top: 8px;"></p>
    </div>
    <div class="card">
      <h3>Animales activos (${animals.length})</h3>
      <table>
        <thead><tr><th>Código</th><th>Nombre</th><th>Categoría</th><th>Último peso</th></tr></thead>
        <tbody>
          ${animals.map((a) => `
            <tr>
              <td>${a.code}</td>
              <td>${a.name || '-'}</td>
              <td>${a.category}</td>
              <td>${a.last_weight_kg ? `${a.last_weight_kg} kg` : '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById('animal-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const msg = document.getElementById('herd-msg');
    try {
      await saveAnimal(supabase, {
        code: fd.get('code'),
        name: fd.get('name'),
        sex: fd.get('sex'),
        category: fd.get('category'),
        actorId: currentSession.user.id,
        channel: detectChannel(),
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      await renderHerd();
    } catch (err) {
      msg.className = 'error-text';
      msg.textContent = err?.message || String(err);
    }
  });
}

async function renderHealth() {
  root.innerHTML = `
    <div class="card card--alert">
      <h2>Sanidad — Emergencia con retiro</h2>
      <form id="emerg-form" class="row">
        <input name="animalId" placeholder="UUID del animal" required />
        <input name="productName" placeholder="Medicamento" required />
        <input name="doseApplied" placeholder="Dosis" required />
        <input name="milkDays" type="number" min="0" value="0" placeholder="Retiro leche (días)" />
        <input name="meatDays" type="number" min="0" value="0" placeholder="Retiro carne (días)" />
        <button type="submit" class="btn-primary">Registrar</button>
      </form>
      <p id="health-msg" class="success-text" style="margin-top: 8px;"></p>
    </div>
  `;
  document.getElementById('emerg-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const msg = document.getElementById('health-msg');
    try {
      await registerEmergencyMedication(supabase, {
        animalId: fd.get('animalId').trim(),
        eventDate: new Date().toISOString().slice(0, 10),
        productName: fd.get('productName'),
        doseApplied: fd.get('doseApplied'),
        withdrawalMilkDays: Number(fd.get('milkDays') || 0),
        withdrawalMeatDays: Number(fd.get('meatDays') || 0),
        actorId: currentSession.user.id,
        channel: detectChannel(),
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      msg.className = 'success-text';
      msg.textContent = 'Registro guardado.';
    } catch (err) {
      msg.className = 'error-text';
      msg.textContent = err?.message || String(err);
    }
  });
}

async function renderMilk() {
  root.innerHTML = `
    <div class="card">
      <h2>Ordeño AM / PM</h2>
      <form id="milk-form" class="row">
        <input name="animalId" placeholder="UUID del animal" required />
        <select name="shift"><option value="AM">AM</option><option value="PM">PM</option></select>
        <input name="liters" type="number" step="0.1" min="0" placeholder="Litros" required />
        <button type="submit" class="btn-primary">Guardar ordeño</button>
      </form>
      <p id="milk-msg" class="success-text" style="margin-top: 8px;"></p>
    </div>
  `;
  document.getElementById('milk-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const msg = document.getElementById('milk-msg');
    try {
      await recordMilkShift(supabase, {
        animalId: fd.get('animalId').trim(),
        milkDate: new Date().toISOString().slice(0, 10),
        shift: fd.get('shift'),
        liters: Number(fd.get('liters')),
        actorId: currentSession.user.id,
        channel: detectChannel(),
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      msg.className = 'success-text';
      msg.textContent = 'Ordeño registrado.';
    } catch (err) {
      msg.className = 'error-text';
      msg.textContent = err?.message || String(err);
    }
  });
}

async function renderPaddocks() {
  root.innerHTML = `
    <div class="card">
      <h2>Potreros — Bitácora</h2>
      <form id="paddock-form" class="row">
        <input name="paddockId" placeholder="UUID del potrero" required />
        <select name="eventType">
          <option value="entrada">Entrada</option>
          <option value="salida">Salida</option>
          <option value="rebrote">Rebrote</option>
          <option value="riego">Riego</option>
        </select>
        <input name="height" type="number" step="0.5" placeholder="Altura pasto (cm)" />
        <button type="submit" class="btn-primary">Registrar</button>
      </form>
      <p id="paddock-msg" class="success-text" style="margin-top: 8px;"></p>
    </div>
  `;
  document.getElementById('paddock-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const msg = document.getElementById('paddock-msg');
    try {
      await registerPaddockLog(supabase, {
        paddockId: fd.get('paddockId').trim(),
        eventDate: new Date().toISOString().slice(0, 10),
        eventType: fd.get('eventType'),
        grassHeightCm: fd.get('height') ? Number(fd.get('height')) : null,
        actorId: currentSession.user.id,
        channel: detectChannel(),
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      msg.className = 'success-text';
      msg.textContent = 'Bitácora guardada.';
    } catch (err) {
      msg.className = 'error-text';
      msg.textContent = err?.message || String(err);
    }
  });
}

async function renderFinance() {
  root.innerHTML = `
    <div class="card">
      <h2>Finanzas (USD / VES)</h2>
      <form id="finance-form" class="row">
        <select name="txType"><option value="ingreso">Ingreso</option><option value="egreso">Egreso</option></select>
        <input name="category" placeholder="Categoría (ej. venta_leche)" required />
        <input name="description" placeholder="Descripción" required />
        <input name="amountUsd" type="number" step="0.01" min="0" placeholder="Monto USD" required />
        <button type="submit" class="btn-primary">Guardar</button>
      </form>
      <p id="finance-msg" class="success-text" style="margin-top: 8px;"></p>
    </div>
  `;
  document.getElementById('finance-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const msg = document.getElementById('finance-msg');
    try {
      await recordTransaction(supabase, {
        txDate: new Date().toISOString().slice(0, 10),
        txType: fd.get('txType'),
        category: fd.get('category'),
        description: fd.get('description'),
        amountUsd: Number(fd.get('amountUsd')),
        actorId: currentSession.user.id,
        channel: detectChannel(),
        isOnline: navigator.onLine
      });
      await refreshPendingCount();
      msg.className = 'success-text';
      msg.textContent = 'Movimiento guardado.';
    } catch (err) {
      msg.className = 'error-text';
      msg.textContent = err?.message || String(err);
    }
  });
}

async function renderRoute(route) {
  currentRoute = route;
  nav.querySelectorAll('button').forEach((b) => {
    b.classList.toggle('active', b.dataset.route === route);
  });

  if (route === 'herd') return renderHerd();
  if (route === 'health') return renderHealth();
  if (route === 'milk') return renderMilk();
  if (route === 'paddocks') return renderPaddocks();
  if (route === 'finance') return renderFinance();
}

nav.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-route]');
  if (btn) renderRoute(btn.dataset.route);
});

btnSync.addEventListener('click', runSync);
btnLogout.addEventListener('click', () => supabase.auth.signOut());

window.addEventListener('online', async () => {
  updateNetworkBadge();
  await runSync();
});
window.addEventListener('offline', updateNetworkBadge);

supabase.auth.onAuthStateChange(async (_event, session) => {
  currentSession = session;
  if (!session) {
    renderLogin();
    return;
  }
  nav.style.display = 'flex';
  btnLogout.style.display = 'inline-block';
  userLabel.textContent = session.user.email;
  await refreshPendingCount();
  await runSync();
  await renderRoute(currentRoute);
});

updateNetworkBadge();
refreshPendingCount();
supabase.auth.getSession().then(({ data }) => {
  currentSession = data.session;
  if (!data.session) renderLogin();
});
