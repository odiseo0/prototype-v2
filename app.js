'use strict';

const $ = (selector, root = document) => root.querySelector(selector);
const phoneLayout = matchMedia('(max-width: 44rem)');
const phoneTabScroll = new Map();
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));
const icon = name => `<svg class="od-icon" viewBox="0 0 256 256" aria-hidden="true" focusable="false">${glyphs[name] || ''}</svg>`;
const esc = escapeHTML;
const titleCase = text => text.charAt(0).toUpperCase() + text.slice(1);
const dateObject = value => new Date(value + 'T12:00:00Z');
const dateFormat = (value, options) => new Intl.DateTimeFormat('es-VE', {...options, timeZone: 'UTC'}).format(dateObject(value));
const longDate = value => dateFormat(value, {weekday: 'long', day: 'numeric', month: 'long'});
const shortDate = value => dateFormat(value, {day: 'numeric', month: 'short'});
const formatMinute = value => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
const minute = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(+dateObject(value));
const validTime = value => /^\d{2}:\d{2}$/.test(value) && minute(value) < 1440;
const shift = (value, days) => {
  const date = dateObject(value);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const monday = value => shift(value, -((dateObject(value).getUTCDay() + 6) % 7));
const term = value => String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
const fromTo = ({start, end}) => `${displayClock(start)} – ${displayClock(end)}`;
const toneByStatus = {Confirmada: 'green', Programada: 'blue', Atendida: 'neutral', Cancelada: 'red', Ausencia: 'amber'};
const closedStatuses = new Set(['Atendida', 'Cancelada', 'Ausencia']);
// The appointment example uses a fixed local date and time so both states can be tried.
const appointmentDemoTime = Date.parse(TODAY + 'T10:35:00Z');
const noShowGraceMinutes = 15;
const appointmentStartTime = visit => Date.parse(visit.date + 'T' + visit.start + ':00Z');
const appointmentHasStarted = visit => appointmentStartTime(visit) <= appointmentDemoTime;
const canConfirmAppointment = visit => visit?.status === 'Programada';
const canMarkNoShow = visit => Boolean(visit && !closedStatuses.has(visit.status) &&
  appointmentStartTime(visit) + noShowGraceMinutes * 60_000 <= appointmentDemoTime);
const views = {agenda: 'Agenda', pacientes: 'Pacientes', configuracion: 'Configuración'};
function routeFromHash() {
  const [section, query] = location.hash.slice(1).split('?');
  const page = Object.hasOwn(views, section) ? section : 'agenda';
  const patientId = page === 'pacientes' ? new URLSearchParams(query).get('paciente') : null;
  return {page, patientId};
}
const patientRecordHref = id => '#pacientes?paciente=' + encodeURIComponent(id);
const state = {
  ...routeFromHash(),
  date: TODAY,
  agendaView: 'day',
  selectedVisit: null,
  patientTab: 'summary',
  patientHistoryPage: 1,
  patientSearch: '',
  patientFilter: 'all',
  patientPage: 1,
  agendaFilter: 'active',
  role: 'owner',
  settingsTab: 'account',
  patients: structuredClone(demoPatients),
  contacts: structuredClone(demoContacts),
  appointments: structuredClone(demoVisits.filter(visit => !visit.professionalId || visit.professionalId === 'elena')),
  clinical: structuredClone(demoClinical),
  services: structuredClone(demoServices),
  account: {practice: 'Consulta de Elena Arias', clinician: 'Dra. Elena Arias', specialty: 'Medicina general',
    site: 'Centro Médico Los Olivos', room: 'Consultorio 204', street: '', city: 'Caracas', region: 'Distrito Capital', country: 'Venezuela'},
  hourFormat: readHourFormat(),
  scheduleSequence: 0,
  scheduleRules: [{id: 'base-rule', from: '2026-01-01', to: '', days: ['1', '2', '3', '4', '5'],
    intervals: [{start: '09:00', end: '12:00'}, {start: '14:00', end: '17:00'}]}],
  exceptions: [{id: 'base-exception', date: '2026-10-26', kind: 'closed', label: 'Mantenimiento del consultorio'}],
  scheduleBlocks: [{id: 'base-block', kind: 'block', date: TODAY, start: '16:00', end: '16:30', scope: 'account', label: 'Bloqueo de agenda'}],
  settingsAccess: createSettingsAccess(),
  downloadedTemplateVersions: readDownloadedDentalTemplates(),
  conflict: {id: 'a3', date: TODAY, start: '11:00', end: '11:30'},
};

const patientById = id => state.patients.find(patient => patient.id === id);
const visitById = id => state.appointments.find(visit => visit.id === id);
const owner = () => state.role === 'owner';
const phone = person => person?.phoneNumber ? [person.phoneCode, person.phoneNumber].filter(Boolean).join(' ') : '';
const displayPlace = () => [state.account.site, state.account.room].filter(Boolean).join(' · ');
const appointmentPlace = visit => visit.place || originalPlace;
const originalPlace = displayPlace();
const activeServices = () => state.services.filter(serviceIsOffered);
const liveVisits = date => state.appointments.filter(visit => visit.date === date && visit.status !== 'Cancelada');
const currentName = () => owner() || state.role === 'offline' ? state.account.clinician
  : state.role === 'reader' ? 'Dra. Valeria León' : (currentAssistant()?.name || 'Lucía Torres');
const bookingAllowed = () => activeServices().length > 0;

const button = (label, action, classes = '', attrs = '') =>
  `<button type="button" class="button ${classes}" data-act="${esc(action)}" ${attrs}>${label}</button>`;
const iconButton = (glyph, label, action, classes = '') => button(icon(glyph), action, `quiet icon ${classes}`, `aria-label="${esc(label)}" title="${esc(label)}"`);
const pageLink = (label, page, classes = '') => `<a class="${classes}" href="#${page}" data-view="${page}">${label}</a>`;
const badge = (label, tone = toneByStatus[label] || 'neutral') => `<span class="badge" data-tone="${tone}">${esc(label)}</span>`;
const contactFor = id => state.contacts.find(contact => contact.id === id && contact.active !== false);
const contactOf = patient => (patient.responsibleIds || []).map(contactFor).find(contact => phone(contact));
const contactValue = patient => phone(patient) || phone(contactOf(patient)) || 'Sin teléfono';
function ageOn(birth, date) {
  if (!validDate(birth) || !validDate(date) || birth > date) return null;
  return Number(date.slice(0, 4)) - Number(birth.slice(0, 4)) - Number(date.slice(5) < birth.slice(5));
}
function minorOn(birth, date) {
  const age = ageOn(birth, date);
  return age !== null && age < 18;
}
const avatar = (person, large = false) => {
  const name = person.name.replace(/^Dra?\. /, '');
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('');
  const tone = [...person.id].reduce((sum, char) => sum + char.codePointAt(0), 0) % 5;
  return `<span class="avatar${large ? ' avatar-large' : ''}" data-tone="${tone}" aria-hidden="true">${esc(initials)}</span>`;
};
const fact = (label, value, glyph) => `<div><dt>${glyph ? icon(glyph) : ''}${label}</dt><dd>${esc(value)}</dd></div>`;
const empty = (title, body, action = '') => `<div class="empty"><h3>${title}</h3><p class="muted">${body}</p>${action}</div>`;
const pageTitle = (title, subtitle = '', actions = '') =>
  `<header class="page-title"><div><h1 id="page-title" tabindex="-1">${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${actions}</header>`;

const phoneMenuLabels = {create: 'Crear', profile: 'Perfil'};

function phoneMenuItems(menu) {
  const item = (label, glyph, action, attrs = '') =>
    button(icon(glyph) + `<span>${label}</span>`, action, 'quiet directory-menu-option', attrs);
  return menu === 'create'
    ? item('Nueva cita', 'calendar', 'phone-create:cita', bookingAllowed() ? '' : 'disabled') +
      item('Nuevo paciente', 'people', 'phone-create:paciente')
    : item('Configuración', 'settings', 'phone-settings') +
      item('Cambiar vista de usuario', 'people', 'role');
}

function phoneMenu(menu, trigger, classes, name = phoneMenuLabels[menu]) {
  const id = 'phone-' + menu + '-options';
  return typeof HTMLElement.prototype.showPopover === 'function'
    ? actionPopover(id, name, trigger, phoneMenuItems(menu), classes)
    : button(trigger, 'phone-menu:' + menu, classes, `aria-label="${esc(name)}" aria-haspopup="dialog"`);
}

function renderShell() {
  document.documentElement.dataset.hourFormat = state.hourFormat;
  $('#practice-name').textContent = state.account.practice;
  const navItem = (page, glyph) =>
    `<a class="nav-link" href="#${page}" data-view="${page}"${state.page === page ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${views[page]}</span></a>`;
  const phone = phoneLayout.matches;
  $('#navigation').innerHTML = navItem('agenda', 'calendar') + navItem('pacientes', 'people') +
    (phone ? '' : '<div class="nav-separator" aria-hidden="true"></div>' + navItem('configuracion', 'settings'));
  $('#phone-create').innerHTML = phone ? phoneMenu('create',
    `<span class="phone-create-symbol">${icon('plus')}</span><span>Crear</span>`, 'quiet phone-create-button') : '';
  const name = currentName();
  const shortName = name.replace(/^Dr(?:a)?\.\s+/i, '');
  const role = chartRoleLabels[state.role];
  const profileAvatar = avatar({id: state.role, name});
  $('#identity').innerHTML = phone
    ? phoneMenu('profile', profileAvatar + icon('down'), 'quiet identity-button', 'Perfil de ' + shortName + ' · ' + role)
    : button(profileAvatar + `<span class="identity-copy"><span class="od-truncate">${esc(shortName)}</span>
        <span class="small quiet-text od-truncate">${esc(role)}</span></span>` + icon('down'),
      'role', 'quiet identity-button', `aria-label="${esc(shortName)}. ${esc(role)}. Cambiar vista de usuario"`
    ) + '<small class="sample-label">Datos ficticios</small>';
  const record = state.page === 'pacientes' && state.patientId ? patientById(state.patientId) : null;
  const crumb = record ? pageLink('Pacientes', 'pacientes') + ' <span aria-hidden="true">/</span> <strong>Ficha</strong>' : `<strong>${views[state.page]}</strong>`;
  $('#utility').innerHTML = `<div class="breadcrumbs"><span>Consulta</span><span aria-hidden="true">/</span>${crumb}</div>
    <div class="utility-actions">${button(icon('search') + '<span>Buscar paciente</span><kbd class="search-shortcut">Ctrl K</kbd>',
      'global-search', 'quiet small-button', 'aria-label="Buscar paciente"')}</div>`;
}

function render(focusKey = '') {
  renderShell();
  const screen = {agenda: agenda, pacientes: patientsPage, configuracion: settingsPage};
  $('#screen').innerHTML = screen[state.page]();
  trimChartActions();
  document.title = views[state.page] + ' · Nightingale';
  if (focusKey === 'title') $('#page-title')?.focus();
  else if (focusKey) {
    const target = Array.from(document.querySelectorAll('[data-act]')).find(control => control.dataset.act === focusKey);
    if (target) target.focus({preventScroll: true});
    else $('#page-title')?.focus({preventScroll: true});
  }
}

function showPage(page, {patientId = null, tab = 'summary', restorePhoneTab = false} = {}) {
  if (clinicalDraft) return leaveClinicalEditor(() => showPage(page, {patientId, tab, restorePhoneTab}));
  if (phoneLayout.matches && page !== state.page) phoneTabScroll.set(state.page, window.scrollY);
  state.page = page;
  if (page === 'pacientes') {
    if (state.patientId !== patientId) state.patientHistoryPage = 1;
    state.patientId = patientId;
    state.patientTab = canReadClinicalChart() ? tab : 'summary';
  }
  const hash = page === 'pacientes' && patientId ? patientRecordHref(patientId) : '#' + page;
  try {
    if (location.hash !== hash) history.pushState(null, '', hash);
  } catch {
    // The preview can block URL changes. The interface uses its own page state.
  }
  render(restorePhoneTab ? '' : 'title');
  if (restorePhoneTab) {
    window.scrollTo(0, phoneTabScroll.get(page) ?? 0);
    $('#navigation [aria-current="page"]')?.focus({preventScroll: true});
  }
}

function windowsFor(date) {
  return settingsWindowsFor(date);
}

function blockedTimes(date) {
  return state.scheduleBlocks.filter(item => item.date === date);
}

function availableIntervals(date, excludeVisit = '') {
  const occupied = liveVisits(date).filter(visit => visit.id !== excludeVisit).concat(blockedTimes(date))
    .sort((a, b) => a.start.localeCompare(b.start));
  return windowsFor(date).flatMap(window => {
    const end = minute(window.end);
    let cursor = minute(window.start);
    const free = [];
    for (const item of occupied) {
      const start = minute(item.start);
      if (start >= end) break;
      const occupiedEnd = minute(item.end);
      if (occupiedEnd <= cursor) continue;
      if (start > cursor) free.push({start: formatMinute(cursor), end: formatMinute(start)});
      cursor = Math.max(cursor, occupiedEnd);
    }
    if (cursor < end) free.push({start: formatMinute(cursor), end: window.end});
    return free;
  });
}

function visitFilter(visit) {
  if (state.agendaFilter === 'active') return visit.status !== 'Cancelada';
  if (state.agendaFilter === 'all') return true;
  return visit.status === state.agendaFilter;
}

function agenda() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Caracas', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date()));
  const greeting = hour >= 5 && hour < 12 ? 'Buenos días' : hour >= 12 && hour < 19 ? 'Buenas tardes' : 'Buenas noches';
  const firstName = currentName().trim().replace(/^Dra?\.\s*/i, '').split(/\s+/, 1)[0];
  const newVisit = bookingAllowed() ? button(icon('plus') + ' Nueva cita', 'new-visit', 'primary') : '';
  const mode = state.agendaView;
  const scale = calendarViews[mode];
  const filters = [['active', 'Citas activas'], ['all', 'Todas'], ['Programada', 'Programadas'], ['Confirmada', 'Confirmadas'], ['Atendida', 'Atendidas'], ['Cancelada', 'Canceladas']];
  const viewSwitch = Object.entries(calendarViews).map(([value, label]) =>
    tabButton(label, value, mode, 'agenda-view')
  ).join('');
  const header = `<p class="agenda-greeting">${greeting}${firstName ? `, ${esc(firstName)}` : ''}</p>
  <header class="agenda-header">
    <div class="agenda-views" role="group" aria-label="Vista de agenda">${viewSwitch}</div>
    ${newVisit}
  </header>`;
  const dateLabel = mode === 'day' && state.date === TODAY
    ? 'Hoy, ' + longDate(state.date).replace(',', '')
    : agendaDateLabel().replace(',', '');
  const dateControls = `<div class="agenda-period" role="group" aria-label="Cambiar fecha">
    ${iconButton('left', scale + ' anterior', 'agenda-shift:-1', 'small-button')}
    ${iconButton('right', scale + ' siguiente', 'agenda-shift:1', 'small-button')}
    ${iconButton('calendar', 'Ir a una fecha', 'jump-date', 'small-button')}
    ${state.date === TODAY ? '' : button('Hoy', 'today', 'quiet small-button')}
  </div>`;

  if (mode !== 'day') {
    const filter = `<label class="small agenda-filter"><span class="sr-only">Filtrar citas por estado</span>
      <select id="agenda-filter">${filters.map(([value, label]) => option(value, label, value === state.agendaFilter)).join('')}</select></label>`;
    return header + `<div class="schedule-heading">
      <h1 id="page-title" tabindex="-1">${esc(dateLabel)}</h1>
      <div class="agenda-date-actions">${filter}${dateControls}</div>
    </div>${mode === 'week' ? weekCalendar() : monthCalendar()}`;
  }

  const activeFilter = filters.find(([value]) => value === state.agendaFilter);
  const filterSummary = state.agendaFilter !== 'active' && activeFilter
    ? button(esc(activeFilter[1]) + ' ' + icon('close'), 'reset-filter', 'quiet small-button', 'aria-label="Quitar filtro: ' + esc(activeFilter[1]) + '"')
    : '';
  return header + `<section class="schedule" aria-labelledby="page-title">
    <div class="schedule-heading">
      <div class="od-field">
        <h1 class="agenda-day-date" id="page-title" tabindex="-1">${esc(dateLabel)}</h1>
        ${filterSummary ? `<div class="schedule-meta">${filterSummary}</div>` : ''}
      </div>
      ${dateControls}
    </div>
    ${timeline()}
  </section>`;
}

