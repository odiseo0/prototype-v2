function measurementRecordAction(id) {
  if (!chartCanWrite('measurements') || clinicalDraft || state.patientTab !== 'clinical' || chartFor(state.patientId).section !== 'measurements') return;
  const item = id && recordsFor(state.patientId).find(row => row.id === id && row.section === 'measurements');
  if (id && !item) return;
  const chart = chartFor(state.patientId);
  const kind = item?.kind || chart.measurementKind || 'weight';
  const kinds = Object.fromEntries(Object.entries(clinicalMeasurementTypes).map(([key, [label]]) => [key, label]));
  const fields = (item ? `<p><strong>${kinds[kind]}</strong></p><input type="hidden" name="kind" value="${kind}">`
    : chartSelect('Tipo de medición', 'kind', kinds, kind, 'autofocus data-standalone-measurement')) +
    `<div class="od-stack" data-measurement-inputs>${clinicalMeasurementInputs(kind, item || {})}</div>` +
    inputField('Fecha y hora de la toma (obligatorio)', 'measured', item?.date || backgroundClock(), 'datetime-local',
      item ? 'required autofocus' : 'required') +
    (item ? chartText('Motivo de la corrección (obligatorio)', 'reason', '', 'required') : chartEncounterField(state.patientId));
  openChartForm(item ? 'Corregir medición' : 'Registrar medición', 'clinical-standalone-measurement', fields, 'Guardar medición',
    {record: item?.id || ''});
}

function saveStandaloneMeasurement(form, values) {
  const {patient, record: id} = form.dataset;
  if (!chartCanWrite('measurements') || clinicalDraft || state.patientTab !== 'clinical' || patient !== state.patientId ||
    chartFor(patient).section !== 'measurements') return;
  const items = recordsFor(patient);
  const original = id && items.find(item => item.id === id && item.section === 'measurements');
  if (id && !original) return formError(form, 'Esta medición ya no está disponible.');
  const fields = readClinicalMeasurement(form, values);
  if (!fields) return;
  const reason = values.reason?.trim() || '';
  if (original && (!reason || original.kind !== fields.kind)) return formError(form, 'Escribe el motivo de la corrección.', 'reason');
  if (values.encounterId && !items.some(item => item.id === values.encounterId && item.section === 'encounters')) {
    return formError(form, 'Selecciona una atención de esta ficha.', 'encounterId');
  }
  if (!original) fields.encounterId = values.encounterId || '';
  const record = saveChartRecord('measurements', original, fields, reason);
  Object.assign(chartFor(patient), {measurementKind: record.kind, measurementWindow: 'all', measurementPage: 1,
    measurementView: 'series'});
  closeDialog();
  chartOpenRecord(patient, record.id);
  toast(original ? 'Corrección guardada en el ejemplo.' : 'Medición guardada en el ejemplo.');
}

function measurementDetail(item, items) {
  if (!item) return '';
  const [label, unit] = clinicalMeasurementTypes[item.kind];
  const visit = items.find(record => record.id === item.encounterId && record.section === 'encounters');
  const facts = record => `<dl class="clinical-entry-fields">
    ${fact('Toma', clinicalDate(record.date, true))}${fact(label, clinicalMeasurementValue(record) + ' ' + unit)}</dl>`;
  return `<article id="clinical-detail" class="clinical-detail chart-section-detail" aria-labelledby="clinical-detail-title">
    <div class="clinical-history-head"><h3 id="clinical-detail-title" tabindex="-1">${esc(label)}</h3>
      ${button('Corregir medición', 'clinical-measurement-edit:' + item.id, 'small-button')}</div>
    ${facts(item)}
    ${visit ? button('Ver atención vinculada ' + icon('right'), 'clinical-jump:' + visit.id, 'quiet small-button clinical-context-link') : ''}
    ${chartRevisionHistory(item, facts)}
  </article>`;
}

function measurementWorkspace(items, chart) {
  const view = chart.measurementView || 'series';
  return `<div class="od-stack measurement-workspace">
    <div class="clinical-filter" role="group" aria-label="Vista de mediciones">
      ${Object.entries({series: 'Serie de mediciones', growth: 'Crecimiento'}).map(([key, label]) =>
        button(label, 'clinical-measurement-view:' + key, 'quiet small-button', `aria-pressed="${key === view}"`)).join('')}
    </div>
    ${view === 'growth' ? growthWorkspace() : chartMeasurementHistory(items, chart)}
  </div>`;
}

function growthWorkspace() {
  const person = patientById(state.patientId);
  return pediatricAvailable(person) ? pediatricGrowthPanel(person, recordsFor(person.id), chartFor(person.id))
    : '<p class="clinical-empty muted">Las curvas disponibles corresponden al seguimiento del lactante.</p>';
}
