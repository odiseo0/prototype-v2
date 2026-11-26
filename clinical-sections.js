const chartSections = [
  {items: [['overview', 'Resumen', 'menu'], ['history', 'Historial', 'clock']]},
  {label: 'Datos de referencia', items: [
    ['clinicalProfile', 'Perfil clínico', 'people'], ['conditions', 'Condiciones', 'list'],
    ['allergies', 'Alergias e intolerancias', 'shield'], ['antecedents', 'Antecedentes', 'inbox'], ['immunizations', 'Vacunas', 'check'],
  ]},
  {label: 'Atención y seguimiento', items: [
    ['encounters', 'Atenciones', 'calendar'], ['notes', 'Notas', 'edit'], ['measurements', 'Mediciones', 'chart'],
    ['declaredMedications', 'Medicación', 'list'], ['carePlans', 'Planes de cuidados', 'check'],
    ['diagnosticReports', 'Informes diagnósticos', 'inbox'], ['specialtyTemplates', 'Registros de especialidad', 'menu'],
    ['dental', 'Odontograma', 'chart'],
  ]},
];
const chartSectionLabels = Object.fromEntries(chartSections.flatMap(group => group.items.map(([id, label]) => [id, label])));
chartSectionLabels.pediatric = 'Pediatría';

function chartMenu(section, pediatric) {
  const groups = pediatric ? [{items: [...chartSections[0].items, ['pediatric', 'Pediatría', 'chart']]}, ...chartSections.slice(1)] : chartSections;
  const links = items => items.map(([id, label, glyph]) => button(icon(glyph === 'list' ? 'menu' : glyph) + `<span>${label}</span>`,
    'clinical-section:' + id, 'quiet chart-section-button', id === section ? 'aria-current="page"' : '')).join('');
  const options = items => items.map(([id, label]) => option(id, label, id === section)).join('');
  return `<nav class="chart-navigation" aria-label="Secciones del registro clínico">
    <div class="chart-section-rail">
      ${groups.map(group => `<div class="chart-nav-group">
        ${group.label ? `<p class="small muted">${group.label}</p>` : ''}${links(group.items)}
      </div>`).join('')}
    </div>
    <label class="field chart-section-select"><span>Sección del registro</span><select id="clinical-section-select">
      ${groups.map(group => group.label ? `<optgroup label="${group.label}">${options(group.items)}</optgroup>` : options(group.items)).join('')}
    </select></label>
  </nav>`;
}

const chartKnownSex = {female: 'Femenino', male: 'Masculino', intersex: 'Intersexual', unknown: 'Desconocido'};
const chartHistoryCategory = {personal: 'Personal', family: 'Familiar', other: 'Otro'};
const chartVaccineKind = {reported: 'Declarada', administered_here: 'Administrada aquí', unknown: 'Desconocido'};

function chartSectionRecords(items, section) {
  if (section === 'diagnosticReports') return items.filter(item => item.section === section && !item.reportId);
  if (section === 'specialtyTemplates') return items.filter(item => item.section === section && !item.dentalPart);
  if (section === 'dental') return items.filter(item => item.dentalPart === 'hallazgos');
  return items.filter(item => item.section === section);
}