function timeline() {
  const shown = state.appointments.filter(visit => visit.date === state.date && visitFilter(visit));
  const windows = windowsFor(state.date);
  if (!shown.length && state.agendaFilter !== 'active' && state.agendaFilter !== 'all') {
    return empty('No hay citas con este estado', 'Cambia el filtro para ver el resto de la agenda.', button('Ver citas activas', 'reset-filter'));
  }
  if (!shown.length && !windows.length) {
    const exception = state.exceptions.find(item => item.date === state.date);
    return empty('Consulta cerrada', exception ? esc(exception.label) : 'Este día queda fuera del horario de atención.');
  }
  const breaks = windows.slice(1).map((window, idx) => ({kind: 'break', start: windows[idx].end, end: window.start}))
    .filter(item => item.start !== item.end);
  const minDuration = Math.min(...activeServices().map(serviceMinutes));
  const slots = bookingAllowed() ? availableIntervals(state.date)
    .filter(slot => minute(slot.end) - minute(slot.start) >= minDuration).map(slot => ({...slot, kind: 'free'})) : [];
  const items = shown.map(visit => ({...visit, kind: 'visit'})).concat(slots, breaks, blockedTimes(state.date))
    .sort((a, b) => a.start.localeCompare(b.start) || (a.kind === 'visit' ? -1 : 1));
  if (!items.length) return empty('Día sin citas', 'No hay citas en la fecha elegida.');
  const rows = items.map(item => {
    let content;
    if (item.kind === 'visit') {
      const person = patientById(item.patient);
      const stateBadge = state.conflict?.id === item.id ? badge('Revisar horario', 'amber') : badge(item.status);
      content = `<button type="button" class="event${item.id === state.selectedVisit ? ' is-selected' : ''}" id="visit-${esc(item.id)}" data-act="appointment:${esc(item.id)}" aria-haspopup="dialog">
        ${avatar(person)}<span><span class="event-title">${esc(person.name)}</span><span class="event-meta small"><span>${esc(item.service)}</span><span>· Hasta ${displayClock(item.end)}</span></span></span>${stateBadge}
      </button>`;
    } else if (item.kind === 'free') {
      content = `<button type="button" class="slot" data-act="book-slot:${item.start}:${item.end}" aria-label="Reservar de ${displayClock(item.start)} a ${displayClock(item.end)}"><span>${icon('plus')} Horario libre</span><span class="from small od-nowrap">Hasta ${displayClock(item.end)}</span></button>`;
    } else {
      const label = item.kind === 'break' ? 'Fuera de horario' : item.scope === 'global' && !owner() ? 'Bloqueo de agenda' : item.label;
      content = `<div class="blocked"><span>${icon('clock')} ${esc(label || 'Bloqueo de agenda')}</span><span class="small">Hasta ${displayClock(item.end)}</span></div>`;
    }
    return `<li class="time-row"><time class="time-label" datetime="${item.start}">${displayClock(item.start)}</time>${content}</li>`;
  });
  return `<ol class="timeline" aria-label="Citas e intervalos por hora">${rows.join('')}</ol>`;
}

