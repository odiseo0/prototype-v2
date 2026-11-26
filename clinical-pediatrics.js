function pediatricEncounter(items) {
  return items.find(item => item.section === 'encounters' && item.pediatric?.templateId === pediatricTemplate.id);
}

function pediatricAvailable(person) {
  return chartCanRead('encounters') && Boolean(person) &&
    (ageOn(person.birthDate, TODAY) === 0 || Boolean(pediatricEncounter(recordsFor(person.id))));
}

function installedPediatricTemplate() {
  return state.downloadedTemplateVersions[pediatricTemplate.id] === pediatricTemplate.version ? pediatricTemplate : null;
}

function pediatricTemplateForVisit(patientId, usePediatrics) {
  const active = pediatricEncounter(recordsFor(patientId));
  if (active) return pediatricTemplate;
  return usePediatrics && pediatricAvailable(patientById(patientId)) ? installedPediatricTemplate() : null;
}

function pediatricAction(action, arg, chart) {
  const person = patientById(state.patientId);
  if (!pediatricAvailable(person)) return;
  const items = recordsFor(person.id);
  if (action === 'start' && pediatricTemplateForVisit(person.id, true)) {
    return startClinicalEditor(person.id, 'encounters', null, true);
  }
  if (action === 'catalog') {
    state.settingsTab = 'templates';
    state.templateOriginPatient = person.id;
    return showPage('configuracion');
  }
  if (!chartCanRead('measurements')) return;
  if (action === 'return' && chart.growthOrigin) {
    chart.section = chart.growthOrigin;
    chart.growthOrigin = '';
    chart.measurementView = 'growth';
    delete chart.sectionRecords.measurements;
    render();
    document.getElementById('pediatric-growth-title')?.focus();
    return;
  }
  if (chart.section !== 'pediatric' && (chart.section !== 'measurements' || chart.measurementView !== 'growth')) return;
  if (action === 'metric' && Object.hasOwn(pediatricGrowthMetrics, arg)) {
    chart.pediatricMetric = arg;
    return render('clinical-pediatric-metric:' + arg);
  }
  if (action === 'reading' && items.some(item => item.id === arg && item.section === 'measurements')) {
    chart.growthOrigin = chart.section;
    chart.measurementView = 'series';
    return chartOpenRecord(person.id, arg);
  }
}

function pediatricStartCard(person, items) {
  if (!pediatricAvailable(person)) return '';
  const active = pediatricEncounter(items);
  const installed = installedPediatricTemplate();
  const action = active ? chartSectionLink('Abrir Pediatría', 'pediatric')
    : installed && chartCanWrite('encounters')
      ? button('Registrar primer control', 'clinical-pediatric-start', 'small-button')
      : !installed && chartCanWrite('specialtyTemplates')
        ? chartSectionLinkToTemplates() : '';
  if (!action) return '';
  return `<section class="pediatric-start panel">
    <div><h3>${active ? 'Pediatría' : 'Control pediátrico'}</h3>
      <p class="small muted">${active ? 'Crecimiento, controles y seguimiento.'
        : 'Guarda el primer control para activar la vista pediátrica en esta ficha.'}</p></div>
    ${action}
  </section>`;
}

function chartSectionLinkToTemplates() {
  return button('Ver plantilla' + icon('right'), 'clinical-pediatric-catalog', 'quiet small-button');
}