function chartRecordFacts(item) {
  const source = clinicalSources[item.source || item.sourceType];
  const date = item.date && clinicalDate(item.date, true);
  let fields;
  switch (item.section) {
    case 'clinicalProfile':
      fields = [['Sexo al nacer', chartKnownSex[item.sexAtBirth] || 'Sin registrar'], ['Edad', clinicalAge(patientById(item.patientId))],
        ['Fuente', source], ['Fecha de registro', date]];
      break;
    case 'conditions':
    case 'allergies': {
      const [statuses, verification] = clinicalRiskOptions(item.section);
      fields = [['Tipo', clinicalRiskTypes[item.type]], ['Estado clínico', statuses[item.clinicalStatus] || 'Sin indicar'],
        ['Verificación', verification[item.verificationStatus] || 'Sin indicar'], ['Reacción registrada', item.reaction],
        ['Fuente', source || clinicalSources.unknown], ['Fecha en ficha', date]];
      break;
    }
    case 'antecedents':
      fields = [['Tipo', chartHistoryCategory[item.category]], ['Persona relacionada', item.relatedPerson],
        ['Relato', item.content], ['Fuente', source], ['Fecha conocida', (item.knownDate ?? item.date) && clinicalKnownDate(item.knownDate ?? item.date)]];
      break;
    case 'immunizations':
      fields = [['Registro', chartVaccineKind[item.recordKind]], ['Producto', item.productName], ['Fuente', source],
        ['Fecha conocida', (item.knownDate ?? item.date) && clinicalKnownDate(item.knownDate ?? item.date)], ['Dosis', item.dose],
        ['Lote', item.lot], ['Vía', item.route], ['Sitio', item.site], ['Lugar', item.location], ['Administró', item.administrator]];
      break;
    case 'specialtyTemplates':
      fields = [['Plantilla', (findDentalTemplate(item.templateId || dentalTemplate.id, item.templateVersion || 1)?.name || item.name) +
        ' · Versión ' + (item.templateVersion || 1)],
        ['Fecha de registro', date], ...(item.observations || [])];
      break;
    default:
      fields = [['Fecha de registro', date], ...(item.observations || [])];
  }
  return `<dl class="clinical-entry-fields">${fields.filter(([, value]) => value != null && value !== '')
    .map(([label, value]) => fact(label, value)).join('')}</dl>`;
}

function chartSectionDetail(item, items) {
  if (item.section === 'notes' || item.section === 'encounters') return clinicalDetail(item, items);
  const editable = ['conditions', 'allergies'].includes(item.section);
  const background = Object.hasOwn(backgroundSections, item.section);
  const visit = items.find(record => record.id === item.encounterId && record.section === 'encounters');
  return `<article id="clinical-detail" class="clinical-detail chart-section-detail" aria-labelledby="clinical-detail-title">
    <div class="clinical-history-head">
      <h3 id="clinical-detail-title" tabindex="-1">${esc(item.name || 'Perfil clínico')}</h3>
      ${editable ? button('Editar registro', 'clinical-risk-edit:' + item.id, 'small-button') : ''}
      ${background ? button('Editar registro', 'clinical-background-edit:' + item.id, 'small-button') : ''}
      ${item.section === 'specialtyTemplates' ? button('Editar registro', 'clinical-specialty-edit:' + item.id, 'small-button') : ''}
    </div>
    ${chartRecordFacts(item)}
    ${visit ? button('Ver atención vinculada ' + icon('right'), 'clinical-jump:' + visit.id, 'quiet small-button clinical-context-link') : ''}
    ${chartRevisionHistory(item, chartRecordFacts)}
  </article>`;
}

const measurementWindows = {all: 'Todas las fechas', 30: 'Últimos 30 días', 90: 'Últimos 90 días'};
const measurementPageSize = 8;

function measurementNumber(value) {
  return value == null || value === '' || !Number.isFinite(Number(value)) ? null : Number(value);
}

