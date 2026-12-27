function renderTable(currentModule, rows) {
  const tableErr = state.tableErrors[currentModule.table];
  if (tableErr && rows.length === 0) {
    return `
      <div style="padding:14px;background:#fef2f2;color:#991b1b;border:1px solid #fecaca;border-radius:8px;font-size:13px;">
        No se pudo leer <strong>public.${escapeHtml(currentModule.table)}</strong>: ${escapeHtml(tableErr)}
      </div>
    `;
  }

  if (rows.length === 0) {
    return `
      <div style="padding:18px;text-align:center;color:#6b7280;background:#f9fafb;border:1px dashed #d1d5db;border-radius:8px;">
        No hay registros en <strong>${escapeHtml(currentModule.table)}</strong> que coincidan con el filtro.
      </div>
    `;
  }

  // Vista compacta sin scroll horizontal exclusiva para Rebaño
  if (currentModule.id === 'herd') {
    return `
      <div style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead>
            <tr style="background:#f3f4f6;text-align:left;">
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Estado</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Animal</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Sexo / Categoría</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Reprod. / Origen</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;">Peso</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;color:#111827;text-align:right;">Bitácora</th>
            </tr>
          </thead>
          <tbody>
            ${rows
              .map((row) => {
                const isPending = row._sync_status === 'Pendiente sync';
                const canOpenProfile = !isPending && Boolean(row.id);
                const origin =
                  row.origin_type === 'purchased' ? 'Compra' : 'Nacimiento';
                const weight = row.last_weight_kg ?? row.birth_weight_kg;
                return `
                  <tr style="background:${isPending ? '#fffbeb' : '#ffffff'};">
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">
                      <span style="padding:2px 7px;border-radius:999px;font-weight:700;font-size:10.5px;background:${
                        isPending ? '#fef3c7' : '#dcfce7'
                      };color:${isPending ? '#92400e' : '#166534'};">${escapeHtml(row._sync_status)}</span>
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">
                      <div style="font-weight:700;color:#111827;">${escapeHtml(row.code || '—')}</div>
                      ${row.name ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(row.name)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;">
                      <div><strong>${escapeHtml(row.sex || '—')}</strong> · ${escapeHtml(row.category || '—')}</div>
                      ${row.breed ? `<div style="font-size:11px;color:#6b7280;">${escapeHtml(row.breed)}</div>` : ''}
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;">
                      <div>${escapeHtml(row.reproductive_status || '—')}</div>
                      <div style="font-size:11px;color:#6b7280;">${escapeHtml(origin)}</div>
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;color:#374151;white-space:nowrap;">
                      ${weight != null ? `${escapeHtml(weight)} kg` : '—'}
                    </td>
                    <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;text-align:right;white-space:nowrap;">
                      ${
                        canOpenProfile
                          ? `<button type="button" data-open-animal="${escapeHtml(row.id)}" style="padding:4px 9px;border:1px solid #166534;border-radius:6px;background:#fff;color:#166534;font-size:12px;font-weight:600;cursor:pointer;">Ver bitácora</button>`
                          : '<span style="color:#9ca3af;font-size:11px;">Pendiente</span>'
                      }
                    </td>
                  </tr>
                `;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    `;
  }

  // Resto de módulos (sin cambios)
  const preferredCols = ['_sync_status', ...currentModule.fields.map((f) => f.name), 'created_at'];
  const extraKeys = Object.keys(rows[0]).filter(
    (k) => !preferredCols.includes(k) && k !== 'created_by' && k !== 'recorded_by' && k !== 'id'
  );
  const columns = [...preferredCols, ...extraKeys.slice(0, 2)];

  return `
    <div style="overflow-x:auto;border:1px solid #e5e7eb;border-radius:10px;">
      <table style="width:100%;border-collapse:collapse;font-size:13px;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;">
            ${columns
              .map(
                (col) =>
                  `<th style="padding:10px 12px;border-bottom:1px solid #e5e7eb;color:#111827;white-space:nowrap;">${escapeHtml(
                    col === '_sync_status' ? 'Estado' : col
                  )}</th>`
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${rows
            .map((row) => {
              const isPending = row._sync_status === 'Pendiente sync';
              return `
                <tr style="background:${isPending ? '#fffbeb' : '#ffffff'};">
                  ${columns
                    .map((col) => {
                      const val = row[col];
                      if (col === '_sync_status') {
                        return `<td style="padding:9px 12px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">
                          <span style="padding:2px 8px;border-radius:999px;font-weight:700;font-size:11px;background:${
                            isPending ? '#fef3c7' : '#dcfce7'
                          };color:${isPending ? '#92400e' : '#166534'};">${escapeHtml(val)}</span>
                        </td>`;
                      }
                      const formatted =
                        col === 'created_at' && val
                          ? new Date(val).toLocaleString('es-VE')
                          : val ?? '—';
                      return `<td style="padding:9px 12px;border-bottom:1px solid #f3f4f6;color:#374151;">${escapeHtml(formatted)}</td>`;
                    })
                    .join('')}
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;
}
