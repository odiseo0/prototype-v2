const draftMeasurementRanges = {
  weight: [0.01, 1000], temperature: [20, 45], oxygen_saturation: [0, 100], heart_rate: [1, 300], blood_pressure: [20, 300],
  length: [0.1, 250], head_circumference: [0.1, 120],
};

function draftMeasurementList(draft) {
  const rows = draft.measurements || [];
  return rows.length ? `<ol class="clinical-draft-measurements">${rows.map((item, index) => {
    const [label, unit] = clinicalMeasurementTypes[item.kind];
    return `<li><div class="od-field"><strong>${label} · ${esc(clinicalMeasurementValue(item))} ${unit}</strong>
      <time class="small muted" datetime="${esc(item.date)}">${esc(clinicalDate(item.date, true))}</time></div>
      ${button('Quitar', 'clinical-measure-remove:' + index, 'quiet small-button', `aria-label="Quitar ${esc(label.toLowerCase())} del borrador"`)}</li>`;
  }).join('')}</ol><p class="small muted">Se guardan al registrar la atención.</p>` : '';
}

function refreshDraftMeasurements() {
  const form = $('#clinical-editor-form');
  if (!form || !clinicalDraft) return;
  form.dataset.dirty = 'true';
  $('[data-draft-measurements]', form).innerHTML = draftMeasurementList(clinicalDraft);
  $('[data-act="clinical-measure-add"]', form)?.focus();
}

function canAddDraftMeasurement() {
  return chartCanWrite('encounters') && chartCanWrite('measurements') && state.patientTab === 'clinical' && clinicalDraft?.kind === 'encounters' &&
    !clinicalDraft.original && clinicalDraft.patientId === state.patientId;
}

function clinicalMeasurementInputs(kind, record = {}) {
  const [, unit] = clinicalMeasurementTypes[kind];
  const attrs = 'inputmode="decimal" maxlength="20"';
  if (kind === 'blood_pressure') {
    return `<div class="field-pair">
      ${inputField('Sistólica (' + unit + ')', 'systolic', record.systolic, 'text', attrs)}
      ${inputField('Diastólica (' + unit + ')', 'diastolic', record.diastolic, 'text', attrs)}
    </div><p class="small muted">Registra al menos uno de los dos valores.</p>`;
  }
  return inputField('Valor (' + unit + ')', 'reading', record.value, 'text', attrs + ' required');
}

function openDraftMeasurement() {
  if (!canAddDraftMeasurement()) return;
  const person = patientById(clinicalDraft.patientId);
  const occurred = $('#clinical-editor-form').elements.occurred.value;
  const defaultKind = 'weight';
  const fields = `<div class="od-field"><strong>${esc(person.name)}</strong><p class="small muted">${esc(clinicalIdentity(person))}</p></div>
    <label class="field"><span>Tipo de medición</span><select name="kind" autofocus>
      ${Object.entries(clinicalMeasurementTypes).map(([key, [label]]) => option(key, label, key === defaultKind)).join('')}
    </select></label>
    <div class="od-stack" data-measurement-inputs>${clinicalMeasurementInputs(defaultKind)}</div>
    ${inputField('Fecha y hora de la toma', 'measured', occurred, 'datetime-local', 'required')}`;
  openDialog('Añadir medición', draftForm('clinical-measurement', fields, 'Añadir a la atención'));
}

function updateDraftMeasurementInputs(form, kind) {
  if (!Object.hasOwn(clinicalMeasurementTypes, kind)) return;
  $('[data-measurement-inputs]', form).innerHTML = clinicalMeasurementInputs(kind);
  $('[data-error]', form).hidden = true;
}

function readClinicalMeasurement(form, {kind, measured, ...values}) {
  if (!Object.hasOwn(draftMeasurementRanges, kind)) return;
  const stamp = Date.parse(measured + ':00Z');
  if (!Number.isFinite(stamp) || stamp > appointmentDemoTime) {
    return formError(form, 'Indica una fecha y hora de toma ya ocurrida.', 'measured');
  }
  const partial = kind === 'blood_pressure';
  const fields = partial ? ['systolic', 'diastolic'] : ['reading'];
  const [low, high] = draftMeasurementRanges[kind];
  const item = {kind, date: measured, value: undefined, systolic: undefined, diastolic: undefined};
  for (const field of fields) {
    const value = values[field].trim().replace(',', '.');
    if (!value && partial) continue;
    if (!/^\d+(?:\.\d+)?$/.test(value) || Number(value) < low || Number(value) > high) {
      return formError(form, 'Revisa el valor y la unidad de esta medición.', field);
    }
    item[field === 'reading' ? 'value' : field] = value;
  }
  if (partial && !item.systolic && !item.diastolic) {
    return formError(form, 'Escribe al menos uno de los dos valores.', 'systolic');
  }
  return item;
}

function saveDraftMeasurement(form, values) {
  if (!canAddDraftMeasurement()) return;
  const item = readClinicalMeasurement(form, values);
  if (!item) return;
  (clinicalDraft.measurements ||= []).push(item);
  closeDialog();
  refreshDraftMeasurements();
}

