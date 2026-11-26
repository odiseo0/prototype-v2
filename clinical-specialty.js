const dentalFindingKinds = {healthy: 'Sana', caries: 'Caries', missing: 'Ausente', filling: 'Restauración',
  crown: 'Corona', fracture: 'Fractura', other: 'Otro'};
const dentalSurfaces = {'': 'Sin especificar', vestibular: 'Vestibular', palatina: 'Palatina', lingual: 'Lingual',
  mesial: 'Mesial', distal: 'Distal', oclusal: 'Oclusal', incisal: 'Incisal', cervical: 'Cervical'};
const dentalProcedureKinds = {cleaning: 'Limpieza', filling: 'Restauración', crown: 'Corona', extraction: 'Extracción', other: 'Otra'};
const dentalProcedureStatuses = {planned: 'Planificada', performed: 'Realizada'};
const dentalTemplate = {
  id: 'dentistry-initial', version: 1, name: 'Registro odontológico inicial',
  fields: [['reason', 'Motivo registrado'], ['material', 'Material comunicado'], ['followup', 'Seguimiento acordado']],
};

function validDentalTooth(value) {
  if (!/^[1-8][1-8]$/.test(value)) return false;
  return Number(value[1]) <= (Number(value[0]) >= 5 ? 5 : 8);
}

function dentalToothWorkspace(findings, chart, items) {
  const temporary = chart.dentition === 'temporary';
  const groups = temporary ? [5, 6, 8, 7] : [1, 2, 4, 3];
  const labels = ['Superior derecha', 'Superior izquierda', 'Inferior derecha', 'Inferior izquierda'];
  const size = temporary ? 5 : 8;
  const selected = findings.find(item => item.id === chart.sectionRecords.dental);
  const requested = chart.dentalTooth || selected?.toothFdi;
  const tooth = groups.includes(Math.floor(requested / 10)) ? requested : null;
  const rows = findings.filter(item => item.toothFdi === tooth);
  return `<div class="chart-dental">
    <div class="clinical-filter" role="group" aria-label="Dentición">
      ${button('Permanente', 'clinical-dentition:permanent', 'quiet small-button', `aria-pressed="${!temporary}"`)}
      ${button('Temporal', 'clinical-dentition:temporary', 'quiet small-button', `aria-pressed="${temporary}"`)}
    </div>
    <div class="chart-dental-grid">${groups.map((group, index) => `<section>
      <h3>${labels[index]}</h3>
      <ol class="chart-teeth">${Array.from({length: size}, (_, position) => {
        const code = group * 10 + (index % 2 ? position + 1 : size - position);
        const found = findings.filter(item => item.toothFdi === code);
        const marked = found.some(item => item.findingStatus === 'active');
        const status = marked ? 'Con hallazgo activo' : found.length ? 'Con historial' : 'Sin hallazgos registrados';
        return `<li>${button(String(code), 'clinical-tooth:' + code, marked ? 'chart-tooth-found' : 'quiet',
          `aria-label="Pieza ${code}. ${status}" aria-pressed="${code === tooth}"`)}</li>`;
      }).join('')}</ol></section>`).join('')}</div>
    <p class="small muted">Selecciona una pieza FDI. El número resaltado indica un hallazgo activo.</p>
    ${tooth ? `<section class="care-block" aria-labelledby="clinical-detail-title">
      <div class="clinical-history-head"><h3 id="clinical-detail-title" tabindex="-1">Pieza ${tooth}</h3>
        ${button(icon('plus') + ' Registrar hallazgo', 'clinical-dental-add:' + tooth, 'primary small-button')}</div>
      ${rows.length ? rows.map(item => dentalFindingCard(item, items)).join('') : '<p class="small muted">Sin hallazgos registrados para esta pieza.</p>'}
    </section>` : ''}
  </div>`;
}