function selectDate(date, focusKey = '') {
  state.date = date;
  state.selectedVisit = null;
  render(focusKey);
  revealCalendarDate();
}

let dialogRestore = '';
let toastTimer;
const overlay = $('#dialog');

function openDialog(title, content, origin = '', focusTitle = false) {
  if (!overlay.open) dialogRestore = origin || document.activeElement?.dataset.act || '';
  const header = `<div class="dialog-head"><h2 id="dialog-title" tabindex="-1"${focusTitle ? ' autofocus' : ''}>${title}</h2>${iconButton('close', 'Cerrar', 'close-dialog')}</div>`;
  overlay.innerHTML = header + (typeof content === 'string' ? content : '');
  if (content instanceof HTMLElement) overlay.append(content);
  if (!overlay.open) overlay.showModal();
  else ($('[autofocus]', overlay) || $('#dialog-title')).focus();
}
function closeDialog() {
  if (overlay.open) overlay.close();
}
function toast(message) {
  clearTimeout(toastTimer);
  $('#announcement').textContent = message;
  const visible = $('#toast');
  visible.textContent = message;
  visible.hidden = false;
  toastTimer = setTimeout(() => { visible.hidden = true; }, 3800);
}
function formError(form, message, field = '') {
  const feedback = $('[data-error]', form);
  feedback.textContent = message;
  feedback.hidden = false;
  if (field) {
    const control = form.elements.namedItem(field);
    if (control instanceof HTMLElement) {
      control.setAttribute('aria-invalid', 'true');
      control.setAttribute('aria-describedby', feedback.id);
      control.focus();
      return;
    }
  }
  feedback.focus();
}
function draftForm(key, fields, save, cancel = 'Cancelar', focusCancel = false) {
  return `<form data-form="${key}" aria-labelledby="dialog-title"><div class="fields">${fields}</div>
    <p class="error" id="dialog-error" data-error role="alert" tabindex="-1" hidden></p>
    <div class="form-actions">${button(cancel, 'close-dialog', '', focusCancel ? 'autofocus' : '')}${button(save, 'save-dialog', 'primary')}</div></form>`;
}
function inputField(label, name, value = '', type = 'text', extra = '') {
  return `<label class="field"><span>${label}</span><input type="${type}" name="${name}" value="${esc(value)}" ${extra}></label>`;
}
function option(value, label, selected = false) {
  return `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(label)}</option>`;
}