function pediatricFields(items, person, appointment) {
  const vaccines = items.filter(item => item.section === 'immunizations');
  const contacts = (person.responsibleIds || []).map(contactFor).filter(Boolean);
  const recent = pediatricEncounter(items)?.pediatric;
  const text = (label, name) => `<label class="field"><span>${label} <small>(opcional)</small></span>
    <textarea name="${name}" rows="2" maxlength="1000"></textarea></label>`;
  return `<fieldset class="clinical-editor-group pediatric-form">
    <legend>Control pediátrico</legend>
    ${recent?.nextAction ? `<p class="pediatric-agreement"><strong>Acuerdo anterior</strong>
      ${esc(recent.nextAction)} ${recent.nextDate ? ' · ' + esc(clinicalDate(recent.nextDate)) : ''}</p>` : ''}
    <div class="pediatric-form-grid">
      <label class="field"><span>Acompañante <small>(opcional)</small></span>
        <input name="pediatricCompanion" maxlength="120" list="pediatric-companions" placeholder="Nombre y relación">
        <datalist id="pediatric-companions">${contacts.map(contact =>
          `<option value="${esc(contact.name + ' · ' + contact.relationship)}"></option>`).join('')}</datalist>
      </label>
      ${inputField('Motivo referido <small>(opcional)</small>', 'pediatricConcern', appointment?.reason || '', 'text', 'maxlength="300"')}
    </div>
    ${chartCanWrite('measurements') ? `<div class="pediatric-form-block">
      <h3>Mediciones del control</h3>
      <div class="pediatric-inputs">
        ${pediatricMetricKeys.map(key => {
          const [label, unit] = clinicalMeasurementTypes[key];
          const [min, max] = draftMeasurementRanges[key];
          return inputField(label + ' (' + unit + ')', 'pediatric_' + key, '', 'number', `inputmode="decimal" step="any" min="${min}" max="${max}"`);
        }).join('')}
      </div>
      <p class="small muted">Registra la longitud en decúbito. Las tomas se guardan con la fecha y hora del control.</p>
    </div>` : ''}
    <div class="pediatric-form-grid">
      ${text('Alimentación', 'pediatricFeeding')}
      ${text('Desarrollo', 'pediatricDevelopment')}
    </div>
    ${chartCanRead('immunizations') ? `<details class="care-disclosure pediatric-vaccines">
      <summary>Revisar vacunas</summary>
      ${vaccines.length ? `<ul class="pediatric-short-list">
        ${vaccines.slice(0, 3).map(item => `<li>${esc(item.name)}
          <small>${esc(clinicalKnownDate(item.date))} · ${esc(chartVaccineKind[item.recordKind] || 'Sin indicar')}</small></li>`).join('')}
      </ul>` : '<p class="small muted">Sin vacunas registradas.</p>'}
      ${text('Observaciones de la revisión', 'pediatricVaccineReview')}
      ${chartCanWrite('immunizations') ? `<div class="pediatric-form-grid">
        ${inputField('Vacuna declarada <small>(opcional)</small>', 'pediatricVaccine', '', 'text', 'maxlength="120"')}
        ${inputField('Fecha de la dosis', 'pediatricVaccineDate', '', 'date', 'max="' + TODAY + '"')}
      </div>` : ''}
    </details>` : ''}
  </fieldset>`;
}

function pediatricFollowUpFields() {
  return `<fieldset class="clinical-editor-group">
    <legend>Seguimiento</legend>
    <div class="pediatric-form-grid">
      ${inputField('Fecha del próximo control <small>(opcional)</small>', 'pediatricNextDate', '', 'date')}
      ${inputField('Acuerdo o acción pendiente <small>(opcional)</small>', 'pediatricNextAction', '', 'text', 'maxlength="300"')}
    </div>
  </fieldset>`;
}

function readPediatricVisit(form, values, draft, occurred) {
  const person = patientById(draft.patientId);
  const active = pediatricEncounter(recordsFor(draft.patientId));
  if (ageOn(person?.birthDate, occurred.slice(0, 10)) === null ||
    (!active && (ageOn(person.birthDate, occurred.slice(0, 10)) !== 0 || !installedPediatricTemplate()))) {
    return formError(form, 'Revisa la fecha del primer control y la fecha de nacimiento.', 'occurred');
  }
  const details = {templateId: draft.pediatricTemplate.id, templateVersion: draft.pediatricTemplate.version,
    companion: values.pediatricCompanion.trim(),
    feeding: values.pediatricFeeding.trim(), development: values.pediatricDevelopment.trim(),
    vaccineReview: values.pediatricVaccineReview?.trim() || '', nextDate: values.pediatricNextDate,
    nextAction: values.pediatricNextAction.trim()};
  if (details.nextDate && (!validDate(details.nextDate) || details.nextDate < occurred.slice(0, 10))) {
    return formError(form, 'Indica una fecha igual o posterior a la de este control.', 'pediatricNextDate');
  }
  const measurements = [];
  if (chartCanWrite('measurements')) {
    for (const kind of pediatricMetricKeys) {
      const field = 'pediatric_' + kind;
      if (!values[field]) continue;
      const value = Number(values[field]);
      const [min, max] = draftMeasurementRanges[kind];
      if (!Number.isFinite(value) || value < min || value > max) {
        return formError(form, 'Revisa el valor y la unidad de la medición.', field);
      }
      measurements.push({kind, value: values[field], date: occurred, source: 'professional'});
    }
  }
  let vaccine = null;
  if (chartCanWrite('immunizations') && (values.pediatricVaccine?.trim() || values.pediatricVaccineDate)) {
    const name = values.pediatricVaccine?.trim();
    const date = values.pediatricVaccineDate;
    if (!name) return formError(form, 'Indica el nombre de la vacuna.', 'pediatricVaccine');
    if (!validDate(date) || date < person.birthDate || date > occurred.slice(0, 10)) {
      return formError(form, 'Indica la fecha de la dosis entre el nacimiento y este control.', 'pediatricVaccineDate');
    }
    vaccine = {name, date, recordKind: 'reported', source: 'related_person', section: 'immunizations'};
  }
  return {details, measurements, vaccine};
}

