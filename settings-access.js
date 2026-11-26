const settingsClinicalSections = ['clinicalProfile', 'conditions', 'allergies', 'encounters', 'notes', 'measurements',
  'immunizations', 'antecedents', 'declaredMedications', 'carePlans', 'diagnosticReports', 'specialtyTemplates'];
const settingsPermissions = {none: 'Sin acceso', read: 'Solo lectura', read_write: 'Lectura y escritura'};
const inviteStatuses = {pending: 'Pendiente', expired: 'Vencida', withdrawn: 'Retirada'};
const deviceStatuses = {current: 'Este equipo', authorized: 'Autorizado', pending: 'Por confirmar', revoked: 'Revocado'};

function createSettingsAccess() {
  return {
    members: [
      {id: 'elena', role: 'owner', email: 'elena@consulta.example', active: true},
      {id: 'lucia', role: 'assistant', name: 'Lucía Torres', email: 'lucia@consulta.example', active: true,
        clinical: Object.fromEntries(settingsClinicalSections.map(section => [section, 'none']))},
    ],
    invitations: [
      {id: 'invite-1', email: 'sofia@consulta.example', status: 'pending', date: TODAY},
      {id: 'invite-2', email: 'paula@consulta.example', status: 'expired', date: shift(TODAY, -8)},
    ],
    devices: [
      {id: 'desk', name: 'Equipo del consultorio', platform: 'Windows', app: 'Nightingale Desktop', status: 'current', last: TODAY},
      {id: 'laptop', name: 'Portátil de la consulta', platform: 'Windows', app: 'Nightingale Desktop', status: 'authorized',
        last: shift(TODAY, -2), confirmationDelayed: true},
      {id: 'backup', name: 'Equipo de respaldo', platform: 'Windows', app: 'Nightingale Desktop', status: 'authorized', last: TODAY},
    ],
    messages: {reminder: true, includeLink: true},
  };
}

const memberName = member => member.role === 'owner' ? state.account.clinician : member.name;
const currentAssistant = () => state.settingsAccess.members.find(member => member.id === 'lucia' && member.active);
const accessDate = value => clinicalKnownDate(value);

function communicationSettings() {
  const {reminder, includeLink} = state.settingsAccess.messages;
  return settingsPanel('Recordatorios de cita', 'Preferencias de avisos para las citas de esta consulta.',
    `<div class="group">${reminder ? button('Ver ejemplo', 'settings-message-preview', 'quiet small-button') : ''}
      ${owner() ? button('Editar avisos', 'settings-messages', 'small-button') : ''}</div>`,
    `<dl class="facts field-pair">${fact('Recordatorios', reminder ? 'Activados en el ejemplo' : 'Desactivados')}
      ${fact('Enlace en el recordatorio', !reminder ? 'Recordatorios desactivados' : includeLink ? 'Incluido' : 'Omitido')}</dl>`) +
    settingsPanel('Acciones del paciente', 'El enlace da acceso a una cita concreta y muestra las opciones que permita la política vigente.', '',
      `<dl class="facts field-pair">${fact('Acciones desde el enlace', 'Confirmar, cancelar o solicitar un cambio, según la política')}
        ${fact('Anticipación y plazos', 'Pendientes de definición')}
        ${fact('Vigencia y verificación del enlace', 'Pendientes de definición')}</dl>`);
}

function previewAppointmentReminder() {
  const {reminder, includeLink} = state.settingsAccess.messages;
  if (!reminder) return;
  const visit = state.appointments.find(item => item.date >= TODAY && !closedStatuses.has(item.status));
  if (!visit) {
    return openDialog('Ejemplo de recordatorio', `<p class="muted">Sin citas de ejemplo disponibles.</p>
      <div class="form-actions">${button('Cerrar', 'close-dialog', '', 'autofocus')}</div>`);
  }
  openDialog('Ejemplo de recordatorio', `<p class="small muted">Vista previa de la configuración actual.</p>
    <section class="settings-impact"><h3>Recordatorio de cita</h3>
      <p>${esc(state.account.practice)} · ${esc(visit.service)}</p><p>${esc(titleCase(longDate(visit.date)))} · ${esc(fromTo(visit))}</p>
      ${includeLink ? '<p class="small muted">Se incluye un enlace personal a la cita.</p>' : ''}</section>
    <div class="form-actions">${button('Cerrar', 'close-dialog', '', 'autofocus')}</div>`);
}

