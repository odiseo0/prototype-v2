const clinicalHistoryKinds = {
  encounters: ['Atenciones', 'Atención'], notes: ['Notas', 'Nota'],
  declaredMedications: ['Medicación declarada', 'Medicación declarada'],
  carePlans: ['Planes de cuidados', 'Plan de cuidados'],
  diagnosticReports: ['Informes diagnósticos', 'Informe diagnóstico'],
  conditions: ['Condiciones', 'Condición'], allergies: ['Alergias e intolerancias', 'Alergia o intolerancia'],
  antecedents: ['Antecedentes', 'Antecedente'], immunizations: ['Vacunas', 'Vacuna'],
  measurements: ['Mediciones', 'Medición'], specialtyTemplates: ['Registros de especialidad', 'Registro de especialidad'],
};
const clinicalPageSize = 6;
const chartState = new Map();
let clinicalDraft = null;
let clinicalExit = null;

function chartFor(patientId) {
  if (!chartState.has(patientId)) chartState.set(patientId, {section: 'overview', sectionRecords: {}, dentition: 'permanent',
    measurementKind: '', measurementWindow: 'all', measurementPage: 1, medicationView: 'declared',
    filter: 'all', query: '', from: '', to: '', selected: '', page: 1});
  return chartState.get(patientId);
}

