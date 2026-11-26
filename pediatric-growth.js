const pediatricMetricKeys = ['weight', 'length', 'head_circumference'];
const pediatricGrowthMetrics = {
  weight: {tab: 'Peso', title: 'Peso para la edad', unit: 'kg', axis: 'Edad cronológica', step: 2},
  length: {tab: 'Longitud', title: 'Longitud para la edad', unit: 'cm', axis: 'Edad cronológica', step: 10},
  head_circumference: {tab: 'Perímetro cefálico', title: 'Perímetro cefálico para la edad', unit: 'cm', axis: 'Edad cronológica', step: 5},
  weightForLength: {tab: 'Peso / longitud', title: 'Peso para la longitud', unit: 'kg', axis: 'Longitud en decúbito', step: 2},
};
const growthNumber = new Intl.NumberFormat('es-VE', {maximumFractionDigits: 4});
const growthMonthDays = 365.25 / 12;
const growthChart = {width: 720, height: 268, left: 58, right: 678, top: 15, bottom: 234};

function growthAgeDays(birth, measured) {
  const day = measured?.slice(0, 10);
  if (!validDate(birth) || !validDate(day) || day < birth) return null;
  return (Date.parse(day) - Date.parse(birth)) / 86400000;
}

function growthReadings(person, items, kind) {
  const paired = kind === 'weightForLength';
  const matches = items.filter(item => item.section === 'measurements' && item.kind === (paired ? 'weight' : kind));
  const lengths = paired ? items.filter(item => item.section === 'measurements' && item.kind === 'length') : [];
  return matches.map(item => {
    const age = growthAgeDays(person.birthDate, item.date);
    // The two readings refer to the same recorded measurement time.
    const sameReadingTime = entry => entry.date === item.date && entry.date.length > 10 &&
      (entry.encounterId || '') === (item.encounterId || '');
    const pair = paired ? lengths.filter(sameReadingTime) : [];
    const length = pair.length === 1 && matches.filter(sameReadingTime).length === 1 ? pair[0] : null;
    return {item, age, length, x: paired ? (length ? Number(length.value) : null) : age, value: Number(item.value)};
  });
}

function growthAvailability(point, reference, paired) {
  if (point.age === null) return 'Edad en la toma sin verificar';
  if (point.age > 730) return 'Fuera del intervalo de edad';
  if (paired && !point.length) return 'Sin longitud para la misma toma';
  if (!reference?.length) return 'Sin referencia para el perfil';
  if (!Number.isFinite(point.value) || point.value <= 0 || !Number.isFinite(point.x)) return 'Medición sin verificar';
  if (point.x < reference[0][0] || point.x > reference.at(-1)[0]) return 'Fuera del intervalo de longitud';
  return '';
}

function growthReferenceAt(reference, x) {
  const nextIndex = reference.findIndex(row => row[0] >= x);
  const next = reference[nextIndex];
  if (next[0] === x) return next;
  const previous = reference[nextIndex - 1];
  const fraction = (x - previous[0]) / (next[0] - previous[0]);
  return [x, ...previous.slice(1).map((value, i) => value + (next[i + 1] - value) * fraction)];
}

function growthComparison(point, reference, unit) {
  const [, low, median, high] = growthReferenceAt(reference, point.x);
  const value = point.value;
  let position = 'Por encima de +2 DE';
  if (value < low) position = 'Por debajo de −2 DE';
  else if (value === low) position = 'En −2 DE';
  else if (value < median) position = 'Entre −2 DE y la mediana';
  else if (value === median) position = 'En la mediana';
  else if (value < high) position = 'Entre la mediana y +2 DE';
  else if (value === high) position = 'En +2 DE';
  return {
    position,
    median: 'Mediana: ' + growthNumber.format(median) + ' ' + unit,
    band: '−2 a +2 DE: ' + growthNumber.format(low) + '–' + growthNumber.format(high) + ' ' + unit,
  };
}

function growthLink(label, item, classes = 'quiet small-button') {
  return button(esc(label), 'clinical-pediatric-reading:' + item.id, classes);
}

