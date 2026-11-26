const backgroundSections = {clinicalProfile: 'perfil clínico', antecedents: 'antecedente', immunizations: 'vacuna'};
const backgroundClock = () => new Date(appointmentDemoTime).toISOString().slice(0, 16);

function chartSelect(label, name, choices, selected = '', attrs = '') {
  return `<label class="field"><span>${label}</span><select name="${name}" ${attrs}>
    ${Object.entries(choices).map(([key, value]) => option(key, value, key === selected)).join('')}</select></label>`;
}

function chartText(label, name, value = '', attrs = '') {
  return `<label class="field"><span>${label}</span><textarea name="${name}" rows="3" maxlength="1500" ${attrs}>${esc(value)}</textarea></label>`;
}

function chartPartialDate(label, name, value = '') {
  return `<label class="field"><span>${label}</span><input name="${name}" maxlength="10" value="${esc(value)}">
    <small class="muted">AAAA, AAAA-MM o AAAA-MM-DD</small></label>`;
}

function chartEncounterField(personId, id = '') {
  const visits = recordsFor(personId).filter(item => item.section === 'encounters');
  return chartSelect('Atención vinculada', 'encounterId',
    {'': 'Sin vincular', ...Object.fromEntries(visits.map(item => [item.id, clinicalDate(item.date, true) + ' · ' + item.name]))}, id);
}

function chartPatientContext(person) {
  return `<div class="od-field"><strong>${esc(person.name)}</strong>
    <p class="small muted">${esc(clinicalIdentity(person))}</p></div>`;
}

function openChartForm(title, key, fields, save, data = {}) {
  const person = patientById(state.patientId);
  if (!person) return;
  openDialog(title, draftForm(key, chartPatientContext(person) + fields, save));
  Object.assign($('[data-form="' + key + '"]', overlay).dataset, {patient: person.id, ...data});
}

function clinicalSnapshot(record) {
  const {revisions, ...fields} = record;
  return structuredClone(fields);
}

function saveChartRecord(section, previous, fields, reason = '') {
  if (previous) {
    const revision = {...clinicalSnapshot(previous), version: previous.version || 1};
    Object.assign(previous, fields, {
      version: revision.version + 1, revisions: [...(previous.revisions || []), revision],
      changedAt: backgroundClock(), changedBy: currentName(), changeReason: reason,
    });
    return previous;
  }
  const record = {id: 'record-' + (state.clinical.length + 1), patientId: state.patientId, section, date: TODAY, ...fields};
  state.clinical.push(record);
  return record;
}

function chartRevisionHistory(item, facts) {
  if (!item.revisions?.length) return '';
  return `<details class="clinical-version-history"><summary>Historial de versiones (${item.revisions.length + 1})</summary>
    <ol>${[item, ...item.revisions.slice().reverse()].map((record, index) => `<li><details>
      <summary>Versión ${record.version || 1} · ${index ? 'Anterior' : 'Vigente'}</summary>
      <div class="clinical-version-content">
        ${record.changedAt ? `<p class="small muted">${esc(clinicalDate(record.changedAt, true))} · ${esc(record.changedBy)}</p>` : ''}
        ${record.changeReason ? `<dl class="clinical-entry-fields">${fact('Motivo', record.changeReason)}</dl>` : ''}
        ${facts(record)}
      </div></details></li>`).join('')}</ol></details>`;
}

