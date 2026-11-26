function draftMedicationInstructions(draft) {
  return draft.medicationInstructions ?? draft.original?.medicationInstructions ?? [];
}

function medicationInstructionText(entries) {
  return (entries || []).map(item => item.name + '\n' + item.instructions).join('\n\n');
}

function medicationInstructionRows(entries, editable = false) {
  return `<ul class="medication-instruction-list">${entries.map((item, index) => `<li>
    <div class="od-field medication-instruction-content">
      <strong>${esc(item.name)}</strong>
      <p class="clinical-prose">${esc(item.instructions)}</p>
      ${!editable && item.author ? `<p class="small muted">${esc(item.author)}
        ${item.recordedAt ? ' · ' + esc(clinicalDate(item.recordedAt, true)) : ''}</p>` : ''}
    </div>
    ${editable ? `<div class="group">
      ${button('Editar', 'clinical-instruction-edit:' + index, 'quiet small-button', `aria-label="Editar indicación para ${esc(item.name)}"`)}
      ${button('Quitar', 'clinical-instruction-remove:' + index, 'quiet small-button', `aria-label="Quitar indicación para ${esc(item.name)}"`)}
    </div>` : ''}
  </li>`).join('')}</ul>`;
}

function medicationInstructionSection(draft) {
  const entries = draftMedicationInstructions(draft);
  return `<section class="clinical-draft-section" aria-labelledby="draft-instructions-title">
    <div class="clinical-history-head"><h3 id="draft-instructions-title">Indicaciones de medicación</h3>
      ${button(icon('plus') + ' Añadir indicación', 'clinical-instruction-add', 'small-button')}
    </div>
    <div data-draft-instructions>${entries.length ? medicationInstructionRows(entries, true) : ''}</div>
  </section>`;
}

function canEditMedicationInstructions() {
  return chartCanWrite('encounters') && state.patientTab === 'clinical' && clinicalDraft?.kind === 'encounters' &&
    clinicalDraft.patientId === state.patientId;
}

function refreshDraftMedicationInstructions(entries) {
  clinicalDraft.medicationInstructions = entries;
  const form = $('#clinical-editor-form');
  form.dataset.dirty = 'true';
  $('[data-draft-instructions]', form).innerHTML = entries.length ? medicationInstructionRows(entries, true) : '';
  $('[data-act="clinical-instruction-add"]', form).focus();
}

function draftMedicationInstructionAction(operation, index) {
  if (!canEditMedicationInstructions()) return;
  const entries = draftMedicationInstructions(clinicalDraft);
  if (operation === 'remove') {
    if (index !== '' && entries[Number(index)]) refreshDraftMedicationInstructions(entries.filter((_, key) => key !== Number(index)));
    return;
  }
  const existing = operation === 'edit' ? entries[Number(index)] : null;
  if (operation === 'edit' && (index === '' || !existing)) return;
  const person = patientById(state.patientId);
  const fields = `<div class="od-field"><strong>${esc(person.name)}</strong><p class="small muted">${esc(clinicalIdentity(person))}</p></div>
    <fieldset class="clinical-editor-group"><legend>Datos de la indicación</legend>
      ${inputField('Medicamento (obligatorio)', 'name', existing?.name, 'text', 'required maxlength="180" autofocus')}
      <label class="field"><span>Indicación (obligatoria)</span>
        <textarea name="instructions" rows="3" required maxlength="1500" aria-describedby="medication-instruction-help">${esc(existing?.instructions)}</textarea></label>
      <p id="medication-instruction-help" class="small muted">Incluye dosis, vía, frecuencia o duración según corresponda.</p>
    </fieldset>`;
  openDialog(existing ? 'Editar indicación' : 'Añadir indicación de medicación',
    draftForm('clinical-medication-instruction', fields, existing ? 'Guardar cambios' : 'Añadir a la atención'));
  $('[data-form="clinical-medication-instruction"]', overlay).dataset.index = existing ? index : '';
}

function saveDraftMedicationInstruction(form, values) {
  if (!canEditMedicationInstructions()) return;
  const entries = [...draftMedicationInstructions(clinicalDraft)];
  const {index} = form.dataset;
  const existing = index === '' ? null : entries[Number(index)];
  if (index !== '' && !existing) return formError(form, 'Esta indicación ya no está disponible.');
  const name = values.name.trim();
  const instructions = values.instructions.trim();
  if (!name) return formError(form, 'Escribe el nombre del medicamento.', 'name');
  if (!instructions) return formError(form, 'Escribe la indicación.', 'instructions');
  closeDialog();
  if (existing?.name === name && existing.instructions === instructions) return;
  const entry = {name, instructions, author: currentName(),
    recordedAt: new Date(appointmentDemoTime).toISOString().slice(0, 16)};
  if (existing) entries[Number(index)] = entry;
  else entries.push(entry);
  refreshDraftMedicationInstructions(entries);
}

function professionalMedicationList(items) {
  const visits = items.filter(item => item.section === 'encounters' && item.medicationInstructions?.length);
  if (!visits.length) return '<p class="clinical-empty muted">Aún no hay indicaciones de medicación registradas en las atenciones.</p>';
  return `<div class="od-stack medication-instruction-history">${visits.map(visit => `<section class="medication-details">
    <div class="clinical-history-head">
      <div class="od-field">
        <h3>${esc(visit.name)}</h3>
        <time class="small muted" datetime="${esc(visit.date)}">${esc(clinicalDate(visit.date, true))}</time>
      </div>
      ${button('Ver atención ' + icon('right'), 'clinical-jump:' + visit.id, 'quiet small-button')}
    </div>
    ${medicationInstructionRows(visit.medicationInstructions)}
  </section>`).join('')}</div>`;
}

function chooseMedicationInstructionVisit() {
  const person = patientById(state.patientId);
  const chart = chartFor(state.patientId);
  if (!person || chart.section !== 'declaredMedications' || chart.medicationView !== 'professional') return;
  const visits = recordsFor(person.id).filter(item => item.section === 'encounters');
  const fields = `<p><strong>${esc(person.name)}</strong></p>
    <label class="field"><span>Atención (obligatorio)</span><select name="encounter" required autofocus>
      ${option('', 'Selecciona una atención', visits.length > 0)}
      ${visits.map(item => option(item.id, clinicalDate(item.date, true) + ' · ' + item.name)).join('')}
      ${option('new', 'Registrar una nueva atención', !visits.length)}
    </select></label>
    ${visits.length ? '<p class="small muted">Si eliges una atención guardada, el cambio quedará en su historial de versiones.</p>' : ''}`;
  openDialog('Vincular indicación a una atención', draftForm('clinical-instruction-visit', fields, 'Continuar'));
}

function saveMedicationInstructionVisit(form, {encounter}) {
  if (!chartCanWrite('encounters') || clinicalDraft || state.patientTab !== 'clinical' || !state.patientId) return;
  const chart = chartFor(state.patientId);
  if (chart.section !== 'declaredMedications' || chart.medicationView !== 'professional') return;
  if (encounter !== 'new' && !recordsFor(state.patientId).some(item => item.section === 'encounters' && item.id === encounter)) {
    return formError(form, 'Selecciona una atención de este paciente.', 'encounter');
  }
  closeDialog();
  if (encounter === 'new') startClinicalEditor(state.patientId, 'encounters');
  else clinicalAction('clinical-correct', encounter);
  draftMedicationInstructionAction('add', '');
}