function pediatricGrowthPanel(person, items, chart) {
  const kind = chart.pediatricMetric || 'weight';
  const metric = pediatricGrowthMetrics[kind];
  const paired = kind === 'weightForLength';
  const sex = items.find(item => item.section === 'clinicalProfile')?.sexAtBirth;
  const reference = whoGrowthReference[kind][sex];
  const readings = growthReadings(person, items, kind).map(point => {
    const unavailable = growthAvailability(point, reference, paired);
    return {...point, unavailable, comparison: unavailable ? null : growthComparison(point, reference, metric.unit)};
  });
  const points = readings.filter(point => point.comparison).reverse();
  const current = readings[0];
  const previous = readings[1];
  const change = current && previous && !paired ? current.value - previous.value : null;
  const lastAge = Math.max(0, ...points.map(point => point.age));
  const ageMonths = lastAge <= 183 ? 6 : lastAge <= 365 ? 12 : 24;
  const reason = reference?.length ? 'Registra una toma dentro del intervalo para compararla con la referencia.'
    : 'La comparación requiere el sexo al nacer registrado en el perfil clínico.';
  return `<section class="panel pediatric-growth" aria-labelledby="pediatric-growth-title">
    <header class="pediatric-growth-header">
      <h3 id="pediatric-growth-title" tabindex="-1">Crecimiento</h3>
      <a class="pediatric-source small" href="https://www.who.int/tools/child-growth-standards/standards"
        target="_blank" rel="noreferrer">Estándares de la OMS ${icon('right')}</a>
    </header>
    <div class="clinical-filter pediatric-tabs" role="group" aria-label="Indicador de crecimiento">
      ${Object.entries(pediatricGrowthMetrics).map(([key, item]) => button(item.tab,
        'clinical-pediatric-metric:' + key, 'quiet small-button', `aria-pressed="${key === kind}"`)).join('')}
    </div>
    <div class="pediatric-growth-heading">
      <div><h4>${metric.title}</h4>
        <p class="small muted">${reference?.length ? 'Referencia OMS · ' + chartKnownSex[sex] +
          ' · ' + (paired ? '45–110 cm' : 'Nacimiento a ' + ageMonths + ' meses') : 'Referencia OMS sin seleccionar'}</p></div>
      ${current ? `<div class="pediatric-current">
        <strong>${growthNumber.format(current.value)} <small>${metric.unit}</small></strong>
        <span class="small muted">${esc(clinicalKnownDate(current.item.date))}
          ${change === null ? '' : ' · ' + (change > 0 ? '+' : '') + growthNumber.format(Math.round(change * 10000) / 10000) + ' ' + metric.unit + ' desde la toma anterior'}</span>
      </div>` : ''}
    </div>
    ${reference?.length ? growthPlot(metric, reference, points, paired, ageMonths) : ''}
    ${!points.length ? `<p class="pediatric-growth-message small muted">${esc(reason)}</p>` : ''}
    ${readings.length ? `<details class="pediatric-readings">
      <summary>Comparar tomas con la OMS <span>${readings.length}</span></summary>
      <div class="pediatric-table-wrap" tabindex="0" role="region" aria-labelledby="pediatric-readings-caption">
        <table class="measurement-table"><caption class="sr-only" id="pediatric-readings-caption">Comparación OMS · ${metric.title}</caption>
          <thead><tr><th scope="col"><span class="growth-wide-label">Fecha de la toma</span><span class="growth-phone-reading">Toma</span></th>
            <th scope="col" class="growth-wide-column">Edad</th>
            <th scope="col" class="growth-wide-column">${metric.unit === 'kg' ? 'Peso' : metric.tab} (${metric.unit})</th>
            ${paired ? '<th scope="col" class="growth-wide-column">Longitud (cm)</th>' : ''}<th scope="col">Comparación OMS</th></tr></thead>
          <tbody>${readings.map(point => {
            const age = point.age === null ? 'Sin verificar' : point.age + ' días';
            const value = growthNumber.format(point.value);
            const lengthLink = point.length ? growthLink(growthNumber.format(point.x) + ' cm', point.length) : 'Sin toma vinculada';
            return `<tr><th scope="row">
              <strong class="growth-phone-reading">${value} ${metric.unit}</strong>
              ${growthLink(clinicalDate(point.item.date, true), point.item, 'quiet small-button growth-reading-date')}
              <span class="growth-phone-reading small muted">Edad: ${age}</span>
              ${paired ? `<span class="growth-phone-reading small">Longitud: ${lengthLink}</span>` : ''}
            </th>
            <td class="growth-wide-column">${age}</td><td class="growth-wide-column">${value}</td>
            ${paired ? '<td class="growth-wide-column">' + lengthLink + '</td>' : ''}
            <td class="pediatric-comparison">${point.comparison ? `<strong>${point.comparison.position}</strong>
              <span class="small muted">${point.comparison.median} · ${point.comparison.band}</span>` : point.unavailable}</td></tr>`;
          }).join('')}</tbody>
        </table>
      </div>
    </details>` : '<p class="pediatric-growth-message small muted">Sin tomas registradas para este indicador.</p>'}
  </section>`;
}