function chartBackgroundAction(section, id) {
  if (!chartCanWrite(section) || clinicalDraft || state.patientTab !== 'clinical' || chartFor(state.patientId).section !== section ||
    !Object.hasOwn(backgroundSections, section)) return;
  const rows = recordsFor(state.patientId);
  const record = rows.find(item => item.section === section && (section === 'clinicalProfile' || item.id === id));
  if (id && !record) return;
  const source = chartSelect('Fuente', 'source', clinicalSources, record?.source || 'unknown');
  const date = chartPartialDate('Fecha conocida (opcional)', 'knownDate', record?.knownDate ?? record?.date ?? '');
  let fields;
  if (section === 'clinicalProfile') {
    fields = chartSelect('Sexo al nacer', 'sexAtBirth', {'': 'Sin registrar', ...chartKnownSex}, record?.sexAtBirth, 'autofocus') +
      source + `<p class="small muted">La ficha calcula la edad a partir de la fecha de nacimiento.</p>`;
  } else if (section === 'antecedents') {
    fields = chartSelect('Tipo de antecedente', 'category', chartHistoryCategory, record?.category || 'personal', 'autofocus data-background-kind') +
      `<div data-background-family${record?.category === 'family' ? '' : ' hidden'}>
        ${inputField('Persona relacionada (obligatorio si es familiar)', 'relatedPerson', record?.relatedPerson, 'text', 'maxlength="120"')}
      </div>` + chartText('Antecedente (obligatorio)', 'content', record?.content, 'required') + date + source;
  } else {
    fields = inputField('Vacuna (obligatorio)', 'name', record?.name, 'text', 'required maxlength="120" autofocus') +
      chartSelect('Cómo se registró', 'recordKind', chartVaccineKind, record?.recordKind || 'reported', 'data-background-kind') +
      `<div data-background-vaccine${record?.recordKind === 'administered_here' ? '' : ' hidden'}>
        ${chartEncounterField(state.patientId, record?.encounterId)}</div>` + date + source +
      `<details class="medication-form-details"><summary>Datos del producto (opcional)</summary><div class="fields">
        ${[['productName', 'Producto'], ['dose', 'Dosis registrada'], ['lot', 'Lote'], ['route', 'Vía'],
          ['site', 'Sitio'], ['location', 'Lugar'], ['administrator', 'Persona que administró']].map(([key, label]) =>
          inputField(label, key, record?.[key], 'text', 'maxlength="120"')).join('')}
      </div></details>`;
  }
  openChartForm((record ? 'Editar ' : 'Registrar ') + backgroundSections[section],
    'clinical-background', fields, 'Guardar registro', {section, record: record?.id || ''});
}

function toggleChartBackground(field) {
  const form = field.form;
  const family = $('[data-background-family]', form);
  const vaccine = $('[data-background-vaccine]', form);
  if (family) family.hidden = field.value !== 'family';
  if (vaccine) vaccine.hidden = field.value !== 'administered_here';
}

function saveChartBackground(form, values) {
  const {patient, section, record: id} = form.dataset;
  if (!chartCanWrite(section) || clinicalDraft || state.patientTab !== 'clinical' || patient !== state.patientId ||
    chartFor(patient).section !== section || !Object.hasOwn(backgroundSections, section)) return;
  const rows = recordsFor(patient);
  const record = rows.find(item => item.section === section && (id ? item.id === id : section === 'clinicalProfile'));
  if (id && !record) return formError(form, 'Este registro ya no está disponible.');
  const {source, sexAtBirth, category, recordKind, encounterId} = values;
  if (!Object.hasOwn(clinicalSources, source)) return formError(form, 'Selecciona una fuente.', 'source');
  const knownDate = values.knownDate?.trim() || '';
  if (knownDate && !validClinicalKnownDate(knownDate)) return formError(form, 'Escribe una fecha válida.', 'knownDate');
  const fields = {source, knownDate, date: knownDate || TODAY};
  if (section === 'clinicalProfile') {
    if (sexAtBirth && !Object.hasOwn(chartKnownSex, sexAtBirth)) return formError(form, 'Selecciona un valor válido.', 'sexAtBirth');
    Object.assign(fields, {name: 'Perfil clínico', sexAtBirth});
  } else if (section === 'antecedents') {
    const content = values.content.trim();
    const relatedPerson = category === 'family' ? values.relatedPerson.trim() : '';
    if (!Object.hasOwn(chartHistoryCategory, category)) return formError(form, 'Selecciona el tipo de antecedente.', 'category');
    if (category === 'family' && !relatedPerson) return formError(form, 'Indica la persona relacionada.', 'relatedPerson');
    if (!content) return formError(form, 'Escribe el antecedente.', 'content');
    Object.assign(fields, {category, name: 'Antecedente · ' + chartHistoryCategory[category], content, relatedPerson});
  } else {
    if (!values.name.trim()) return formError(form, 'Escribe el nombre de la vacuna.', 'name');
    if (!Object.hasOwn(chartVaccineKind, recordKind)) return formError(form, 'Selecciona cómo se registró.', 'recordKind');
    if (recordKind === 'administered_here' && !rows.some(item => item.id === encounterId && item.section === 'encounters')) {
      return formError(form, 'Selecciona la atención en la que se administró la vacuna.', 'encounterId');
    }
    Object.assign(fields, {name: values.name.trim(), recordKind, encounterId: recordKind === 'administered_here' ? encounterId : ''},
      Object.fromEntries(['productName', 'dose', 'lot', 'route', 'site', 'location', 'administrator'].map(key => [key, values[key].trim()])));
  }
  const saved = saveChartRecord(section, record, fields);
  closeDialog();
  chartOpenRecord(patient, saved.id);
  toast('Registro guardado en el ejemplo.');
}

