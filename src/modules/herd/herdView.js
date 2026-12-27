if (tab === 'weaning') {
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
                  const age = calcAgeDays(c.birth_date);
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
                ${calfOptions
                  .map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`)
                  .join('')}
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

      <div style="margin-bottom:12px;">
        <strong>Destetes registrados (${weanings.length}):</strong>
        ${
          weanings.length
            ? `<ul style="margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px;">${weanings
                .map(
                  (w) => `<li><strong>${esc(w.weaning_date)}</strong> · ${esc(w.weaning_age_days ?? '—')} días · ${esc(w.weaning_weight_kg ?? '—')} kg · ${w.price_usd != null ? `$${esc(Number(w.price_usd).toFixed(2))}` : 'sin precio'} (${esc(w.price_type || '—')})${w.destination_lot ? ` · Destino: ${esc(w.destination_lot)}` : ''}${w.notes ? ` · <em>${esc(w.notes)}</em>` : ''}</li>`
                )
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin destetes registrados.</p>'
        }
      </div>

      <div>
        <strong>Crías vinculadas (${offspring.length}):</strong>
        ${
          offspring.length
            ? `<ul style="margin:6px 0 0;padding-left:18px;display:flex;flex-direction:column;gap:4px;">${offspring
                .map((c) => {
                  const age = calcAgeDays(c.birth_date);
                  const w = c.last_weight_kg ?? c.birth_weight_kg;
                  return `<li><strong>${esc(c.code)}</strong> ${c.name ? `(${esc(c.name)})` : ''} · ${esc(c.sex || '—')} · Nac: ${esc(c.birth_date || '—')}${age != null ? ` (${age}d)` : ''} · Peso: ${w != null ? `${esc(w)} kg` : '—'} · Estado: ${esc(c.status || 'activo')}</li>`;
                })
                .join('')}</ul>`
            : '<p style="margin:4px 0 0;color:#64748b;">Sin crías vinculadas.</p>'
        }
      </div>
    `;
  }
