function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAnimalDrawer(profile, { activeTab = 'logbook', canWrite = true } = {}) {
  const {
    animal = {},
    weaningStats = {},
    weanings = [],
    weighings = [],
    offspring = [],
    healthApplications = [],
    logbook = [],
    photos = []
  } = profile || {};

  const latestWeaning = weaningStats.latest;
  const unweanedCalves = offspring.filter((c) => !c.weaned_at && c.status !== 'destetado');

  return `
    <div id="herd-drawer" style="margin-top:16px;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${
            animal.current_photo_url
              ? `<img src="${esc(animal.current_photo_url)}" alt="${esc(animal.code || 'Animal')}" style="width:68px;height:68px;object-fit:cover;border-radius:10px;border:1px solid #cbd5e1;background:#fff;" />`
              : `<div style="width:68px;height:68px;border-radius:10px;border:1px dashed #94a3b8;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;color:#64748b;font-size:12px;">Sin foto</div>`
          }
          <div>
            <h3 style="margin:0;color:#14532d;">Ficha ${esc(animal.code)} ${animal.name ? `· ${esc(animal.name)}` : ''}</h3>
            <small style="color:#475569;">
              ${esc(animal.category || '—')} · ${esc(animal.breed || 'Sin raza')} · ${esc(animal.sex || '—')} · Estado: ${esc(animal.status || 'activo')} · Reprod: ${esc(animal.reproductive_status || '—')}
            </small>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${
            canWrite && animal.id
              ? `
                <button type="button" data-animal-status="activo" style="padding:6px 10px;border:1px solid #166534;border-radius:8px;background:#fff;color:#166534;font-size:12px;font-weight:600;cursor:pointer;">Activo</button>
                <button type="button" data-animal-status="vendido" style="padding:6px 10px;border:1px solid #b45309;border-radius:8px;background:#fff;color:#b45309;font-size:12px;font-weight:600;cursor:pointer;">Vendido</button>
              `
              : ''
          }
          <button id="close-herd-drawer" type="button" style="padding:6px 12px;border:1px solid #94a3b8;border-radius:8px;background:#fff;cursor:pointer;">
            Cerrar ficha
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;">
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Días prom. destete</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgAgeDays != null ? `${Math.round(weaningStats.avgAgeDays)} d` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Peso destete prom.</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgWeightKg != null ? `${Number(weaningStats.avgWeightKg).toFixed(1)} kg` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">GDP destete</div>
          <div style="font-size:18px;font-weight:700;">${weaningStats.avgAdgKgDay != null ? `${Number(weaningStats.avgAdgKgDay).toFixed(2)} kg/d` : '—'}</div>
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
          ['weaning', `Crías y Destete (${offspring.length + weanings.length})`],
          ['photos', `Fotos (${photos.length + (animal.current_photo_url ? 1 : 0)})`]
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

      ${renderTabBody(activeTab, { animal, weanings, weighings, offspring, unweanedCalves, healthApplications, logbook, photos }, canWrite)}
    </div>
  `;
}

function renderTabBody(tab, data, canWrite) {
  const { animal, weanings, weighings, offspring, unweanedCalves, healthApplications, logbook, photos } = data;

  if (tab === 'photos') {
    const gallery = [
      ...(animal.current_photo_url
        ? [{ url: animal.current_photo_url, note: 'Foto principal actual' }]
        : []),
      ...photos.map((p) => ({
        url: p.photo_url || p.url || '',
        note: p.note || p.created_at || ''
      }))
    ].filter((item) => item.url);

    if (!gallery.length) {
      return '<p style="color:#64748b;">Sin fotos registradas para este animal.</p>';
    }

    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:10px;">
        ${gallery
          .map(
            (item) => `
            <figure style="margin:0;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:8px;">
              <img src="${esc(item.url)}" alt="${esc(animal.code || 'Foto')}" style="width:100%;height:130px;object-fit:cover;border-radius:6px;" />
              ${item.note ? `<figcaption style="margin-top:6px;font-size:11px;color:#475569;">${esc(item.note)}</figcaption>` : ''}
            </figure>
          `
          )
          .join('')}
      </div>
    `;
  }

  if (tab === 'health') {
    if (!healthApplications.length) return '<p style="color:#64748b;">Sin eventos sanitarios registrados.</p>';
    return `
      <ul style="margin:0;padding-left:18px;">
        ${healthApplications
          .map(
            (h) => `<li><strong>${esc(h.health_events?.event_type || 'Evento')}</strong> · ${esc(h.health_events?.product_name || '')} · Dosis: ${esc(h.dose_applied || '—')} · Retiro leche: ${esc(h.withdrawal_milk_until || '—')}</li>`
          )
          .join('')}
      </ul>
    `;
  }

  if (tab === 'weights') {
    if (!weighings.length) return '<p style="color:#64748b;">Sin pesajes registrados.</p>';
    return `
      <ul style="margin:0;padding-left:18px;">
        ${weighings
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
        unweanedCalves.length && canWrite
          ? `
          <div style="margin-bottom:12px;padding:10px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;">
            <strong style="color:#92400e;font-size:12.5px;">Crías pendientes por destetar:</strong>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              ${unweanedCalves
                .map(
                  (c) => `
                  <button
                    type="button"
                    data-select-calf-wean="${esc(c.id)}"
                    data-calf-weight="${esc(c.last_weight_kg ?? c.birth_weight_kg ?? '')}"
                    style="padding:5px 10px;border:1px solid #d97706;border-radius:6px;background:#fff;color:#92400e;font-size:12px;font-weight:600;cursor:pointer;"
                  >
                    Destetar ${esc(c.code)} ${c.name ? `(${esc(c.name)})` : ''}
                  </button>
                `
                )
                .join('')}
            </div>
          </div>
        `
          : ''
      }
      ${
        canWrite
          ? `
          <form id="weaning-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px;">
            <input type="hidden" name="target_animal_id" value="${esc(animal.id || '')}" />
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
          weanings.length
            ? `<ul style="margin:4px 0 0;padding-left:18px;">${weanings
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
          offspring.length
            ? `<ul style="margin:4px 0 0;padding-left:18px;">${offspring
                .map((c) => `<li>${esc(c.code)} ${c.name ? `(${esc(c.name)})` : ''} · ${esc(c.sex)} · Nac: ${esc(c.birth_date || '—')} · Estado: ${esc(c.status)}</li>`)
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin crías vinculadas.</p>'
        }
      </div>
    `;
  }

  if (!logbook.length) return '<p style="color:#64748b;">Sin movimientos en la bitácora.</p>';
  return `
    <ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">
      ${logbook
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
