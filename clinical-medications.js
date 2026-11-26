const medicationSources = {patient: 'Paciente', caregiver: 'Persona cuidadora', other_professional: 'Otro profesional', document: 'Documento'};
const medicationDetails = [['doseDescription', 'Dosis declarada'], ['frequencyDescription', 'Frecuencia declarada'],
  ['routeDescription', 'Vía declarada'], ['prescriberName', 'Prescriptor informado']];
const medicationViews = {declared: 'Medicación declarada', professional: 'Indicaciones del profesional'};

function medicationPage(records, selected, items, view) {
  const professional = view === 'professional';
  return `<section class="chart-section-panel panel" aria-labelledby="clinical-section-title">
    <div class="clinical-history-head">
      <h2 id="clinical-section-title" tabindex="-1">Medicación</h2>
      ${professional ? button(icon('plus') + ' Añadir indicación', 'clinical-instruction-choose', 'primary small-button')
        : selected ? button('Volver a la lista', 'clinical-section-back', 'quiet small-button')
        : button(icon('plus') + ' Añadir medicamento', 'clinical-medication-new', 'primary small-button')}
    </div>
    <div class="clinical-filter" role="group" aria-label="Tipo de medicación registrada">
      ${Object.entries(medicationViews).map(([key, label]) => button(label,
        'clinical-medication-view:' + key, 'quiet small-button', `aria-pressed="${view === key}"`)).join('')}
    </div>
    ${professional ? professionalMedicationList(items)
      : selected ? medicationRecordDetail(selected, items) : medicationList(records)}
  </section>`;
}

function medicationList(items) {
  if (!items.length) return '<p class="clinical-empty muted">Aún no se ha registrado medicación declarada.</p>';
  const reviewed = items.filter(item => item.reviewStatus === 'reviewed');
  const pending = items.filter(item => item.reviewStatus !== 'reviewed');
  const list = (heading, entries) => entries.length ? `<section class="medication-list-group">
    <h3>${heading}</h3>
    <ul class="chart-record-list">${entries.map(item => {
      const source = 'Fuente: ' + (medicationSources[item.sourceType] || 'Sin indicar');
      const end = item.endDate ? 'Fin informado: ' + clinicalKnownDate(item.endDate) : '';
      return `<li>${button(`<span class="od-field"><strong>${esc(item.name)}</strong>
        <span class="small muted">${esc([source, end].filter(Boolean).join(' · '))}</span></span>${icon('right')}`,
        'clinical-jump:' + item.id, 'quiet chart-record-button')}</li>`;
    }).join('')}</ul>
  </section>` : '';
  return list('Pendiente de revisión', pending) + list('Revisada', reviewed);
}