function measurementGraph(items, pressure, unit) {
  const dated = items.slice().reverse().map(item => {
    const stamp = item.date.length > 10 ? item.date + 'Z' : item.date + 'T00:00Z';
    return {...item, stamp: Date.parse(stamp)};
  }).filter(item => validDate(item.date.slice(0, 10)) && Number.isFinite(item.stamp));
  const definitions = pressure ? [['systolic', 'Sistólica'], ['diastolic', 'Diastólica']] : [['value', '']];
  const series = definitions.map(([key, label]) => ({key, label, values: dated.map(item => measurementNumber(item[key]))}))
    .filter(item => item.values.some(value => value !== null));
  const values = series.flatMap(item => item.values.filter(value => value !== null));
  if (!values.length) return '';
  const first = dated[0], last = dated.at(-1);
  if (first.stamp === last.stamp) return '<p class="small muted">Hace falta una toma en otra fecha u hora para mostrar la evolución.</p>';
  const min = Math.min(...values), max = Math.max(...values);
  const roughStep = Math.max(max - min, Math.abs(max) * .04, .001) / 3;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const step = [1, 2, 2.5, 5, 10].find(multiplier => multiplier * magnitude >= roughStep) * magnitude;
  const low = Math.floor(min / step) * step, high = Math.max(Math.ceil(max / step) * step, low + step);
  const ticks = Array.from({length: Math.round((high - low) / step) + 1}, (_, index) => high - index * step);
  const formatTick = new Intl.NumberFormat('es-VE', {maximumFractionDigits: 6}).format;
  const x = index => 8 + 584 * (dated[index].stamp - first.stamp) / (last.stamp - first.stamp);
  const y = value => 8 + 156 * (high - value) / (high - low);
  const sameDay = first.date.slice(0, 10) === last.date.slice(0, 10);
  const dateLabel = item => sameDay ? item.date.slice(11, 16) : clinicalDate(item.date);
  const paths = series.map(({key, values: readings}) => {
    let drawing = false;
    const marks = [];
    const path = readings.map((value, index) => {
      if (value === null) {
        drawing = false;
        return '';
      }
      const cx = x(index), cy = y(value);
      const instruction = (drawing ? 'L' : 'M') + cx + ' ' + cy;
      drawing = true;
      marks.push(key === 'diastolic' ? `<rect x="${cx - 4}" y="${cy - 4}" width="8" height="8"/>`
        : `<circle cx="${cx}" cy="${cy}" r="5"/>`);
      return instruction;
    }).join(' ');
    return `<g class="measurement-series measurement-series-${key}"><path d="${path}"/>${marks.join('')}</g>`;
  }).join('');
  return `<figure class="measurement-figure">
    <figcaption class="measurement-caption"><strong>Evolución <small>(${unit})</small></strong>
      ${pressure ? `<ul class="measurement-legend">${series.map(item => `<li class="measurement-key-${item.key}">${item.label}</li>`).join('')}</ul>` : ''}
    </figcaption>
    <div class="measurement-plot" aria-hidden="true">
      <div class="measurement-axis-y">${ticks.map(tick => `<span>${esc(formatTick(tick))}</span>`).join('')}</div>
      <svg viewBox="0 0 600 172" preserveAspectRatio="none" focusable="false">
        <g class="measurement-grid-lines">${ticks.map(tick => `<path d="M 0 ${y(tick)} H 600"/>`).join('')}</g>
        ${paths}
      </svg>
      <div class="measurement-axis-x"><span>${esc(dateLabel(first))}</span><span>${esc(dateLabel(last))}</span></div>
    </div>
  </figure>`;
}

function chartMeasurementHistory(items, chart) {
  const kind = chart.measurementKind || Object.keys(clinicalMeasurementTypes).find(key =>
    items.some(item => item.kind === key && clinicalMeasurementValue(item) !== '')) || 'blood_pressure';
  const window = chart.measurementWindow;
  const from = window === 'all' ? '' : shift(TODAY, 1 - Number(window));
  const rows = items.filter(item => item.kind === kind && clinicalMeasurementValue(item) !== '' &&
    (!from || (item.date.slice(0, 10) >= from && item.date.slice(0, 10) <= TODAY)));
  const [label, unit] = clinicalMeasurementTypes[kind];
  const pressure = kind === 'blood_pressure';
  const pages = Math.max(1, Math.ceil(rows.length / measurementPageSize));
  const page = Math.min(chart.measurementPage, pages);
  const visible = rows.slice((page - 1) * measurementPageSize, page * measurementPageSize);
  const latest = rows[0];
  return `<div class="measurement-workspace">
    <div class="measurement-controls">
      <label class="field"><span>Medición</span><select id="clinical-measurement-kind">${Object.entries(clinicalMeasurementTypes)
        .map(([key, [name]]) => option(key, name, key === kind)).join('')}</select></label>
      <label class="field"><span>Período</span><select id="clinical-measurement-window">${['all', '30', '90'].map(key =>
        option(key, measurementWindows[key], key === window)).join('')}</select></label>
    </div>
    ${latest ? `<div class="measurement-latest">
      <div class="od-field"><span class="small muted">Última toma del período</span>
        <strong class="tabular">${esc(clinicalMeasurementValue(latest))} <span class="small">${unit}</span></strong></div>
      <time class="small muted" datetime="${esc(latest.date)}">${esc(clinicalDate(latest.date, true))}</time>
    </div>
    ${measurementGraph(rows, pressure, unit)}
    <table class="measurement-table">
      <caption>Historial de mediciones</caption>
      <thead><tr><th scope="col">Fecha y hora</th>${pressure
        ? `<th scope="col">Sistólica <small>mmHg</small></th><th scope="col">Diastólica <small>mmHg</small></th>`
        : `<th scope="col">${label} <small>${unit}</small></th>`}</tr></thead>
      <tbody>${visible.map(item => `<tr><th scope="row">${button(esc(clinicalDate(item.date, true)),
        'clinical-jump:' + item.id, 'quiet small-button')}</th>
        ${pressure ? `<td class="tabular">${esc(item.systolic ?? '—')}</td><td class="tabular">${esc(item.diastolic ?? '—')}</td>`
          : `<td class="tabular">${esc(item.value)}</td>`}</tr>`).join('')}</tbody>
    </table>
    ${pressure && visible.some(item => item.systolic == null || item.diastolic == null) ? '<p class="small muted">— Sin valor registrado</p>' : ''}
    ${pages > 1 ? `<nav id="measurement-pager" class="directory-pager" aria-label="Páginas de mediciones">${patientPager({page, pages}, 'clinical-measurement-page')}</nav>` : ''}`
    : '<p class="clinical-empty muted">Sin mediciones registradas para este tipo y período.</p>'}
  </div>`;
}