function teamSettings() {
  const {members, invitations} = state.settingsAccess;
  return settingsPanel('Personas de la consulta', 'Cada persona usa su propia cuenta.',
    owner() ? button(icon('plus') + ' Invitar asistente', 'settings-invite', 'primary small-button') : '',
    `<ul class="record-list">${members.map(member => {
      const levels = Object.values(member.clinical || {});
      const canRead = levels.filter(level => level !== 'none').length;
      return `<li><div class="entry"><strong>${esc(memberName(member))}</strong>
        <p>${esc(member.email)}</p><p class="small muted">${member.role === 'owner' ? 'Acceso completo'
          : member.active ? canRead ? canRead + ' secciones clínicas autorizadas' : 'Sin acceso clínico' : 'Acceso retirado'}</p></div>
        <div class="group">${badge(member.role === 'owner' ? 'Dueña' : 'Asistente')}
          ${owner() && member.role === 'assistant' && member.active ? button('Permisos clínicos', 'settings-permissions:' + member.id, 'small-button') : ''}
          ${owner() && member.role === 'assistant' && member.active ? button('Retirar acceso', 'settings-member-remove:' + member.id, 'quiet small-button') : ''}
        </div></li>`;
    }).join('')}</ul>`) + settingsPanel('Invitaciones', 'Invitaciones del ejemplo para el rol de asistente.', '',
    invitations.length ? `<ul class="record-list">${invitations.map(item => `<li>
      <div class="entry"><strong>${esc(item.email)}</strong><p class="small muted">Asistente · ${esc(accessDate(item.date))}</p></div>
      <div class="group">${badge(inviteStatuses[item.status])}
        ${owner() && item.status === 'pending' ? button('Retirar', 'settings-invite-withdraw:' + item.id, 'quiet small-button',
          `aria-label="Retirar invitación de ${esc(item.email)}"`) : ''}
        ${owner() && item.status === 'expired' ? button('Invitar de nuevo', 'settings-invite-resend:' + item.id, 'small-button') : ''}
      </div></li>`).join('')}</ul>` : '<p class="muted">Sin invitaciones registradas.</p>');
}

function deviceSettings() {
  return settingsPanel('Equipos autorizados', 'Revisa desde qué equipos se accede a la consulta.', '',
    `<ul class="record-list">${state.settingsAccess.devices.map(device => `<li>
      <div class="entry"><strong>${esc(device.name)}</strong>
        <p>${esc(device.platform)} · ${esc(device.app)}</p>
        <p class="small muted">Último acceso conocido · ${esc(accessDate(device.last))}</p>
        ${device.status === 'pending' ? '<p class="small muted">La solicitud está pendiente de confirmación.</p>' : ''}</div>
      <div class="group">${badge(deviceStatuses[device.status], device.status === 'pending' ? 'amber' : 'neutral')}
        ${owner() && device.status === 'authorized' ? button('Revocar acceso', 'settings-device-revoke:' + device.id, 'small-button') : ''}
        ${owner() && device.status === 'pending' ? button('Comprobar estado', 'settings-device-check:' + device.id, 'small-button') : ''}
      </div></li>`).join('')}</ul>`);
}