const clinicalRiskTypes = {allergy: 'Alergia', intolerance: 'Intolerancia', unknown: 'Desconocido'};
const clinicalAllergyStatuses = {active: 'Activa', inactive: 'Inactiva', resolved: 'Resuelta'};
const clinicalConditionStatuses = {active: 'Activa', recurrence: 'Recurrencia', relapse: 'Recaída',
  inactive: 'Inactiva', remission: 'Remisión', resolved: 'Resuelta', unknown: 'Desconocido'};
const conditionVerification = {unconfirmed: 'Sin confirmar', provisional: 'Provisional', differential: 'Diferencial',
  confirmed: 'Confirmada', refuted: 'Descartada'};
const allergyVerification = {unconfirmed: 'Sin confirmar', presumed: 'Presunta', confirmed: 'Confirmada', refuted: 'Descartada'};

function clinicalRiskOptions(section) {
  return section === 'allergies' ? [clinicalAllergyStatuses, allergyVerification] : [clinicalConditionStatuses, conditionVerification];
}

function clinicalRiskMetadata(item) {
  const [statuses, verification] = clinicalRiskOptions(item.section);
  return [statuses[item.clinicalStatus] || 'Estado sin indicar',
    verification[item.verificationStatus] || 'Sin verificar', 'Fuente: ' + (clinicalSources[item.source] || clinicalSources.unknown)].join(' · ');
}

function openClinicalRisk(section, record = null) {
  if (!chartCanWrite(section) || clinicalDraft || state.patientTab !== 'clinical' || !['allergies', 'conditions'].includes(section)) return;
  const person = patientById(state.patientId);
  if (!person || (record && (record.patientId !== person.id || record.section !== section))) return;
  const allergy = section === 'allergies';
  const [statuses, verification] = clinicalRiskOptions(section);
  const select = (label, name, options, value, fallback) => `<label class="field"><span>${label}</span>
    <select name="${name}">${Object.entries(options).map(([key, text]) => option(key, text,
      key === (Object.hasOwn(options, value) ? value : fallback))).join('')}</select></label>`;
  const fields = `<div class="od-field"><strong>${esc(person.name)}</strong><p class="small muted">${esc(clinicalIdentity(person))}</p></div>
    ${inputField(allergy ? 'Sustancia' : 'Nombre de la condición', 'name', record?.name || '', 'text', 'required maxlength="500" autofocus')}
    ${allergy ? select('Tipo', 'type', clinicalRiskTypes, record?.type, 'unknown') +
      `<label class="field"><span>Reacción descrita <small>(opcional)</small></span>
        <textarea name="reaction" rows="2" maxlength="1000">${esc(record?.reaction)}</textarea></label>` : ''}
    <div class="field-pair">
      ${select('Estado clínico', 'clinicalStatus', statuses, record?.clinicalStatus, 'active')}
      ${select('Verificación', 'verificationStatus', verification, record?.verificationStatus, 'unconfirmed')}
    </div>
    ${select('Fuente de la información', 'source', clinicalSources, record?.source, 'unknown')}`;
  const title = allergy ? (record ? 'Editar alergia o intolerancia' : 'Registrar alergia o intolerancia')
    : record ? 'Editar condición' : 'Registrar condición';
  openDialog(title, draftForm('clinical-risk', fields, record ? 'Guardar cambios' : 'Guardar registro'));
  const form = $('[data-form="clinical-risk"]', overlay);
  form.dataset.section = section;
  form.dataset.patient = person.id;
  form.dataset.record = record?.id || '';
}

function saveClinicalRisk(form, values) {
  const {section, patient, record: id} = form.dataset;
  if (!chartCanWrite(section) || clinicalDraft || state.patientTab !== 'clinical' || patient !== state.patientId ||
    !['allergies', 'conditions'].includes(section)) return;
  const allergy = section === 'allergies';
  const [statuses, verification] = clinicalRiskOptions(section);
  const name = values.name.trim();
  if (!name) return formError(form, allergy ? 'Escribe la sustancia.' : 'Escribe el nombre de la condición.', 'name');
  if (!Object.hasOwn(statuses, values.clinicalStatus) || !Object.hasOwn(verification, values.verificationStatus) ||
    !Object.hasOwn(clinicalSources, values.source) || (allergy && !Object.hasOwn(clinicalRiskTypes, values.type))) {
    return formError(form, 'Revisa el estado, la verificación y la fuente.');
  }
  const previous = id ? recordsFor(patient).find(item => item.id === id && item.section === section) : null;
  if (id && !previous) return formError(form, 'Este registro ya no está disponible.');
  const item = {name, section, patientId: patient, clinicalStatus: values.clinicalStatus,
    verificationStatus: values.verificationStatus, source: values.source};
  if (allergy) Object.assign(item, {type: values.type, reaction: values.reaction.trim()});
  const record = saveChartRecord(section, previous, item);
  closeDialog();
  chartOpenRecord(patient, record.id);
  toast(previous ? 'Cambios guardados en el ejemplo.' : 'Registro guardado en el ejemplo.');
}
