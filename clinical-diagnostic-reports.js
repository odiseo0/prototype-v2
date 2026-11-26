const diagnosticReportKinds = {laboratory: 'Laboratorio', imaging: 'Imagen', pathology: 'Anatomía patológica', other: 'Otro'};
const diagnosticReportStatuses = {preliminary: 'Preliminar', final: 'Final'};
const diagnosticResultKinds = {numeric: 'Numérico', text: 'Textual'};
const diagnosticReportBadge = report => badge(diagnosticReportStatuses[report.reportStatus] || 'Sin estado',
  report.reportStatus === 'preliminary' ? 'amber' : 'neutral');
const diagnosticResultKind = result => result.resultKind || (result.textValue ? 'text' : 'numeric');
const diagnosticResultValue = result => diagnosticResultKind(result) === 'text' ? result.textValue
  : [result.value, result.unit].filter(value => value != null && value !== '').join(' ');

function diagnosticResultsFor(report, items = recordsFor(report.patientId)) {
  return items.filter(item => item.reportId === report.id && item.reportPart === 'resultados')
    .sort((a, b) => a.date.localeCompare(b.date));
}

function diagnosticResultList(results) {
  return results.length ? `<dl class="diagnostic-result-list">${results.map(result => `<div>
    <dt>${esc(result.name)}</dt>
    <dd class="clinical-prose">${esc(diagnosticResultValue(result))}</dd>
    ${result.referenceText ? `<dd class="small muted">Referencia del informe · ${esc(result.referenceText)}</dd>` : ''}
  </div>`).join('')}</dl>` : '<p class="small muted">Sin resultados registrados.</p>';
}

function diagnosticReportPage(reports, report, items) {
  return `<section class="chart-section-panel panel" aria-labelledby="clinical-section-title">
    <div class="clinical-history-head">
      <h2 id="clinical-section-title" tabindex="-1">Informes diagnósticos</h2>
      ${report ? button('Volver a la lista', 'clinical-section-back', 'quiet small-button')
        : button(icon('plus') + ' Registrar informe', 'clinical-report-new', 'primary small-button')}
    </div>
    ${report ? diagnosticReportDetail(report, items)
      : reports.length ? diagnosticReportList(reports)
      : '<p class="clinical-empty muted">Aún no hay informes registrados para este paciente.</p>'}
  </section>`;
}

function diagnosticReportList(reports) {
  return `<ul class="chart-record-list">${reports.map(report => {
    const issued = report.issuedDate ?? report.date;
    return `<li>${button(`<span class="od-field"><strong>${esc(report.name)}</strong>
      <span class="small muted">${issued ? 'Emisión · ' + esc(clinicalKnownDate(issued)) : 'Emisión sin registrar'}</span></span>
      ${diagnosticReportBadge(report)}`, 'clinical-jump:' + report.id, 'quiet chart-record-button')}</li>`;
  }).join('')}</ul>`;
}

function diagnosticReportFacts(report) {
  const issued = report.issuedDate ?? report.date;
  return `${report.sourceName ? fact('Fuente', [report.sourceName,
    report.sourceType !== 'unknown' && clinicalSources[report.sourceType]].filter(Boolean).join(' · ')) : ''}
    ${fact('Fecha de emisión', issued ? clinicalKnownDate(issued) : 'Sin registrar')}
    ${report.sampleDate ? fact('Fecha de toma', clinicalKnownDate(report.sampleDate)) : ''}`;
}

function diagnosticReportDetail(report, items) {
  const results = diagnosticResultsFor(report, items);
  const encounter = items.find(item => item.id === report.encounterId && item.section === 'encounters');
  return `<article id="clinical-detail" class="clinical-detail chart-section-detail diagnostic-report-detail" aria-labelledby="clinical-detail-title">
    <div class="clinical-history-head">
      <h3 id="clinical-detail-title" tabindex="-1">${esc(report.name)}</h3>
      ${diagnosticReportBadge(report)}
    </div>
    <dl class="clinical-entry-fields">${diagnosticReportFacts(report)}</dl>
    ${encounter ? button('Ver atención vinculada ' + icon('right'), 'clinical-jump:' + encounter.id, 'quiet small-button clinical-context-link') : ''}
    ${report.clinicalSummary ? `<section class="od-field">
      <h4>Resumen registrado</h4><p class="clinical-prose">${esc(report.clinicalSummary)}</p></section>` : ''}
    <section class="diagnostic-results" aria-labelledby="diagnostic-results-title">
      <div class="clinical-history-head">
        <h4 id="diagnostic-results-title">Resultados registrados</h4>
        ${button(icon('plus') + ' Añadir resultado', 'clinical-report-result:' + report.id, 'primary small-button')}
      </div>
      ${diagnosticResultList(results)}
    </section>
    ${diagnosticAttachments(report)}
    <div class="clinical-detail-actions">
      ${button('Editar datos del informe', 'clinical-report-edit:' + report.id, 'quiet small-button')}
      ${button('Corregir informe', 'clinical-report-correct:' + report.id, 'small-button')}
    </div>
    ${diagnosticCorrectionHistory(report)}
  </article>`;
}

