const chartFiles = new Map();
const sampleReportFile = {id: 'report-sample-file', name: 'informe-de-ejemplo.txt', type: 'text/plain', bytes: 49,
  digest: 'b9428542bdeb05e2ef2150002b0aa2d4e20691d4398cff3fda281e6a619229ff', date: '2026-10-15'};
const sampleReportContent = 'Nightingale\nArchivo de ejemplo. Datos ficticios.\n';
const reportAttachmentTypes = ['text/plain', 'application/pdf', 'image/png', 'image/jpeg'];
const reportFiles = report => report.attachments || (report.id === 'report-2' ? [sampleReportFile] : []);

function diagnosticAttachments(report) {
  const files = reportFiles(report);
  return `<section class="diagnostic-results" aria-labelledby="report-files-title">
    <div class="clinical-history-head"><h4 id="report-files-title">Adjuntos</h4>
      ${button(icon('plus') + ' Añadir adjunto', 'clinical-report-file-add:' + report.id, 'small-button')}</div>
    ${state.role === 'offline' ? '<p class="small muted">La apertura de archivos requiere conexión. Puedes consultar sus datos aquí.</p>' : ''}
    ${files.length ? `<ul class="care-entries">${files.map(file => `<li>
      <div class="od-field"><strong class="care-text">${esc(file.name)}</strong>
        <span class="small muted">${esc(file.type)} · ${file.bytes} bytes${file.invalid ? ' · Retirado' : ''}</span>
        ${file.reason ? `<p class="small muted">Motivo · ${esc(file.reason)}</p>` : ''}</div>
      ${file.invalid ? '' : `<div class="group">
        ${state.role === 'offline' ? '' : button('Ver adjunto', 'clinical-report-file-open:' + file.id, 'quiet small-button',
          `aria-label="Ver adjunto ${esc(file.name)}"`)}
        ${button('Retirar', 'clinical-report-file-remove:' + file.id, 'quiet small-button', `aria-label="Retirar adjunto ${esc(file.name)}"`)}
      </div>`}
    </li>`).join('')}</ul>` : '<p class="small muted">Sin adjuntos registrados.</p>'}
  </section>`;
}

function reportAttachmentAction(operation, id) {
  if (!canUseDiagnosticReports(false)) return;
  const report = diagnosticReportFor(chartFor(state.patientId).sectionRecords.diagnosticReports);
  if (!report) return;
  const file = reportFiles(report).find(item => item.id === id && !item.invalid);
  if (operation === 'open' && file && state.role !== 'offline') {
    const content = file.id === sampleReportFile.id ? new Blob([sampleReportContent], {type: 'text/plain'}) : chartFiles.get(file.id);
    openDialog('Adjunto del informe', `<h3 class="care-text">${esc(file.name)}</h3>
      <dl class="clinical-entry-fields">${fact('Tamaño', file.bytes + ' bytes')}
        ${fact('Fecha de registro', clinicalKnownDate(file.date))}
        ${fact('Huella SHA-256', file.digest || 'No disponible en esta sesión')}</dl>
      ${file.id === sampleReportFile.id ? `<p class="clinical-prose">${esc(sampleReportContent)}</p>` : ''}
      <div class="form-actions">${button('Cerrar', 'close-dialog', '', 'autofocus')}
        ${content ? button('Descargar archivo', 'clinical-report-file-download:' + file.id, 'primary') : ''}</div>`);
    return;
  }
  if (operation === 'download' && file && state.role !== 'offline') {
    const content = file.id === sampleReportFile.id ? new Blob([sampleReportContent], {type: 'text/plain'}) : chartFiles.get(file.id);
    if (!content) return;
    const url = URL.createObjectURL(content);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  if (!canUseDiagnosticReports()) return;
  if (operation === 'add' && report.id === id) {
    const fields = `<p class="small muted">Usa un archivo ficticio de hasta 45 kB. Se conserva durante esta sesión del prototipo.</p>
      <label class="field"><span>Archivo (obligatorio)</span>
        <input name="attachment" type="file" required autofocus accept="${reportAttachmentTypes.join(',')}"></label>`;
    openChartForm('Añadir adjunto', 'clinical-report-file', fields, 'Guardar adjunto', {report: report.id, operation});
  } else if (operation === 'remove' && file) {
    openChartForm('Retirar adjunto', 'clinical-report-file', `<p class="care-text">${esc(file.name)}</p>
      <p class="small muted">Sus datos y el motivo quedarán en el informe.</p>` +
      chartText('Motivo (obligatorio)', 'reason', '', 'required autofocus'), 'Retirar adjunto',
      {report: report.id, operation, file: file.id});
  }
}

async function saveReportAttachment(form, values) {
  const {operation, patient, report: id, file: fileId} = form.dataset;
  if (!canUseDiagnosticReports() || patient !== state.patientId || form.dataset.saving) return;
  const report = diagnosticReportFor(id);
  if (!report) return formError(form, 'Este informe ya no está disponible.');
  const files = reportFiles(report);
  if (operation === 'add') {
    const file = values.attachment;
    if (!(file instanceof File) || !file.size || !reportAttachmentTypes.includes(file.type)) {
      return formError(form, 'Selecciona un archivo de texto, PDF, PNG o JPG.', 'attachment');
    }
    if (file.size > 45000) return formError(form, 'Selecciona un archivo de hasta 45 kB.', 'attachment');
    form.dataset.saving = 'true';
    form.setAttribute('aria-busy', 'true');
    form.elements.attachment.disabled = true;
    const save = $('[data-act="save-dialog"]', form);
    save.disabled = true;
    let digest = '';
    try {
      if (globalThis.crypto?.subtle) digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())),
        value => value.toString(16).padStart(2, '0')).join('');
    } catch {
      // Some previews do not provide the digest service.
    } finally {
      delete form.dataset.saving;
      form.removeAttribute('aria-busy');
      form.elements.attachment.disabled = false;
      save.disabled = false;
    }
    if (!form.isConnected || !overlay.open || state.patientId !== patient ||
      !canUseDiagnosticReports() || diagnosticReportFor(id) !== report) return;
    const key = report.id + '-file-' + (files.length + 1);
    chartFiles.set(key, file);
    report.attachments = [...files, {id: key, name: file.name, type: file.type, bytes: file.size, digest, date: TODAY}];
  } else if (operation === 'remove') {
    const reason = values.reason.trim();
    if (!reason) return formError(form, 'Escribe el motivo.', 'reason');
    if (!files.some(file => file.id === fileId && !file.invalid)) return formError(form, 'Este adjunto ya no está disponible.');
    report.attachments = files.map(file => file.id === fileId ? {...file, invalid: true, reason} : file);
    chartFiles.delete(fileId);
  } else return;
  closeDialog();
  render('clinical-report-file-add:' + report.id);
  toast(operation === 'remove' ? 'Adjunto retirado.' : 'Adjunto guardado en el ejemplo.');
}
