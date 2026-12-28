import {
  VACCINE_PROTOCOLS,
  classifyAnimalGroup,
  getAnimalGroupLabel
} from './healthService.js';

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderHealthModule(
  {
    animals = [],
    events = [],
    applications = [],
    canWrite = true,
    selectedEventType = 'vacuna',
    selectedScope = 'animal',
    selectedGroup = 'all',
    selectedProtocolId = VACCINE_PROTOCOLS[0].id,
    selectedAnimalIds = [],
    eventTypeFilter = '',
    searchQuery = '',
    todayDate = ''
  } = {}
) {
  const selectedIdsSet = new Set((selectedAnimalIds || []).map(String));
  const isVaccine = selectedEventType === 'vacuna';
  const isPalpation = selectedEventType === 'palpacion';
  const isService = selectedEventType === 'servicio';

  const activeProtocol =
    VACCINE_PROTOCOLS.find((p) => p.id === selectedProtocolId) || VACCINE_PROTOCOLS[0];

  const groupCounts = {
    all: animals.length,
    cow: 0,
    bull: 0,
    heifer_steer: 0,
    calf: 0
  };
  for (const a of animals) {
    const grp = classifyAnimalGroup(a);
    groupCounts[grp] = (groupCounts[grp] || 0) + 1;
  }

  const filteredAnimalsForSelection =
    selectedGroup && selectedGroup !== 'all'
      ? animals.filter((a) => classifyAnimalGroup(a) === selectedGroup)
      : animals;

  const appCountByEvent = new Map();
  const milkWithdrawalsByEvent = new Map();
  for (const app of applications || []) {
    const eid = String(app.event_id || '');
    if (!eid) continue;
    appCountByEvent.set(eid, (appCountByEvent.get(eid) || 0) + 1);
    if (app.withdrawal_milk_until) {
      milkWithdrawalsByEvent.set(eid, app.withdrawal_milk_until);
    }
  }

  const q = String(searchQuery || '').trim().toLowerCase();
  const filteredEvents = (events || []).filter((ev) => {
    if (eventTypeFilter && ev.event_type !== eventTypeFilter) return false;
    if (!q) return true;
    return [
      ev.event_type,
      ev.scope,
      ev.product_name,
      ev.vet_name,
      ev.notes,
      ev.event_date
    ].some((v) => String(v ?? '').toLowerCase().includes(q));
  });

  return `
    <div id="health-module" style="display:flex;flex-direction:column;gap:16px;">
      ${
        canWrite
          ? `
            <form id="health-event-form" style="padding:16px;border:1px solid #d1d5db;border-radius:10px;background:#f9fafb;display:flex;flex-direction:column;gap:12px;">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                <strong style="color:#14532d;font-size:15px;">Registrar evento sanitario / reproductivo</strong>
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:#991b1b;cursor:pointer;">
                  <input type="checkbox" name="is_emergency" value="1" />
                  Emergencia sanitaria
                </label>
              </div>

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;">
                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Tipo de evento *
                  <select name="event_type" id="health-event-type" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;">
                    <option value="vacuna" ${selectedEventType === 'vacuna' ? 'selected' : ''}>Vacunación</option>
                    <option value="palpacion" ${selectedEventType === 'palpacion' ? 'selected' : ''}>Palpación</option>
                    <option value="servicio" ${selectedEventType === 'servicio' ? 'selected' : ''}>Servicio / Reproducción</option>
                    <option value="tratamiento" ${selectedEventType === 'tratamiento' ? 'selected' : ''}>Tratamiento</option>
                    <option value="visita_vet" ${selectedEventType === 'visita_vet' ? 'selected' : ''}>Visita veterinaria</option>
                  </select>
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Ámbito *
                  <select name="scope" id="health-scope" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;">
                    <option value="animal" ${selectedScope === 'animal' ? 'selected' : ''}>Animal</option>
                    <option value="lot" ${selectedScope === 'lot' ? 'selected' : ''}>Lote</option>
                  </select>
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Fecha evento *
                  <input name="event_date" type="date" required value="${esc(todayDate)}" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Veterinario
                  <input name="vet_name" type="text" placeholder="Dr. / Técnico" style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
                </label>
              </div>

              ${
                isVaccine
                  ? `
                    <div style="padding:12px;border:1px solid #bbf7d0;border-radius:8px;background:#f0fdf4;display:flex;flex-direction:column;gap:10px;">
                      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
                        <span style="font-size:12.5px;font-weight:700;color:#14532d;">
                          Autoselección de vacuna por tipo de animal
                        </span>
                        <div style="display:flex;flex-wrap:wrap;gap:6px;">
                          ${['cow', 'bull', 'heifer_steer', 'calf', 'all']
                            .map((grp) => {
                              const active = selectedGroup === grp;
                              return `
                                <button
                                  type="button"
                                  data-health-group="${grp}"
                                  style="padding:4px 10px;border-radius:999px;border:1px solid #166534;font-size:11.5px;font-weight:700;cursor:pointer;background:${
                                    active ? '#166534' : '#fff'
                                  };color:${active ? '#fff' : '#166534'};"
                                >
                                  ${esc(getAnimalGroupLabel(grp))} (${groupCounts[grp] || 0})
                                </button>
                              `;
                            })
                            .join('')}
                        </div>
                      </div>

                      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;">
                        <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:#14532d;">
                          Esquema / Protocolo sugerido
                          <select id="health-vaccine-protocol" style="padding:8px;border:1px solid #86efac;border-radius:8px;background:#fff;">
                            ${VACCINE_PROTOCOLS.map(
                              (p) =>
                                `<option value="${esc(p.id)}" ${p.id === activeProtocol.id ? 'selected' : ''}>${esc(p.label)}</option>`
                            ).join('')}
                          </select>
                        </label>
                        <div style="display:flex;align-items:end;gap:6px;">
                          <button
                            type="button"
                            id="health-select-group-btn"
                            style="padding:8px 12px;border:1px solid #166534;border-radius:8px;background:#166534;color:#fff;font-size:12px;font-weight:700;cursor:pointer;"
                          >
                            Seleccionar grupo (${filteredAnimalsForSelection.length})
                          </button>
                          <button
                            type="button"
                            id="health-clear-selection-btn"
                            style="padding:8px 12px;border:1px solid #9ca3af;border-radius:8px;background:#fff;color:#374151;font-size:12px;font-weight:600;cursor:pointer;"
                          >
                            Limpiar
                          </button>
                        </div>
                      </div>
                    </div>
                  `
                  : ''
              }

              <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;">
                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Producto / Vacuna
                  <input
                    name="product_name"
                    type="text"
                    value="${esc(isVaccine ? activeProtocol.productName : '')}"
                    placeholder="Ej. Antiaftosa / Oxitetraciclina"
                    style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                  />
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Dosis aplicada
                  <input
                    name="dose_applied"
                    type="text"
                    value="${esc(isVaccine ? activeProtocol.doseNotes : '')}"
                    placeholder="Ej. 2 mL SC"
                    style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                  />
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Retiro leche (días)
                  <input
                    name="withdrawal_milk_days"
                    type="number"
                    min="0"
                    value="${esc(isVaccine ? activeProtocol.withdrawalMilkDays : 0)}"
                    style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                  />
                </label>

                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Retiro carne (días)
                  <input
                    name="withdrawal_meat_days"
                    type="number"
                    min="0"
                    value="${esc(isVaccine ? activeProtocol.withdrawalMeatDays : 0)}"
                    style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;"
                  />
                </label>
              </div>

              ${
                isPalpation || isService
                  ? `
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;padding:10px;border:1px solid #e2e8f0;border-radius:8px;background:#fff;">
                      ${
                        isPalpation
                          ? `
                            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
                              Resultado palpación
                              <select name="palpation_result" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;background:#fff;">
                                <option value="">—</option>
                                <option value="prenada">Preñada</option>
                                <option value="vacia">Vacía</option>
                                <option value="dudosa">Dudosa</option>
                              </select>
                            </label>
                            <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
                              Meses gestación
                              <input name="gestation_months" type="number" min="0" max="10" step="0.5" placeholder="Ej. 4.5" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;" />
                            </label>
                          `
                          : ''
                      }
                      <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;">
                        Parto estimado (opcional)
                        <input name="expected_calving_date" type="date" style="padding:8px;border:1px solid #9ca3af;border-radius:8px;" />
                      </label>
                    </div>
                  `
                  : ''
              }

              <div style="padding:10px;border:1px solid #e5e7eb;border-radius:8px;background:#fff;">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                  <strong style="font-size:12.5px;color:#111827;">
                    Animales seleccionados (${selectedIdsSet.size})
                  </strong>
                  <small style="color:#6b7280;">
                    ${selectedScope === 'animal' ? 'Ámbito animal: se usa el primero o múltiples si marcas varios' : 'Ámbito lote: aplica a todos los marcados'}
                  </small>
                </div>
                <div style="max-height:170px;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:6px;">
                  ${filteredAnimalsForSelection
                    .map((a) => {
                      const checked = selectedIdsSet.has(String(a.id));
                      return `
                        <label style="display:flex;align-items:center;gap:6px;padding:5px 8px;border:1px solid ${
                          checked ? '#166534' : '#e5e7eb'
                        };border-radius:6px;background:${checked ? '#f0fdf4' : '#fff'};font-size:12px;cursor:pointer;">
                          <input
                            type="checkbox"
                            data-health-animal-id="${esc(a.id)}"
                            ${checked ? 'checked' : ''}
                          />
                          <span><strong>${esc(a.code || '—')}</strong> ${a.name ? `· ${esc(a.name)}` : ''} <small style="color:#6b7280;">(${esc(a.category || '')})</small></span>
                        </label>
                      `;
                    })
                    .join('')}
                </div>
              </div>

              <div style="display:grid;grid-template-columns:1fr auto;gap:10px;align-items:end;">
                <label style="display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;">
                  Observaciones
                  <input name="notes" type="text" placeholder="Detalles clínicos, lote de vacuna, observaciones..." style="padding:9px;border:1px solid #9ca3af;border-radius:8px;background:#fff;" />
                </label>
                <button
                  type="submit"
                  style="padding:10px 18px;background:#ca8a04;color:#111827;border:none;border-radius:8px;font-weight:700;cursor:pointer;"
                >
                  Guardar evento
                </button>
              </div>
            </form>
          `
          : ''
      }

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;">
        <strong>Eventos sanitarios (${filteredEvents.length})</strong>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <select id="health-type-filter" style="padding:7px 10px;border:1px solid #9ca3af;border-radius:8px;background:#fff;font-size:12.5px;">
            <option value="">Todos los tipos</option>
            <option value="vacuna" ${eventTypeFilter === 'vacuna' ? 'selected' : ''}>Vacunación</option>
            <option value="palpacion" ${eventTypeFilter === 'palpacion' ? 'selected' : ''}>Palpación</option>
            <option value="servicio" ${eventTypeFilter === 'servicio' ? 'selected' : ''}>Servicio</option>
            <option value="tratamiento" ${eventTypeFilter === 'tratamiento' ? 'selected' : ''}>Tratamiento</option>
            <option value="visita_vet" ${eventTypeFilter === 'visita_vet' ? 'selected' : ''}>Visita vet</option>
          </select>
          <input
            id="health-search"
            type="search"
            value="${esc(searchQuery)}"
            placeholder="Buscar producto, vet, nota..."
            style="min-width:220px;padding:7px 12px;border:1px solid #9ca3af;border-radius:8px;font-size:12.5px;"
          />
        </div>
      </div>

      <div style="border:1px solid #e5e7eb;border-radius:10px;overflow:hidden;">
        <table style="width:100%;border-collapse:collapse;font-size:12.5px;">
          <thead>
            <tr style="background:#f3f4f6;text-align:left;">
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Fecha</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Evento / Ámbito</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Producto / Dosis</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Aplicaciones</th>
              <th style="padding:8px 10px;border-bottom:1px solid #e5e7eb;">Retiros</th>
            </tr>
          </thead>
          <tbody>
            ${
              filteredEvents.length
                ? filteredEvents
                    .map((ev) => {
                      const eid = String(ev.id || '');
                      const count = appCountByEvent.get(eid) || 0;
                      const milkUntil = milkWithdrawalsByEvent.get(eid);
                      return `
                        <tr style="background:${ev.is_emergency ? '#fef2f2' : '#ffffff'};">
                          <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;white-space:nowrap;">${esc(ev.event_date || '—')}</td>
                          <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">
                            <strong>${esc(ev.event_type || '—')}</strong> · <span style="color:#6b7280;">${esc(ev.scope || '—')}</span>
                            ${ev.is_emergency ? ' <span style="color:#dc2626;font-weight:700;">[EMERGENCIA]</span>' : ''}
                          </td>
                          <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">
                            <div>${esc(ev.product_name || '—')}</div>
                            ${ev.dose_notes ? `<div style="font-size:11px;color:#6b7280;">${esc(ev.dose_notes)}</div>` : ''}
                          </td>
                          <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;">${count} animal(es)</td>
                          <td style="padding:8px 10px;border-bottom:1px solid #f3f4f6;font-size:11.5px;">
                            Leche: <strong>${esc(ev.withdrawal_milk_days ?? 0)}d</strong>${milkUntil ? ` (hasta ${esc(milkUntil)})` : ''} · Carne: <strong>${esc(ev.withdrawal_meat_days ?? 0)}d</strong>
                          </td>
                        </tr>
                      `;
                    })
                    .join('')
                : `<tr><td colspan="5" style="padding:14px;text-align:center;color:#6b7280;">Sin eventos sanitarios registrados.</td></tr>`
            }
          </tbody>
        </table>
      </div>
    </div>
  `;
}
