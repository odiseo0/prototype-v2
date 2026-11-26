'use strict';

const calendarViews = {day: 'Día', week: 'Semana', month: 'Mes'};
const calendarWeek = date => Array.from({length: 7}, (_, day) => shift(monday(date), day));
const sortedVisits = visits => visits.slice().sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
const calendarTone = visit => state.conflict?.id === visit.id ? 'amber' : toneByStatus[visit.status] || 'neutral';
const calendarStatus = visit => state.conflict?.id === visit.id ? 'Revisar horario' : visit.status;

function moveAgendaDate(date, direction) {
  if (state.agendaView === 'day') return shift(date, direction);
  if (state.agendaView === 'week') return shift(date, 7 * direction);
  const base = dateObject(date);
  const month = base.getUTCMonth() + direction;
  const days = new Date(Date.UTC(base.getUTCFullYear(), month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(base.getUTCFullYear(), month, Math.min(base.getUTCDate(), days))).toISOString().slice(0, 10);
}

function agendaDateLabel() {
  if (state.agendaView === 'day') return titleCase(longDate(state.date));
  if (state.agendaView === 'month') return titleCase(dateFormat(state.date, {month: 'long', year: 'numeric'}));
  const dates = calendarWeek(state.date);
  return `${shortDate(dates[0])} – ${dateFormat(dates[6], {day: 'numeric', month: 'short', year: 'numeric'})}`;
}

function calendarVisitLabel(visit) {
  return `${patientById(visit.patient).name}, ${longDate(visit.date)}, ${displayClock(visit.start)} a ${displayClock(visit.end)}, ${visit.service}, ${calendarStatus(visit)}. Ver detalle de la cita.`;
}

function placeWeekItems(items) {
  const lanes = [];
  let group = [];
  let groupEnd = '';
  let maxColumns = 1;
  const placed = [];
  const saveGroup = () => {
    maxColumns = Math.max(maxColumns, lanes.length);
    for (const item of group) placed.push({...item, single: lanes.length === 1});
  };

  for (const item of sortedVisits(items)) {
    if (item.start >= groupEnd) {
      saveGroup();
      lanes.length = 0;
      group = [];
      groupEnd = item.end;
    }
    const reusable = lanes.findIndex(end => end <= item.start);
    const lane = reusable === -1 ? lanes.length : reusable;
    lanes[lane] = item.end;
    group.push({...item, lane});
    if (item.end > groupEnd) groupEnd = item.end;
  }
  saveGroup();
  return {placed, maxColumns};
}

function weekRange(dates, visits) {
  const times = dates.flatMap(date => windowsFor(date).concat(blockedTimes(date))).concat(visits);
  const from = Math.min(540, ...times.map(item => minute(item.start)));
  const to = Math.max(1020, ...times.map(item => minute(item.end)));
  return {from: Math.floor(from / 60) * 60, to: Math.ceil(to / 60) * 60};
}

function gridTime(start, end, origin) {
  return `grid-row:${minute(start) - origin + 1}/${minute(end) - origin + 1}`;
}

function weekClosedBands(date, from, to) {
  let cursor = from;
  const closed = [];
  const windows = windowsFor(date);
  for (const entry of windows) {
    const start = minute(entry.start);
    if (cursor < start) closed.push({start: formatMinute(cursor), end: entry.start});
    cursor = minute(entry.end);
  }
  if (cursor < to) closed.push({start: formatMinute(cursor), end: formatMinute(to)});
  return closed.map(entry => `<div class="week-closed" style="${gridTime(entry.start, entry.end, from)}"><span>${windows.length ? 'Fuera de horario' : 'Cerrado'}</span></div>`).join('') +
    blockedTimes(date).map(entry => `<div class="week-closed week-blocked" style="${gridTime(entry.start, entry.end, from)}"><span>Bloqueo</span></div>`).join('');
}

function weekColumn(date, visits, {from, to}) {
  const shortestService = Math.min(...activeServices().map(serviceMinutes));
  const free = bookingAllowed() ? availableIntervals(date).filter(slot => minute(slot.end) - minute(slot.start) >= shortestService) : [];
  const {placed, maxColumns} = placeWeekItems(visits.map(visit => ({...visit, kind: 'visit'})).concat(free));
  const events = placed.map(item => {
    const layout = `${gridTime(item.start, item.end, from)};grid-column:${item.single ? '1/-1' : item.lane + 1}`;
    const duration = minute(item.end) - minute(item.start);
    if (item.kind !== 'visit') {
      return `<button type="button" class="week-slot" style="${layout}" data-act="calendar-slot:${date}:${item.start}:${item.end}" aria-label="Reservar el ${longDate(date)} de ${displayClock(item.start)} a ${displayClock(item.end)}">
        <span class="od-truncate">${icon('plus')} Libre</span><span class="od-truncate">${displayClock(item.start)}</span></button>`;
    }
    const patient = patientById(item.patient);
    const label = esc(calendarVisitLabel(item));
    const timing = duration >= 25 ? `<span class="event-duration od-truncate">${fromTo(item)}</span>` : '';
    return `<button type="button" class="week-appointment" style="${layout}" data-tone="${calendarTone(item)}" data-act="appointment:${esc(item.id)}" aria-haspopup="dialog" aria-label="${label}" title="${label}">
      <span class="week-card-name od-truncate">${duration < 25 ? item.start + ' ' : ''}${esc(patient.name)}</span>${timing}
      ${duration >= 45 ? `<span class="event-duration od-truncate">${esc(calendarStatus(item))}</span>` : ''}</button>`;
  }).join('');
  return `<div class="week-column" data-day="${date}" style="--day-columns:${maxColumns}" role="group" aria-label="${longDate(date)}">
    ${weekClosedBands(date, from, to)}${events}</div>`;
}

function weekCalendar() {
  const dates = calendarWeek(state.date);
  const visits = state.appointments.filter(visit => dates.includes(visit.date) && visitFilter(visit));
  if (phoneLayout.matches) return phoneWeekCalendar(dates, visits);
  const range = weekRange(dates, visits);
  const hours = Array.from({length: (range.to - range.from) / 60}, (_, index) => {
    const offset = index * 60;
    return `<time class="week-hour" datetime="${formatMinute(range.from + offset)}" style="grid-row:${offset + 1}/span 60">${displayClock(formatMinute(range.from + offset))}</time>`;
  }).join('');
  const headers = dates.map(date => `<button type="button" class="week-heading" data-act="calendar-day:${date}" aria-label="Abrir agenda del ${longDate(date)}"${date === TODAY ? ' aria-current="date"' : ''}${date === state.date ? ' data-selected' : ''}>
    <span class="small">${titleCase(dateFormat(date, {weekday: 'short'})).replace('.', '')}</span><strong>${Number(date.slice(-2))}</strong></button>`).join('');
  return `<div class="week-scroll" role="region" aria-label="Agenda semanal" tabindex="0">
    <div class="week-board" style="--week-minutes:${range.to - range.from}">
      <div class="week-corner small">Hora</div>${headers}<div class="week-axis" aria-hidden="true">${hours}</div>
      ${dates.map(date => weekColumn(date, visits.filter(visit => visit.date === date), range)).join('')}
    </div></div>`;
}

function phoneWeekCalendar(dates, visits) {
  const days = dates.map(date => {
    const count = visits.filter(visit => visit.date === date).length;
    const day = dateFormat(date, {weekday: 'short'}).replace('.', '');
    const label = longDate(date) + ' · ' + count + (count === 1 ? ' cita' : ' citas');
    return button(`<span>${esc(day)}</span><strong>${Number(date.slice(-2))}</strong>
      <span class="phone-week-count">${count || ''}</span>`, 'week-select-day:' + date, 'quiet phone-week-day',
      `aria-label="${esc(label)}" aria-pressed="${date === state.date}"${date === TODAY ? ' aria-current="date"' : ''}`);
  }).join('');
  return `<section class="phone-week" aria-labelledby="phone-week-title">
    <div class="phone-week-days" role="group" aria-label="Días de la semana">${days}</div>
    <h2 id="phone-week-title">${esc(titleCase(longDate(state.date)))}</h2>
    ${timeline()}
  </section>`;
}

function revealCalendarDate() {
  const viewport = $('.week-scroll');
  const selected = $('.week-heading[data-selected]');
  if (!viewport || !selected || viewport.scrollWidth <= viewport.clientWidth) return;
  const bounds = viewport.getBoundingClientRect();
  const heading = selected.getBoundingClientRect();
  const timeGutter = $('.week-corner', viewport).offsetWidth;
  if (heading.left < bounds.left + timeGutter || heading.right > bounds.right) {
    viewport.scrollLeft += heading.left - bounds.left - timeGutter;
  }
}

function monthCalendar() {
  const month = state.date.slice(0, 7);
  const first = month + '-01';
  const firstCell = monday(first);
  const daysBefore = Math.round((dateObject(first) - dateObject(firstCell)) / 86400000);
  const firstDate = dateObject(first);
  const daysInMonth = new Date(Date.UTC(firstDate.getUTCFullYear(), firstDate.getUTCMonth() + 1, 0)).getUTCDate();
  const shown = 7 * Math.ceil((daysBefore + daysInMonth) / 7);
  const weekdays = calendarWeek(first).map(date => `<div class="month-weekday">
    <span class="small">${titleCase(dateFormat(date, {weekday: 'short'})).replace('.', '')}</span></div>`).join('');
  const cells = Array.from({length: shown}, (_, index) => {
    const date = shift(firstCell, index);
    const visits = sortedVisits(state.appointments.filter(visit => visit.date === date && visitFilter(visit)));
    const dayLabel = `${longDate(date)}, ${visits.length} ${visits.length === 1 ? 'cita' : 'citas'}. Abrir agenda del día.`;
    const extra = visits.length > 2 ? button('Ver ' + (visits.length - 2) + ' más', 'calendar-day:' + date, 'quiet small-button month-more') : '';
    const events = visits.slice(0, 2).map(visit => {
      const patient = patientById(visit.patient);
      const label = esc(calendarVisitLabel(visit));
      return `<li><button type="button" class="month-appointment" data-tone="${calendarTone(visit)}" data-act="appointment:${esc(visit.id)}" aria-haspopup="dialog" aria-label="${label}" title="${label}">
        <time datetime="${visit.start}">${displayClock(visit.start)}</time><span class="od-truncate">${esc(patient.name)}</span></button></li>`;
    }).join('');
    const isClosed = !windowsFor(date).length;
    const classes = ['month-cell', date.startsWith(month) ? '' : 'out-month', date === state.date ? 'selected-day' : ''].filter(Boolean).join(' ');
    return `<div class="${classes}">
      <button type="button" class="month-date" data-act="calendar-day:${date}" aria-label="${esc(dayLabel)}"${date === TODAY ? ' aria-current="date"' : ''}>
        <strong>${Number(date.slice(-2))}</strong>${visits.length ? `<span class="month-count" aria-hidden="true">${visits.length}</span>` : ''}</button>
      ${events ? `<ul class="month-events">${events}</ul>${extra}` : isClosed ? '<small class="month-closed">Cerrado</small>' : ''}
    </div>`;
  }).join('');
  return `<div class="month-board" role="group" aria-label="Calendario mensual">${weekdays}${cells}</div>`;
}