function chartSectionPage(items, chart) {
  const section = chart.section;
  const addRisk = {conditions: 'Registrar condición', allergies: 'Registrar alergia o intolerancia'}[section];
  const rows = chartSectionRecords(items, section);
  const selected = rows.find(item => item.id === chart.sectionRecords[section]);
  const background = backgroundSections[section];
  if (section === 'carePlans') return carePlanPage(rows, selected, items);
  if (section === 'declaredMedications') return medicationPage(rows, selected, items, chart.medicationView);
  if (section === 'diagnosticReports') return diagnosticReportPage(rows, selected, items);
  const list = `<ul class="chart-record-list">${rows.map(item => `<li>${button(
      `<span class="od-field"><strong>${esc(item.name || 'Perfil clínico')}</strong>
      <span class="small muted">${esc([addRisk && clinicalRiskMetadata(item), clinicalDate(item.date, true)].filter(Boolean).join(' · '))}</span></span>${icon('right')}`,
      'clinical-jump:' + item.id, 'quiet chart-record-button',
      item === selected ? 'aria-current="true"' : '')}</li>`).join('')}</ul>`;
  return `<section class="chart-section-panel panel" aria-labelledby="clinical-section-title">
    <div class="clinical-history-head">
      <h2 id="clinical-section-title" tabindex="-1">${chartSectionLabels[section]}</h2>
      ${selected && section !== 'dental' ? button('Volver a la lista', 'clinical-section-back', 'quiet small-button') : ''}
      ${!selected && addRisk ? button(icon('plus') + ' ' + addRisk, 'clinical-risk-new:' + section, 'primary small-button') : ''}
      ${!selected && background ? button(icon('plus') + ' ' + (section === 'clinicalProfile' && rows.length ? 'Editar ' : 'Registrar ') + background,
        'clinical-background-new:' + section, 'primary small-button') : ''}
      ${!selected && section === 'measurements' ? button(icon('plus') + ' Registrar medición', 'clinical-measurement-new', 'primary small-button') : ''}
      ${!selected && section === 'specialtyTemplates' && downloadedDentalTemplates().length
        ? button(icon('plus') + ' Nuevo registro', 'clinical-specialty-new', 'primary small-button') : ''}
    </div>
    ${!selected && section === 'specialtyTemplates' && !downloadedDentalTemplates().length
      ? '<p class="small muted">Descarga una plantilla en Configuración para crear registros.</p>' : ''}
    ${section === 'dental' ? dentalToothWorkspace(rows, chart, items)
      : section === 'measurements' ? (selected ? measurementDetail(selected, items) : measurementWorkspace(rows, chart))
      : selected ? chartSectionDetail(selected, items)
      : rows.length ? list : '<p class="clinical-empty muted">Sin registros disponibles en esta sección.</p>'}
  </section>`;
}