function bookingScheduleFields({legend, date, start = '', end = '', focusDate = false}) {
  return `<fieldset class="booking-fields">
    <legend>${legend}</legend>
    ${inputField('Fecha', 'date', date, 'date', focusDate ? 'required autofocus' : 'required')}
    <div class="booking-availability">
      <p class="booking-suggestion-label small" id="suggested-times-label" hidden>Horas sugeridas</p>
      <div class="booking-time-options" data-suggested-times role="group" aria-labelledby="suggested-times-label" hidden></div>
      <p class="small muted" data-schedule-status role="status"></p>
    </div>
    <div class="field-pair">${inputField('Desde', 'start', start, 'time', 'required')}${inputField('Hasta', 'end', end, 'time', 'readonly')}</div>
    <p class="small booking-time-message" data-booking-time-message role="status" hidden></p>
  </fieldset>`;
}

function bookingDialog({start = '', end = '', patientId = null, date = state.date} = {}) {
  const services = activeServices();
  if (!services.length) return toast('Necesitas un servicio activo para agendar una cita.');
  const patients = state.patients.filter(person => person.completion === 'complete');
  const selectedService = services.find(service => minute(end) - minute(start) >= serviceMinutes(service)) || services[0];
  const duration = serviceMinutes(selectedService);
  const interval = availableIntervals(date)
    .find(slot => minute(slot.end) - minute(slot.start) >= duration);
  const from = start || interval?.start || '';
  const to = from && minute(from) + duration < 1440 ? formatMinute(minute(from) + duration) : '';
  const patient = patients.find(person => person.id === patientId);
  const fields = `<fieldset class="booking-fields">
    <legend>Datos de la cita</legend>
    ${bookingPatientPicker(patient, patients.length > 0)}
    <label class="field"><span>Servicio</span><select name="service"${patient ? ' autofocus' : ''}>
      ${services.map(service => option(service.id, service.name + ' · ' + serviceMinutes(service) + ' min', service.id === selectedService.id)).join('')}
    </select></label>
    ${owner() ? `<label class="field"><span>Motivo de la cita <small>(opcional)</small></span>
      <textarea class="booking-reason" name="reason" rows="2" maxlength="240"></textarea></label>` : ''}
  </fieldset>
  ${bookingScheduleFields({legend: 'Horario', date, start: from, end: to})}`;
  openDialog('Nueva cita', draftForm('booking', fields, 'Guardar cita'));
  const form = $('[data-form]', overlay);
  showBookingSuggestions(form);
  bookingEnd(form);
}