function medicationRecordDetail(item, items) {
  const reviewed = item.reviewStatus === 'reviewed';
  const encounter = items.find(record => record.id === item.encounterId && record.section === 'encounters');
  const declared = medicationDetails.filter(([key]) => item[key]);
  return `<article id="clinical-detail" class="clinical-detail chart-section-detail" aria-labelledby="clinical-detail-title">
    <div class="clinical-history-head">
      <h3 id="clinical-detail-title" tabindex="-1">${esc(item.name)}</h3>
      ${badge(reviewed ? 'Revisado' : 'Pendiente de revisión', reviewed ? 'neutral' : 'amber')}
    </div>
    <dl class="clinical-entry-fields">
      ${fact('Fuente de la información', medicationSources[item.sourceType] || 'Sin indicar')}
      ${fact('Inicio conocido', item.startDate ? clinicalKnownDate(item.startDate) : 'Sin indicar')}
      ${fact('Fin conocido', item.endDate ? clinicalKnownDate(item.endDate) : 'Sin indicar')}
      ${fact('Fecha de registro', clinicalDate(item.date, true))}
    </dl>
    ${declared.length ? `<section class="medication-details" aria-labelledby="medication-declared-title">
      <h4 id="medication-declared-title">Datos informados</h4>
      <dl class="clinical-entry-fields">${declared.map(([key, label]) => fact(label, item[key])).join('')}</dl>
    </section>` : ''}
    ${encounter ? button('Ver atención vinculada ' + icon('right'), 'clinical-jump:' + encounter.id, 'quiet small-button clinical-context-link') : ''}
    ${reviewed && (item.reviewedBy || item.reviewedAt) ? `<section class="medication-details" aria-labelledby="medication-review-title">
      <h4 id="medication-review-title">Revisión registrada</h4>
      <p class="small muted">${esc([item.reviewedBy, item.reviewedAt && clinicalDate(item.reviewedAt, true)].filter(Boolean).join(' · '))}</p>
    </section>` : ''}
    <div class="clinical-detail-actions">
      ${button('Editar registro', 'clinical-medication-edit:' + item.id, 'small-button')}
      ${reviewed ? '' : button('Marcar como revisado', 'clinical-medication-review:' + item.id, 'primary small-button')}
    </div>
    ${chartRevisionHistory(item, record => `<dl class="clinical-entry-fields">
      ${fact('Medicamento', record.name)}${fact('Fuente', medicationSources[record.sourceType] || 'Sin indicar')}
      ${record.startDate ? fact('Inicio conocido', clinicalKnownDate(record.startDate)) : ''}
      ${record.endDate ? fact('Fin conocido', clinicalKnownDate(record.endDate)) : ''}
      ${medicationDetails.filter(([key]) => record[key]).map(([key, label]) => fact(label, record[key])).join('')}
      ${record.reviewedAt ? fact('Revisión', (record.reviewedBy || '') + ' · ' + clinicalDate(record.reviewedAt, true))
        : fact('Revisión', 'Pendiente de revisión')}</dl>`)}
  </article>`;
}

function medicationAction(operation, id) {
  const chart = chartFor(state.patientId);
  if (chart.section !== 'declaredMedications') return;
  if (operation === 'view') {
    if (!Object.hasOwn(medicationViews, id) || id === chart.medicationView) return;
    chart.medicationView = id;
    return render('clinical-medication-view:' + id);
  }
  if (chart.medicationView !== 'declared') return;
  const person = patientById(state.patientId);
  if (!person) return;
  const records = recordsFor(person.id);
  const item = records.find(record => record.id === id && record.section === 'declaredMedications');
  if (operation !== 'new' && !item) return;
  const title = {new: 'Registrar medicamento declarado', edit: 'Editar medicamento declarado', review: 'Confirmar revisión'};
  if (!Object.hasOwn(title, operation) || (operation === 'review' && item.reviewStatus === 'reviewed')) return;
  const context = `<div class="od-field"><strong>${esc(person.name)}</strong>
    <p class="small muted">${esc(clinicalIdentity(person))}</p></div>`;
  const entries = records.filter(record => record.section === 'encounters');
  const related = operation === 'new' && entries.length ? `<label class="field">
    <span>Atención vinculada <small>(opcional)</small></span>
    <select name="encounterId">${option('', 'Sin atención vinculada', true)}${entries.map(record =>
      option(record.id, clinicalDate(record.date, true) + ' · ' + record.name)).join('')}</select></label>` : '';
  const dates = [['startDate', 'Inicio conocido'], ['endDate', 'Fin conocido']];
  const fields = operation === 'review' ? `<p><strong>${esc(item.name)}</strong></p>
    <p class="small muted">Fuente: ${esc(medicationSources[item.sourceType] || 'Sin indicar')}</p>
    <p>Confirma que revisaste la información declarada.</p>`
    : `${inputField('Medicamento (obligatorio)', 'name', item?.name, 'text', 'required maxlength="180" autofocus')}
    <label class="field"><span>Fuente de la información (obligatorio)</span>
      <select name="sourceType" required>${option('', 'Selecciona la fuente', !item?.sourceType)}
        ${Object.entries(medicationSources).map(([key, label]) => option(key, label, key === item?.sourceType)).join('')}</select>
    </label>
    <p id="medication-date-help" class="small muted">Usa AAAA-MM-DD. Si la fecha es parcial, escribe AAAA-MM o AAAA.</p>
    <div class="field-pair">${dates.map(([key, label]) =>
      inputField(label + ' <small>(opcional)</small>', key, item?.[key], 'text',
        'maxlength="10" placeholder="AAAA-MM-DD" aria-describedby="medication-date-help"')).join('')}</div>
    <details class="medication-form-details"${medicationDetails.some(([key]) => item?.[key]) ? ' open' : ''}>
      <summary>Datos informados <small>(opcional)</small></summary>
      <div class="fields">${medicationDetails.map(([key, label]) =>
        inputField(label, key, item?.[key], 'text', 'maxlength="180"')).join('')}${related}</div>
    </details>`;
  const save = {new: 'Guardar medicamento', edit: 'Guardar cambios', review: 'Confirmar revisión'};
  openDialog(title[operation], draftForm('clinical-medication', context + fields, save[operation], 'Cancelar', operation === 'review'));
  Object.assign($('[data-form="clinical-medication"]', overlay).dataset, {operation, patient: person.id, record: item?.id || ''});
}