function recordsFor(patientId) {
  if (!canReadClinicalChart()) return [];
  return state.clinical.filter(item => item.patientId === patientId && !item.invalid && chartCanRead(item.section))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function clinicalIdentity(person) {
  const document = person.identifier?.number;
  const birth = validDate(person.birthDate) ? clinicalDate(person.birthDate) : '';
  const label = birth ? 'Nacimiento · ' + birth : document ? 'Documento · …' + document.slice(-4) : '';
  const shared = state.patients.some(other => other.id !== person.id && term(other.name) === term(person.name) &&
    (birth ? other.birthDate === person.birthDate : (other.identifier?.number || '').slice(-4) === (document || '').slice(-4)));
  return [label, (!label || shared) ? 'Ficha ' + person.id.toUpperCase() : ''].filter(Boolean).join(' · ');
}

function clinicalDate(date, withTime = false) {
  const day = date.slice(0, 10);
  if (!validDate(day)) return date;
  const label = dateFormat(day, {day: 'numeric', month: 'short', year: 'numeric'});
  return withTime && date.length > 10 ? label + ' · ' + displayClock(date.slice(11, 16)) : label;
}

function clinicalKnownDate(date) {
  return /^\d{4}-\d{2}$/.test(date)
    ? dateFormat(date + '-01', {month: 'long', year: 'numeric'}) : clinicalDate(date);
}

function validClinicalKnownDate(date) {
  if (/^[1-9]\d{3}$/.test(date)) return true;
  const day = /^\d{4}-\d{2}$/.test(date) ? date + '-01' : date;
  return validDate(day) && dateObject(day).toISOString().slice(0, 10) === day;
}

const clinicalSources = {patient: 'Paciente', professional: 'Profesional', related_person: 'Responsable', document: 'Documento', unknown: 'Sin indicar'};
const knownClinicalSource = key => Object.hasOwn(clinicalSources, key) ? key : 'unknown';
const activeClinicalRecords = (items, section) => items.filter(item => item.section === section &&
  item.clinicalStatus === 'active' && item.verificationStatus !== 'refuted');

function clinicalRiskItems(items) {
  return items.length ? `<ul>${items.map(item => `<li>
    <div class="clinical-risk-name">
      <strong>${esc(item.name)}</strong>
      ${badge(clinicalRiskOptions(item.section)[1][item.verificationStatus] || 'Sin verificar', item.verificationStatus === 'confirmed' ? 'neutral' : 'amber')}
    </div>
    ${item.reaction ? `<p class="small muted">${esc(item.reaction)}</p>` : ''}
    <p class="small muted">${esc([clinicalSources[item.source], item.date && clinicalDate(item.date)].filter(Boolean).join(' · '))}</p>
  </li>`).join('')}</ul>` : '<p class="small muted">Sin registros disponibles.</p>';
}

function clinicalRiskList(title, items, section = '') {
  return `<section class="clinical-context-group">
    <h3>${title}</h3>
    ${clinicalRiskItems(items)}
    ${section ? chartSectionLink('Ver condiciones', section) : ''}
  </section>`;
}

const clinicalMeasurementTypes = {
  blood_pressure: ['Presión arterial', 'mmHg'], heart_rate: ['Frecuencia cardíaca', 'lpm'],
  weight: ['Peso', 'kg'], temperature: ['Temperatura', '°C'], oxygen_saturation: ['Saturación', '%'],
  length: ['Longitud', 'cm'], head_circumference: ['Perímetro cefálico', 'cm'],
};

function clinicalMeasurementValue(item) {
  if (item.kind !== 'blood_pressure') return item.value ?? '';
  if (item.systolic != null && item.diastolic != null) return item.systolic + '/' + item.diastolic;
  if (item.systolic != null) return 'Sistólica ' + item.systolic;
  return item.diastolic != null ? 'Diastólica ' + item.diastolic : '';
}

function clinicalMeasurements(items, showLink = false) {
  const latest = Object.entries(clinicalMeasurementTypes).map(([kind, definition]) => {
    const item = items.find(record => record.section === 'measurements' && record.kind === kind && clinicalMeasurementValue(record) !== '');
    if (!item) return '';
    return `<div><dt class="small muted">${definition[0]}</dt>
      <dd><strong class="tabular">${esc(clinicalMeasurementValue(item))} <span class="small">${definition[1]}</span></strong>
      <time class="small muted" datetime="${esc(item.date)}">${esc(clinicalDate(item.date, true))}</time></dd></div>`;
  }).filter(Boolean);
  return `<section class="clinical-context-group clinical-measurement-group"><h3>Mediciones recientes</h3>
    ${latest.length ? `<dl class="clinical-measurements">${latest.join('')}</dl>` : '<p class="small muted">Sin mediciones registradas.</p>'}
    ${showLink ? chartSectionLink('Ver mediciones', 'measurements') : ''}</section>`;
}

function clinicalContext(items) {
  const last = items.find(item => item.section === 'encounters');
  return `<aside class="clinical-context panel" aria-label="Contexto clínico">
    <h2>Contexto clínico</h2>
    ${chartCanRead('allergies') ? clinicalRiskList('Alergias activas', activeClinicalRecords(items, 'allergies')) : ''}
    ${chartCanRead('conditions') ? clinicalRiskList('Condiciones activas', activeClinicalRecords(items, 'conditions')) : ''}
    <section class="clinical-context-group">
      <h3>Última atención</h3>
      ${last ? `<p><strong>${esc(last.name)}</strong></p>
        <time class="small muted" datetime="${esc(last.date)}">${esc(clinicalDate(last.date, true))}</time>
        <details class="clinical-prior"><summary>Consultar registro anterior</summary>${clinicalContent(last)}</details>`
        : `<p class="small muted">${chartCanRead('encounters') ? 'Sin atenciones registradas.' : 'Acceso restringido.'}</p>`}
    </section>
    ${chartCanRead('measurements') ? clinicalMeasurements(items) : ''}
  </aside>`;
}

const chartSectionLink = (label, id) => button(label + ' ' + icon('right'), 'clinical-section:' + id, 'quiet small-button clinical-context-link');

function clinicalAge(person) {
  const birth = person?.birthDate;
  const years = ageOn(birth, TODAY);
  if (years === null) return '';
  if (years > 0) return years + (years === 1 ? ' año' : ' años');
  const yearDiff = Number(TODAY.slice(0, 4)) - Number(birth.slice(0, 4));
  const months = 12 * yearDiff + Number(TODAY.slice(5, 7)) - Number(birth.slice(5, 7)) -
    Number(TODAY.slice(8, 10) < birth.slice(8, 10));
  return months > 0 ? months + (months === 1 ? ' mes' : ' meses') : 'Menos de 1 mes';
}

function clinicalOverview(items, person) {
  const allergies = activeClinicalRecords(items, 'allergies');
  const profile = items.find(item => item.section === 'clinicalProfile');
  const last = items.find(item => item.section === 'encounters');
  const highlights = last ? [['Valoración', last.assessment], ['Indicaciones', last.indications],
    ['Hallazgos', last.findings], ['Motivo', last.reason], ['Resumen', last.body]]
    .filter(([, value]) => value).slice(0, 2) : [];
  return `<div class="clinical-overview">
    <h2 id="clinical-section-title" tabindex="-1">Resumen clínico</h2>
    ${pediatricStartCard(person, items)}
    ${chartCanRead('clinicalProfile') ? `<section class="chart-profile-summary" aria-labelledby="chart-profile-title">
      <h3 id="chart-profile-title">Perfil clínico</h3>
      <dl>${fact('Sexo al nacer', chartKnownSex[profile?.sexAtBirth] || 'Sin registrar')}
        ${fact('Edad', clinicalAge(person) || 'Sin registrar')}</dl>
      ${chartSectionLink('Ver perfil', 'clinicalProfile')}
    </section>` : ''}
    <div class="chart-safety-row">
      ${chartCanRead('conditions') ? clinicalRiskList('Condiciones activas', activeClinicalRecords(items, 'conditions'), 'conditions') : ''}
      ${chartCanRead('allergies') ? `<section class="clinical-allergy-strip${allergies.length ? ' has-entries' : ''}" aria-labelledby="clinical-allergy-title">
        <h3 id="clinical-allergy-title">${icon('shield')} Alergias activas</h3>
        ${clinicalRiskItems(allergies)}
        ${chartSectionLink('Ver alergias', 'allergies')}
      </section>` : ''}
    </div>
    ${chartCanRead('encounters') ? `<section class="clinical-context-group clinical-last" aria-labelledby="clinical-last-title">
      <div class="clinical-history-head"><h3 id="clinical-last-title">Última atención</h3>
        ${last ? `<div class="group">
          ${button('Corregir atención', 'clinical-correct:' + last.id, 'small-button')}
          ${button('Ver atención completa ' + icon('right'), 'clinical-jump:' + last.id, 'quiet small-button clinical-context-link')}
        </div>` : ''}
      </div>
      ${last ? `<div class="clinical-last-identity">
        <strong>${esc(last.name)}</strong>
        <time class="small muted" datetime="${esc(last.date)}">${esc(clinicalDate(last.date, true))}</time>
      </div>
      ${highlights.length ? `<dl class="clinical-highlights">${highlights.map(([label, value]) => fact(label, value)).join('')}</dl>` : ''}`
      : '<p class="small muted">Sin atenciones registradas.</p>'}
    </section>` : ''}
    ${careFollowup(items)}
    ${chartCanRead('measurements') ? clinicalMeasurements(items, true) : ''}
  </div>`;
}

function clinicalContent(item) {
  const fields = [['Motivo', item.reason], ['Historia actual', item.historyPresentIllness], ['Hallazgos', item.findings],
    ['Valoración', item.assessment], ['Indicaciones', item.indications]].filter(([, value]) => value);
  const instructions = item.medicationInstructions;
  return `${item.body ? `<p class="clinical-prose">${esc(item.body)}</p>` : ''}
    ${fields.length ? `<dl class="clinical-entry-fields">${fields.map(([label, value]) => fact(label, value)).join('')}</dl>` : ''}
    ${instructions?.length ? `<section class="medication-details"><h4>Indicaciones de medicación</h4>
      ${medicationInstructionRows(instructions)}</section>` : ''}
    ${pediatricVisitDetails(item)}
    ${!item.body && !fields.length && !instructions?.length && !item.pediatric ? '<p class="muted">Sin texto clínico registrado.</p>' : ''}`;
}

const encounterCorrectionFields = [
  ['date', 'Fecha y hora'], ['endedAt', 'Fin de la atención'], ['reason', 'Motivo'], ['source', 'Fuente del motivo'],
  ['historyPresentIllness', 'Historia actual'], ['findings', 'Hallazgos'], ['assessment', 'Valoración'], ['indications', 'Indicaciones'],
];

function clinicalVersionHistory(item) {
  if (!item.versions?.length) return '';
  return `<details class="clinical-version-history">
    <summary>Historial de versiones <span class="small muted">(${item.versions.length + 1})</span></summary>
    <ol>${[...item.versions, item].reverse().map(version => `<li><details>
      <summary>Versión ${version.version || 1} · ${version === item ? 'Vigente' : version.version === 1 ? 'Original' : 'Anterior'}</summary>
      <div class="clinical-version-content">
        <p class="small muted">Registro · ${esc(clinicalDate(version.date, true))}</p>
        ${version.correctedAt ? `<p class="small muted">Corrección · ${esc(clinicalDate(version.correctedAt, true))}
          · ${esc(version.correctedBy)}</p>` : ''}
        ${version.correctionReason ? `<dl class="clinical-entry-fields">${fact('Motivo de la corrección', version.correctionReason)}</dl>` : ''}
        ${version.endedAt || version.source ? `<dl class="clinical-entry-fields">
          ${version.endedAt ? fact('Fin de la atención', clinicalDate(version.endedAt, true)) : ''}
          ${version.source ? fact('Fuente del motivo', clinicalSources[version.source] || 'Sin indicar') : ''}</dl>` : ''}
        ${clinicalContent(version)}
      </div>
    </details></li>`).join('')}</ol>
  </details>`;
}

function clinicalDetail(item, items) {
  if (!item) return '<div id="clinical-detail" hidden></div>';
  const related = items.find(record => record.id === item.encounterId && record.section === 'encounters');
  const visit = visitById(item.appointmentId);
  const linked = item.section === 'encounters' ? items.filter(record => record.encounterId === item.id &&
    ['notes', 'measurements', 'immunizations', 'diagnosticReports', 'carePlans', 'declaredMedications', 'specialtyTemplates'].includes(record.section) &&
    !record.reportId && !record.dentalPart) : [];
  return `<article id="clinical-detail" class="clinical-detail" aria-labelledby="clinical-detail-title">
    <p class="small muted">${item.section === 'notes' ? 'Nota clínica' : 'Atención clínica'}</p>
    <h3 id="clinical-detail-title" tabindex="-1">${esc(item.name)}</h3>
    <p class="small muted"><time datetime="${esc(item.date)}">${esc(clinicalDate(item.date, true))}</time>
      ${item.professionalId === 'elena' ? ` · ${esc(item.professionalName || state.account.clinician)}` : ''}</p>
    ${item.endedAt ? `<p class="small muted">Fin · ${esc(clinicalDate(item.endedAt, true))}</p>` : ''}
    ${visit ? `<p class="small clinical-linked-visit">Cita vinculada · ${esc(clinicalDate(visit.date))} · ${esc(fromTo(visit))}</p>` : ''}
    ${related ? button('Ver atención vinculada', 'clinical-jump:' + related.id, 'quiet small-button clinical-context-link') : ''}
    ${clinicalContent(item)}
    ${linked.length ? `<section class="care-block"><h4>Registros vinculados</h4>
      <ul class="chart-record-list">${linked.map(record => `<li>${button(`<span class="od-field">
        <strong>${esc(clinicalHistoryName(record))}</strong>
        <span class="small muted">${clinicalHistoryKinds[record.section][1]} · ${esc(clinicalKnownDate(record.date))}</span></span>${icon('right')}`,
        'clinical-jump:' + record.id, 'quiet chart-record-button')}</li>`).join('')}</ul>
    </section>` : ''}
    ${item.section === 'encounters' && item.source ? `<p class="small muted">Fuente del motivo · ${esc(clinicalSources[item.source] || 'Sin indicar')}</p>` : ''}
    <div class="clinical-detail-actions">
      ${button('Corregir ' + (item.section === 'notes' ? 'nota' : 'atención'), 'clinical-correct:' + item.id, 'small-button')}
      ${item.versions?.length ? `<span class="small muted">Versión ${item.version} vigente</span>` : ''}
    </div>
    ${clinicalVersionHistory(item)}
  </article>`;
}

function clinicalHistoryName(item) {
  if (item.section !== 'measurements') return item.name || 'Registro clínico';
  const [label, unit] = clinicalMeasurementTypes[item.kind];
  return label + ' · ' + clinicalMeasurementValue(item) + ' ' + unit;
}

function clinicalActivity(items, chart) {
  const words = term(chart.query).split(/\s+/).filter(Boolean);
  return items.filter(item => {
    if (!Object.hasOwn(clinicalHistoryKinds, item.section) || item.reportId || item.dentalPart ||
      (chart.filter !== 'all' && item.section !== chart.filter)) return false;
    const day = item.date.slice(0, 10);
    if ((chart.from && day < chart.from.slice(0, day.length)) ||
      (chart.to && day > chart.to.slice(0, day.length))) return false;
    if (!words.length) return true;
    const reportResults = item.section === 'diagnosticReports' ? diagnosticResultsFor(item, items) : [];
    const content = term([clinicalHistoryName(item), item.reason, item.historyPresentIllness, item.findings, item.assessment,
      item.indications, item.body, medicationInstructionText(item.medicationInstructions), item.sourceName,
      item.clinicalSummary, item.purpose, item.doseDescription, item.frequencyDescription, item.routeDescription,
      item.prescriberName, item.content, item.relatedPerson, item.reaction, item.productName,
      ...(item.observations || []).map(([, value]) => value), ...(item.reviews || []).map(review => review.summary),
      ...reportResults.map(diagnosticCorrectionDescription)].join(' '));
    return words.every(word => content.includes(word));
  });
}

function clinicalHistoryDetail(item, items) {
  if (!item || item.section === 'encounters' || item.section === 'notes') return clinicalDetail(item, items);
  const fields = {
    declaredMedications: [['Fuente', medicationSources[item.sourceType]],
      ['Revisión', item.reviewStatus === 'reviewed' ? 'Revisado' : 'Pendiente de revisión']],
    carePlans: [['Estado', careStatus[item.planStatus]], ['Propósito', item.purpose]],
    diagnosticReports: [['Estado', diagnosticReportStatuses[item.reportStatus]], ['Fuente', item.sourceName],
      ['Resumen registrado', item.clinicalSummary]],
  }[item.section];
  return `<article id="clinical-detail" class="clinical-detail" aria-labelledby="clinical-detail-title">
    <p class="small muted">${clinicalHistoryKinds[item.section][1]} · ${esc(clinicalKnownDate(item.date))}</p>
    <h3 id="clinical-detail-title" tabindex="-1">${esc(clinicalHistoryName(item))}</h3>
    ${fields ? `<dl class="clinical-entry-fields">${fields.filter(([, value]) => value).map(([label, value]) => fact(label, value)).join('')}</dl>`
      : item.section === 'measurements' ? '' : chartRecordFacts(item)}
    ${button('Abrir registro ' + icon('right'), 'clinical-history-open:' + item.id, 'small-button clinical-context-link')}
  </article>`;
}

function clinicalPage(person) {
  if (!canReadClinicalChart()) return empty('Acceso restringido', 'El registro clínico requiere permiso de consulta clínica.', button('Volver al resumen', 'patient-tab:summary'));
  const items = recordsFor(person.id);
  if (clinicalDraft?.patientId === person.id) return clinicalEditor(person, items, clinicalDraft);
  const chart = chartFor(person.id);
  const pediatric = Boolean(pediatricEncounter(items));
  if (chart.section === 'pediatric' && !pediatric) chart.section = 'overview';
  if (chart.filter !== 'all' && !chartCanRead(chart.filter)) Object.assign(chart, {filter: 'all', selected: '', page: 1});
  const content = chart.section === 'overview' ? clinicalOverview(items, person)
    : chart.section === 'history' ? chartHistory(items, chart)
    : chart.section === 'pediatric' ? pediatricPage(person, items, chart)
    : chartCanRead(chart.section) ? chartSectionPage(items, chart)
    : `<section class="panel chart-section-panel"><h2 id="clinical-section-title" tabindex="-1">${chartSectionLabels[chart.section]}</h2>
      <p class="muted">Acceso restringido a esta sección en la vista actual.</p></section>`;
  const status = state.role === 'offline' ? 'Sin conexión · Datos disponibles en este equipo'
    : owner() ? '' : state.role === 'assistant' ? 'Acceso clínico según permisos de la cuenta' : 'Solo lectura · Acceso según la sección';
  return `<div class="clinical-chart" data-clinical-workspace>${chartMenu(chart.section, pediatric)}<div class="chart-content">
    ${status ? `<p class="clinical-access-note small muted">${status}</p>` : ''}
    ${chart.historyOrigin && chart.section !== 'history' ? `<div class="clinical-access-note">
      ${button('Volver al historial', 'clinical-history-return', 'quiet small-button')}</div>` : ''}
    ${chart.growthOrigin && chart.section === 'measurements' && chart.measurementView === 'series' ? `<div class="clinical-access-note">
      ${button('Volver a crecimiento', 'clinical-pediatric-return', 'quiet small-button')}</div>` : ''}
    ${content}</div></div>`;
}

function chartHistory(items, chart) {
  const activity = clinicalActivity(items, chart);
  const pages = Math.max(1, Math.ceil(activity.length / clinicalPageSize));
  const page = Math.min(chart.page, pages);
  const rows = activity.slice((page - 1) * clinicalPageSize, page * clinicalPageSize);
  const selected = rows.find(item => item.id === chart.selected);
  return `<section class="clinical-history panel" aria-labelledby="clinical-section-title">
      <div class="clinical-history-head">
        <h2 id="clinical-section-title" tabindex="-1">Historial clínico</h2>
      </div>
      <form class="chart-date-filter" data-form="clinical-range">
        ${inputField('Buscar en el historial', 'query', chart.query, 'search', 'placeholder="Motivo, medicamento o resultado" maxlength="160"')}
        <label class="field"><span>Tipo de registro</span><select name="filter">
          ${option('all', 'Todos', chart.filter === 'all')}
          ${Object.entries(clinicalHistoryKinds).filter(([id]) => chartCanRead(id))
            .map(([id, [label]]) => option(id, label, chart.filter === id)).join('')}
        </select></label>
        ${inputField('Desde', 'from', chart.from, 'date')}
        ${inputField('Hasta', 'to', chart.to, 'date')}
        <div class="chart-date-actions">
          ${button('Aplicar filtros', 'clinical-date-apply', 'small-button')}
          ${chart.query || chart.from || chart.to || chart.filter !== 'all' ? button('Limpiar filtros', 'clinical-date-clear', 'quiet small-button') : ''}
        </div>
        <p class="error small" id="clinical-range-error" data-error role="alert" tabindex="-1" hidden></p>
      </form>
      ${chart.query || chart.from || chart.to || chart.filter !== 'all' ? `<p class="clinical-history-count small muted" role="status">${activity.length} ${activity.length === 1 ? 'registro' : 'registros'}</p>` : ''}
      ${rows.length ? `<div class="clinical-history-body${selected ? ' has-detail' : ''}">
        <div class="clinical-history-list">
          <ol>${rows.map(item => `<li>${button(`<span class="clinical-history-row">
            <strong>${esc(clinicalHistoryName(item))}</strong>
            <span class="small muted"><time datetime="${esc(item.date)}">${esc(item.date.length > 10 ? clinicalDate(item.date, true) : clinicalKnownDate(item.date))}</time> · ${clinicalHistoryKinds[item.section][1]}</span>
          </span>`, 'clinical-item:' + item.id, 'quiet clinical-history-item',
            `aria-pressed="${item === selected}" aria-controls="clinical-detail"`)}</li>`).join('')}</ol>
          ${pages > 1 ? `<nav id="clinical-pager" class="directory-pager" aria-label="Páginas del registro clínico">
            ${patientPager({page, pages}, 'clinical-page')}</nav>` : ''}
        </div>
        <div class="chart-history-detail"${selected ? '' : ' hidden'}>
          ${selected ? button('Cerrar detalle', 'clinical-history-close', 'quiet small-button') : ''}
          ${clinicalHistoryDetail(selected, items)}
        </div>
      </div>` : `<p class="clinical-empty muted">${chart.query ? 'No hay registros que coincidan con la búsqueda y los filtros.'
        : chart.from || chart.to ? 'Sin registros en el intervalo seleccionado.'
        : chart.filter !== 'all' ? 'Aún no hay registros de este tipo.' : 'Aún no hay registros en el historial clínico.'}</p>`}
    </section>`;
}

function keepClinicalSelection(patientId, alternative = '') {
  const chart = chartFor(patientId);
  if (chart.section !== 'history') return 'clinical-section:' + chart.section;
  const activity = clinicalActivity(recordsFor(patientId), chart);
  const id = chart.selected || alternative;
  const position = activity.findIndex(record => record.id === id);
  if (position < 0) {
    chart.selected = '';
    return 'clinical-date-apply';
  }
  chart.page = Math.floor(position / clinicalPageSize) + 1;
  chart.selected = id;
  return 'clinical-item:' + id;
}

function chartOpenRecord(patientId, id) {
  const record = recordsFor(patientId).find(item => item.id === id);
  if (!record) return;
  const section = record.dentalPart === 'hallazgos' ? 'dental' : record.section;
  if (!Object.hasOwn(chartSectionLabels, section)) return;
  const chart = chartFor(patientId);
  const previous = chart.section;
  chart.section = section;
  chart.sectionRecords[section] = record.id;
  if (section === 'declaredMedications') chart.medicationView = 'declared';
  if (section === 'measurements' && (previous !== 'measurements' || chart.measurementKind !== record.kind)) {
    chart.measurementKind = record.kind;
    chart.measurementPage = 1;
    chart.measurementWindow = 'all';
    chart.measurementView = 'series';
  }
  if (section === 'dental') {
    chart.dentition = record.toothFdi >= 50 ? 'temporary' : 'permanent';
    chart.dentalTooth = record.toothFdi;
  }
  render();
  $('#clinical-detail-title')?.focus();
}

function applyClinicalRange(form, {from, to, query, filter}) {
  if (!canReadClinicalChart() || !state.patientId || clinicalDraft) return;
  if (from && to && from > to) return formError(form, 'La fecha final debe ser igual o posterior a la inicial.', 'to');
  Object.assign(chartFor(state.patientId), {from, to, query: query.trim(), page: 1,
    filter: Object.hasOwn(clinicalHistoryKinds, filter) && chartCanRead(filter) ? filter : 'all'});
  keepClinicalSelection(state.patientId);
  render('clinical-date-apply');
}

function clinicalVisitAllowed(visit) {
  return Boolean(visit && appointmentHasStarted(visit) && !['Cancelada', 'Ausencia'].includes(visit.status));
}

function openClinicalRecordFromVisit(visit) {
  if (!chartCanRead('encounters') || !visit) return;
  const linked = recordsFor(visit.patient).find(item => item.section === 'encounters' && item.appointmentId === visit.id);
  if (!linked) return;
  closeDialog();
  showPage('pacientes', {patientId: visit.patient, tab: 'clinical'});
  chartOpenRecord(visit.patient, linked.id);
}

function startClinicalEditor(patientId, kind, visit = null, usePediatrics = false) {
  if (!chartCanWrite(kind) || clinicalDraft || !patientById(patientId)) return;
  if (visit && (visit.patient !== patientId || !clinicalVisitAllowed(visit))) return;
  const returnTo = state.page === 'agenda' && visit ? visit.id : '';
  closeDialog();
  showPage('pacientes', {patientId, tab: 'clinical'});
  const pediatricTemplate = kind === 'encounters' ? pediatricTemplateForVisit(patientId, usePediatrics) : null;
  clinicalDraft = {patientId, kind, visitId: visit?.id || '', returnTo, pediatricTemplate};
  render();
  $('#clinical-editor-title').focus();
}

function clinicalEditor(person, items, draft) {
  const writingNote = draft.kind === 'notes';
  const original = draft.original;
  const visit = visitById(draft.visitId);
  const choices = state.appointments.filter(item => item.patient === person.id && clinicalVisitAllowed(item))
    .sort((a, b) => (b.date + b.start).localeCompare(a.date + a.start));
  const textarea = (label, name, required = false) => `<label class="field"><span>${label} ${required ? '' : '<small>(opcional)</small>'}</span>
    <textarea name="${name}" rows="2" maxlength="3000"${required ? ' required' : ''}>${esc(original?.[name])}</textarea></label>`;
  const appointment = visit ? `<p class="clinical-editor-visit"><strong>Cita vinculada</strong>
    <span>${esc(visit.service)} · ${esc(clinicalDate(visit.date))} · ${esc(fromTo(visit))}</span></p>`
    : choices.length ? `<label class="field"><span>Cita vinculada <small>(opcional)</small></span><select name="appointment">
      ${option('', 'Sin cita vinculada', true)}
      ${choices.map(item => option(item.id, clinicalDate(item.date) + ' · ' + item.start + ' · ' + item.service)).join('')}
    </select></label>` : '';
  return `<div class="clinical-layout clinical-editor-layout">
    <section class="clinical-editor panel" aria-labelledby="clinical-editor-title">
      <div class="clinical-history-head">
        <h2 id="clinical-editor-title" tabindex="-1">${original
          ? (writingNote ? 'Corregir nota clínica' : 'Corregir atención clínica')
          : (writingNote ? 'Nueva nota clínica' : draft.pediatricTemplate ? 'Registrar control pediátrico' : 'Registrar atención clínica')}</h2>
      </div>
      <form data-form="clinical-entry" id="clinical-editor-form">
        ${original ? `<div class="clinical-editor-visit"><strong>Registro vigente · Versión ${original.version || 1}</strong>
          <span>${esc(original.name)} · ${esc(clinicalDate(original.date, true))}</span>
          ${visit ? `<span class="small muted">Cita vinculada · ${esc(visit.service)} · ${esc(clinicalDate(visit.date))} · ${esc(fromTo(visit))}</span>` : ''}
          </div>` : ''}
        ${writingNote ? `${!original ? inputField('Título <small>(opcional)</small>', 'title', '', 'text', 'maxlength="120"') +
          (items.some(item => item.section === 'encounters') ? chartEncounterField(person.id) : '') : ''}
          ${textarea('Nota clínica', 'body', true)}`
          : `<fieldset class="clinical-editor-group">
            <legend>Datos de la atención</legend>
            ${original ? '' : appointment}
            ${inputField('Fecha y hora', 'occurred', original?.date.slice(0, 16) ||
              (visit ? visit.date + 'T' + visit.start : new Date(appointmentDemoTime).toISOString().slice(0, 16)), 'datetime-local', 'required')}
            ${original ? inputField('Fin de la atención <small>(opcional)</small>', 'endedAt', original.endedAt?.slice(0, 16) || '', 'datetime-local') : ''}
          </fieldset>
          ${draft.pediatricTemplate ? pediatricFields(items, person, visit) : ''}
          <fieldset class="clinical-editor-group">
            <legend>Registro de la atención</legend>
            ${draft.pediatricTemplate ? '' : textarea('Motivo', 'reason')}
            ${original ? `<label class="field"><span>Fuente del motivo</span><select name="source">
              ${Object.entries(clinicalSources).map(([key, label]) => option(key, label, key === knownClinicalSource(original.source))).join('')}
            </select></label>${textarea('Historia actual', 'historyPresentIllness')}` : ''}
            ${textarea('Hallazgos', 'findings')}
            ${textarea('Valoración', 'assessment')}
            ${textarea('Indicaciones', 'indications')}
          </fieldset>`}
        ${writingNote ? '' : medicationInstructionSection(draft)}
        ${!writingNote && !original && !draft.pediatricTemplate && chartCanWrite('measurements') ? `<section class="clinical-draft-section" aria-labelledby="draft-measurements-title">
          <div class="clinical-history-head"><h3 id="draft-measurements-title">Mediciones de la atención</h3>
            ${button(icon('plus') + ' Añadir medición', 'clinical-measure-add', 'small-button')}
          </div>
          <div class="od-stack" data-draft-measurements>${draftMeasurementList(draft)}</div>
        </section>` : ''}
        ${draft.pediatricTemplate ? pediatricFollowUpFields() : ''}
        ${original ? `<label class="field"><span>Motivo de la corrección</span>
          <textarea name="correctionReason" rows="2" maxlength="240" required></textarea></label>` : ''}
        <p class="error" id="clinical-form-error" data-error role="alert" tabindex="-1" hidden></p>
        <div class="form-actions clinical-editor-actions">
          ${button('Volver', 'clinical-editor-back')}
          ${button(original ? 'Revisar cambios' : writingNote ? 'Guardar nota' : 'Guardar atención', 'save-clinical-entry', 'primary')}
        </div>
      </form>
    </section>
    ${clinicalContext(items)}
  </div>`;
}

function leaveClinicalEditor(proceed) {
  const form = $('#clinical-editor-form');
  if (!form?.dataset.dirty) {
    clinicalDraft = null;
    closeDialog();
    return proceed();
  }
  clinicalExit = proceed;
  openDialog('¿Descartar cambios?', `<p class="muted">Los cambios de este registro se perderán.</p>
    <div class="form-actions">${button('Seguir editando', 'close-dialog', '', 'autofocus')}
      ${button('Descartar cambios', 'clinical-discard', 'danger')}</div>`);
}

function saveClinicalEntry(form, values) {
  const draft = clinicalDraft;
  if (!draft || !chartCanWrite(draft.kind) || draft.patientId !== state.patientId) return formError(form, 'El registro no está disponible para esta ficha.');
  if (draft.original) return reviewClinicalCorrection(form, values, draft);
  const writingNote = draft.kind === 'notes';
  const body = values.body?.trim();
  const visit = visitById(draft.visitId || values.appointment);
  const occurred = values.occurred || new Date(appointmentDemoTime).toISOString().slice(0, 16);
  if (writingNote && !body) return formError(form, 'Escribe el contenido de la nota.', 'body');
  if (writingNote && values.encounterId && !recordsFor(draft.patientId).some(item =>
    item.section === 'encounters' && item.id === values.encounterId)) return formError(form, 'Selecciona una atención de esta ficha.', 'encounterId');
  if (!writingNote && (!validDate(occurred.slice(0, 10)) || !validTime(occurred.slice(11, 16)) ||
      Date.parse(occurred + ':00Z') > appointmentDemoTime)) return formError(form, 'Indica una fecha y hora de atención ya ocurrida.', 'occurred');
  if ((draft.visitId || values.appointment) && (!clinicalVisitAllowed(visit) || visit.patient !== draft.patientId)) {
    return formError(form, 'La cita vinculada ya no está disponible para esta ficha.', 'appointment');
  }
  const pediatric = draft.pediatricTemplate ? readPediatricVisit(form, values, draft, occurred) : null;
  if (draft.pediatricTemplate && !pediatric) return;
  const record = {id: 'record-' + (state.clinical.length + 1), patientId: draft.patientId,
    section: draft.kind, name: writingNote ? values.title?.trim() || 'Nota clínica'
      : pediatric ? 'Control pediátrico' : visit?.service || 'Atención clínica',
    date: occurred};
  if (writingNote) Object.assign(record, {body, encounterId: values.encounterId || ''});
  else Object.assign(record, {appointmentId: visit?.id || '', professionalId: 'elena', professionalName: state.account.clinician,
    reason: pediatric ? values.pediatricConcern.trim() : values.reason.trim(),
    findings: values.findings.trim(), assessment: values.assessment.trim(), indications: values.indications.trim(),
    ...(pediatric ? {pediatric: pediatric.details} : {}),
    ...(draft.medicationInstructions?.length ? {medicationInstructions: draft.medicationInstructions} : {})});
  const measurements = (pediatric?.measurements || draft.measurements || []).map((item, index) => ({
    ...item, id: 'record-' + (state.clinical.length + index + 2),
    patientId: draft.patientId, section: 'measurements', encounterId: record.id,
  }));
  const related = [...measurements];
  if (pediatric?.vaccine) related.push({...pediatric.vaccine, id: 'record-' + (state.clinical.length + related.length + 2),
    patientId: draft.patientId, encounterId: record.id});
  state.clinical.push(record, ...related);
  if (pediatric) Object.assign(chartFor(record.patientId), {section: 'pediatric', historyOrigin: false, growthOrigin: ''});
  clinicalDraft = null;
  const focus = keepClinicalSelection(record.patientId, record.id);
  render(focus);
  if (focus.startsWith('clinical-section:')) $('#clinical-section-title')?.focus({preventScroll: true});
  toast(writingNote ? 'Nota guardada en el ejemplo.' : pediatric ? 'Control pediátrico guardado.' : 'Atención guardada en el ejemplo.');
}

function reviewClinicalCorrection(form, values, draft) {
  const original = draft.original;
  const writingNote = draft.kind === 'notes';
  const reason = values.correctionReason?.trim();
  if (!reason) return formError(form, 'Escribe el motivo de la corrección.', 'correctionReason');
  const fields = writingNote ? [['body', 'Nota clínica']] : encounterCorrectionFields;
  const correction = {};
  const rows = [];
  for (const [key, label] of fields) {
    const value = values[key === 'date' ? 'occurred' : key].trim();
    const before = key === 'source' ? knownClinicalSource(original.source) : original[key] || '';
    if (value === before) continue;
    correction[key] = value;
    const display = entry => {
      if (!entry) return 'Sin registro';
      if (key === 'source') return clinicalSources[entry] || 'Sin indicar';
      return ['date', 'endedAt'].includes(key) ? clinicalDate(entry, true) : entry;
    };
    rows.push([label, display(before), display(value)]);
  }
  if (!writingNote && draft.medicationInstructions) {
    const before = original.medicationInstructions || [];
    const after = draft.medicationInstructions;
    if (before.length !== after.length || before.some((entry, index) =>
      entry.name !== after[index].name || entry.instructions !== after[index].instructions)) {
      correction.medicationInstructions = after;
      rows.push(['Indicaciones de medicación', medicationInstructionText(before) || 'Sin registro',
        medicationInstructionText(after) || 'Sin registro']);
    }
  }
  if (writingNote && !values.body.trim()) return formError(form, 'Escribe el contenido de la nota.', 'body');
  if (!writingNote) {
    const start = Date.parse(values.occurred + ':00Z');
    const end = values.endedAt ? Date.parse(values.endedAt + ':00Z') : null;
    if (!Number.isFinite(start) || start > appointmentDemoTime) {
      return formError(form, 'Indica una fecha y hora de atención ya ocurrida.', 'occurred');
    }
    if (end !== null && (!Number.isFinite(end) || end < start || end > appointmentDemoTime)) {
      return formError(form, 'Indica un fin ya ocurrido, igual o posterior al inicio.', 'endedAt');
    }
  }
  if (!rows.length) return formError(form, 'Cambia al menos un dato del registro antes de continuar.');
  draft.review = {correction, reason};
  const person = patientById(draft.patientId);
  openDialog('Revisar corrección', `<div id="clinical-correction-review" class="clinical-correction-review">
    <div class="od-field"><strong>${esc(person.name)}</strong><p class="small muted">${esc(clinicalIdentity(person))}</p></div>
    <dl class="clinical-entry-fields">${fact('Motivo de la corrección', reason)}</dl>
    ${rows.map(([label, before, after]) => `<section>
      <h3>${label}</h3>
      <dl class="clinical-change-pair">${fact('Antes', before)}${fact('Después', after)}</dl>
    </section>`).join('')}
    <div class="form-actions">${button('Volver a corregir', 'close-dialog', '', 'autofocus')}
      ${button('Guardar corrección', 'clinical-correction-commit', 'primary')}</div>
  </div>`);
}

function commitClinicalCorrection() {
  const draft = clinicalDraft;
  if (!chartCanWrite(draft?.kind) || !overlay.open || !$('#clinical-correction-review', overlay) ||
    !draft?.review || draft.patientId !== state.patientId) return;
  const original = draft.original;
  const index = state.clinical.findIndex(item => item.id === original.id && item.patientId === draft.patientId);
  if (state.clinical[index] !== original || original.invalid) {
    draft.review = null;
    closeDialog();
    return formError($('#clinical-editor-form'), 'El registro cambió mientras lo corregías. Revisa la versión vigente.');
  }
  const {versions = [], ...previous} = original;
  const version = previous.version || 1;
  state.clinical[index] = {...previous, ...draft.review.correction, version: version + 1,
    versions: [...versions, {...structuredClone(previous), version}], correctionReason: draft.review.reason,
    correctedAt: new Date(appointmentDemoTime).toISOString().slice(0, 16), correctedBy: currentName()};
  clinicalDraft = null;
  closeDialog();
  render(keepClinicalSelection(draft.patientId));
  ($('#clinical-detail-title') || $('#clinical-section-title'))?.focus();
  toast('Corrección guardada en el ejemplo.');
}

function clinicalAction(action, arg) {
  if (!canReadClinicalChart() || !chartCanUseAction(action, arg)) return;
  if (['clinical-instruction-add', 'clinical-instruction-edit', 'clinical-instruction-remove'].includes(action)) {
    return draftMedicationInstructionAction(action.slice('clinical-instruction-'.length), arg);
  }
  if (action === 'clinical-measure-add') return openDraftMeasurement();
  if (action === 'clinical-measure-remove') {
    const index = Number(arg);
    const items = clinicalDraft?.measurements;
    if (canAddDraftMeasurement() && Number.isInteger(index) && items?.[index]) {
      items.splice(index, 1);
      refreshDraftMeasurements();
    }
    return;
  }
  if (action === 'clinical-correction-commit') return commitClinicalCorrection();
  if (action === 'clinical-discard' && clinicalExit) {
    const proceed = clinicalExit;
    clinicalExit = null;
    clinicalDraft = null;
    closeDialog();
    return proceed();
  }
  if (action === 'clinical-editor-back' && clinicalDraft) {
    const returnTo = visitById(clinicalDraft.returnTo);
    const original = clinicalDraft.original;
    return leaveClinicalEditor(() => {
      if (returnTo) {
        showPage('agenda');
        return appointmentDialog(returnTo);
      }
      render(original ? 'clinical-correct:' + original.id : 'new-encounter:' + state.patientId);
    });
  }
  if (clinicalDraft || state.patientTab !== 'clinical' || !state.patientId) return;
  const chart = chartFor(state.patientId);
  if (action.startsWith('clinical-pediatric-')) return pediatricAction(action.slice('clinical-pediatric-'.length), arg, chart);
  if (action === 'clinical-instruction-choose') return chooseMedicationInstructionVisit();
  if (action === 'clinical-background-new') return chartBackgroundAction(arg, '');
  if (action === 'clinical-background-edit') return chartBackgroundAction(chart.section, arg);
  if (action === 'clinical-specialty-new') return openSpecialtyRecord('');
  if (action === 'clinical-specialty-pick') return openSpecialtyRecord('', arg);
  if (action === 'clinical-specialty-edit') return openSpecialtyRecord(arg);
  if (action.startsWith('clinical-dental-')) return chartDentalAction(action.slice('clinical-dental-'.length), arg);
  if (action.startsWith('clinical-care-')) return careAction(action.slice('clinical-care-'.length), arg);
  if (action.startsWith('clinical-medication-')) return medicationAction(action.slice('clinical-medication-'.length), arg);
  if (action.startsWith('clinical-report-')) return diagnosticReportAction(action.slice('clinical-report-'.length), arg);
  if (action === 'clinical-risk-new' && chart.section === arg) return openClinicalRisk(arg);
  if (action === 'clinical-risk-edit') {
    const record = recordsFor(state.patientId).find(item => item.id === arg && item.section === chart.section);
    if (record) return openClinicalRisk(record.section, record);
    return;
  }
  if (action === 'clinical-correct') {
    const original = recordsFor(state.patientId).find(item => item.id === arg && ['notes', 'encounters'].includes(item.section));
    if (!original) return;
    clinicalDraft = {patientId: state.patientId, kind: original.section, visitId: original.appointmentId || '', original};
    render();
    $('#clinical-editor-title').focus();
    return;
  }
  if (action === 'clinical-section' && Object.hasOwn(chartSectionLabels, arg)) {
    if (arg === 'pediatric' && !pediatricEncounter(recordsFor(state.patientId))) return;
    if (chart.section === arg) return;
    chart.section = arg;
    chart.historyOrigin = false;
    chart.growthOrigin = '';
    render();
    $('#clinical-section-title')?.focus();
    return;
  }
  if (action === 'clinical-history-return' && chart.historyOrigin) {
    chart.historyOrigin = false;
    chart.section = 'history';
    render(keepClinicalSelection(state.patientId));
    return;
  }
  if (!chartCanRead(chart.section)) return;
  if (action === 'clinical-section-back') {
    const previous = chart.sectionRecords[chart.section];
    delete chart.sectionRecords[chart.section];
    return render(previous ? 'clinical-jump:' + previous : 'title');
  }
  if (action === 'clinical-dentition' && chart.section === 'dental' && ['temporary', 'permanent'].includes(arg)) {
    chart.dentition = arg;
    return render(action + ':' + arg);
  }
  if (action === 'clinical-tooth' && chart.section === 'dental' && validDentalTooth(arg)) {
    chart.dentalTooth = Number(arg);
    render(action + ':' + arg);
    return;
  }
  if (action === 'clinical-jump') return chartOpenRecord(state.patientId, arg);
  if (chart.section === 'measurements') {
    if (action === 'clinical-measurement-new') return measurementRecordAction('');
    if (action === 'clinical-measurement-edit') return measurementRecordAction(arg);
    if (action === 'clinical-measurement-view' && ['series', 'growth'].includes(arg)) {
      chart.measurementView = arg;
      render(action + ':' + arg);
      if (phoneLayout.matches && arg === 'growth') {
        const title = $('#pediatric-growth-title');
        title?.focus({preventScroll: true});
        title?.scrollIntoView({block: 'start'});
      }
      return;
    }
    if (action === 'clinical-measurement-kind' && Object.hasOwn(clinicalMeasurementTypes, arg)) {
      Object.assign(chart, {measurementKind: arg, measurementPage: 1});
    } else if (action === 'clinical-measurement-window' && Object.hasOwn(measurementWindows, arg)) {
      Object.assign(chart, {measurementWindow: arg, measurementPage: 1});
    } else if (action === 'clinical-measurement-page' && Number.isInteger(Number(arg)) && Number(arg) > 0) {
      chart.measurementPage = Number(arg);
    } else return;
    render();
    const control = action === 'clinical-measurement-page' ? $('#measurement-pager [aria-current="page"]') : document.getElementById(action);
    return control?.focus({preventScroll: true});
  }
  if (chart.section !== 'history') return;
  if (action === 'clinical-history-open' && clinicalActivity(recordsFor(state.patientId), chart).some(record => record.id === arg)) {
    chart.historyOrigin = true;
    return chartOpenRecord(state.patientId, arg);
  }
  if (action === 'clinical-date-apply') return submitDialog($('[data-form="clinical-range"]'));
  if (action === 'clinical-date-clear') {
    Object.assign(chart, {filter: 'all', query: '', from: '', to: '', page: 1});
    keepClinicalSelection(state.patientId);
    return render('clinical-date-apply');
  }
  if (action === 'clinical-page' && Number.isInteger(Number(arg)) && Number(arg) > 0) {
    chart.page = Number(arg);
    render();
    return $('#clinical-pager [aria-current="page"]')?.focus({preventScroll: true});
  }
  if (action === 'clinical-history-close') {
    const previous = chart.selected;
    chart.selected = '';
    return render('clinical-item:' + previous);
  }
  if (action === 'clinical-item' && clinicalActivity(recordsFor(state.patientId), chart).some(record => record.id === arg)) {
    chart.selected = arg;
    render(action + ':' + arg);
    if (!matchMedia('(min-width: 76rem)').matches) $('#clinical-detail-title')?.focus();
  }
}