function rescheduleDialog(visit) {
  if (!visit || closedStatuses.has(visit.status)) return;
  const person = patientById(visit.patient);
  const duration = minute(visit.end) - minute(visit.start);
  const fields = `<div class="reschedule-current">
    <dl>
      <dt class="small">Horario actual</dt>
      <dd class="reschedule-current-time">
        <time datetime="${esc(visit.date)}">${esc(titleCase(longDate(visit.date)))}</time>
        <strong class="od-nowrap tabular">${fromTo(visit)}</strong>
      </dd>
    </dl>
    <p class="small muted">${esc(person.name)} · ${esc(visit.service)} · <span class="od-nowrap">${duration} min</span></p>
  </div>
  ${bookingScheduleFields({legend: 'Nuevo horario', date: visit.date, focusDate: true})}
  ${visit.status === 'Confirmada' ? '<p class="small muted">Al guardar, la cita quedará como Programada y habrá que confirmarla de nuevo.</p>' : ''}`;
  openDialog('Reprogramar cita', draftForm('booking', fields, 'Guardar nuevo horario'));
  const form = $('[data-form]', overlay);
  form.dataset.visit = visit.id;
  form.dataset.duration = duration;
  showBookingSuggestions(form);
}

function bookingDuration(form) {
  const service = state.services.find(item => item.id === form.elements.service?.value);
  return service ? serviceMinutes(service) : Number(form.dataset.duration);
}

function bookingFits(date, start, end, visitId) {
  return availableIntervals(date, visitId).some(slot => slot.start <= start && slot.end >= end);
}

function showBookingSuggestions(form) {
  const date = form.elements.date.value;
  const visit = visitById(form.dataset.visit);
  const duration = bookingDuration(form);
  const times = validDate(date) ? availableIntervals(date, visit?.id).flatMap(({start, end}) => {
    const first = minute(start);
    const last = minute(end) - duration;
    if (first > last) return [];
    const starts = Array.from({length: Math.floor((last - first) / 15) + 1}, (_, index) => first + index * 15);
    if (starts.at(-1) !== last) starts.push(last);
    return starts.map(formatMinute);
  }).filter(start => date !== visit?.date || start !== visit?.start) : [];
  const suggested = times.length <= 6 ? times
    : Array.from({length: 6}, (_, index) => times[Math.round(index * (times.length - 1) / 5)]);
  const options = $('[data-suggested-times]', form);
  options.innerHTML = suggested.map(start => button(displayClock(start), 'suggested-time:' + start,
    'booking-time-option tabular', `aria-pressed="${start === form.elements.start.value}"`)).join('');
  options.hidden = !suggested.length;
  $('#suggested-times-label', form).hidden = !suggested.length;
  const status = $('[data-schedule-status]', form);
  status.classList.toggle('sr-only', Boolean(suggested.length));
  if (suggested.length) {
    status.textContent = suggested.length + (suggested.length === 1 ? ' hora sugerida.' : ' horas sugeridas.');
  } else {
    status.textContent = !validDate(date) ? 'Elige una fecha para ver horarios.'
      : visit ? 'No hay otro horario para esta cita. Elige una fecha distinta.'
      : `No hay espacio para una cita de ${duration} min en esta fecha. Elige otra fecha o servicio.`;
  }
}

function bookingEnd(form) {
  const start = form.elements.start.value;
  const date = form.elements.date.value;
  const duration = bookingDuration(form);
  const end = validTime(start) && minute(start) + duration < 1440 ? formatMinute(minute(start) + duration) : '';
  form.elements.end.value = end;
  for (const option of form.querySelectorAll('[data-suggested-times] button')) {
    option.setAttribute('aria-pressed', String(option.dataset.act === 'suggested-time:' + start));
  }
  const message = $('[data-booking-time-message]', form);
  const conflict = !$('[data-suggested-times]', form).hidden && validDate(date) && validTime(start) &&
    (!end || !bookingFits(date, start, end, form.dataset.visit));
  message.hidden = !conflict;
  message.textContent = conflict ? `No hay ${duration} min libres desde las ${start}. Elige otra hora.` : '';
}

function saveBooking(form, values) {
  const original = visitById(form.dataset.visit);
  if (original && closedStatuses.has(original.status)) return formError(form, 'Esta cita ya terminó y no se puede reprogramar.');
  const service = activeServices().find(item => item.id === values.service);
  const person = patientById(original?.patient || values.patient);
  if (!person || person.completion !== 'complete') return formError(form, 'Elige una ficha de paciente completa.', 'patientQuery');
  if (!original && !service) return formError(form, 'Selecciona un servicio activo.', 'service');
  const {date, start, end} = values;
  if (!validDate(date) || !validTime(start) || !validTime(end) || start >= end) return formError(form, 'Elige una fecha y una hora de inicio válidas.', 'start');
  if (person.identificationBasis === 'minor_without_document' && !minorOn(person.birthDate, date)) {
    return formError(form, 'La ficha necesita un documento propio para agendar en esa fecha.', 'date');
  }
  if (original?.date === date && original.start === start) {
    return formError(form, 'Elige un horario distinto al actual.', 'start');
  }
  if (!bookingFits(date, start, end, original?.id)) {
    return formError(form, 'Ese intervalo está ocupado o queda fuera del horario. Elige otra hora.', 'start');
  }
  const visit = original || {
    id: 'visit-' + (state.appointments.length + 1), patient: person.id, service: service.name, place: displayPlace(),
  };
  Object.assign(visit, {date, start, end, status: 'Programada'});
  if (!original) {
    const reason = owner() ? values.reason?.trim() : '';
    if (reason) visit.reason = reason;
    state.appointments.push(visit);
  }
  if (state.conflict?.id === visit.id) state.conflict = null;
  state.date = date;
  state.selectedVisit = visit.id;
  state.agendaFilter = 'active';
  closeDialog();
  showPage('agenda');
  if (state.agendaView === 'day') focusVisit();
  else revealCalendarDate();
  toast(original ? 'Nuevo horario guardado en el ejemplo.' : 'Cita guardada en el ejemplo.');
}

function focusVisit() {
  const row = document.getElementById('visit-' + state.selectedVisit);
  if (!row) return;
  row.focus({preventScroll: true});
  row.scrollIntoView({block: 'nearest'});
}

function updateStatus(visit, status) {
  if (!visit || closedStatuses.has(visit.status) || visit.status === status) return;
  if (status === 'Confirmada' && !canConfirmAppointment(visit)) return;
  if (status === 'Atendida' && !appointmentHasStarted(visit)) return;
  if (status === 'Ausencia' && !canMarkNoShow(visit)) return;
  visit.status = status;
  if (closedStatuses.has(status) && state.conflict?.id === visit.id) state.conflict = null;
  render();
  const feedback = status === 'Confirmada' ? 'Cita confirmada en el ejemplo.'
    : status === 'Ausencia' ? 'Inasistencia registrada en el ejemplo.' : 'Estado actualizado en el ejemplo.';
  appointmentDialog(visit, feedback);
}

