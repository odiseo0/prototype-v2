const settingsGroups = [
  ['Consulta', [['account', 'Cuenta y preferencias'], ['services', 'Servicios'], ['hours', 'Horarios y bloqueos']]],
  ['Administración', [['communications', 'Comunicaciones'], ['team', 'Equipo y permisos'], ['devices', 'Dispositivos']]],
  ['Registro clínico', [['templates', 'Plantillas clínicas']]],
];

const settingsTitles = Object.fromEntries(settingsGroups.flatMap(([, entries]) => entries));
const practiceTimeZone = 'América/Caracas · UTC−04:00';
const canManageSettings = () => owner() && state.page === 'configuracion';
const serviceIsOffered = service => service.active && service.offerActive !== false;
const serviceMinutes = service => service.offerDuration || service.baseDuration;

function readHourFormat() {
  try { return localStorage.getItem('nightingale-v2-hour-format') === '12' ? '12' : '24'; }
  catch { return '24'; }
}

function displayClock(time) {
  if (state.hourFormat !== '12' || !validTime(time)) return time;
  const [hour, minutes] = time.split(':').map(Number);
  return (hour % 12 || 12) + ':' + String(minutes).padStart(2, '0') + (hour < 12 ? ' a. m.' : ' p. m.');
}

function settingsPanel(title, caption, actions, content) {
  return `<section class="record-section panel">
    <div class="settings-block-head"><div><h2>${title}</h2>${caption ? `<p class="muted">${caption}</p>` : ''}</div>${actions}</div>
    ${content}
  </section>`;
}

function settingsPage() {
  const pages = {account: accountSettings, services: serviceSettings, hours: scheduleSettings,
    communications: communicationSettings, team: teamSettings, devices: deviceSettings, templates: templateSettings};
  const groups = settingsGroups.filter(([, entries]) => entries[0][0] !== 'templates' || chartCanRead('specialtyTemplates'));
  const section = groups.some(([, entries]) => entries.some(([key]) => key === state.settingsTab)) ? state.settingsTab : 'account';
  return pageTitle('Configuración') + `<div class="settings-layout">
    <nav class="settings-navigation" aria-label="Secciones de configuración">
      <div class="chart-section-rail">${groups.map(([label, entries]) => `<div class="chart-nav-group"><p class="small muted">${label}</p>
        ${entries.map(([key, name]) => button(esc(name), 'settings-tab:' + key, 'quiet chart-section-button',
          key === section ? 'aria-current="page"' : '')).join('')}</div>`).join('')}</div>
      <label class="field settings-mobile-select"><span>Sección de configuración</span><select id="settings-section-select">
        ${groups.map(([label, entries]) => `<optgroup label="${label}">${entries.map(([key, name]) =>
          option(key, name, key === section)).join('')}</optgroup>`).join('')}</select></label>
    </nav>
    <div class="settings-content" aria-label="${settingsTitles[section]}">
      ${owner() ? '' : `<p class="small muted settings-access-note">${state.role === 'offline'
        ? 'Sin conexión. Puedes consultar los datos de la cuenta y cambiar tus preferencias locales.'
        : 'Puedes consultar la configuración. Los cambios de la cuenta requieren permiso de administración.'}</p>`}
      ${pages[section]()}
    </div>
  </div>`;
}

function accountSettings() {
  const account = state.account;
  const address = [account.street, account.city, account.region].filter(Boolean).join(', ');
  return settingsPanel('Cuenta', 'Datos compartidos de la consulta.',
    owner() ? button('Editar cuenta', 'settings-account', 'small-button') : '',
    `<dl class="facts field-pair">
      ${fact('Nombre de la consulta', account.practice)}${fact('Profesional', account.clinician)}
      ${fact('Especialidad', account.specialty || 'Sin registrar')}${fact('Lugar de atención', displayPlace(), 'pin')}
      ${fact('Dirección', address)}${fact('Zona horaria de la consulta', practiceTimeZone, 'clock')}
    </dl>`) +
    settingsPanel('Preferencias de este equipo', 'El formato de hora se guarda en este equipo.',
      button('Editar preferencias', 'settings-local', 'small-button'),
      `<dl class="facts field-pair">${fact('Formato de hora', state.hourFormat + ' horas')}${fact('Apariencia', 'Claro')}</dl>`);
}