function canUseDiagnosticReports(write = true) {
  return (write ? chartCanWrite('diagnosticReports') : chartCanRead('diagnosticReports')) &&
    !clinicalDraft && state.patientTab === 'clinical' && state.patientId &&
    chartFor(state.patientId).section === 'diagnosticReports';
}

function diagnosticReportFor(id) {
  return recordsFor(state.patientId).find(item => item.section === 'diagnosticReports' && item.id === id && !item.reportId);
}

function diagnosticReportAction(operation, id) {
  if (operation.startsWith('file-')) return reportAttachmentAction(operation.slice(5), id);
  if (!canUseDiagnosticReports()) return;
  if (operation.startsWith('correction-')) return diagnosticCorrectionAction(operation.slice('correction-'.length), id);
  const person = patientById(state.patientId);
  const report = diagnosticReportFor(id);
  if (!person || (operation !== 'new' && !report)) return;
  if (operation === 'correct') return openDiagnosticCorrection(report, person);
  const context = `<div class="od-field"><strong>${esc(person.name)}</strong>
    <p class="small muted">${esc(clinicalIdentity(person))}</p></div>`;
  if (operation === 'result') {
    openDialog('Añadir resultado', draftForm('clinical-report-result', context + diagnosticResultFields(report), 'Guardar resultado'));
    $('[data-form="clinical-report-result"]', overlay).dataset.report = report.id;
    return;
  }
  if (operation !== 'new' && operation !== 'edit') return;
  const encounters = recordsFor(person.id).filter(item => item.section === 'encounters');
  const select = (label, name, options, value, extra = '') => `<label class="field"><span>${label}</span>
    <select name="${name}" ${extra}>${Object.entries(options).map(([key, text]) => option(key, text, value === key)).join('')}</select></label>`;
  const dates = [['sampleDate', 'Fecha de toma'], ['issuedDate', 'Fecha de emisión']];
  const fields = `<fieldset class="clinical-editor-group"><legend>Datos del informe</legend>
    <div class="field-pair">
      ${select('Tipo (obligatorio)', 'reportKind', {'': 'Selecciona el tipo', ...diagnosticReportKinds}, report?.reportKind || '', 'required autofocus')}
      ${select('Estado (obligatorio)', 'reportStatus', diagnosticReportStatuses, report?.reportStatus || 'preliminary', 'required')}
    </div>
    ${inputField('Nombre de la fuente (obligatorio)', 'sourceName', report?.sourceName, 'text', 'required maxlength="180"')}
    ${select('Origen de la información', 'sourceType', clinicalSources, report?.sourceType || 'unknown')}
    <p id="diagnostic-date-help" class="small muted">Usa AAAA-MM-DD. Si la fecha es parcial, escribe AAAA-MM o AAAA.</p>
    <div class="field-pair">${dates.map(([key, label]) => inputField(label + ' <small>(opcional)</small>',
      key, report?.[key], 'text', 'maxlength="10" aria-describedby="diagnostic-date-help"')).join('')}</div>
    <label class="field"><span>Resumen registrado <small>(opcional)</small></span>
      <textarea name="clinicalSummary" rows="3" maxlength="1500">${esc(report?.clinicalSummary)}</textarea></label>
    ${!report && encounters.length ? `<label class="field"><span>Atención vinculada <small>(opcional)</small></span>
      <select name="encounterId">${option('', 'Sin atención vinculada', true)}${encounters.map(item =>
        option(item.id, clinicalDate(item.date, true) + ' · ' + item.name)).join('')}</select></label>` : ''}
  </fieldset>`;
  openDialog(report ? 'Editar datos del informe' : 'Registrar informe diagnóstico',
    draftForm('clinical-report', context + fields, 'Guardar informe'));
  const form = $('[data-form="clinical-report"]', overlay);
  Object.assign(form.dataset, {patient: person.id, report: report?.id || ''});
}

function saveDiagnosticReport(form, values) {
  const {patient, report: id} = form.dataset;
  if (!canUseDiagnosticReports() || patient !== state.patientId) return;
  const original = diagnosticReportFor(id);
  if (id && !original) return formError(form, 'Este informe ya no está disponible.');
  const {reportKind, reportStatus, sourceType} = values;
  const sourceName = values.sourceName.trim();
  const sampleDate = values.sampleDate.trim();
  const issuedDate = values.issuedDate.trim();
  if (!Object.hasOwn(diagnosticReportKinds, reportKind)) return formError(form, 'Selecciona el tipo de informe.', 'reportKind');
  if (!Object.hasOwn(diagnosticReportStatuses, reportStatus)) return formError(form, 'Selecciona el estado.', 'reportStatus');
  if (!sourceName) return formError(form, 'Escribe el nombre de la fuente.', 'sourceName');
  if (!Object.hasOwn(clinicalSources, sourceType)) return formError(form, 'Selecciona el origen de la información.', 'sourceType');
  for (const [field, date] of [['sampleDate', sampleDate], ['issuedDate', issuedDate]]) {
    if (date && !validClinicalKnownDate(date)) return formError(form, 'Escribe una fecha válida: AAAA, AAAA-MM o AAAA-MM-DD.', field);
  }
  const encounterId = original?.encounterId || values.encounterId || '';
  if (encounterId && !original && !recordsFor(patient).some(item => item.id === encounterId && item.section === 'encounters')) {
    return formError(form, 'Selecciona una atención de este paciente.', 'encounterId');
  }
  const report = original || {id: 'record-' + (state.clinical.length + 1), patientId: patient, section: 'diagnosticReports'};
  Object.assign(report, {name: diagnosticReportKinds[reportKind] + ' · ' + sourceName, reportKind, reportStatus, sourceName,
    sourceType, sampleDate, issuedDate, encounterId, clinicalSummary: values.clinicalSummary.trim(), date: issuedDate || sampleDate || TODAY});
  if (!original) state.clinical.push(report);
  closeDialog();
  chartOpenRecord(patient, report.id);
  toast('Informe guardado en el ejemplo.');
}

