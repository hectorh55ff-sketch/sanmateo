function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderAnimalDrawer(
  profile,
  {
    activeTab = 'logbook',
    canWrite = true,
    isEditing = false,
    categories = [],
    animalsOptions = [],
    weaningDetail = null
  } = {}
) {
  const {
    animal = {},
    weaningStats = {},
    weanings = [],
    ownWeanings = [],
    weighings = [],
    offspring = [],
    healthApplications = [],
    logbook = [],
    photos = []
  } = profile || {};

  const calfOwnWeanings =
    Array.isArray(ownWeanings) && ownWeanings.length
      ? ownWeanings
      : offspring.length === 0
        ? weanings
        : [];

  const isWeanedOffspringView = offspring.length === 0 && calfOwnWeanings.length > 0;
  const latestWeaning = weaningStats.latest;
  const unweanedCalves = offspring.filter(
    (c) => !c.isWeaned && c.status !== 'destetado' && c.status !== 'destetada'
  );

  const photoUrlsSet = new Set(
    (Array.isArray(photos) ? photos : [])
      .map((p) => p?.photo_url || p?.url || p?.public_url || '')
      .filter(Boolean)
  );
  if (animal.current_photo_url) {
    photoUrlsSet.add(animal.current_photo_url);
  }
  const photoCount = photoUrlsSet.size;

  const findAnimalCode = (id) => {
    if (!id) return '';
    const match = animalsOptions.find((o) => String(o.id) === String(id));
    return match?.code || match?.label || '';
  };

  const weaningTabCount = isWeanedOffspringView ? 0 : offspring.length + weanings.length;

  const daysLeft =
    animal.calving_days_left != null && Number.isFinite(Number(animal.calving_days_left))
      ? Number(animal.calving_days_left)
      : null;

  const daysSuffix =
    daysLeft === null
      ? ''
      : daysLeft < 0
        ? ` · vencido +${Math.abs(daysLeft)} d`
        : daysLeft === 0
          ? ' · parto hoy'
          : ` · ~${daysLeft} d`;

  const reproSummary =
    animal.reproductive_status === 'prenada'
      ? `prenada${animal.pregnancy_months != null ? ` (${animal.pregnancy_months} m)` : ''}${daysSuffix}${animal.estimated_calving_date ? ` · est. ${animal.estimated_calving_date}` : ''}`
      : (animal.reproductive_status || '—');

  const nearCalvingBannerHtml =
    animal.reproductive_status === 'prenada' &&
    (Number(animal.pregnancy_months) >= 7.5 || (daysLeft !== null && daysLeft <= 45))
      ? `
        <div style="margin-bottom:12px;padding:10px 12px;background:#fef2f2;border:1px solid #fca5a5;border-left:5px solid #dc2626;border-radius:8px;color:#991b1b;font-size:12.5px;font-weight:600;">
          ⚠️ Próxima a parto${
            daysLeft !== null
              ? daysLeft < 0
                ? ` (vencido +${Math.abs(daysLeft)} días)`
                : daysLeft === 0
                  ? ' (parto estimado hoy)'
                  : ` (~${daysLeft} días restantes)`
              : ''
          }${animal.estimated_calving_date ? ` · Fecha est.: ${esc(animal.estimated_calving_date)}` : ''}. Priorizar lote de maternidad y revisión de ubre.
        </div>
      `
      : '';

  const kpiCardsHtml = isWeanedOffspringView
    ? `
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-bottom:14px;">
        <div style="padding:10px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;">
          <div style="font-size:11px;color:#166534;">Condición</div>
          <div style="font-size:18px;font-weight:700;color:#14532d;">Destetada</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Fecha destete</div>
          <div style="font-size:18px;font-weight:700;">${esc(calfOwnWeanings[0]?.weaning_date || '—')}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Peso al destete</div>
          <div style="font-size:18px;font-weight:700;">${calfOwnWeanings[0]?.weaning_weight_kg != null ? `${Number(calfOwnWeanings[0].weaning_weight_kg).toFixed(1)} kg` : '—'}</div>
        </div>
        <div style="padding:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;color:#64748b;">Peso actual</div>
          <div style="font-size:18px;font-weight:700;">${animal.last_weight_kg != null ? `${Number(animal.last_weight_kg).toFixed(1)} kg` : '—'}</div>
        </div>
      </div>
    `
    : `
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
    `;

  return `
    <div id="herd-drawer" style="margin-top:16px;padding:16px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:12px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${
            animal.current_photo_url
              ? `<img
                  src="${esc(animal.current_photo_url)}"
                  alt="${esc(animal.code || 'Animal')}"
                  data-lightbox-url="${esc(animal.current_photo_url)}"
                  data-lightbox-caption="${esc(`${animal.code || ''}${animal.name ? ` · ${animal.name}` : ''}`)}"
                  title="Clic para ver en grande"
                  style="width:68px;height:68px;object-fit:cover;border-radius:10px;border:1px solid #cbd5e1;background:#fff;cursor:zoom-in;"
                />`
              : `<div style="width:68px;height:68px;border-radius:10px;border:1px dashed #94a3b8;background:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;color:#64748b;font-size:12px;">Sin foto</div>`
          }
          <div>
            <h3 style="margin:0;color:#14532d;">Ficha ${esc(animal.code)} ${animal.name ? `· ${esc(animal.name)}` : ''}</h3>
            <small style="color:#475569;">
              ${esc(animal.category || '—')} · ${esc(animal.breed || 'Sin raza')} · ${esc(animal.sex || '—')} · Estado: ${esc(animal.status || 'activo')} · Reprod: ${esc(reproSummary)}
            </small>
          </div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${
            animal.dam_id
              ? `<button type="button" data-open-animal="${esc(animal.dam_id)}" style="padding:6px 12px;border:1px solid #166534;border-radius:8px;background:#f0fdf4;color:#166534;font-size:12px;font-weight:700;cursor:pointer;">
                  Ver ficha de la madre (${esc(findAnimalCode(animal.dam_id) || 'Madre')})
                </button>`
              : ''
          }
          ${
            canWrite && animal.id
              ? `
                <button type="button" data-edit-animal style="padding:6px 12px;border:1px solid #0f766e;border-radius:8px;background:${
                  isEditing ? '#0f766e' : '#fff'
                };color:${isEditing ? '#fff' : '#0f766e'};font-size:12px;font-weight:700;cursor:pointer;">
                  ${isEditing ? 'Cancelar edición' : 'Editar animal'}
                </button>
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

      ${
        isEditing && canWrite
          ? renderEditAnimalForm(animal, categories, findAnimalCode(animal.dam_id), findAnimalCode(animal.sire_id))
          : ''
      }

      ${nearCalvingBannerHtml}
      ${kpiCardsHtml}

      <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">
        ${[
          ['logbook', `Bitácora (${logbook.length})`],
          ['health', `Sanidad / Vacunas (${healthApplications.length})`],
          ['weights', `Pesajes (${weighings.length})`],
          ['weaning', isWeanedOffspringView ? 'Destete (1)' : `Crías y Destete (${weaningTabCount})`],
          ['photos', `Fotos (${photoCount})`]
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

      ${renderTabBody(
        activeTab,
        {
          animal,
          weanings,
          calfOwnWeanings,
          isWeanedOffspringView,
          weighings,
          offspring,
          unweanedCalves,
          healthApplications,
          logbook,
          photos,
          weaningDetail,
          findAnimalCode
        },
        canWrite
      )}
    </div>
  `;
}

function renderEditAnimalForm(animal, categories, damCode, sireCode) {
  const catList =
    Array.isArray(categories) && categories.length
      ? categories
      : ['Vaca en ordeño', 'Novilla', 'Maute', 'Cría / Becerro', 'Toro'];
  const currentCat = animal.category || '';
  const hasCurrentCat = catList.some((c) => c === currentCat);

  return `
    <form id="edit-animal-form" style="margin-bottom:14px;padding:14px;background:#ffffff;border:1px solid #99f6e4;border-radius:10px;">
      <div style="font-weight:700;color:#0f766e;margin-bottom:10px;">Editar datos del animal</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Arete / ID *
          <input name="code" type="text" required value="${esc(animal.code || '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Nombre
          <input name="name" type="text" value="${esc(animal.name || '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Origen
          <select name="origin_type" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
            <option value="born_on_farm" ${animal.origin_type !== 'purchased' ? 'selected' : ''}>Nacimiento en finca</option>
            <option value="purchased" ${animal.origin_type === 'purchased' ? 'selected' : ''}>Compra</option>
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Sexo
          <select name="sex" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
            <option value="F" ${animal.sex !== 'M' ? 'selected' : ''}>Hembra (F)</option>
            <option value="M" ${animal.sex === 'M' ? 'selected' : ''}>Macho (M)</option>
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Categoría
          <select name="category" required style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
            ${!hasCurrentCat && currentCat ? `<option value="${esc(currentCat)}" selected>${esc(currentCat)}</option>` : ''}
            ${catList
              .map((c) => `<option value="${esc(c)}" ${c === currentCat ? 'selected' : ''}>${esc(c)}</option>`)
              .join('')}
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Raza
          <input name="breed" type="text" value="${esc(animal.breed || '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Estado Reprod.
          <select name="reproductive_status" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
            ${['vacia', 'prenada', 'lactando', 'seca', 'no_aplica']
              .map((st) => `<option value="${st}" ${animal.reproductive_status === st ? 'selected' : ''}>${st}</option>`)
              .join('')}
          </select>
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Meses aprox. preñez
          <input
            name="pregnancy_months"
            type="number"
            min="0"
            max="10"
            step="0.5"
            value="${esc(animal.pregnancy_months ?? '')}"
            placeholder="Ej. 4.5"
            style="padding:8px;border:1px solid #94a3b8;border-radius:6px;"
          />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Fecha nacimiento
          <input name="birth_date" type="date" value="${esc(animal.birth_date ? String(animal.birth_date).slice(0, 10) : '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Peso nac. / inicial (kg)
          <input name="birth_weight_kg" type="number" step="any" value="${esc(animal.birth_weight_kg ?? '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Último peso (kg)
          <input name="last_weight_kg" type="number" step="any" value="${esc(animal.last_weight_kg ?? '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Precio compra USD
          <input name="acquisition_price_usd" type="number" step="any" value="${esc(animal.acquisition_price_usd ?? '')}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Madre (Arete)
          <input name="dam_id" type="text" list="animals-datalist" autocomplete="off" value="${esc(damCode)}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Padre (Arete)
          <input name="sire_id" type="text" list="animals-datalist" autocomplete="off" value="${esc(sireCode)}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
        </label>
        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
          Agregar foto a galería
          <input name="photo_file" type="file" accept="image/*" style="padding:6px;border:1px solid #94a3b8;border-radius:6px;background:#fff;font-size:11px;" />
        </label>
      </div>
      <div style="display:flex;gap:8px;margin-top:12px;">
        <button type="submit" style="padding:8px 16px;background:#0f766e;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">
          Guardar cambios
        </button>
      </div>
    </form>
  `;
}

function renderWeaningDetailCard(detail) {
  if (!detail?.animal) return '';
  const { animal, weaning = null } = detail;
  const currentWeight = animal.last_weight_kg ?? animal.birth_weight_kg;

  return `
    <div style="margin:12px 0;padding:14px;background:#ffffff;border:1px solid #86efac;border-radius:10px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <div style="display:flex;align-items:center;gap:10px;">
          ${
            animal.current_photo_url
              ? `<img
                  src="${esc(animal.current_photo_url)}"
                  alt="${esc(animal.code || 'Animal')}"
                  data-lightbox-url="${esc(animal.current_photo_url)}"
                  data-lightbox-caption="${esc(`${animal.code || ''}${animal.name ? ` · ${animal.name}` : ''}`)}"
                  style="width:48px;height:48px;object-fit:cover;border-radius:8px;border:1px solid #cbd5e1;cursor:zoom-in;"
                />`
              : ''
          }
          <div>
            <div style="font-weight:700;color:#14532d;font-size:14px;">
              Ficha actual · ${esc(animal.code || '—')} ${animal.name ? `(${esc(animal.name)})` : ''}
            </div>
            <div style="font-size:12px;color:#475569;">
              ${esc(animal.category || '—')} · ${esc(animal.sex || '—')} · Estado: <strong>${esc(animal.status || 'activo')}</strong> · Reprod: ${esc(animal.reproductive_status || '—')}
            </div>
          </div>
        </div>
        <div style="display:flex;gap:6px;">
          ${
            animal.id
              ? `<button
                  type="button"
                  data-open-animal="${esc(animal.id)}"
                  style="padding:6px 12px;border:1px solid #166534;border-radius:7px;background:#166534;color:#fff;font-size:12px;font-weight:700;cursor:pointer;"
                >
                  Abrir ficha completa
                </button>`
              : ''
          }
          <button
            type="button"
            data-close-weaning-detail
            style="padding:6px 10px;border:1px solid #94a3b8;border-radius:7px;background:#fff;color:#334155;font-size:12px;cursor:pointer;"
          >
            Cerrar
          </button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:12px;">
        <div style="padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;">
          <span style="color:#64748b;">Peso actual:</span>
          <strong>${currentWeight != null ? `${esc(currentWeight)} kg` : '—'}</strong>
        </div>
        <div style="padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;">
          <span style="color:#64748b;">Nacimiento:</span>
          <strong>${esc(animal.birth_date || '—')}</strong>
        </div>
        <div style="padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:7px;">
          <span style="color:#64748b;">Raza:</span>
          <strong>${esc(animal.breed || '—')}</strong>
        </div>
        ${
          weaning
            ? `
              <div style="padding:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:7px;">
                <span style="color:#166534;">Fecha destete:</span>
                <strong>${esc(weaning.weaning_date || '—')}</strong>
              </div>
              <div style="padding:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:7px;">
                <span style="color:#166534;">Peso / Días destete:</span>
                <strong>${esc(weaning.weaning_weight_kg ?? '—')} kg · ${esc(weaning.weaning_age_days ?? '—')} d</strong>
              </div>
              <div style="padding:8px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:7px;">
                <span style="color:#166534;">Valor / Tipo:</span>
                <strong>${weaning.price_usd != null ? `$${esc(Number(weaning.price_usd).toFixed(2))}` : 'sin precio'} (${esc(weaning.price_type || '—')})</strong>
              </div>
            `
            : ''
        }
      </div>
      ${
        weaning?.notes
          ? `<div style="margin-top:8px;font-size:12px;color:#334155;"><strong>Notas destete:</strong> ${esc(weaning.notes)}</div>`
          : ''
      }
    </div>
  `;
}

function renderTabBody(tab, data, canWrite) {
  const {
    animal,
    weanings,
    calfOwnWeanings,
    isWeanedOffspringView,
    weighings,
    offspring,
    unweanedCalves,
    healthApplications,
    logbook,
    photos,
    weaningDetail,
    findAnimalCode
  } = data;

  if (tab === 'photos') {
    const rawPhotos = Array.isArray(photos) ? photos : [];
    const gallery = [];
    const seenUrls = new Set();

    for (const p of rawPhotos) {
      const url = p?.photo_url || p?.url || p?.public_url || '';
      if (!url || seenUrls.has(url)) continue;
      seenUrls.add(url);
      gallery.push({
        id: p.id || '',
        url,
        note: p.note || (p.taken_at || p.created_at ? new Date(p.taken_at || p.created_at).toLocaleDateString('es-VE') : '')
      });
    }

    if (animal.current_photo_url && !seenUrls.has(animal.current_photo_url)) {
      gallery.unshift({
        id: 'current',
        url: animal.current_photo_url,
        note: 'Foto principal actual'
      });
    }

    if (!gallery.length) {
      return '<p style="color:#64748b;">Sin fotos registradas para este animal.</p>';
    }

    return `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px;">
        ${gallery
          .map((item) => {
            const isProfile = animal.current_photo_url === item.url;
            return `
              <figure style="margin:0;background:#fff;border:1px solid ${isProfile ? '#166534' : '#e2e8f0'};border-radius:8px;padding:8px;display:flex;flex-direction:column;gap:6px;">
                <img
                  src="${esc(item.url)}"
                  alt="${esc(animal.code || 'Foto')}"
                  data-lightbox-url="${esc(item.url)}"
                  data-lightbox-caption="${esc(`${animal.code || ''}${item.note ? ` · ${item.note}` : ''}`)}"
                  title="Clic para ver en grande"
                  style="width:100%;height:130px;object-fit:cover;border-radius:6px;cursor:zoom-in;"
                />
                ${item.note ? `<figcaption style="font-size:11px;color:#475569;">${esc(item.note)}</figcaption>` : ''}
                ${
                  canWrite
                    ? isProfile
                      ? `<span style="font-size:11px;font-weight:700;color:#166534;">✓ Foto de perfil</span>`
                      : `<button
                          type="button"
                          data-set-profile-photo="${esc(item.url)}"
                          style="padding:5px 8px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:11px;font-weight:700;cursor:pointer;"
                        >
                          Usar como perfil
                        </button>`
                    : ''
                }
              </figure>
            `;
          })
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
    if (isWeanedOffspringView) {
      const w = calfOwnWeanings[0] || {};
      const damCode = findAnimalCode(animal.dam_id);
      return `
        <div style="padding:14px;background:#ffffff;border:1px solid #bbf7d0;border-radius:10px;">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:8px;">
            <div>
              <strong style="color:#14532d;font-size:14px;">Animal destetado</strong>
              <div style="font-size:12px;color:#475569;">Este animal figura como cría destetada; no tiene historial de destetes de camada propio.</div>
            </div>
            ${
              animal.dam_id
                ? `<button type="button" data-open-animal="${esc(animal.dam_id)}" style="padding:6px 12px;border:1px solid #166534;border-radius:7px;background:#f0fdf4;color:#166534;font-size:12px;font-weight:700;cursor:pointer;">
                    Ver ficha de la madre ${damCode ? `(${esc(damCode)})` : ''}
                  </button>`
                : ''
            }
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;font-size:12.5px;">
            <div><strong>Fecha:</strong> ${esc(w.weaning_date || '—')}</div>
            <div><strong>Días:</strong> ${esc(w.weaning_age_days ?? '—')}</div>
            <div><strong>Peso destete:</strong> ${w.weaning_weight_kg != null ? `${esc(w.weaning_weight_kg)} kg` : '—'}</div>
            <div><strong>Valor:</strong> ${w.price_usd != null ? `$${esc(Number(w.price_usd).toFixed(2))}` : '—'} (${esc(w.price_type || '—')})</div>
          </div>
          ${w.notes ? `<div style="margin-top:8px;font-size:12px;color:#334155;"><strong>Notas:</strong> ${esc(w.notes)}</div>` : ''}
        </div>
      `;
    }

    const calfOptions = [
      { id: animal.id, label: `Madre / Ficha actual (${animal.code || animal.id})` },
      ...offspring.map((c) => ({
        id: c.id,
        label: `${c.code || c.id}${c.name ? ` · ${c.name}` : ''} (${c.sex || '—'} · ${c.status || 'activo'})`
      }))
    ];

    const calcAgeDays = (birthDate) => {
      if (!birthDate) return null;
      const ms = Date.now() - new Date(birthDate).getTime();
      if (!Number.isFinite(ms) || ms < 0) return null;
      return Math.floor(ms / 86400000);
    };

    const todayStr = new Date().toISOString().slice(0, 10);

    return `
      ${
        unweanedCalves.length && canWrite
          ? `
          <div style="margin-bottom:12px;padding:10px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;">
            <strong style="color:#92400e;font-size:12.5px;">Crías pendientes por destetar:</strong>
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;">
              ${unweanedCalves
                .map((c) => {
                  const age = c.ageDays ?? calcAgeDays(c.birth_date);
                  const weight = c.last_weight_kg ?? c.birth_weight_kg ?? '';
                  return `
                    <button
                      type="button"
                      data-select-calf-wean="${esc(c.id)}"
                      data-calf-days="${age != null ? esc(age) : ''}"
                      data-calf-weight="${esc(weight)}"
                      style="padding:5px 10px;border:1px solid #d97706;border-radius:6px;background:#fff;color:#92400e;font-size:12px;font-weight:600;cursor:pointer;"
                    >
                      Destetar ${esc(c.code)} ${c.name ? `(${esc(c.name)})` : ''} ${age != null ? `· ${age}d` : ''} ${weight !== '' ? `· ${esc(weight)}kg` : ''}
                    </button>
                  `;
                })
                .join('')}
            </div>
          </div>
        `
          : ''
      }

      ${
        canWrite
          ? `
          <form id="weaning-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:8px;margin-bottom:14px;padding:12px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;">
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Animal a destetar
              <select name="target_animal_id" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
                ${calfOptions.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join('')}
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Fecha destete *
              <input name="weaning_date" type="date" required value="${todayStr}" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Días al destete
              <input name="weaning_age_days" type="number" min="0" placeholder="Ej. 210" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Peso destete (kg)
              <input name="weaning_weight_kg" type="number" step="any" min="0" placeholder="Ej. 165" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Valor / Precio USD
              <input name="price_usd" type="number" step="any" min="0" placeholder="Ej. 320" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Tipo de valor
              <select name="price_type" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;background:#fff;">
                <option value="estimated_market">Estimado mercado</option>
                <option value="sold">Vendido</option>
                <option value="internal_transfer">Pase interno</option>
              </select>
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;">
              Lote / Potrero destino
              <input name="destination_lot" type="text" placeholder="Ej. Levante Norte" style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;color:#334155;grid-column:span 2;">
              Observaciones
              <input name="notes" type="text" placeholder="Condición corporal, desparasitación, comprador..." style="padding:8px;border:1px solid #94a3b8;border-radius:6px;" />
            </label>
            <div style="display:flex;align-items:end;">
              <button type="submit" style="width:100%;padding:9px 12px;background:#166534;color:#fff;border:none;border-radius:6px;font-weight:700;cursor:pointer;">
                Guardar destete
              </button>
            </div>
          </form>
        `
          : ''
      }

      ${renderWeaningDetailCard(weaningDetail)}

      <div style="margin-bottom:12px;">
        <strong>Destetes registrados (${weanings.length}):</strong>
        ${
          weanings.length
            ? `<ul style="margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${weanings
                .map(
                  (w) => `<li style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                    <span>${w.calf_code ? `<strong>[${esc(w.calf_code)}]</strong> · ` : ''}<strong>${esc(w.weaning_date)}</strong> · ${esc(w.weaning_age_days ?? '—')} días · ${esc(w.weaning_weight_kg ?? '—')} kg · ${w.price_usd != null ? `$${esc(Number(w.price_usd).toFixed(2))}` : 'sin precio'} (${esc(w.price_type || '—')})${w.destination_lot ? ` · Destino: ${esc(w.destination_lot)}` : ''}${w.notes ? ` · <em>${esc(w.notes)}</em>` : ''}</span>
                    ${
                      w.animal_id
                        ? `<button type="button" data-view-weaning-animal="${esc(w.animal_id)}" data-weaning-id="${esc(w.id || '')}" style="padding:2px 8px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:11px;font-weight:600;cursor:pointer;">Ver ficha</button>`
                        : ''
                    }
                  </li>`
                )
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin destetes registrados.</p>'
        }
      </div>

      <div>
        <strong>Crías vinculadas (${offspring.length}):</strong>
        ${
          offspring.length
            ? `<ul style="margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:6px;">${offspring
                .map((c) => {
                  const age = c.ageDays ?? calcAgeDays(c.birth_date);
                  const w = c.last_weight_kg ?? c.birth_weight_kg;
                  const statusLabel = c.isWeaned ? 'destetada' : (c.status || 'activo');
                  return `<li style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
                    <span><strong>${esc(c.code)}</strong> ${c.name ? `(${esc(c.name)})` : ''} · ${esc(c.sex || '—')} · Nac: ${esc(c.birth_date || '—')}${age != null ? ` (${age}d)` : ''} · Peso: ${w != null ? `${esc(w)} kg` : '—'} · Estado: ${esc(statusLabel)}</span>
                    ${
                      c.id
                        ? `<button type="button" data-view-weaning-animal="${esc(c.id)}" style="padding:2px 8px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:11px;font-weight:600;cursor:pointer;">Ver ficha</button>`
                        : ''
                    }
                  </li>`;
                })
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