function accountSettingsDialog() {
  const a = state.account;
  const text = (label, key, required = false) => inputField(label + (required ? ' (obligatorio)' : ' (opcional)'),
    key, a[key], 'text', (required ? 'required ' : '') + 'maxlength="150"' + (key === 'practice' ? ' autofocus' : ''));
  const fields = `<fieldset class="clinical-editor-group"><legend>Datos de la consulta</legend>
    ${text('Nombre de la consulta', 'practice', true)}
    <div class="field-pair">${text('Profesional', 'clinician', true)}${text('Especialidad', 'specialty')}</div></fieldset>
    <fieldset class="clinical-editor-group"><legend>Lugar de atención</legend>
      <div class="field-pair">${text('Nombre del lugar', 'site', true)}${text('Sala o consultorio', 'room')}</div>
      ${text('Dirección', 'street')}
      <div class="field-pair">${text('Ciudad', 'city', true)}${text('Estado', 'region', true)}</div>
      ${text('País', 'country')}
    </fieldset><p class="small muted">Las citas ya registradas conservan el lugar guardado.</p>`;
  openDialog('Editar cuenta', draftForm('settings-account', fields, 'Guardar cuenta'));
}

function serviceSettings() {
  const rows = state.services.map(service => `<li>
    <div class="entry"><strong>${esc(service.name)}</strong>
      <p class="small muted">${serviceMinutes(service)} min para nuevas citas · Base ${service.baseDuration} min</p></div>
    <div class="group">${badge(service.active ? 'Catálogo activo' : 'Catálogo inactivo')}
      ${badge(service.offerActive === false ? 'Oferta inactiva' : 'Oferta activa', serviceIsOffered(service) ? 'green' : 'neutral')}
      ${owner() ? button('Editar', 'settings-service:' + service.id, 'small-button', `aria-label="Editar ${esc(service.name)}"`) : ''}
    </div></li>`);
  return settingsPanel('Servicios', 'Define el catálogo profesional y lo que se ofrece en esta consulta.',
    owner() ? button(icon('plus') + ' Añadir servicio', 'settings-service', 'primary small-button') : '',
    rows.length ? `<ul class="record-list">${rows.join('')}</ul>` : '<p class="muted">Sin servicios registrados.</p>');
}

function serviceSettingsDialog(id) {
  const service = id && state.services.find(item => item.id === id);
  if (id && !service) return;
  const duration = 'min="1" max="1440" step="1"';
  const choices = {yes: 'Activo', no: 'Inactivo'};
  const fields = `<fieldset class="clinical-editor-group"><legend>Catálogo profesional</legend>
    ${inputField('Nombre (obligatorio)', 'name', service?.name, 'text', 'required maxlength="100" autofocus')}
    <div class="field-pair">
      ${inputField('Duración base en minutos', 'duration', service?.baseDuration ?? 30, 'number', 'required ' + duration)}
      ${chartSelect('Estado en el catálogo', 'active', choices, service?.active === false ? 'no' : 'yes')}
    </div></fieldset>
    <fieldset class="clinical-editor-group"><legend>Oferta en esta consulta</legend><div class="field-pair">
      ${inputField('Ajuste en minutos (opcional)', 'offerDuration', service?.offerDuration, 'number', duration)}
      ${chartSelect('Estado de la oferta', 'offerActive', choices, service?.offerActive === false ? 'no' : 'yes')}
    </div><p class="small muted">Sin ajuste, se usa la duración base.</p></fieldset>
    <p class="small muted">Los cambios se aplican a nuevas citas. Las citas guardadas conservan su servicio y duración.</p>`;
  openDialog(service ? 'Editar servicio' : 'Añadir servicio', draftForm('settings-service', fields, 'Guardar servicio'));
  $('[data-form="settings-service"]', overlay).dataset.record = id;
}

function settingsSaved(copy = 'Cambios guardados en el ejemplo.') {
  const focus = dialogRestore;
  closeDialog();
  render(focus);
  toast(copy);
}

