function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAnimalDrawer(profile, { activeTab = 'logbook', canWrite = true } = {}) {
  const { animal, weaningStats, weanings, weighings, offspring, healthApplications, logbook } = profile;
  const latestWeaning = weaningStats.latest;

  return `
    <div id="herd-drawer" style="margin-top:16px;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
        <div>
          <h3 style="margin:0;color:#14532d;">Ficha ${esc(animal.code)} ${animal.name ? `· ${esc(animal.name)}` : ''}</h3>
          <small style="color:#475569;">
            ${esc(animal.category || '—')} · ${esc(animal.sex || '—')} · Estado: ${esc(animal.status || 'activo')} · Reprod: ${esc(animal.reproductive_status || '—')}
          </small>
        </div>
        <button id="close-herd-drawer" type="button" style="padding:6px 12px;border:1px solid #94a3b8;border-radius:8px;background:#fff;cursor:pointer;">
          Cerrar ficha
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;">
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Días prom. destete</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgAgeDays != null ? `${Math.round(weaningStats.avgAgeDays)} d` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Peso destete prom.</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgWeightKg != null ? `${weaningStats.avgWeightKg.toFixed(1)} kg` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">GDP destete</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgAdgKgDay != null ? `${weaningStats.avgAdgKgDay.toFixed(2)} kg/d` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Precio / Valor destete</div>
          <div style="font-size:18px;font-weight:700;">${latestWeaning?.price_usd != null ? `$${Number(latestWeaning.price_usd).toFixed(2)}` : '—'}</div>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
        ${[
          ['logbook', `Bitácora (${logbook.length})`],
          ['health', `Sanidad / Vacunas (${healthApplications.length})`],
          ['weights', `Pesajes (${weighings.length})`],
          ['weaning', `Crías y Destete (${offspring.length + weanings.length})`]
        ]
          .map(
            ([key, label]) => `
            <button type="button" data-herd-tab="${key}" style="padding:6px 12px;border-radius:8px;border:1px solid #166534;cursor:pointer;font-weight:600;background:${
              activeTab === key ? '#166534' : '#fff'
            };color:${activeTab === key ? '#fff' : '#166534'};">${esc(label)}</button>
          `
          )
          .join('')}
      </div>

      ${renderTabBody(activeTab, profile, canWrite)}
    </div>
  `;
}

function renderTabBody(tab, profile, canWrite) {
  if (tab === 'health') {
    if (!profile.healthApplications.length) return '<p style="color:#64748b;">Sin eventos sanitarios registrados.</p>';
    return `
      <ul style="margin:0;padding-left:18px;">
        ${profile.healthApplications
          .map(
            (h) => `<li><strong>${esc(h.health_events?.event_type || 'Evento')}</strong> · ${esc(h.health_events?.product_name || '')} · Dosis: ${esc(h.dose_applied || '—')} · Retiro leche: ${esc(h.withdrawal_milk_until || '—')}</li>`
          )
          .join('')}
      </ul>
    `;
  }

  if (tab === 'weights') {
    if (!profile.weighings.length) return '<p style="color:#64748b;">Sin pesajes registrados.</p>';
    return `
      <ul style="margin:0;padding-left:18px;">
        ${profile.weighings
          .map(
            (w) => `<li><strong>${esc(w.weight_kg)} kg</strong> · ${esc(w.method || 'báscula')} · ${new Date(w.weighed_at).toLocaleDateString('es-VE')} ${w.notes ? `— ${esc(w.notes)}` : ''}</li>`
          )
          .join('')}
      </ul>
    `;
  }

  if (tab === 'weaning') {
    return `
      ${
        canWrite
          ? `
          <form id="weaning-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px;">
            <input name="weaning_date" type="date" required style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            <input name="weaning_age_days" type="number" placeholder="Días al destete" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            <input name="weaning_weight_kg" type="number" step="any" placeholder="Peso destete (kg)" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            <input name="price_usd" type="number" step="any" placeholder="Precio USD" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            <select name="price_type" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
              <option value="estimated_market">Estimado mercado</option>
              <option value="sold">Vendido</option>
              <option value="internal_transfer">Pase interno</option>
            </select>
            <button type="submit" style="padding:8px 12px;background:#166534;color:#fff;border:none;border-radius:6px;font-weight:600;cursor:pointer;">Guardar destete</button>
          </form>
        `
          : ''
      }
      <div style="margin-bottom:10px;">
        <strong>Destetes registrados:</strong>
        ${
          profile.weanings.length
            ? `<ul style="margin:4px 0 0;padding-left:18px;">${profile.weanings
                .map(
                  (w) => `<li>${esc(w.weaning_date)} · ${esc(w.weaning_age_days ?? '—')} días · ${esc(w.weaning_weight_kg ?? '—')} kg · ${w.price_usd != null ? `$${esc(w.price_usd)}` : 'sin precio'} (${esc(w.price_type)})</li>`
                )
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin destetes registrados.</p>'
        }
      </div>
      <div>
        <strong>Crías vinculadas:</strong>
        ${
          profile.offspring.length
            ? `<ul style="margin:4px 0 0;padding-left:18px;">${profile.offspring
                .map((c) => `<li>${esc(c.code)} ${c.name ? `(${esc(c.name)})` : ''} · ${esc(c.sex)} · Nac: ${esc(c.birth_date || '—')} · Estado: ${esc(c.status)}</li>`)
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin crías vinculadas.</p>'
        }
      </div>
    `;
  }

  if (!profile.logbook.length) return '<p style="color:#64748b;">Sin movimientos en la bitácora.</p>';
  return `
    <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">
      ${profile.logbook
        .map(
          (ev) => `
          <li>
            <span style="font-size:11px;font-weight:700;text-transform:uppercase;color:#166534;">[${esc(ev.category)}]</span>
            <strong>${esc(ev.title)}</strong>
            <small style="color:#64748b;">· ${ev.event_at ? new Date(ev.event_at).toLocaleDateString('es-VE') : ''}</small>
            ${ev.details ? `<div style="color:#334155;font-size:12px;">${esc(ev.details)}</div>` : ''}
          </li>
        `
        )
        .join('')}
    </ul>
  `;
}