function dentalFindingCard(item, items) {
  const procedures = items.filter(record => record.dentalPart === 'actuaciones' && record.findingId === item.id);
  const facts = record => `<dl class="clinical-entry-fields">
    ${fact('Estado', record.findingStatus === 'resolved' ? 'Resuelto' : 'Activo')}
    ${fact('Superficie', dentalSurfaces[record.surface || ''])}
    ${fact('Fecha registrada', clinicalKnownDate(record.date))}
    ${record.note ? fact('Nota', record.note) : ''}</dl>`;
  return `<article class="chart-section-detail clinical-detail" aria-label="${esc(item.name)}">
    <div class="clinical-history-head"><h4>${esc(item.name)}</h4>
      ${badge(item.findingStatus === 'resolved' ? 'Resuelto' : 'Activo', item.findingStatus === 'active' ? 'blue' : 'neutral')}</div>
    ${facts(item)}
    <div class="group clinical-detail-actions">
      ${button('Editar hallazgo', 'clinical-dental-edit:' + item.id, 'quiet small-button')}
      ${item.findingStatus === 'active' ? button('Resolver hallazgo', 'clinical-dental-resolve:' + item.id, 'quiet small-button') : ''}
      ${button('Añadir actuación', 'clinical-dental-procedure:' + item.id, 'small-button')}
    </div>
    ${procedures.length ? `<section class="care-block"><h4>Actuaciones vinculadas</h4><ul class="care-entries">${procedures.map(record => `<li>
      <div class="od-field"><strong>${esc(record.name)}</strong>
        <span class="small muted">${dentalProcedureStatuses[record.procedureStatus]}${record.performedDate ? ' · ' + esc(clinicalKnownDate(record.performedDate)) : ''}</span>
        ${record.note ? `<p class="clinical-prose">${esc(record.note)}</p>` : ''}</div>
      ${record.procedureStatus === 'planned' ? button('Registrar realización', 'clinical-dental-perform:' + record.id, 'small-button') : ''}
    </li>`).join('')}</ul></section>` : ''}
    ${chartRevisionHistory(item, facts)}
  </article>`;
}

function chartDentalAction(operation, id) {
  if (!chartCanWrite('specialtyTemplates') || clinicalDraft || state.patientTab !== 'clinical' || chartFor(state.patientId).section !== 'dental') return;
  const rows = recordsFor(state.patientId);
  const record = rows.find(item => item.id === id && (operation === 'perform' ? item.dentalPart === 'actuaciones' : item.dentalPart === 'hallazgos'));
  const tooth = operation === 'add' ? Number(id) : record?.toothFdi;
  if (!validDentalTooth(String(tooth))) return;
  const date = backgroundClock().slice(0, 10);
  const label = 'Pieza ' + tooth;
  let fields;
  let title;
  if (operation === 'resolve') {
    if (record.findingStatus !== 'active') return;
    title = 'Resolver hallazgo';
    fields = `<p>${label} · ${esc(record.name)}</p>` + chartText('Motivo (obligatorio)', 'reason', '', 'required autofocus');
  } else if (operation === 'procedure' || operation === 'perform') {
    if (operation === 'perform' && record.procedureStatus !== 'planned') return;
    title = operation === 'perform' ? 'Registrar realización' : 'Añadir actuación';
    fields = `<p>${label} · ${esc(record.name)}</p>` +
      (operation === 'perform' ? ''
        : chartSelect('Actuación (obligatorio)', 'kind', {'': 'Selecciona el tipo', ...dentalProcedureKinds}, '', 'required autofocus') +
          chartSelect('Estado', 'status', dentalProcedureStatuses, 'planned', 'data-dental-procedure-status')) +
      `<div data-dental-procedure-date${operation === 'perform' ? '' : ' hidden'}>
        ${inputField('Fecha de realización', 'performedDate', operation === 'perform' ? date : '', 'date', 'max="' + TODAY + '"')}
      </div>` + chartText('Nota (opcional)', 'note', operation === 'perform' ? record.note : '');
  } else if (['add', 'edit'].includes(operation)) {
    title = operation === 'add' ? 'Registrar hallazgo' : 'Editar hallazgo';
    const kind = record ? record.findingKind || Object.keys(dentalFindingKinds).find(key => dentalFindingKinds[key] === record.name) || 'other' : '';
    fields = `<p>${label}</p>` + chartSelect('Hallazgo (obligatorio)', 'kind',
      {'': 'Selecciona el hallazgo', ...dentalFindingKinds}, kind, 'required autofocus') +
      chartSelect('Superficie', 'surface', dentalSurfaces, record?.surface || '') +
      chartPartialDate('Fecha conocida (opcional)', 'knownDate', record?.knownDate ?? record?.date ?? '') +
      chartText('Nota (opcional)', 'note', record?.note);
  } else return;
  openChartForm(title, 'clinical-dental', fields, 'Guardar', {operation, tooth, record: record?.id || ''});
}

