
const patientFilters = {all: 'Todas', upcoming: 'Con cita próxima', incomplete: 'Por completar'};

function matchingPatients(query) {
  const normalized = term(query);
  const phoneQuery = /^[+\d\s().-]+$/.test(query.trim()) ? query.replace(/\D/g, '') : '';
  return state.patients.filter(person => {
    const phones = [phone(person), ...(person.responsibleIds || []).map(id => phone(contactFor(id)))];
    const search = term([person.name, person.identifier?.number, ...phones].join(' '));
    return search.includes(normalized) || Boolean(phoneQuery && phones.some(number => number.replace(/\D/g, '').includes(phoneQuery)));
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

function bookingPatientSummary(person) {
  const document = person.identifier?.number;
  const identity = document ? 'Documento · …' + document.slice(-4)
    : validDate(person.birthDate) ? 'Nacimiento · ' + dateFormat(person.birthDate, {day: '2-digit', month: '2-digit', year: 'numeric'}) : '';
  const contact = phone(person) || phone(contactOf(person));
  return avatar(person) + `<span class="booking-patient-summary od-field">
    <strong>${esc(person.name)}</strong>
    <span class="small muted">${esc([identity, contact && (phone(person) ? contact : 'Responsable · ' + contact)].filter(Boolean).join(' · '))}</span>
  </span>`;
}

function bookingPatientPicker(person, hasPatients) {
  return `<div class="booking-patient-picker">
    <input type="hidden" name="patient" value="${esc(person?.id)}">
    <div class="booking-selected-patient" data-booking-selected ${person ? '' : 'hidden'}>
      <div class="booking-patient-identity" data-booking-identity>${person ? bookingPatientSummary(person) : ''}</div>
      ${button('Cambiar', 'change-booking-patient', 'quiet small-button', 'aria-label="Cambiar paciente"')}
    </div>
    <div class="od-stack" data-booking-search ${person ? 'hidden' : ''}>
      ${inputField('Buscar paciente', 'patientQuery', '', 'search', 'autocomplete="off" placeholder="Nombre, teléfono o documento"' +
        (!person && hasPatients ? ' autofocus' : ''))}
      <p class="small muted" data-booking-match-status role="status"></p>
      <ul class="booking-match-list" data-booking-matches hidden></ul>
      ${button(icon('plus') + ' Registrar paciente', 'register-for-booking', 'quiet small-button booking-register',
        hasPatients ? '' : 'autofocus')}
    </div>
    <p class="small booking-patient-feedback" data-booking-patient-feedback role="status" hidden></p>
  </div>`;
}

function refreshBookingPatientResults(form) {
  const query = form.elements.patientQuery.value.trim();
  const matches = query ? matchingPatients(query) : [];
  const list = $('[data-booking-matches]', form);
  const shown = matches.slice(0, 5);
  list.innerHTML = shown.map(person => {
    const summary = bookingPatientSummary(person);
    return `<li>${person.completion === 'complete'
      ? button(summary, 'pick-booking-patient:' + person.id, 'quiet booking-patient-match')
      : `<div class="booking-patient-match">${summary}${badge('Por completar', 'amber')}</div>`}</li>`;
  }).join('');
  list.hidden = !shown.length;
  const status = $('[data-booking-match-status]', form);
  status.textContent = !query ? '' : !matches.length ? 'No encontramos pacientes con esos datos.'
    : matches.length > shown.length ? `${matches.length} coincidencias. Acota la búsqueda para ver otras fichas.`
    : matches.length === 1 ? '1 coincidencia.' : `${matches.length} coincidencias.`;
  status.classList.toggle('sr-only', !query || (matches.length > 0 && matches.length <= shown.length));
}

function setBookingPatient(form, person = null, registered = false) {
  form.elements.patient.value = person?.id || '';
  form.dataset.dirty = 'true';
  const query = form.elements.patientQuery;
  const summary = $('[data-booking-identity]', form);
  summary.innerHTML = person ? bookingPatientSummary(person) : '';
  $('[data-booking-selected]', form).hidden = !person;
  $('[data-booking-search]', form).hidden = Boolean(person);
  const message = $('[data-booking-patient-feedback]', form);
  message.hidden = !registered;
  message.textContent = registered ? 'Paciente registrado y seleccionado en el ejemplo.' : '';
  if (query.hasAttribute('aria-invalid')) {
    query.removeAttribute('aria-invalid');
    query.removeAttribute('aria-describedby');
    $('[data-error]', form).hidden = true;
  }
  if (!person) {
    query.select();
    query.focus();
  } else {
    $('[data-act="change-booking-patient"]', form).focus();
  }
}

function patientDirectoryRows() {
  const schedule = new Map();
  for (const visit of state.appointments) {
    const times = schedule.get(visit.patient) || {};
    const timestamp = visit.date + visit.start;
    if (visit.date >= TODAY && !closedStatuses.has(visit.status) &&
        (!times.next || timestamp < times.next.date + times.next.start)) times.next = visit;
    if (visit.status === 'Atendida' && (!times.last || timestamp > times.last.date + times.last.start)) times.last = visit;
    schedule.set(visit.patient, times);
  }

  return matchingPatients(state.patientSearch).map(person => ({
    person, ...schedule.get(person.id), complete: person.completion === 'complete',
  })).filter(row => {
    if (state.patientFilter === 'upcoming') return Boolean(row.next);
    if (state.patientFilter === 'incomplete') return !row.complete;
    return true;
  });
}

function directoryAppointment(visit) {
  if (!visit) return '<span class="small quiet-text">Sin cita próxima</span>';
  const label = visit.date === TODAY ? 'Hoy' : shortDate(visit.date);
  return `<span class="od-field">
    <time class="tabular directory-next${visit.date === TODAY ? ' is-today' : ''}" datetime="${visit.date}T${visit.start}">${label}, ${displayClock(visit.start)}</time>
    <span class="small quiet-text">${esc(visit.service)}</span>
  </span>`;
}

function patientRow({person, next, last, complete}, canBook) {
  const direct = phone(person);
  const responsible = direct ? '' : phone(contactOf(person));
  const contact = direct || responsible || person.email || '';
  const contactDetail = responsible ? 'Por responsable' : direct ? person.email : '';
  const appointment = directoryAppointment(next);
  const options = button('Abrir ficha', 'patient:' + person.id, 'quiet directory-menu-option', 'autofocus') +
    (canBook && complete ? button('Agendar cita', 'new-for-patient:' + person.id, 'quiet directory-menu-option') : '');
  const actions = actionPopover('patient-actions-' + esc(person.id), 'Acciones para ' + person.name, icon('more'), options, 'quiet icon directory-more');
  return `<tr>
    <th scope="row" class="directory-identity">
      <button class="patient-link" type="button" data-act="patient:${esc(person.id)}">${avatar(person)}
        <span class="table-name">${esc(person.name)}</span>
      </button>
      <div class="directory-compact-contact small muted">${esc(contact || 'Sin contacto')}${responsible ? ' · Por responsable' : ''}</div>
      <div class="directory-compact-appointment">${appointment}</div>
    </th>
    <td class="directory-contact">
      <span class="od-field">
        ${contact ? `<span class="tabular">${esc(contact)}</span>` : '<span class="small quiet-text">Sin contacto</span>'}
        ${contactDetail ? `<span class="small quiet-text">${esc(contactDetail)}</span>` : ''}
      </span>
    </td>
    <td class="directory-upcoming">${appointment}</td>
    <td class="directory-history">${last ? `<time class="small tabular muted" datetime="${last.date}T${last.start}">${shortDate(last.date)}</time>` : '<span class="small quiet-text">Sin visitas</span>'}</td>
    <td class="directory-action">${actions}</td>
  </tr>`;
}

function patientResults(rows) {
  if (!rows.length && state.patientSearch.trim()) {
    return empty('No encontramos pacientes', 'Prueba con otro nombre, teléfono o documento.', button('Limpiar búsqueda', 'clear-patient-search'));
  }
  if (!rows.length && state.patientFilter !== 'all') {
    return empty('No hay pacientes en esta vista', 'Consulta todas las fichas para ver el directorio.', button('Ver todas', 'patient-filter:all'));
  }
  if (!rows.length) {
    return empty('Aún no hay pacientes', 'Registra la primera ficha para empezar a agendar citas.', button('Registrar paciente', 'register-patient'));
  }
  const canBook = bookingAllowed();
  return `<div class="table-wrap directory-table-wrap" role="region" aria-label="Resultados de pacientes">
    <table class="directory-table">
      <caption class="sr-only">Pacientes de la consulta</caption>
      <thead><tr>
        <th scope="col" class="directory-identity">Paciente</th>
        <th scope="col" class="directory-contact">Contacto</th>
        <th scope="col" class="directory-upcoming">Próxima cita</th>
        <th scope="col" class="directory-history">Última atendida</th>
        <th scope="col" class="directory-action"><span class="sr-only">Acciones</span></th>
      </tr></thead>
      <tbody>${rows.map(row => patientRow(row, canBook)).join('')}</tbody>
    </table>
  </div>`;
}

function actionPopover(id, label, trigger, actions, classes = '') {
  return `<button type="button" class="button ${classes}" id="${id}-trigger" popovertarget="${id}" aria-label="${esc(label)}">${trigger}</button>
    <div id="${id}" popover="auto" class="directory-menu" role="group" aria-label="${esc(label)}">${actions}</div>`;
}

const patientPageSize = 8;

function patientDirectoryPage() {
  const rows = patientDirectoryRows();
  const pages = Math.max(1, Math.ceil(rows.length / patientPageSize));
  const page = Math.min(state.patientPage, pages);
  const start = (page - 1) * patientPageSize;
  return {rows: rows.slice(start, start + patientPageSize), total: rows.length, page, pages, start};
}

function patientResultLabel({rows, total, start}) {
  if (!total) return '0 pacientes';
  if (total === 1) return '1 paciente';
  if (rows.length === total) return total + ' pacientes';
  return `${start + 1}–${start + rows.length} de ${total} pacientes`;
}

function patientPager({page, pages}, action = 'patient-page') {
  if (pages === 1) return '';
  const choices = pages <= 7 ? Array.from({length: pages}, (_, index) => index + 1) :
    [...new Set([1, page - 1, page, page + 1, pages])].filter(value => value >= 1 && value <= pages);
  const numbers = choices.map((value, index) => {
    const gap = index && value > choices[index - 1] + 1 ? '<span class="pager-gap" aria-hidden="true">…</span>' : '';
    const current = value === page ? ' aria-current="page"' : '';
    return gap + button(String(value), action + ':' + value, 'quiet small-button pager-page',
      `aria-label="Página ${value}"${current}`);
  }).join('');
  return iconPage('left', 'Página anterior', action, page - 1, page === 1) +
    numbers + iconPage('right', 'Página siguiente', action, page + 1, page === pages);
}

function iconPage(glyph, label, action, page, disabled) {
  return button(icon(glyph), action + ':' + page, 'quiet icon small-button',
    `aria-label="${label}"${disabled ? ' disabled' : ''}`);
}

function refreshPatientDirectory() {
  const page = patientDirectoryPage();
  state.patientPage = page.page;
  $('#patient-results').innerHTML = patientResults(page.rows);
  $('#patient-count').textContent = patientResultLabel(page);
  $('#patient-pager').innerHTML = patientPager(page);
  $('#patient-pager').hidden = page.pages === 1;
}

function patientsPage() {
  if (state.patientId) return patientRecord(patientById(state.patientId));
  const page = patientDirectoryPage();
  const active = state.patientFilter;
  const filterOptions = Object.entries(patientFilters).map(([id, label]) =>
    button(label, 'patient-filter:' + id, 'quiet directory-menu-option', `aria-pressed="${id === active}"${id === active ? ' autofocus' : ''}`)
  ).join('');
  const filterLabel = active === 'all' ? 'Filtros' : patientFilters[active];
  const filterMenu = actionPopover('patient-filters', 'Filtros: ' + (patientFilters[active] || 'Todas'),
    icon('filter') + ' ' + esc(filterLabel) + ' ' + icon('down'), filterOptions, 'directory-filter-trigger');
  return pageTitle('Directorio', '', button(icon('plus') + ' Registrar paciente', 'register-patient', 'primary')) +
    `<section class="patient-directory" aria-label="Directorio de pacientes">
      <div class="directory-tools">
        <label class="directory-search">
          <span>${icon('search')} Buscar</span>
          <input type="search" id="patient-search" value="${esc(state.patientSearch)}" placeholder="Nombre, teléfono o documento" autocomplete="off">
        </label>
        ${filterMenu}
      </div>
      <div id="patient-results">${patientResults(page.rows)}</div>
      <footer class="directory-footer">
        <p class="small quiet-text" id="patient-count" role="status">${patientResultLabel(page)}</p>
        <nav id="patient-pager" class="directory-pager" aria-label="Páginas de pacientes"${page.pages === 1 ? ' hidden' : ''}>${patientPager(page)}</nav>
      </footer>
    </section>`;
}

function tabButton(label, id, selected, namespace) {
  return `<button type="button" class="record-tab" data-act="${namespace}:${id}" aria-pressed="${id === selected}">${label}</button>`;
}

function patientRecord(person) {
  if (!person) return pageTitle('Ficha no disponible', '', pageLink('Volver a Pacientes', 'pacientes', 'button'));
  const isClinical = state.patientTab === 'clinical';
  const complete = person.completion === 'complete';
  const edit = owner() ? button(icon('edit') + ' Editar datos', 'edit-patient:' + person.id) : '';
  const booking = complete && bookingAllowed() ? button(icon('plus') + ' Nueva cita', 'new-for-patient:' + person.id, 'primary') : '';
  const clinicalActions = clinicalDraft ? '' : (chartCanWrite('notes') ? button('Nueva nota', 'new-note:' + person.id) : '') +
    (chartCanWrite('encounters') ? button(icon('plus') + ' Registrar atención', 'new-encounter:' + person.id, 'primary') : '');
  const actions = isClinical ? clinicalActions : edit + booking;
  const header = `
    <header class="profile-header">
      <div class="profile-identity">${avatar(person, true)}<div>
        <h1 id="page-title" tabindex="-1">${esc(person.name)}</h1>
        ${isClinical ? `<p class="small muted">${esc(clinicalIdentity(person))}</p>` : ''}
        ${complete ? '' : badge('Ficha por completar', 'amber')}
      </div></div>
      ${actions ? `<div class="group">${actions}</div>` : ''}
    </header>
    <div class="record-tabs" role="group" aria-label="Ficha del paciente">
      ${tabButton('Resumen', 'summary', state.patientTab, 'patient-tab')}
      ${canReadClinicalChart() ? tabButton('Registro clínico', 'clinical', state.patientTab, 'patient-tab') : ''}
    </div>`;
  return `<article class="patient-profile" aria-labelledby="page-title">
    ${isClinical ? `<div class="clinical-patient-bar">${header}</div>` : header}
    ${isClinical ? clinicalPage(person) : patientSummary(person)}
  </article>`;
}

function visitInAgenda(visit, detailed = false) {
  const label = `Ver en agenda la cita del ${shortDate(visit.date)} a las ${visit.start}`;
  return detailed
    ? button('Ver en agenda ' + icon('arrow'), 'open-patient-visit:' + visit.id, '', `aria-label="${esc(label)}"`)
    : iconButton('arrow', label, 'open-patient-visit:' + visit.id, 'small-button');
}

function patientVisitRow(visit) {
  return `<li>
    <div class="entry"><strong>${esc(visit.service)}</strong>
      <time class="small quiet-text tabular" datetime="${visit.date}T${visit.start}">${shortDate(visit.date)} · ${fromTo(visit)}</time></div>
    <div class="profile-visit-actions">${badge(calendarStatus(visit), calendarTone(visit))}${visitInAgenda(visit)}</div>
  </li>`;
}

function patientNextVisit(upcoming) {
  const [visit, ...following] = upcoming;
  const heading = '<h2 id="profile-next-title">Próxima cita</h2>';
  if (!visit) {
    return `<section class="profile-section profile-next panel" aria-labelledby="profile-next-title">${heading}
      <p class="muted">Sin citas próximas.</p></section>`;
  }
  const date = visit.date === TODAY ? 'Hoy, ' + longDate(visit.date).replace(',', '') : titleCase(longDate(visit.date));
  const extra = following.length ? `<details class="profile-extra"><summary>Otras citas próximas</summary>
    <ul class="record-list">${following.map(patientVisitRow).join('')}</ul></details>` : '';
  return `<section class="profile-section profile-next panel has-visit" aria-labelledby="profile-next-title">
    ${heading}
    <div class="profile-next-body">
      <div class="profile-next-info">
        <time class="small muted" datetime="${visit.date}">${esc(date)}</time>
        <strong class="profile-next-hours tabular">${fromTo(visit)}</strong>
        <span>${esc(visit.service)}</span>
      </div>
      <div class="profile-visit-actions">${badge(calendarStatus(visit), calendarTone(visit))}</div>
      ${visitInAgenda(visit, true)}
    </div>${extra}
  </section>`;
}

function patientContactPanel(person) {
  const contacts = (person.responsibleIds || []).map(contactFor).filter(Boolean);
  const responsibleList = contacts.length ? `<div class="profile-responsibles">
    <h3>Responsables</h3>
    ${contacts.map(contact => `<div class="profile-responsible od-field">
      <strong>${esc(contact.name)}</strong>
      <p class="small">${esc([contact.relationship, phone(contact) || 'Sin teléfono'].filter(Boolean).join(' · '))}</p>
    </div>`).join('')}
  </div>` : '';
  return `<section class="profile-section profile-contact panel" aria-labelledby="profile-contact-title">
    <h2 id="profile-contact-title">Datos y contacto</h2>
    <dl class="facts">
      ${fact('Teléfono', phone(person) || (contacts.length ? 'Sin teléfono directo' : 'Sin teléfono'), 'phone')}
      ${fact('Correo', person.email || 'Sin correo', 'message')}
      ${fact('Documento', person.identifier?.number || 'Sin documento')}
    </dl>${responsibleList}
  </section>`;
}

function patientVisitHistory(visits) {
  const pageSize = 5;
  const pages = Math.max(1, Math.ceil(visits.length / pageSize));
  const page = Math.min(state.patientHistoryPage, pages);
  const start = (page - 1) * pageSize;
  const rows = visits.slice(start, start + pageSize);
  const pagination = pages > 1 ? `<footer class="directory-footer">
    <p class="small quiet-text">${start + 1}–${start + rows.length} de ${visits.length} citas</p>
    <nav id="patient-history-pager" class="directory-pager" aria-label="Páginas del historial">${patientPager({page, pages}, 'patient-history-page')}</nav>
  </footer>` : '';
  return `<section class="profile-section profile-history panel" aria-labelledby="profile-history-title">
    <h2 id="profile-history-title">Historial de citas</h2>
    ${rows.length ? `<ul class="record-list">${rows.map(patientVisitRow).join('')}</ul>${pagination}` : '<p class="muted">Sin citas anteriores.</p>'}
  </section>`;
}

function patientSummary(person) {
  const visits = state.appointments.filter(visit => visit.patient === person.id)
    .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  const upcoming = visits.filter(visit => visit.date >= TODAY && !closedStatuses.has(visit.status));
  const history = visits.filter(visit => visit.date < TODAY || closedStatuses.has(visit.status)).reverse();
  return `<div class="profile-grid">
    ${patientNextVisit(upcoming)}
    ${patientContactPanel(person)}
    ${patientVisitHistory(history)}
  </div>`;
}

function patientNameFields(person = {}) {
  const name = person.name?.trim() || '';
  const split = name.lastIndexOf(' ');
  const givenName = person.givenName ?? (split < 0 ? name : name.slice(0, split));
  const familyName = person.familyName ?? (split < 0 ? '' : name.slice(split + 1));
  return inputField('Nombre', 'givenName', givenName, 'text', 'required maxlength="120" autofocus') +
    `<div class="patient-surname-fields">
      ${inputField('Apellido', 'familyName', familyName, 'text', 'required maxlength="120"')}
      ${inputField('Segundo apellido <small>(opcional)</small>', 'secondFamilyName', person.secondFamilyName || '', 'text', 'maxlength="120"')}
    </div>`;
}

const defaultPatientPhoneCode = '+58';
// ITU national numbering plans: https://www.itu.int/oth/T0202.aspx?lang=es&parent=T0202
const patientPhoneCodes = [
  1, 7, 20, 27, 30, 31, 32, 33, 34, 36, 39, 40, 41, 43, 44, 45, 46,
  47, 48, 49, 51, 52, 53, 54, 55, 56, 57, 58, 60, 61, 62, 63, 64, 65,
  66, 81, 82, 84, 86, 90, 91, 92, 93, 94, 95, 98, 211, 212, 213, 216, 218,
  220, 221, 222, 223, 224, 225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 235, 236,
  237, 238, 239, 240, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250, 251, 252, 253,
  254, 255, 256, 257, 258, 260, 261, 262, 263, 264, 265, 266, 267, 268, 269, 290, 291,
  297, 298, 299, 350, 351, 352, 353, 354, 355, 356, 357, 358, 359, 370, 371, 372, 373,
  374, 375, 376, 377, 378, 380, 381, 382, 383, 385, 386, 387, 389, 420, 421, 423, 500,
  501, 502, 503, 504, 505, 506, 507, 508, 509, 590, 591, 592, 593, 594, 595, 596, 597,
  598, 599, 670, 672, 673, 674, 675, 676, 677, 678, 679, 680, 681, 682, 683, 685, 686,
  687, 688, 689, 690, 691, 692, 850, 852, 853, 855, 856, 870, 880, 881, 882, 886, 960,
  961, 962, 963, 964, 965, 966, 967, 968, 970, 971, 972, 973, 974, 975, 976, 977, 992,
  993, 994, 995, 996, 998,
].map(code => '+' + code);
const validPatientPhoneCode = value => /^\+[1-9]\d{0,2}$/.test(value);

function patientPhoneFields(person = {}, required = false, responsible = false, attributes = '') {
  const code = validPatientPhoneCode(person.phoneCode) ? person.phoneCode : defaultPatientPhoneCode;
  const choices = [...new Set([defaultPatientPhoneCode, code, ...patientPhoneCodes])];
  const id = responsible ? 'responsible-phone' : 'patient-phone';
  const codeName = responsible ? 'responsibleCode' : 'code';
  const numberName = responsible ? 'responsiblePhone' : 'phone';
  return `<fieldset class="patient-phone-field" ${attributes}>
    <legend>${required ? 'Teléfono' : 'Teléfono directo'}</legend>
    <div class="patient-phone-controls">
      <label class="sr-only" for="${id}-code">Código telefónico</label>
      <select id="${id}-code" name="${codeName}">
        ${choices.map(value => option(value, value, value === code)).join('')}
      </select>
      <label class="sr-only" for="${id}-number">Número de teléfono</label>
      <input id="${id}-number" type="tel" name="${numberName}" inputmode="tel" value="${esc(person.phoneNumber || '')}"
        placeholder="Número de teléfono" maxlength="30"${required ? ' required' : ''}>
    </div>
  </fieldset>`;
}

function patientFormData(form, values) {
  const givenName = values.givenName.trim();
  const familyName = values.familyName.trim();
  const secondFamilyName = values.secondFamilyName.trim();
  const phoneCode = values.code?.trim() || '';
  const phoneNumber = values.phone?.trim() || '';
  if (!givenName) return formError(form, 'Escribe el nombre del paciente.', 'givenName');
  if (!familyName) return formError(form, 'Escribe el apellido del paciente.', 'familyName');
  if (phoneNumber && !validPatientPhoneCode(phoneCode)) return formError(form, 'Selecciona un código telefónico de uno a tres dígitos.', 'code');
  if (phoneNumber && phoneNumber.replace(/\D/g, '').length < 6) return formError(form, 'Escribe un teléfono válido.', 'phone');
  const name = [givenName, familyName, secondFamilyName].filter(Boolean).join(' ');
  return {name, givenName, familyName, secondFamilyName, phoneCode, phoneNumber, email: values.email.trim()};
}

function editPatientDialog(person) {
  if (!person || !owner()) return;
  const fields = patientNameFields(person) + patientPhoneFields(person) +
    inputField('Correo electrónico', 'email', person.email || '', 'email', 'maxlength="120"');
  openDialog('Editar datos', draftForm('patient-edit', fields, 'Guardar cambios'));
  $('[data-form]', overlay).dataset.patient = person.id;
}

function savePatientEdits(form, values) {
  const person = patientById(form.dataset.patient);
  if (!owner() || !person) return formError(form, 'Tu rol no puede editar esta ficha.');
  const data = patientFormData(form, values);
  if (!data) return;
  if (person.completion === 'complete' && !data.phoneNumber && !contactOf(person)) {
    return formError(form, 'La ficha necesita un teléfono directo o un responsable con teléfono.', 'phone');
  }
  Object.assign(person, data);
  closeDialog();
  render('edit-patient:' + person.id);
  toast('Datos guardados en el ejemplo.');
}

const registrationBookingForms = new WeakMap();

function registerDialog(booking = null) {
  const fields = `<fieldset class="registration-fields">
    <legend>Paciente</legend>
    ${patientNameFields()}
    <fieldset class="registration-choices">
      <legend>Identificación</legend>
      <label class="radio"><input type="radio" name="identityBasis" value="own_document" checked> Con documento propio</label>
      <label class="radio"><input type="radio" name="identityBasis" value="minor_without_document"> Menor sin documento</label>
    </fieldset>
    <fieldset class="registration-document" data-register-document>
      <legend>Documento propio</legend>
      <div class="field-pair">
        ${inputField('País emisor (código)', 'documentCountry', 'VE', 'text', 'required maxlength="2" pattern="[A-Za-z]{2}"')}
        <label class="field"><span>Tipo de documento</span><select name="documentType" required>
          ${option('national_id', 'Cédula de identidad')}${option('passport', 'Pasaporte')}
        </select></label>
      </div>
      ${inputField('Número de documento', 'document', '', 'text', 'required maxlength="32"')}
    </fieldset>
    <fieldset data-register-birth hidden disabled>
      <legend>Fecha de nacimiento</legend>
      ${inputField('Nacimiento', 'birthDate', '', 'date', `required max="${TODAY}"`)}
      <p class="small muted">La fecha permite comprobar que el paciente es menor el día de la cita.</p>
    </fieldset>
  </fieldset>
  <fieldset class="registration-fields">
    <legend>Contacto</legend>
    <fieldset class="registration-choices" data-register-contact-source>
      <legend>Teléfono de contacto</legend>
      <label class="radio"><input type="radio" name="contactSource" value="patient" checked> Del paciente</label>
      <label class="radio"><input type="radio" name="contactSource" value="responsible"> De un responsable</label>
    </fieldset>
    ${patientPhoneFields({}, true, false, 'data-register-phone')}
    <fieldset class="registration-responsible" data-register-responsible hidden disabled>
      <legend>Responsable</legend>
      <div class="field-pair">
        ${inputField('Nombre completo', 'responsibleName', '', 'text', 'required maxlength="120"')}
        <label class="field"><span>Parentesco</span><select name="responsibleRelationship" required>
          ${option('', 'Selecciona el parentesco', true)}
          ${['Madre', 'Padre', 'Tutor o tutora', 'Otro'].map(value => option(value, value)).join('')}
        </select></label>
      </div>
      ${patientPhoneFields({}, true, true)}
    </fieldset>
    ${inputField('Correo electrónico <small>(opcional)</small>', 'email', '', 'email', 'maxlength="120"')}
  </fieldset>`;
  openDialog('Registrar paciente', draftForm('register', fields, booking ? 'Registrar y seleccionar' : 'Registrar paciente',
    booking ? 'Volver a la cita' : 'Cancelar'));
  if (booking) {
    $('[data-discard]', booking)?.remove();
    registrationBookingForms.set($('[data-form="register"]', overlay), booking);
  }
}

function updateRegistrationFields(form) {
  const minor = form.elements.identityBasis.value === 'minor_without_document';
  const responsible = minor || form.elements.contactSource.value === 'responsible';
  for (const [selector, visible] of [
    ['[data-register-document]', !minor],
    ['[data-register-birth]', minor],
    ['[data-register-contact-source]', !minor],
    ['[data-register-phone]', !responsible],
    ['[data-register-responsible]', responsible],
  ]) {
    const fields = $(selector, form);
    fields.disabled = !visible;
    fields.hidden = !visible;
  }
  const inactiveError = $('[aria-invalid]:disabled', form);
  if (inactiveError) {
    inactiveError.removeAttribute('aria-invalid');
    inactiveError.removeAttribute('aria-describedby');
    $('[data-error]', form).hidden = true;
  }
}

function resumeBooking(registration, person = null) {
  const booking = registrationBookingForms.get(registration);
  if (!booking) return false;
  registrationBookingForms.delete(registration);
  openDialog('Nueva cita', booking);
  if (person) {
    setBookingPatient(booking, person, true);
    refreshBookingPatientResults(booking);
  } else {
    $('[data-act="register-for-booking"]', booking)?.focus();
  }
  return true;
}

function savePatient(form, values) {
  const data = patientFormData(form, values);
  if (!data) return;
  const minor = values.identityBasis === 'minor_without_document';
  const responsible = minor || values.contactSource === 'responsible';
  const bookingDate = registrationBookingForms.get(form)?.elements.date.value;
  const referenceDate = validDate(bookingDate) ? bookingDate : TODAY;
  let identifier;
  if (minor) {
    if (!minorOn(values.birthDate, referenceDate)) {
      return formError(form, 'El paciente debe ser menor de 18 años en la fecha de la cita.', 'birthDate');
    }
  } else {
    const number = values.document.trim();
    const country = values.documentCountry.trim().toUpperCase();
    const type = values.documentType;
    if (!number) return formError(form, 'Escribe el número de documento.', 'document');
    if (state.patients.some(person => person.identifier && (person.identifier.country || 'VE') === country &&
      (person.identifier.type || 'national_id') === type && term(person.identifier.number) === term(number))) {
      return formError(form, 'Ya existe una ficha con ese documento.', 'document');
    }
    identifier = {country, type, number, status: 'declared'};
  }
  let contact;
  if (responsible) {
    const name = values.responsibleName.trim();
    const phoneNumber = values.responsiblePhone.trim();
    if (!name) return formError(form, 'Escribe el nombre del responsable.', 'responsibleName');
    if (!validPatientPhoneCode(values.responsibleCode) || phoneNumber.replace(/\D/g, '').length < 6) {
      return formError(form, 'Escribe un teléfono válido para el responsable.', 'responsiblePhone');
    }
    contact = {id: 'contact-' + (state.contacts.length + 1), name, phoneCode: values.responsibleCode, phoneNumber,
      relationship: values.responsibleRelationship, role: 'Solo contacto', active: true, since: TODAY, representation: 'none'};
  } else if (!data.phoneNumber) {
    return formError(form, 'Escribe el número de teléfono.', 'phone');
  }
  const id = 'patient-' + (state.patients.length + 1);
  const person = {id, ...data, completion: 'complete', identificationBasis: values.identityBasis};
  if (identifier) person.identifier = identifier;
  if (minor) person.birthDate = values.birthDate;
  if (contact) {
    state.contacts.push(contact);
    person.responsibleIds = [contact.id];
  }
  state.patients.push(person);
  if (resumeBooking(form, person)) return;
  closeDialog();
  showPage('pacientes', {patientId: id});
  toast('Paciente registrado en el ejemplo.');
}

function appointmentClinicalContext(visit) {
  if (!chartCanRead('allergies') && !chartCanRead('encounters')) return '';
  const items = recordsFor(visit.patient);
  const allergies = items.filter(item => item.section === 'allergies' &&
    item.clinicalStatus === 'active' && item.verificationStatus !== 'refuted');
  const start = visit.date + 'T' + visit.start;
  const previous = items.filter(item => item.section === 'encounters' && item.date &&
    item.appointmentId !== visit.id && (item.endedAt || item.date) < start)
    .sort((a, b) => (b.endedAt || b.date).localeCompare(a.endedAt || a.date))[0];
  const previousDate = previous?.date.slice(0, 10);
  const allergyNotice = allergies.length ? `<section class="notice appointment-allergies" aria-labelledby="appointment-allergies-title">
    ${icon('info')}
    <div class="od-stack">
      <h3 id="appointment-allergies-title">Alergias activas en ficha</h3>
      <ul>${allergies.slice(0, 2).map(item => `<li><span>${esc(item.name)}</span>
        ${item.verificationStatus === 'confirmed' ? '' : badge('Sin confirmar', 'amber')}</li>`).join('')}</ul>
      ${allergies.length > 2 ? `<p class="small">${allergies.length - 2} más en el registro clínico</p>` : ''}
    </div>
  </section>` : '';
  return `${allergyNotice}
    ${chartCanRead('encounters') ? `<dl class="appointment-detail-facts appointment-preparation">
      ${fact('Motivo de la cita', visit.reason || 'Sin motivo registrado')}
      <div><dt>Atención previa documentada</dt><dd>
        ${previousDate ? `<time datetime="${esc(previousDate)}">${esc(dateFormat(previousDate, {day: 'numeric', month: 'short', year: 'numeric'}))}</time>
          <span class="small muted">${esc(previous.name)}</span>` : 'Sin registro previo'}
      </dd></div>
    </dl>` : ''}`;
}

function appointmentDialog(visit, feedback = '') {
  const person = patientById(visit?.patient);
  if (!person) return;
  const documentNumber = person.identifier?.number;
  const identityDetail = validDate(person.birthDate)
    ? `Nacimiento · <time datetime="${esc(person.birthDate)}">${esc(dateFormat(person.birthDate, {day: '2-digit', month: '2-digit', year: 'numeric'}))}</time>`
    : documentNumber ? `Documento · …${esc(documentNumber.slice(-4))}` : '';
  const contact = phone(person) ? person : contactOf(person);
  const number = phone(contact);
  const duration = minute(visit.end) - minute(visit.start);
  const active = !closedStatuses.has(visit.status);
  const canConfirm = canConfirmAppointment(visit);
  const canAttend = active && appointmentHasStarted(visit);
  const encounter = chartCanWrite('encounters') && clinicalVisitAllowed(visit);
  const hasEncounter = chartCanRead('encounters') && recordsFor(visit.patient).some(item => item.section === 'encounters' && item.appointmentId === visit.id);
  const conflict = state.conflict?.id === visit.id;
  const withVisit = (label, action, classes = '') => button(label, action + ':' + visit.id, classes);
  const administrativePrimary = canConfirm ? withVisit('Confirmar cita', 'confirm', 'primary')
    : canAttend ? withVisit('Marcar como atendida', 'attend', 'primary') : '';
  const clinicalAction = hasEncounter ? withVisit('Ver atención clínica', 'open-encounter', administrativePrimary ? '' : 'primary')
    : encounter ? withVisit('Registrar atención', 'encounter', administrativePrimary ? '' : 'primary') : '';
  const otherActions = active ? [
    withVisit('Reprogramar', 'reschedule', 'quiet directory-menu-option'),
    canConfirm && canAttend ? withVisit('Marcar como atendida', 'attend', 'quiet directory-menu-option') : '',
    canMarkNoShow(visit) ? withVisit('Marcar como inasistencia', 'ask-no-show', 'quiet directory-menu-option') : '',
    withVisit('Cancelar cita', 'ask-cancel', 'quiet danger directory-menu-option'),
  ].join('') : '';
  const moreLabel = icon('more') + ' Más acciones';
  const moreActions = !otherActions ? ''
    : typeof HTMLElement.prototype.showPopover === 'function'
      ? actionPopover('appointment-actions', 'Más acciones para la cita', moreLabel, otherActions, 'quiet')
      : `<details class="appointment-action-disclosure">
          <summary class="button quiet">${moreLabel}</summary><div>${otherActions}</div>
        </details>`;

  openDialog('Detalle de la cita', `<div class="appointment-detail">
    <div class="appointment-detail-person">
      ${avatar(person)}
      <div class="od-field">
        <p><a class="appointment-detail-name" href="${esc(patientRecordHref(person.id))}" data-act="patient:${esc(person.id)}"
          ${identityDetail ? 'aria-describedby="appointment-patient-identity"' : ''}>${esc(person.name)}</a></p>
        ${identityDetail ? `<p id="appointment-patient-identity" class="small muted">${identityDetail}</p>` : ''}
      </div>
      ${badge(visit.status)}
    </div>
    <dl class="appointment-detail-time">
      <dt class="sr-only">Horario y servicio</dt>
      <dd>
        ${icon('calendar')}
        <div class="appointment-time-text">
          <time datetime="${esc(visit.date)}">${esc(titleCase(longDate(visit.date)))}</time>
          <strong class="od-nowrap">${fromTo(visit)}</strong>
          <span class="appointment-service">${esc(visit.service)}</span>
        </div>
        <span class="appointment-duration od-nowrap">${duration} min</span>
      </dd>
    </dl>
    ${feedback ? `<p class="small appointment-detail-feedback" role="status">${esc(feedback)}</p>` : ''}
    ${conflict ? `<div class="notice appointment-detail-review">${icon('info')}<div class="od-stack">
      <strong>Cambio de horario pendiente</strong>
      ${button('Revisar horario', 'open-conflict', 'text-link')}
    </div></div>` : ''}
    ${appointmentClinicalContext(visit)}
    <dl class="appointment-detail-facts appointment-logistics">
      ${fact('Lugar', appointmentPlace(visit), 'pin')}
      <div><dt>${icon('phone')}Teléfono</dt><dd>${esc(number || 'Sin teléfono registrado')}
        ${contact && contact !== person ? `<span class="small muted">${esc(contact.name)} · Responsable</span>` : ''}</dd></div>
    </dl>
    ${moreActions || administrativePrimary || clinicalAction ? `<div class="appointment-detail-actions">
      ${moreActions}${clinicalAction}${administrativePrimary}
    </div>` : ''}
  </div>`, 'appointment:' + visit.id, true);
}

function noShowDialog(visit) {
  if (!canMarkNoShow(visit)) return;
  const person = patientById(visit.patient);
  openDialog('¿Registrar inasistencia?', `<div class="od-stack">
    <p><strong>${esc(person.name)}</strong> · ${esc(shortDate(visit.date))}, ${fromTo(visit)}</p>
    <p class="muted">La cita quedará como «Ausencia» en el historial. El horario seguirá ocupado.</p>
  </div>
  <div class="form-actions">
    ${button('Volver a la cita', 'appointment:' + visit.id, '', 'autofocus')}
    ${button('Registrar inasistencia', 'no-show:' + visit.id, 'primary')}
  </div>`);
}

function globalSearch() {
  openDialog('Buscar paciente', `<label class="field"><span>Nombre, teléfono o documento</span><input type="search" id="global-query" autocomplete="off" autofocus></label><div class="callback-list" id="global-results" aria-live="polite">${searchMatches('')}</div>`);
}

function searchMatches(query) {
  if (!query.trim()) return '<p class="small muted">Escribe para buscar en el directorio de la consulta.</p>';
  const found = matchingPatients(query).slice(0, 8);
  if (!found.length) return '<p class="small muted">No hay coincidencias.</p>';
  return found.map(person => button(avatar(person) + esc(person.name) + ' · ' + esc(contactValue(person)), 'patient:' + person.id, 'quiet')).join('');
}

function conflictDialog() {
  const conflict = state.conflict;
  if (!conflict) return;
  const visit = visitById(conflict.id);
  openDialog('Revisar horario', `<p>${esc(patientById(visit.patient).name)} · ${esc(visit.service)}</p>
    <div class="conflict-compare">
      <div><strong>Horario vigente</strong><span>${shortDate(visit.date)} · ${fromTo(visit)}</span><small class="muted">La cita sigue en este horario.</small></div>
      <div><strong>Propuesta</strong><span>${shortDate(conflict.date)} · ${fromTo(conflict)}</span><small class="muted">El intervalo ya está ocupado.</small></div>
    </div>
    <div class="form-actions">${button('Conservar horario vigente', 'discard-conflict')}${button('Elegir otro horario', 'resolve-conflict', 'primary')}</div>`);
}