function settingsAction(action, id) {
  if (state.page !== 'configuracion') return;
  if (action === 'tab' && Object.hasOwn(settingsTitles, id)) {
    if (id === 'templates' && !chartCanRead('specialtyTemplates')) return;
    state.settingsTab = id;
    render();
    const nav = document.querySelector(`[data-act="settings-tab:${id}"]`);
    (nav?.getClientRects().length ? nav : $('#settings-section-select'))?.focus({preventScroll: true});
    return;
  }
  if (action === 'local') return openDialog('Preferencias de este equipo', draftForm('settings-local',
    chartSelect('Formato de hora', 'hourFormat', {24: '24 horas', 12: '12 horas'}, state.hourFormat, 'autofocus'),
    'Guardar preferencias'));
  if (action === 'message-preview' && state.settingsTab === 'communications') return previewAppointmentReminder();
  if (action === 'template-download') return downloadClinicalTemplate(id);
  if (action === 'template-return' && state.templateOriginPatient && canReadClinicalChart()) {
    const patientId = state.templateOriginPatient;
    state.templateOriginPatient = null;
    return showPage('pacientes', {patientId, tab: 'clinical'});
  }
  if (!canManageSettings()) return;
  if (action === 'account') return accountSettingsDialog();
  if (action === 'service') return serviceSettingsDialog(id);
  if (action.startsWith('schedule-')) return scheduleSettingsAction(action.slice(9), id);
  return accessSettingsAction(action, id);
}

function saveSettings(form, values) {
  const kind = form.dataset.form;
  if (state.page !== 'configuracion') return;
  if (kind === 'settings-local') {
    if (!['12', '24'].includes(values.hourFormat)) return formError(form, 'Elige un formato de hora.', 'hourFormat');
    state.hourFormat = values.hourFormat;
    let savedOnDevice = false;
    try {
      localStorage.setItem('nightingale-v2-hour-format', values.hourFormat);
      savedOnDevice = true;
    } catch {
      // A restricted preview keeps the preference for this session.
    }
    return settingsSaved(savedOnDevice ? 'Preferencia guardada en este equipo.' : 'Preferencia aplicada en esta sesión.');
  }
  if (!canManageSettings()) return formError(form, 'Tu vista solo permite consultar estos datos.');
  if (kind === 'settings-account') {
    for (const key of ['practice', 'clinician', 'site', 'city', 'region']) {
      if (!values[key].trim()) return formError(form, 'Completa este campo.', key);
    }
    for (const key of ['practice', 'clinician', 'specialty', 'site', 'room', 'street', 'city', 'region', 'country']) {
      state.account[key] = values[key].trim();
    }
    return settingsSaved();
  }
  if (kind === 'settings-service') {
    const {record: id} = form.dataset;
    const name = values.name.trim();
    const baseDuration = Number(values.duration);
    const offerDuration = values.offerDuration === '' ? null : Number(values.offerDuration);
    const allowed = value => Number.isInteger(value) && value >= 1 && value <= 1440;
    if (!name) return formError(form, 'Escribe el nombre del servicio.', 'name');
    if (!allowed(baseDuration)) return formError(form, 'Indica entre 1 y 1440 minutos.', 'duration');
    if (offerDuration !== null && !allowed(offerDuration)) return formError(form, 'Indica entre 1 y 1440 minutos.', 'offerDuration');
    if (state.services.some(service => service.id !== id && term(service.name) === term(name))) return formError(form, 'Ya existe un servicio con este nombre.', 'name');
    const existing = state.services.find(item => item.id === id);
    if (id && !existing) return formError(form, 'El servicio ya no está disponible.');
    const service = {name, baseDuration, offerDuration, active: values.active === 'yes', offerActive: values.offerActive === 'yes'};
    if (existing) Object.assign(existing, service);
    else state.services.push({id: 'service-' + (state.services.length + 1), ...service});
    return settingsSaved();
  }
  if (kind === 'settings-schedule') return saveScheduleSettings(form, values);
  return saveAccessSettings(form, values);
}