function saveChartDental(form, values) {
  const {patient, operation, tooth, record: id} = form.dataset;
  if (!chartCanWrite('specialtyTemplates') || clinicalDraft || state.patientTab !== 'clinical' || state.patientId !== patient ||
    chartFor(patient).section !== 'dental' || !validDentalTooth(tooth)) return;
  const rows = recordsFor(patient);
  const record = rows.find(item => item.id === id && item.toothFdi === Number(tooth) &&
    item.dentalPart === (operation === 'perform' ? 'actuaciones' : 'hallazgos'));
  if (operation !== 'add' && !record) return formError(form, 'Este registro ya no está disponible.');
  let findingId = record?.id;
  if (operation === 'resolve') {
    const reason = values.reason.trim();
    if (!reason) return formError(form, 'Escribe el motivo.', 'reason');
    if (record.findingStatus !== 'active') return formError(form, 'Este hallazgo ya está resuelto.');
    saveChartRecord('specialtyTemplates', record, {findingStatus: 'resolved'}, reason);
  } else if (operation === 'procedure' || operation === 'perform') {
    if (operation === 'perform' && record.procedureStatus !== 'planned') return formError(form, 'Esta actuación ya está registrada.');
    const status = operation === 'perform' ? 'performed' : values.status;
    const kind = operation === 'perform' ? record.procedureKind : values.kind;
    const performedDate = status === 'performed' ? values.performedDate : '';
    if (!Object.hasOwn(dentalProcedureKinds, kind) || !Object.hasOwn(dentalProcedureStatuses, status)) return;
    if (status === 'performed' && (!validDate(performedDate) || performedDate > TODAY)) {
      return formError(form, 'Indica la fecha de realización.', 'performedDate');
    }
    findingId = operation === 'perform' ? record.findingId : record.id;
    saveChartRecord('specialtyTemplates', operation === 'perform' ? record : null, {name: dentalProcedureKinds[kind],
      dentalPart: 'actuaciones', findingId, toothFdi: Number(tooth), procedureKind: kind, procedureStatus: status,
      performedDate, note: values.note.trim()});
  } else if (operation === 'add' || operation === 'edit') {
    const {kind, surface} = values;
    const knownDate = values.knownDate.trim();
    if (!Object.hasOwn(dentalFindingKinds, kind) || !Object.hasOwn(dentalSurfaces, surface)) return;
    if (knownDate && !validClinicalKnownDate(knownDate)) return formError(form, 'Escribe una fecha válida.', 'knownDate');
    const duplicate = rows.some(item => item.id !== id && item.dentalPart === 'hallazgos' && item.toothFdi === Number(tooth) &&
      item.findingStatus === 'active' && (item.findingKind === kind || item.name === dentalFindingKinds[kind]) && (item.surface || '') === surface);
    if (duplicate && (!record || record.findingStatus === 'active')) return formError(form, 'Ya hay un hallazgo activo de este tipo y superficie.', 'kind');
    findingId = saveChartRecord('specialtyTemplates', record, {name: dentalFindingKinds[kind], dentalPart: 'hallazgos',
      toothFdi: Number(tooth), surface, findingKind: kind, findingStatus: record?.findingStatus || 'active',
      knownDate, date: knownDate || TODAY, note: values.note.trim()}).id;
  } else return;
  closeDialog();
  chartOpenRecord(patient, findingId);
  toast('Registro odontológico guardado en el ejemplo.');
}