function diagnosticResultFields(report) {
  return `<p><strong>${esc(report.name)}</strong></p>${diagnosticResultInputs('', {}, true)}`;
}

function diagnosticResultInputs(prefix, result, autofocus = false) {
  const kind = diagnosticResultKind(result);
  return `<fieldset class="clinical-editor-group" data-diagnostic-result>
      <legend class="sr-only">Datos del resultado</legend>
      ${inputField('Nombre (obligatorio)', prefix + 'name', result.name, 'text', 'required maxlength="180"' + (autofocus ? ' autofocus' : ''))}
      <label class="field"><span>Tipo de resultado</span><select name="${prefix}resultKind" data-diagnostic-kind>
        ${Object.entries(diagnosticResultKinds).map(([key, label]) => option(key, label, key === kind)).join('')}</select></label>
      <fieldset class="field-pair diagnostic-result-fields" data-report-numeric${kind === 'text' ? ' hidden disabled' : ''}>
        <legend class="sr-only">Valor numérico</legend>
        ${inputField('Valor (obligatorio)', prefix + 'value', result.value, 'text', 'required maxlength="50" inputmode="decimal"')}
        ${inputField('Unidad (obligatoria)', prefix + 'unit', result.unit, 'text', 'required maxlength="40"')}
      </fieldset>
      <fieldset class="diagnostic-result-fields" data-report-text${kind === 'numeric' ? ' hidden disabled' : ''}>
        <legend class="sr-only">Resultado textual</legend>
        <label class="field"><span>Resultado textual (obligatorio)</span>
          <textarea name="${prefix}textValue" rows="3" maxlength="1500" required>${esc(result.textValue)}</textarea></label>
      </fieldset>
      <label class="field"><span>Referencia del informe <small>(opcional)</small></span>
        <textarea name="${prefix}referenceText" rows="2" maxlength="300">${esc(result.referenceText)}</textarea></label>
    </fieldset>`;
}

function toggleDiagnosticResultFields(field) {
  const text = field.value === 'text';
  const group = field.closest('[data-diagnostic-result]');
  const numericFields = $('[data-report-numeric]', group);
  const textFields = $('[data-report-text]', group);
  numericFields.hidden = numericFields.disabled = text;
  textFields.hidden = textFields.disabled = !text;
  $('[data-error]', field.form).hidden = true;
}

function readDiagnosticResult(form, values, prefix = '') {
  const read = key => (values[prefix + key] || '').trim();
  const invalid = (message, key) => {
    formError(form, message, prefix + key);
    return null;
  };
  const resultKind = read('resultKind');
  const name = read('name');
  if (!name) return invalid('Escribe el nombre del resultado.', 'name');
  if (!Object.hasOwn(diagnosticResultKinds, resultKind)) return invalid('Selecciona el tipo de resultado.', 'resultKind');
  const fields = {name, resultKind, value: '', unit: '', textValue: '', referenceText: read('referenceText')};
  if (resultKind === 'numeric') {
    const value = read('value').replace(',', '.');
    const unit = read('unit');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) || !Number.isFinite(Number(value))) {
      return invalid('Escribe un valor numérico válido.', 'value');
    }
    if (!unit) return invalid('Escribe la unidad indicada en el informe.', 'unit');
    Object.assign(fields, {value, unit});
  } else {
    const textValue = read('textValue');
    if (!textValue) return invalid('Escribe el resultado textual.', 'textValue');
    fields.textValue = textValue;
  }
  return fields;
}

function saveDiagnosticResult(form, values) {
  if (!canUseDiagnosticReports()) return;
  const report = diagnosticReportFor(form.dataset.report);
  if (!report) return formError(form, 'Este informe ya no está disponible.');
  const fields = readDiagnosticResult(form, values);
  if (!fields) return;
  state.clinical.push({id: 'record-' + (state.clinical.length + 1), patientId: report.patientId, section: 'diagnosticReports',
    reportId: report.id, reportPart: 'resultados', date: TODAY, ...fields});
  closeDialog();
  render('clinical-report-result:' + report.id);
  toast('Resultado guardado en el ejemplo.');
}