function roleDialog() {
  openDialog('Cambiar vista de usuario', `<p class="muted">Vista actual · ${chartRoleLabels[state.role]}</p>
    <div class="callback-list">
      ${button(esc(state.account.clinician) + ' · Titular', 'set-role:owner', 'quiet', `aria-pressed="${owner()}"`)}
      ${currentAssistant() ? button('Lucía Torres · Asistente', 'set-role:assistant', 'quiet', `aria-pressed="${state.role === 'assistant'}"`)
        : '<p class="small muted">Lucía Torres · Acceso retirado</p>'}
      ${button('Dra. Valeria León · Solo lectura', 'set-role:reader', 'quiet', `aria-pressed="${state.role === 'reader'}"`)}
      ${button('Consulta sin conexión', 'set-role:offline', 'quiet', `aria-pressed="${state.role === 'offline'}"`)}
    </div>`);
}

function jumpDate() {
  openDialog('Ir a una fecha', draftForm('date', inputField('Fecha', 'date', state.date, 'date', 'required autofocus'), 'Ver agenda'));
}

function requestClose() {
  const form = $('[data-form][data-dirty]', overlay);
  if (!form) return exitDialogForm();
  if ($('[data-discard]', overlay)) return;
  const patientDraft = registrationBookingForms.has(form);
  form.insertAdjacentHTML('beforeend', `<div data-discard class="notice">${icon('info')}<div class="od-stack">
    <strong>${patientDraft ? 'Hay datos del paciente sin guardar.' : 'Hay cambios sin guardar.'}</strong>
    <div class="group">${button('Seguir editando', 'keep-editing', 'small-button')}${button(
      patientDraft ? 'Descartar datos del paciente' : 'Descartar cambios', 'discard-form', 'danger small-button')}</div>
  </div></div>`);
  $('[data-act="keep-editing"]', overlay).focus();
}

function exitDialogForm() {
  const registration = $('[data-form="register"]', overlay);
  if (!registration || !resumeBooking(registration)) closeDialog();
}

function submitDialog(form) {
  if (!form || !form.reportValidity()) return;
  const values = Object.fromEntries(new FormData(form));
  const action = form.dataset.form;
  if (action === 'booking') return saveBooking(form, values);
  if (action === 'clinical-entry') return saveClinicalEntry(form, values);
  if (action === 'clinical-range') return applyClinicalRange(form, values);
  if (action === 'clinical-measurement') return saveDraftMeasurement(form, values);
  if (action === 'clinical-risk') return saveClinicalRisk(form, values);
  if (action === 'clinical-care') return saveCareForm(form, values);
  if (action === 'clinical-medication') return saveMedicationForm(form, values);
  if (action === 'clinical-medication-instruction') return saveDraftMedicationInstruction(form, values);
  if (action === 'clinical-instruction-visit') return saveMedicationInstructionVisit(form, values);
  if (action === 'clinical-report') return saveDiagnosticReport(form, values);
  if (action === 'clinical-report-result') return saveDiagnosticResult(form, values);
  if (action === 'clinical-report-correction') return reviewDiagnosticCorrection(form, values);
  if (action === 'clinical-background') return saveChartBackground(form, values);
  if (action === 'clinical-standalone-measurement') return saveStandaloneMeasurement(form, values);
  if (action === 'clinical-dental') return saveChartDental(form, values);
  if (action === 'clinical-specialty-record') return saveSpecialtyRecord(form, values);
  if (action === 'clinical-care-goal') return saveCareGoal(form, values);
  if (action === 'clinical-report-file') return saveReportAttachment(form, values);
  if (action === 'register') return savePatient(form, values);
  if (action === 'patient-edit') return savePatientEdits(form, values);
  if (action === 'date') {
    if (!validDate(values.date)) return formError(form, 'Elige una fecha válida.', 'date');
    closeDialog();
    selectDate(values.date, 'jump-date');
    return;
  }
  saveSettings(form, values);
}

function openVisitInDay(visit) {
  if (!visit) return;
  state.agendaView = 'day';
  state.date = visit.date;
  state.selectedVisit = visit.id;
  if (!visitFilter(visit)) state.agendaFilter = visit.status === 'Cancelada' ? 'all' : 'active';
  showPage('agenda');
  focusVisit();
}