function openSpecialtyRecord(id, templateId = '') {
  if (!chartCanWrite('specialtyTemplates') || clinicalDraft || state.patientTab !== 'clinical' ||
    chartFor(state.patientId).section !== 'specialtyTemplates') return;
  const record = id && recordsFor(state.patientId).find(item => item.section === 'specialtyTemplates' && !item.dentalPart && item.id === id);
  if (id && !record) return;
  const available = downloadedDentalTemplates();
  if (!record && !templateId && available.length > 1) {
    openDialog('Elegir plantilla descargada', `<div class="callback-list">${available.map(template =>
      button(esc(template.name) + ' · Versión ' + template.version, 'clinical-specialty-pick:' + template.id, 'small-button')).join('')}</div>`);
    return;
  }
  const template = record ? findDentalTemplate(record.templateId || dentalTemplate.id, record.templateVersion || 1)
    : templateId ? available.find(item => item.id === templateId) : available[0];
  if (!template) return;
  const observations = Object.fromEntries(record?.observations || []);
  const fields = `<p class="small muted">${esc(template.name)} · Plantilla v${template.version}</p>` +
    template.fields.map(([key, label]) => {
      const value = observations[label];
      if (key === 'reason') return chartText(esc(label) + ' (obligatorio)', key, value, 'required autofocus');
      if (key === 'followup') return chartSelect(esc(label), key, {'': 'Sin registrar', yes: 'Sí', no: 'No'},
        {Sí: 'yes', No: 'no'}[value] || '');
      return inputField(esc(label) + ' (opcional)', key, value);
    }).join('') + (!record ? chartEncounterField(state.patientId) : '');
  openChartForm(record ? 'Editar registro odontológico' : 'Nuevo registro odontológico',
    'clinical-specialty-record', fields, 'Guardar registro', {record: record?.id || '', template: template.id, version: template.version});
}

function saveSpecialtyRecord(form, values) {
  const {patient, record: id, template: templateId, version} = form.dataset;
  if (!chartCanWrite('specialtyTemplates') || clinicalDraft || state.patientTab !== 'clinical' || state.patientId !== patient ||
    chartFor(patient).section !== 'specialtyTemplates') return;
  const rows = recordsFor(patient);
  const record = id && rows.find(item => item.id === id && item.section === 'specialtyTemplates' && !item.dentalPart);
  if (id && !record) return formError(form, 'Este registro ya no está disponible.');
  const template = findDentalTemplate(templateId, Number(version));
  if (!template || (record ? template.id !== (record.templateId || dentalTemplate.id) || template.version !== (record.templateVersion || 1)
    : !downloadedDentalTemplates().some(item => item.id === template.id && item.version === template.version))) {
    return formError(form, 'La plantilla cambió. Abre el registro de nuevo.');
  }
  if (!values.reason.trim()) return formError(form, 'Escribe el motivo registrado.', 'reason');
  if (values.encounterId && !rows.some(item => item.id === values.encounterId && item.section === 'encounters')) {
    return formError(form, 'Selecciona una atención válida.', 'encounterId');
  }
  const followup = {yes: 'Sí', no: 'No'}[values.followup] || '';
  const fields = {name: template.name, templateId: template.id, templateVersion: template.version,
    encounterId: record?.encounterId || values.encounterId || '',
    observations: template.fields.map(([key, label]) => [label, key === 'followup' ? followup : values[key].trim()])};
  const saved = saveChartRecord('specialtyTemplates', record, fields);
  closeDialog();
  chartOpenRecord(patient, saved.id);
  toast('Registro guardado en el ejemplo.');
}