function pediatricVisitDetails(item) {
  if (!item.pediatric) return '';
  const {companion, feeding, development, vaccineReview, nextDate, nextAction} = item.pediatric;
  const fields = [['Acompañante', companion], ['Alimentación', feeding],
    ['Desarrollo', development], ['Revisión de vacunas', chartCanRead('immunizations') && vaccineReview],
    ['Próximo control', nextDate && clinicalDate(nextDate)], ['Acuerdo pendiente', nextAction]].filter(([, value]) => value);
  return fields.length ? `<section class="care-block"><h4>Control pediátrico</h4>
    <dl class="clinical-entry-fields">${fields.map(([label, value]) => fact(label, value)).join('')}</dl>
  </section>` : '';
}

function pediatricPage(person, items, chart) {
  const last = pediatricEncounter(items);
  const previous = last?.pediatric;
  const contacts = (person.responsibleIds || []).map(contactFor).filter(Boolean);
  const canStart = chartCanWrite('encounters') && (last || installedPediatricTemplate());
  const start = canStart ? button(last ? 'Registrar control' : 'Registrar primer control', 'clinical-pediatric-start', 'primary') : '';
  const ageDays = growthAgeDays(person.birthDate, TODAY);
  const age = ageDays !== null && ageDays < 31 ? ageDays + (ageDays === 1 ? ' día' : ' días') : clinicalAge(person);
  return `<div class="pediatric-workspace">
    <header class="pediatric-header"><div>
      <h2 id="clinical-section-title" tabindex="-1">Pediatría</h2>
      <p class="muted">${esc(age || 'Edad sin registrar')} · ${esc(clinicalIdentity(person))}</p>
    </div>${start}</header>
    <dl class="panel pediatric-context">
      ${fact('Responsable', contacts.map(contact => contact.name + ' · ' + contact.relationship).join(', ') || 'Sin registrar')}
      ${fact('Acompañante del último control', previous?.companion || 'Sin registrar')}
      ${chartCanRead('conditions') ? pediatricRiskFact(items, 'conditions', 'Condiciones activas') : ''}
      ${chartCanRead('allergies') ? pediatricRiskFact(items, 'allergies', 'Alergias activas') : ''}
    </dl>
    ${chartCanRead('measurements') ? pediatricGrowthPanel(person, items, chart) : ''}
    <div class="pediatric-continuity">
      <section class="panel pediatric-summary"><h3>Último control</h3>
        ${last ? `<p><strong>${esc(clinicalDate(last.date))}</strong></p>
          ${last.reason ? `<p>${esc(last.reason)}</p>` : ''}
          ${button('Ver atención ' + icon('right'), 'clinical-jump:' + last.id, 'quiet small-button')}`
          : '<p class="muted">Aún no hay controles pediátricos.</p>'}
      </section>
      <section class="panel pediatric-summary"><h3>Próximo control</h3>
        ${previous?.nextDate ? `<p><strong>${esc(clinicalDate(previous.nextDate))}</strong></p>` : ''}
        <p class="${previous?.nextAction ? '' : 'muted'}">${esc(previous?.nextAction ||
          (previous?.nextDate ? 'Sin acción pendiente registrada.' : 'Sin seguimiento acordado.'))}</p>
      </section>
      ${chartCanRead('immunizations') ? `<section class="panel pediatric-summary"><h3>Vacunas</h3>
        <p class="${previous?.vaccineReview ? '' : 'muted'}">${esc(previous?.vaccineReview || 'Sin revisión en el último control.')}</p>
        ${chartSectionLink('Ver vacunas', 'immunizations')}
      </section>` : ''}
    </div>
  </div>`;
}

function pediatricRiskFact(items, section, label) {
  const active = activeClinicalRecords(items, section);
  return `<div><dt>${label}</dt><dd>${active.length
    ? active.map(item => button(esc(item.name), 'clinical-jump:' + item.id, 'quiet pediatric-risk-link')).join('')
    : 'Sin registros activos'}</dd></div>`;
}