function clickAction(command) {
  const [action, ...rest] = command.split(':');
  const arg = rest.join(':');
  if (action === 'global-search') return globalSearch();
  if (action === 'phone-menu' && Object.hasOwn(phoneMenuLabels, arg)) {
    return openDialog(phoneMenuLabels[arg], `<div class="callback-list">${phoneMenuItems(arg)}</div>`, command, true);
  }
  if (action === 'phone-settings') {
    closeDialog();
    return showPage('configuracion');
  }
  if (action === 'phone-create') {
    if (arg !== 'paciente' && (arg !== 'cita' || !bookingAllowed())) return;
    if (clinicalDraft) return leaveClinicalEditor(() => clickAction(command));
    return arg === 'cita' ? bookingDialog() : registerDialog();
  }
  if (action === 'role') return roleDialog();
  if (action === 'set-role' && Object.hasOwn(chartRoleLabels, arg)) {
    if (arg === 'assistant' && !currentAssistant()) return;
    if (clinicalDraft) return leaveClinicalEditor(() => clickAction(command));
    state.role = arg;
    if (!canReadClinicalChart()) state.patientTab = 'summary';
    closeDialog();
    render('role');
    return toast('Vista actual · ' + chartRoleLabels[arg]);
  }
  if (action === 'agenda-view' && Object.hasOwn(calendarViews, arg)) {
    if (state.agendaView === arg) return;
    state.agendaView = arg;
    render(command);
    return revealCalendarDate();
  }
  if (action === 'agenda-shift') return selectDate(moveAgendaDate(state.date, Number(arg)), command);
  if (action === 'week-select-day' && state.agendaView === 'week' && calendarWeek(state.date).includes(arg)) {
    return selectDate(arg, command);
  }
  if (action === 'calendar-day') {
    state.agendaView = 'day';
    return selectDate(arg, 'title');
  }
  if (action === 'appointment') return appointmentDialog(visitById(arg));
  if (action === 'calendar-slot') return bookingDialog({date: rest[0], start: rest.slice(1, 3).join(':'), end: rest.slice(3).join(':')});
  if (action === 'today') return selectDate(TODAY, command);
  if (action === 'jump-date') return jumpDate();
  if (action === 'reset-filter') {
    state.agendaFilter = 'active';
    render();
    return ($('#agenda-filter') || $('#page-title')).focus();
  }
  if (action === 'new-visit') return bookingDialog();
  if (action === 'book-slot') return bookingDialog({start: rest.slice(0, 2).join(':'), end: rest.slice(2).join(':')});
  if (action === 'new-for-patient') {
    return bookingDialog({patientId: arg, date: state.date < TODAY ? TODAY : state.date});
  }
  if (action === 'pick-booking-patient' || action === 'change-booking-patient') {
    const form = $('[data-form="booking"]:not([data-visit])', overlay);
    if (!form) return;
    if (action === 'change-booking-patient') return setBookingPatient(form);
    const person = patientById(arg);
    if (person?.completion === 'complete') return setBookingPatient(form, person);
    return;
  }
  if (action === 'reschedule') return rescheduleDialog(visitById(arg));
  if (action === 'suggested-time') {
    const start = $('form[data-form="booking"] input[name="start"]', overlay);
    if (!start || !validTime(arg)) return;
    start.value = arg;
    return start.dispatchEvent(new Event('input', {bubbles: true}));
  }
  if (action === 'confirm') return updateStatus(visitById(arg), 'Confirmada');
  if (action === 'attend') return updateStatus(visitById(arg), 'Atendida');
  if (action === 'ask-cancel') {
    const visit = visitById(arg);
    if (!visit || closedStatuses.has(visit.status)) return;
    return openDialog('¿Cancelar esta cita?', `<div class="od-stack">
      <p><strong>${esc(patientById(visit.patient).name)}</strong> · ${shortDate(visit.date)}, ${fromTo(visit)}</p>
      <p class="muted">La cita quedará en el historial y el horario volverá a estar disponible.</p>
    </div>
    <div class="form-actions">${button('Conservar cita', 'appointment:' + arg, '', 'autofocus')}${button('Cancelar cita', 'cancel-visit:' + arg, 'danger')}</div>`);
  }
  if (action === 'cancel-visit') return updateStatus(visitById(arg), 'Cancelada');
  if (action === 'ask-no-show') return noShowDialog(visitById(arg));
  if (action === 'no-show') return updateStatus(visitById(arg), 'Ausencia');
  if (action === 'patient') {
    closeDialog();
    return showPage('pacientes', {patientId: arg});
  }
  if (action === 'patient-tab') {
    if (arg === 'clinical' && !canReadClinicalChart()) return;
    if (clinicalDraft) {
      if (arg === 'clinical') return;
      return leaveClinicalEditor(() => clickAction(command));
    }
    state.patientTab = arg;
    return render(command);
  }
  if (action === 'open-patient-visit') return openVisitInDay(visitById(arg));
  if (action === 'edit-patient') return editPatientDialog(patientById(arg));
  if (action === 'patient-history-page') {
    const page = Number(arg);
    if (!Number.isInteger(page) || page < 1) return;
    state.patientHistoryPage = page;
    render();
    return $('#patient-history-pager [aria-current="page"]')?.focus({preventScroll: true});
  }
  if (action === 'patient-filter' && Object.hasOwn(patientFilters, arg)) {
    if (state.patientFilter === arg) return;
    state.patientFilter = arg;
    state.patientPage = 1;
    render();
    return $('#patient-filters-trigger').focus();
  }
  if (action === 'patient-page') {
    const page = Number(arg);
    if (!Number.isInteger(page) || page < 1) return;
    state.patientPage = page;
    refreshPatientDirectory();
    return $('#patient-pager [aria-current="page"]')?.focus({preventScroll: true});
  }
  if (action === 'clear-patient-search') {
    state.patientSearch = '';
    state.patientPage = 1;
    render();
    return $('#patient-search').focus();
  }
  if (action === 'register-patient') return registerDialog();
  if (action === 'register-for-booking') {
    const form = $('[data-form="booking"]:not([data-visit])', overlay);
    if (form) return registerDialog(form);
    return;
  }
  if (action === 'new-note') return startClinicalEditor(arg, 'notes');
  if (action === 'new-encounter') return startClinicalEditor(arg, 'encounters');
  if (action === 'open-encounter') return openClinicalRecordFromVisit(visitById(arg));
  if (action === 'encounter') {
    const visit = visitById(arg);
    if (visit) return startClinicalEditor(visit.patient, 'encounters', visit);
  }
  if (action === 'save-clinical-entry') return submitDialog($('#clinical-editor-form'));
  if (action.startsWith('clinical-')) return clinicalAction(action, arg);
  if (action === 'open-conflict') return conflictDialog();
  if (action === 'resolve-conflict' && state.conflict) return rescheduleDialog(visitById(state.conflict.id));
  if (action === 'discard-conflict' && state.conflict) {
    state.conflict = null;
    closeDialog();
    render('title');
    return toast('Se conservó el horario vigente.');
  }
  if (action.startsWith('settings-')) return settingsAction(action.slice(9), arg);
  if (action === 'close-dialog') return requestClose();
  if (action === 'discard-form') return exitDialogForm();
  if (action === 'keep-editing') {
    const form = $('[data-form][data-dirty]', overlay);
    $('[data-discard]', overlay)?.remove();
    return $('input,textarea,select', form)?.focus();
  }
  if (action === 'save-dialog') return submitDialog($('[data-form]', overlay));
}

document.addEventListener('click', event => {
  const control = event.target.closest('[data-view],[data-act]');
  if (!control) return;
  if (control instanceof HTMLAnchorElement) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
  }
  if (control.dataset.view) {
    const page = control.dataset.view;
    if (phoneLayout.matches && control.closest('#navigation')) {
      if (page === state.page) return;
      return showPage(page, {patientId: state.patientId, tab: state.patientTab, restorePhoneTab: true});
    }
    return showPage(page);
  }
  const menu = control.closest('.directory-menu');
  if (menu) {
    menu.hidePopover();
    document.getElementById(menu.id + '-trigger')?.focus({preventScroll: true});
  }
  clickAction(control.dataset.act);
});

