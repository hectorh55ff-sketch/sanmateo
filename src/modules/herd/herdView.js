function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function renderAnimalDrawer(
  profile = {},
  {
    activeTab = 'logbook',
    canWrite = true,
    isEditing = false,
    categories = [],
    animalsOptions = [],
    weaningDetail = null
  } = {}
) {
  const animal = profile.animal || {};
  const photos = Array.isArray(profile.photos) ? profile.photos : [];
  const weanings = Array.isArray(profile.weanings) ? profile.weanings : [];
  const offspring = Array.isArray(profile.offspring) ? profile.offspring : [];
  const logbook = Array.isArray(profile.logbook) ? profile.logbook : [];

  const statusVal = animal.status || 'activo';
  const isPregnant = animal.reproductive_status === 'prenada';

  const tabBtn = (id, label) => {
    const active = activeTab === id;
    return `
      <button
        type="button"
        data-herd-tab="${id}"
        style="padding:6px 12px;border-radius:8px;border:1px solid #166534;font-size:12px;font-weight:700;cursor:pointer;background:${
          active ? '#166534' : '#ffffff'
        };color:${active ? '#ffffff' : '#166534'};"
      >
        ${esc(label)}
      </button>
    `;
  };

  const editFormHtml =
    canWrite && isEditing
      ? `
        <form id="edit-animal-form" style="margin-top:12px;padding:14px;border:1px solid #cbd5e1;border-radius:10px;background:#ffffff;display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Arete / ID
            <input name="code" type="text" value="${esc(animal.code || '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Nombre
            <input name="name" type="text" value="${esc(animal.name || '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Origen
            <select name="origin_type" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
              <option value="born_on_farm" ${animal.origin_type !== 'purchased' ? 'selected' : ''}>Nacimiento en finca</option>
              <option value="purchased" ${animal.origin_type === 'purchased' ? 'selected' : ''}>Compra</option>
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Sexo
            <select name="sex" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
              <option value="F" ${animal.sex !== 'M' ? 'selected' : ''}>Hembra (F)</option>
              <option value="M" ${animal.sex === 'M' ? 'selected' : ''}>Macho (M)</option>
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Categoría
            <select name="category" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
              ${categories
                .map(
                  (c) =>
                    `<option value="${esc(c)}" ${String(c) === String(animal.category || '') ? 'selected' : ''}>${esc(c)}</option>`
                )
                .join('')}
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Raza
            <input name="breed" type="text" value="${esc(animal.breed || '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Estado reprod.
            <select name="reproductive_status" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
              ${['vacia', 'prenada', 'lactando', 'seca', 'no_aplica']
                .map(
                  (st) =>
                    `<option value="${st}" ${animal.reproductive_status === st ? 'selected' : ''}>${st}</option>`
                )
                .join('')}
            </select>
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Meses preñez
            <input name="pregnancy_months" type="number" min="0" max="10" step="0.5" value="${esc(animal.pregnancy_months ?? '')}" ${isPregnant ? '' : 'disabled'} style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Peso actual (kg)
            <input name="last_weight_kg" type="number" step="0.1" value="${esc(animal.last_weight_kg ?? animal.birth_weight_kg ?? '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Madre (arete / ID)
            <input name="dam_id" type="text" list="animals-datalist" value="${esc(animal.dam_id || '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Padre (arete / ID)
            <input name="sire_id" type="text" list="animals-datalist" value="${esc(animal.sire_id || '')}" style="padding:8px;border:1px solid #9ca3af;border-radius:6px;" />
          </label>
          <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
            Nueva foto (opcional)
            <input name="photo_file" type="file" accept="image/*" style="padding:6px;border:1px solid #9ca3af;border-radius:6px;font-size:11px;" />
          </label>
          <div style="grid-column:1/-1;display:flex;gap:8px;justify-content:flex-end;">
            <button type="submit" style="padding:8px 14px;background:#166534;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;">
              Guardar cambios
            </button>
          </div>
        </form>
      `
      : '';

  let tabBody = '';

  if (activeTab === 'photos') {
    tabBody = `
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:10px;margin-top:12px;">
        ${
          photos.length
            ? photos
                .map((p) => {
                  const url = p.photo_url || p.url || '';
                  const isCurrent = url && animal.current_photo_url === url;
                  return `
                    <div style="border:1px solid #e5e7eb;border-radius:8px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;">
                      ${
                        url
                          ? `<img src="${esc(url)}" data-lightbox-url="${esc(url)}" data-lightbox-caption="${esc(p.note || animal.code || '')}" style="width:100%;height:110px;object-fit:cover;border-radius:6px;cursor:zoom-in;" />`
                          : '<div style="height:110px;background:#f3f4f6;border-radius:6px;display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:12px;">Sin imagen</div>'
                      }
                      <div style="font-size:11px;color:#374151;">${esc(p.note || 'Foto de ficha')}</div>
                      ${
                        canWrite && url
                          ? `<div style="display:flex;gap:6px;">
                              <button type="button" data-set-profile-photo="${esc(url)}" style="flex:1;padding:5px 8px;border:1px solid #166534;border-radius:6px;background:${
                                isCurrent ? '#dcfce7' : '#fff'
                              };color:#166534;font-size:11px;font-weight:700;cursor:pointer;">${isCurrent ? 'De perfil' : 'Usar perfil'}</button>
                              <button
                                type="button"
                                data-delete-photo-id="${esc(p.id || '')}"
                                data-delete-photo-path="${esc(p.storage_path || '')}"
                                data-delete-photo-url="${esc(url)}"
                                style="padding:5px 8px;border:1px solid #fecaca;border-radius:6px;background:#fee2e2;color:#991b1b;font-size:11px;font-weight:700;cursor:pointer;"
                              >Eliminar</button>
                            </div>`
                          : ''
                      }
                    </div>
                  `;
                })
                .join('')
            : '<p style="color:#6b7280;font-size:13px;margin:8px 0;">Sin fotos registradas en galería.</p>'
        }
      </div>
    `;
  } else if (activeTab === 'weaning') {
    const targetOptions = [
      { id: animal.id, label: `${animal.code || animal.id} (Este animal)` },
      ...offspring.map((c) => ({
        id: c.id,
        label: `${c.code || c.id}${c.name ? ` · ${c.name}` : ''} (Cría)`
      })),
      ...animalsOptions.filter(
        (o) => String(o.id) !== String(animal.id) && !offspring.some((c) => String(c.id) === String(o.id))
      )
    ];

    tabBody = `
      <div style="display:flex;flex-direction:column;gap:12px;margin-top:12px;">
        ${
          offspring.length
            ? `
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                <span style="font-size:12px;font-weight:700;color:#374151;">Crías vinculadas:</span>
                ${offspring
                  .map(
                    (c) => `
                  <button
                    type="button"
                    data-select-calf-wean="${esc(c.id)}"
                    data-calf-weight="${esc(c.last_weight_kg ?? '')}"
                    style="padding:4px 9px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;font-size:11.5px;cursor:pointer;"
                  >
                    Destetar ${esc(c.code || c.id)}
                  </button>
                `
                  )
                  .join('')}
              </div>
            `
            : ''
        }

        ${
          canWrite
            ? `
              <form id="weaning-form" style="padding:12px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;align-items:end;">
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Animal a destetar
                  <select name="target_animal_id" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
                    ${targetOptions
                      .map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`)
                      .join('')}
                  </select>
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Fecha destete
                  <input name="weaning_date" type="date" value="${esc(todayIso())}" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Edad (días)
                  <input name="weaning_age_days" type="number" min="0" placeholder="Ej. 210" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Peso (kg)
                  <input name="weaning_weight_kg" type="number" step="0.1" placeholder="Ej. 180" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Precio USD
                  <input name="price_usd" type="number" step="0.01" placeholder="Opcional" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Tipo precio
                  <select name="price_type" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;background:#fff;">
                    <option value="estimated_market">Estimado mercado</option>
                    <option value="sold">Vendido</option>
                    <option value="internal_transfer">Traslado interno</option>
                  </select>
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Lote destino
                  <input name="destination_lot" type="text" placeholder="Levante / Potrero" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <label style="display:flex;flex-direction:column;gap:3px;font-size:11.5px;font-weight:600;">
                  Notas
                  <input name="notes" type="text" placeholder="Observaciones" style="padding:7px;border:1px solid #9ca3af;border-radius:6px;" />
                </label>
                <button type="submit" style="padding:8px 12px;background:#ca8a04;color:#111827;border:none;border-radius:6px;font-weight:700;cursor:pointer;">
                  Registrar destete
                </button>
              </form>
            `
            : ''
        }

        ${
          weaningDetail
            ? `
              <div style="padding:10px 12px;border:1px solid #86efac;border-radius:8px;background:#f0fdf4;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12.5px;">
                <div>
                  <strong>Detalle destete:</strong> ${esc(weaningDetail.animal?.code || weaningDetail.animal?.id || '')}
                  ${weaningDetail.weaning?.weaning_date ? ` · Fecha ${esc(weaningDetail.weaning.weaning_date)}` : ''}
                  ${weaningDetail.weaning?.weaning_weight_kg != null ? ` · ${esc(weaningDetail.weaning.weaning_weight_kg)} kg` : ''}
                </div>
                <button type="button" data-close-weaning-detail style="padding:4px 8px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:11px;cursor:pointer;">Cerrar</button>
              </div>
            `
            : ''
        }

        <div style="display:flex;flex-direction:column;gap:6px;">
          ${
            weanings.length
              ? weanings
                  .map(
                    (w) => `
                  <div style="padding:8px 10px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;">
                    <div>
                      <strong>${esc(w.weaning_date || '—')}</strong>
                      ${w.weaning_weight_kg != null ? ` · ${esc(w.weaning_weight_kg)} kg` : ''}
                      ${w.price_usd != null ? ` · $${esc(w.price_usd)} (${esc(w.price_type || '')})` : ''}
                      ${w.destination_lot ? ` · Lote: ${esc(w.destination_lot)}` : ''}
                    </div>
                    <button
                      type="button"
                      data-view-weaning-animal="${esc(w.animal_id || animal.id)}"
                      data-view-weaning-id="${esc(w.id || '')}"
                      style="padding:4px 8px;border:1px solid #cbd5e1;border-radius:6px;background:#f9fafb;font-size:11px;cursor:pointer;"
                    >
                      Ver detalle
                    </button>
                  </div>
                `
                  )
                  .join('')
              : '<p style="color:#6b7280;font-size:13px;margin:0;">Sin destetes registrados.</p>'
          }
        </div>
      </div>
    `;
  } else {
    tabBody = `
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px;">
        ${
          logbook.length
            ? logbook
                .map(
                  (entry) => `
                <div style="padding:9px 12px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;font-size:12.5px;">
                  <div style="display:flex;justify-content:space-between;gap:8px;">
                    <strong>${esc(entry.title || entry.category || 'Evento')}</strong>
                    <span style="color:#6b7280;font-size:11px;">${entry.event_at ? esc(new Date(entry.event_at).toLocaleString('es-VE')) : ''}</span>
                  </div>
                  ${entry.details ? `<div style="color:#374151;margin-top:3px;">${esc(entry.details)}</div>` : ''}
                </div>
              `
                )
                .join('')
            : '<p style="color:#6b7280;font-size:13px;margin:0;">Sin entradas en la bitácora de este animal.</p>'
        }
      </div>
    `;
  }

  return `
    <section id="herd-animal-drawer" style="margin-top:18px;padding:16px;border:2px solid #166534;border-radius:12px;background:#f8fafc;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;">
        <div>
          <h3 style="margin:0;color:#14532d;">
            Ficha: ${esc(animal.code || '—')} ${animal.name ? `· ${esc(animal.name)}` : ''}
          </h3>
          <small style="color:#4b5563;">
            ${esc(animal.category || '—')} · Sexo: ${esc(animal.sex || '—')} · Estado: <strong>${esc(statusVal)}</strong>
            ${animal.estimated_calving_date ? ` · Parto est.: ${esc(animal.estimated_calving_date)}` : ''}
          </small>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px;">
          ${
            canWrite
              ? `
                <button type="button" data-edit-animal style="padding:6px 11px;border:1px solid #166534;border-radius:8px;background:#fff;color:#166534;font-size:12px;font-weight:700;cursor:pointer;">
                  ${isEditing ? 'Cancelar edición' : 'Editar ficha'}
                </button>
                <button type="button" data-animal-status="${statusVal === 'activo' ? 'inactivo' : 'activo'}" style="padding:6px 11px;border:1px solid #cbd5e1;border-radius:8px;background:#fff;color:#111827;font-size:12px;font-weight:600;cursor:pointer;">
                  ${statusVal === 'activo' ? 'Marcar inactivo' : 'Reactivar'}
                </button>
              `
              : ''
          }
          <button id="close-herd-drawer" type="button" style="padding:6px 11px;border:none;border-radius:8px;background:#111827;color:#fff;font-size:12px;font-weight:700;cursor:pointer;">
            Cerrar
          </button>
        </div>
      </div>

      ${editFormHtml}

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
        ${tabBtn('logbook', `Bitácora (${logbook.length})`)}
        ${tabBtn('photos', `Fotos (${photos.length})`)}
        ${tabBtn('weaning', `Destetes (${weanings.length})`)}
      </div>

      ${tabBody}
    </section>
  `;
}