function accessSettingsAction(action, id) {
  const store = state.settingsAccess;
  const member = store.members.find(item => item.id === id && item.role === 'assistant' && item.active);
  const invitation = store.invitations.find(item => item.id === id);
  const device = store.devices.find(item => item.id === id);
  const warning = '<p class="small muted">Este cambio requiere conexión y permiso de administración. El prototipo muestra un resultado simulado.</p>';
  let title, fields, save, safe = false;
  if (action === 'messages' && state.settingsTab === 'communications') {
    title = 'Editar avisos';
    save = 'Guardar avisos';
    fields = `<fieldset class="clinical-editor-group"><legend>Recordatorios</legend>
      <label class="check-line"><input type="checkbox" name="reminder" value="yes" data-settings-reminder
        ${store.messages.reminder ? 'checked' : ''} autofocus> Activar recordatorios de cita</label>
      <label class="check-line"><input type="checkbox" name="includeLink" value="yes"
        ${store.messages.includeLink ? 'checked' : ''} ${store.messages.reminder ? '' : 'disabled'}> Incluir enlace a la cita</label>
    </fieldset><p class="small muted">Los plazos se definirán en la política de la consulta.</p>`;
  } else if (action === 'invite' && state.settingsTab === 'team') {
    title = 'Invitar asistente';
    save = 'Registrar invitación';
    fields = inputField('Correo electrónico (obligatorio)', 'email', '', 'email', 'required maxlength="180" autofocus') +
      '<p class="small muted">La persona usará su propia cuenta. La invitación del ejemplo quedará pendiente.</p>';
  } else if (action === 'permissions' && member && state.settingsTab === 'team') {
    title = 'Permisos clínicos';
    save = 'Guardar permisos';
    fields = `<p><strong>${esc(memberName(member))}</strong> · Asistente</p>${warning}
      <fieldset class="clinical-editor-group"><legend>Acceso por sección</legend><div class="field-pair">
        ${settingsClinicalSections.map((section, index) => chartSelect(chartSectionLabels[section], section, settingsPermissions,
          member.clinical[section] || 'none', index === 0 ? 'autofocus' : '')).join('')}
      </div></fieldset>`;
  } else if (action === 'member-remove' && member && state.settingsTab === 'team') {
    title = 'Retirar acceso a la consulta';
    save = 'Retirar acceso';
    safe = true;
    fields = `<p><strong>${esc(memberName(member))}</strong> perderá el acceso a esta consulta una vez confirmado el cambio.</p>${warning}`;
  } else if (action === 'invite-withdraw' && invitation?.status === 'pending' && state.settingsTab === 'team') {
    title = 'Retirar invitación';
    save = 'Retirar invitación';
    safe = true;
    fields = `<p>La invitación para <strong>${esc(invitation.email)}</strong> quedará retirada en el ejemplo.</p>`;
  } else if (action === 'invite-resend' && invitation?.status === 'expired' && state.settingsTab === 'team') {
    title = 'Invitar de nuevo';
    save = 'Registrar invitación';
    fields = `<p>Se registrará una nueva invitación para <strong>${esc(invitation.email)}</strong>.</p>${warning}`;
  } else if (action === 'device-revoke' && device?.status === 'authorized' && state.settingsTab === 'devices') {
    title = 'Revocar acceso del equipo';
    save = 'Solicitar revocación';
    safe = true;
    fields = `<p><strong>${esc(device.name)}</strong> perderá el acceso cuando se confirme la revocación.</p>
      <p class="small muted">Un equipo desconectado puede conservar su último acceso válido hasta que vuelva a conectarse.</p>`;
  } else if (action === 'device-check' && device?.status === 'pending' && state.settingsTab === 'devices') {
    title = 'Comprobar revocación';
    save = 'Comprobar estado';
    fields = `<p>Consulta el resultado de la solicitud para <strong>${esc(device.name)}</strong>.</p>${warning}`;
  } else return;
  openDialog(title, draftForm('settings-access', fields, save, 'Cancelar', safe));
  Object.assign($('[data-form="settings-access"]', overlay).dataset, {operation: action, record: id, section: state.settingsTab});
}

function saveAccessSettings(form, values) {
  const {operation, record: id, section} = form.dataset;
  if (form.dataset.form !== 'settings-access' || section !== state.settingsTab) return;
  const store = state.settingsAccess;
  const member = store.members.find(item => item.id === id && item.role === 'assistant' && item.active);
  const invitation = store.invitations.find(item => item.id === id);
  const device = store.devices.find(item => item.id === id);
  let feedback;
  if (operation === 'messages') {
    store.messages = {reminder: values.reminder === 'yes', includeLink: values.reminder === 'yes' && values.includeLink === 'yes'};
    feedback = 'Avisos guardados en el ejemplo.';
  } else if (operation === 'invite' || operation === 'invite-resend') {
    if (operation === 'invite-resend' && invitation?.status !== 'expired') return formError(form, 'Esta invitación ya no está vencida.');
    const email = (invitation?.email || values.email || '').trim();
    if (!email) return formError(form, 'Introduce un correo electrónico.', 'email');
    if (store.members.some(item => item.active && term(item.email) === term(email)) ||
      store.invitations.some(item => item.status === 'pending' && term(item.email) === term(email))) {
      return formError(form, 'Ese correo ya tiene acceso o una invitación pendiente.', operation === 'invite' ? 'email' : '');
    }
    store.invitations.push({id: 'invite-' + (store.invitations.length + 1), email, status: 'pending', date: TODAY});
    feedback = 'Invitación registrada en el ejemplo.';
  } else if (operation === 'invite-withdraw' && invitation?.status === 'pending') {
    invitation.status = 'withdrawn';
    feedback = 'Invitación retirada en el ejemplo.';
  } else if (operation === 'permissions' && member) {
    if (settingsClinicalSections.some(key => !Object.hasOwn(settingsPermissions, values[key]))) return;
    member.clinical = Object.fromEntries(settingsClinicalSections.map(key => [key, values[key]]));
    feedback = 'Permisos guardados en el ejemplo.';
  } else if (operation === 'member-remove' && member) {
    member.active = false;
    feedback = 'Acceso retirado en el ejemplo.';
  } else if (operation === 'device-revoke' && device?.status === 'authorized') {
    device.status = device.confirmationDelayed ? 'pending' : 'revoked';
    feedback = device.status === 'pending' ? 'Revocación pendiente de confirmación.' : 'Revocación confirmada en el ejemplo.';
  } else if (operation === 'device-check' && device?.status === 'pending') {
    device.status = 'revoked';
    feedback = 'Revocación confirmada en el ejemplo.';
  } else return formError(form, 'Este registro ya no está disponible.');
  return settingsSaved(feedback);
}