if (typeof HTMLElement.prototype.showPopover === 'function' && !CSS.supports('position-area: block-end span-inline-start')) {
  const placeDirectoryMenu = menu => {
    const trigger = document.getElementById(menu.id + '-trigger');
    if (!trigger) return;
    const anchor = trigger.getBoundingClientRect();
    const {width, height} = menu.getBoundingClientRect();
    const {clientWidth, clientHeight} = document.documentElement;
    const below = anchor.bottom + 4;
    const top = below + height <= clientHeight - 8 ? below : Math.max(8, anchor.top - height - 4);
    const alignedLeft = menu.id === 'phone-create-options' ? anchor.left + (anchor.width - width) / 2 : anchor.right - width;
    const left = Math.max(8, Math.min(alignedLeft, clientWidth - width - 8));
    menu.style.inset = `${top}px auto auto ${left}px`;
    menu.dataset.positioned = 'true';
  };
  document.addEventListener('toggle', event => {
    const menu = event.target;
    if (!menu.matches?.('.directory-menu')) return;
    if (event.newState === 'open') placeDirectoryMenu(menu);
    else delete menu.dataset.positioned;
  }, true);
  const followTrigger = () => {
    const menu = $('.directory-menu:popover-open');
    if (menu) placeDirectoryMenu(menu);
  };
  window.addEventListener('resize', followTrigger);
  window.addEventListener('scroll', followTrigger, {capture: true, passive: true});
}

document.addEventListener('input', event => {
  const field = event.target;
  if (field.id === 'patient-search') {
    state.patientSearch = field.value;
    state.patientPage = 1;
    refreshPatientDirectory();
  }
  if (field.id === 'global-query') $('#global-results').innerHTML = searchMatches(field.value);
  const form = field.form;
  if (!form?.dataset.form) return;
  if (form.dataset.form !== 'date' && field.name !== 'patientQuery') form.dataset.dirty = 'true';
  if (field.hasAttribute('aria-invalid')) {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
    $('[data-error]', form).hidden = true;
  }
  if (form.dataset.form === 'booking') {
    if (field.name === 'patientQuery') refreshBookingPatientResults(form);
    if (['date', 'service'].includes(field.name)) {
      const start = form.elements.start;
      if (field.name === 'date' && form.dataset.visit) start.value = '';
      start.dispatchEvent(new Event('input', {bubbles: true}));
      showBookingSuggestions(form);
    }
    if (['start', 'service', 'date'].includes(field.name)) bookingEnd(form);
  }
  if (field.matches('[data-settings-exception]')) $('[data-settings-exception-hours]', form).hidden = field.value !== 'adjusted';
  if (field.matches('[data-settings-reminder]')) form.elements.includeLink.disabled = !field.checked;
  if (form.dataset.form === 'settings-schedule') $('[data-settings-impact]', form).hidden = true;
  if (form.dataset.form === 'register' && ['identityBasis', 'contactSource'].includes(field.name)) updateRegistrationFields(form);
  if (form.dataset.form === 'clinical-measurement' && field.name === 'kind') updateDraftMeasurementInputs(form, field.value);
  if (field.matches('[data-diagnostic-kind]')) toggleDiagnosticResultFields(field);
  if (field.matches('[data-correction-decision]')) toggleDiagnosticCorrectionRow(field);
  if (field.matches('[data-background-kind]')) toggleChartBackground(field);
  if (field.matches('[data-standalone-measurement]')) updateDraftMeasurementInputs(form, field.value);
  if (field.matches('[data-dental-procedure-status]')) $('[data-dental-procedure-date]', form).hidden = field.value !== 'performed';
});

document.addEventListener('change', event => {
  const field = event.target;
  if (['clinical-measurement-kind', 'clinical-measurement-window'].includes(field.id)) return clinicalAction(field.id, field.value);
  if (field.id === 'clinical-section-select') return clinicalAction('clinical-section', field.value);
  if (field.id === 'settings-section-select') return settingsAction('tab', field.value);
  if (field.id !== 'agenda-filter') return;
  state.agendaFilter = field.value;
  const selected = visitById(state.selectedVisit);
  if (!selected || !visitFilter(selected)) {
    state.selectedVisit = null;
  }
  render();
  $('#agenda-filter').focus();
});

document.addEventListener('submit', event => {
  if (!event.target.dataset.form) return;
  event.preventDefault();
  submitDialog(event.target);
});
document.addEventListener('keydown', event => {
  if (event.isComposing || event.defaultPrevented) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!overlay.open) globalSearch();
    return;
  }
  const field = event.target;
  if (event.key === 'Enter' && field.name === 'patientQuery' && field.form?.dataset.form === 'booking') {
    event.preventDefault();
    $('[data-booking-matches] button', field.form)?.focus();
    return;
  }
  if (event.key === 'Enter' && field instanceof HTMLInputElement && field.form?.dataset.form) {
    event.preventDefault();
    submitDialog(field.form);
  }
});
overlay.addEventListener('cancel', event => {
  event.preventDefault();
  requestClose();
});
overlay.addEventListener('close', () => {
  if (!overlay.open) clinicalExit = null;
  if (overlay.open || !dialogRestore || document.activeElement !== document.body) return;
  const target = Array.from(document.querySelectorAll('[data-act]')).find(control => control.dataset.act === dialogRestore);
  (target || $('#page-title'))?.focus({preventScroll: true});
});

window.addEventListener('hashchange', () => {
  const {page, patientId} = routeFromHash();
  if (state.page === page && (page !== 'pacientes' || state.patientId === patientId)) return;
  if (clinicalDraft) {
    try { history.replaceState(null, '', patientRecordHref(state.patientId)); } catch {}
    return leaveClinicalEditor(() => showPage(page, {patientId}));
  }
  closeDialog();
  state.page = page;
  if (page === 'pacientes') {
    state.patientId = patientId;
    state.patientTab = 'summary';
    state.patientHistoryPage = 1;
  }
  render('title');
});

window.addEventListener('beforeunload', event => {
  if ($('#clinical-editor-form')?.dataset.dirty) event.preventDefault();
});

phoneLayout.addEventListener('change', () => {
  if (state.page === 'agenda' && state.agendaView === 'week') {
    render();
    revealCalendarDate();
  } else renderShell();
});

render();