function saveMedicationForm(form, values) {
  const {operation, patient, record: id} = form.dataset;
  if (!chartCanWrite('declaredMedications') || clinicalDraft || state.patientTab !== 'clinical' || state.patientId !== patient ||
    chartFor(patient).section !== 'declaredMedications' || chartFor(patient).medicationView !== 'declared') return;
  const records = recordsFor(patient);
  const existing = records.find(item => item.id === id && item.section === 'declaredMedications');
  if (operation !== 'new' && !existing) return formError(form, 'Este registro ya no está disponible.');
  const now = new Date(appointmentDemoTime).toISOString().slice(0, 16);
  if (operation === 'review') {
    if (existing.reviewStatus === 'reviewed') return formError(form, 'Este medicamento ya se revisó.');
    saveChartRecord('declaredMedications', existing,
      {reviewStatus: 'reviewed', reviewedAt: now, reviewedBy: currentName()}, 'Revisión de la información declarada');
  } else if (operation === 'new' || operation === 'edit') {
    const {sourceType} = values;
    const name = values.name.trim();
    const startDate = values.startDate.trim();
    const endDate = values.endDate.trim();
    if (!name) return formError(form, 'Escribe el nombre del medicamento.', 'name');
    if (!Object.hasOwn(medicationSources, sourceType)) return formError(form, 'Selecciona la fuente.', 'sourceType');
    for (const [key, date] of [['startDate', startDate], ['endDate', endDate]]) {
      if (date && !validClinicalKnownDate(date)) {
        return formError(form, 'Escribe una fecha válida: AAAA, AAAA-MM o AAAA-MM-DD.', key);
      }
    }
    const precision = Math.min(startDate.length, endDate.length);
    if (startDate.slice(0, precision) > endDate.slice(0, precision)) {
      return formError(form, 'La fecha de fin debe ser igual o posterior a la de inicio.', 'endDate');
    }
    const encounterId = values.encounterId || '';
    if (encounterId && !records.some(item => item.id === encounterId && item.section === 'encounters')) {
      return formError(form, 'Selecciona una atención de este paciente.', 'encounterId');
    }
    const details = Object.fromEntries(medicationDetails.map(([key]) => [key, values[key].trim()]));
    const fields = {name, sourceType, startDate, endDate, ...details};
    if (existing) saveChartRecord('declaredMedications', existing, fields);
    else state.clinical.push({id: 'record-' + (state.clinical.length + 1), patientId: patient,
      date: now, section: 'declaredMedications', reviewStatus: 'declared', encounterId, ...fields});
  } else return;
  closeDialog();
  chartOpenRecord(patient, existing?.id || state.clinical.at(-1).id);
  toast(operation === 'review' ? 'Revisión registrada.' : 'Medicamento guardado en el ejemplo.');
}
