const diagnosticCorrections = new WeakMap();

function diagnosticReportSnapshot(report) {
  const {corrections, ...fields} = report;
  return structuredClone({report: fields, results: diagnosticResultsFor(report)});
}

function diagnosticCorrectionRow(index, result) {
  const prefix = 'r' + index + '_';
  return `<fieldset class="clinical-editor-group diagnostic-correction-row" data-correction-row="${prefix}" data-result-id="${esc(result?.id)}">
    <legend>${result ? esc(result.name) : 'Nuevo resultado'}</legend>
    ${result ? `<p class="muted">${esc(diagnosticResultValue(result))}</p>
      <label class="field"><span>Qué hacer con este resultado</span><select name="${prefix}decision" data-correction-decision>
        ${option('keep', 'Conservar', true)}${option('edit', 'Corregir')}${option('remove', 'Anular')}
      </select></label>` : ''}
    <fieldset class="clinical-editor-group" data-correction-editor${result ? ' hidden disabled' : ''}>
      <legend class="sr-only">Campos del resultado</legend>${diagnosticResultInputs(prefix, result || {})}
    </fieldset>
    ${result ? '' : button('Quitar del borrador', 'clinical-report-correction-remove:' + prefix, 'quiet small-button')}
  </fieldset>`;
}

function openDiagnosticCorrection(report, person) {
  const before = diagnosticReportSnapshot(report);
  const fields = `<div class="od-field"><strong>${esc(person.name)}</strong>
    <p class="small muted">${esc(clinicalIdentity(person))}</p><p>${esc(report.name)}</p></div>
    <label class="field"><span>Motivo de la corrección (obligatorio)</span>
      <textarea name="correctionReason" rows="2" maxlength="500" required autofocus></textarea></label>
    <p class="small muted">Revisa los resultados vigentes. Puedes conservarlos, corregirlos o anularlos.</p>
    <div class="fields" data-correction-rows>${before.results.map((result, index) => diagnosticCorrectionRow(index, result)).join('')}</div>
    <div>${button(icon('plus') + ' Añadir resultado', 'clinical-report-correction-add', 'small-button')}</div>`;
  openDialog('Corregir informe', draftForm('clinical-report-correction', fields, 'Revisar cambios'));
  const form = $('[data-form="clinical-report-correction"]', overlay);
  diagnosticCorrections.set(form, {before, nextIndex: before.results.length});
}

function toggleDiagnosticCorrectionRow(field) {
  const editor = $('[data-correction-editor]', field.closest('[data-correction-row]'));
  editor.hidden = editor.disabled = field.value !== 'edit';
  $('[data-error]', field.form).hidden = true;
}

function diagnosticCorrectionDescription(result) {
  return [result.name, diagnosticResultValue(result), result.referenceText && 'Referencia · ' + result.referenceText]
    .filter(Boolean).join('\n');
}

function currentDiagnosticCorrection(form, draft) {
  const report = diagnosticReportFor(draft.before.report.id);
  if (!report || JSON.stringify(diagnosticReportSnapshot(report)) !== JSON.stringify(draft.before)) {
    formError(form, 'El informe cambió. Cierra la corrección y abre la versión vigente.');
    return null;
  }
  return report;
}

function reviewDiagnosticCorrection(form, values) {
  const draft = diagnosticCorrections.get(form);
  if (!draft || !canUseDiagnosticReports() || draft.before.report.patientId !== state.patientId || $('[data-correction-preview]', form)) return;
  if (!currentDiagnosticCorrection(form, draft)) return;
  const reason = values.correctionReason.trim();
  if (!reason) return formError(form, 'Escribe el motivo de la corrección.', 'correctionReason');
  const changes = [];
  for (const row of form.querySelectorAll('[data-correction-row]')) {
    const {correctionRow: prefix, resultId} = row.dataset;
    const before = draft.before.results.find(result => result.id === resultId);
    const decision = before ? values[prefix + 'decision'] : 'add';
    if (decision === 'keep') continue;
    if (decision === 'remove') {
      changes.push({before, after: null});
      continue;
    }
    const after = readDiagnosticResult(form, values, prefix);
    if (!after) return;
    const unchanged = before && Object.entries(after).every(([key, value]) =>
      value === (key === 'resultKind' ? diagnosticResultKind(before) : String(before[key] ?? '')));
    if (!unchanged) changes.push({before, after});
  }
  if (!changes.length) return formError(form, 'Cambia, anula o añade al menos un resultado.');
  draft.review = {reason, changes};
  $('[data-error]', form).hidden = true;
  form.querySelector('.fields').hidden = true;
  $('.form-actions', form).hidden = true;
  form.insertAdjacentHTML('beforeend', `<div class="clinical-correction-review" data-correction-preview>
    <h3 tabindex="-1">Revisar corrección</h3>
    <dl class="clinical-entry-fields">${fact('Motivo', reason)}</dl>
    ${changes.map(({before, after}) => `<dl class="clinical-change-pair">
      ${fact('Antes', before ? diagnosticCorrectionDescription(before) : 'Sin registro')}
      ${fact('Después', after ? diagnosticCorrectionDescription(after) : 'Resultado anulado')}
    </dl>`).join('')}
    <div class="form-actions">${button('Volver a editar', 'clinical-report-correction-back')}
      ${button('Guardar corrección', 'clinical-report-correction-commit', 'primary')}</div>
  </div>`);
  $('[data-correction-preview] h3', form).focus();
}