function growthPlot(metric, reference, points, paired, ageMonths) {
  const {width, height, left, right, top, bottom} = growthChart;
  const minX = paired ? reference[0][0] : 0;
  const maxX = paired ? reference.at(-1)[0] : Math.min(730, Math.ceil(ageMonths * growthMonthDays));
  const rows = reference.filter(row => row[0] < maxX);
  rows.push(growthReferenceAt(reference, maxX));
  const low = Math.min(...rows.map(row => row[1]), ...points.map(point => point.value));
  const high = Math.max(...rows.map(row => row[3]), ...points.map(point => point.value));
  const tickStep = Math.max(metric.step, Math.ceil((high - low) / (6 * metric.step)) * metric.step);
  const minY = Math.floor(low / tickStep) * tickStep;
  const maxY = Math.ceil(high / tickStep) * tickStep;
  const scaleX = value => left + (value - minX) / (maxX - minX) * (right - left);
  const scaleY = value => bottom - (value - minY) / (maxY - minY) * (bottom - top);
  const xy = (x, y) => scaleX(x).toFixed(2) + ',' + scaleY(y).toFixed(2);
  const yTicks = Array.from({length: (maxY - minY) / tickStep + 1}, (_, i) => minY + i * tickStep);
  const xLabels = paired ? [45, 55, 65, 75, 85, 95, 105, 110]
    : Array.from({length: 7}, (_, i) => i * ageMonths / 6);
  return `<figure class="pediatric-figure" aria-label="${metric.title}: tomas del paciente y curvas OMS">
    <div class="pediatric-plot">
      <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" aria-hidden="true">
        ${yTicks.map(value => `<line class="growth-grid" x1="${left}" x2="${right}" y1="${scaleY(value)}" y2="${scaleY(value)}"/>
          <text class="growth-axis" x="${left - 12}" y="${scaleY(value)}" dy=".35em" text-anchor="end">${value}</text>`).join('')}
        ${xLabels.map(label => {
          const x = scaleX(paired ? label : Math.min(maxX, label * growthMonthDays));
          return `<line class="growth-grid" x1="${x}" x2="${x}" y1="${top}" y2="${bottom}"/>
            <text class="growth-axis" x="${x}" y="${bottom + 23}" text-anchor="middle">${label}</text>`;
        }).join('')}
        <polygon class="growth-band" points="${[...rows.map(row => xy(row[0], row[3])),
          ...rows.toReversed().map(row => xy(row[0], row[1]))].join(' ')}"/>
        ${[1, 2, 3].map((column, i) => `<polyline class="growth-reference${i === 1 ? ' growth-median' : ''}"
          points="${rows.map(row => xy(row[0], row[column])).join(' ')}"/>
          <text class="growth-axis growth-curve-label" x="${right + 8}" y="${scaleY(rows.at(-1)[column])}" dy=".35em">${['−2 DE', '0', '+2 DE'][i]}</text>`).join('')}
        ${!paired && points.length > 1 ? `<polyline class="growth-trend" points="${points.map(point => xy(point.x, point.value)).join(' ')}"/>` : ''}
      </svg>
      ${points.map((point, index) => {
        const label = [clinicalDate(point.item.date, true), growthNumber.format(point.value) + ' ' + metric.unit,
          point.comparison.position, point.comparison.median].join(' · ');
        return button('<span aria-hidden="true"></span>', 'clinical-pediatric-reading:' + point.item.id,
          'growth-point' + (index === points.length - 1 ? ' latest' : ''),
          `style="--point-x:${scaleX(point.x) / width * 100}%;--point-y:${scaleY(point.value) / height * 100}%"
          aria-label="Ver toma: ${esc(label)}" title="${esc(label)}"`);
      }).join('')}
    </div>
    <figcaption>
      <span>${metric.axis} (${paired ? 'cm' : 'meses'})</span>
      <span class="growth-legend"><i aria-hidden="true"></i> Paciente</span>
      <span class="growth-legend reference"><i aria-hidden="true"></i> OMS · mediana y ±2 DE</span>
    </figcaption>
  </figure>`;
}