function diagnosticCorrectionAction(action, prefix) {
  const form = $('[data-form="clinical-report-correction"]', overlay);
  const draft = diagnosticCorrections.get(form);
  if (!overlay.open || !draft || draft.before.report.patientId !== state.patientId) return;
  const preview = $('[data-correction-preview]', form);
  if (preview && action === 'commit') return saveDiagnosticCorrection(form, draft);
  if (preview && action === 'back') {
    draft.review = null;
    preview.remove();
    $('.fields', form).hidden = false;
    $('.form-actions', form).hidden = false;
    $('[data-act="save-dialog"]', form).focus();
    return;
  }
  if (preview) return;
  const rows = $('[data-correction-rows]', form);
  if (action === 'add') {
    const index = draft.nextIndex++;
    rows.insertAdjacentHTML('beforeend', diagnosticCorrectionRow(index));
    form.dataset.dirty = 'true';
    form.elements.namedItem('r' + index + '_name').focus();
  } else if (action === 'remove') {
    const row = Array.from(rows.children).find(item => item.dataset.correctionRow === prefix && !item.dataset.resultId);
    if (!row) return;
    row.remove();
    $('[data-act="clinical-report-correction-add"]', form).focus();
  }
}

function saveDiagnosticCorrection(form, draft) {
  const report = currentDiagnosticCorrection(form, draft);
  if (!report || !draft.review) return;
  const {reason, changes} = draft.review;
  const reviewedAt = new Date(appointmentDemoTime).toISOString().slice(0, 16);
  const changeById = new Map();
  const added = [];
  for (const {before, after} of changes) {
    if (before) changeById.set(before.id, {...before, ...after, invalid: !after, version: (before.version || 1) + 1});
    else added.push({id: 'record-' + (state.clinical.length + added.length + 1), patientId: report.patientId,
      section: report.section, reportId: report.id, reportPart: 'resultados', date: TODAY, ...after});
  }
  const correction = {reason, reviewedAt, author: currentName(), before: draft.before};
  const updatedReport = {...report, version: (report.version || 1) + 1, corrections: [...(report.corrections || []), correction]};
  state.clinical = state.clinical.map(item => item === report ? updatedReport : changeById.get(item.id) || item).concat(added);
  draft.review = null;
  closeDialog();
  chartOpenRecord(report.patientId, report.id);
  toast('Corrección guardada en el ejemplo.');
}

function diagnosticCorrectionHistory(report) {
  if (!report.corrections?.length) return '';
  return `<details class="clinical-version-history">
    <summary>Historial de correcciones <span class="small muted">(${report.corrections.length})</span></summary>
    <ol>${report.corrections.slice().reverse().map(({reason, reviewedAt, author, before}) => `<li><details>
      <summary>${esc(clinicalDate(reviewedAt, true))} · ${esc(author)}</summary>
      <div class="clinical-version-content">
        <dl class="clinical-entry-fields">${fact('Motivo', reason)}${fact('Informe previo', before.report.name)}
          ${fact('Estado previo', diagnosticReportStatuses[before.report.reportStatus] || 'Sin estado')}
          ${diagnosticReportFacts(before.report)}
          ${before.report.clinicalSummary ? fact('Resumen previo', before.report.clinicalSummary) : ''}</dl>
        <h4>Resultados antes de la corrección</h4>
        ${diagnosticResultList(before.results)}
      </div>
    </details></li>`).join('')}</ol>
  </details>`;
}
