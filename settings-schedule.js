const scheduleDays = [['1','Lunes'], ['2','Martes'], ['3','Miércoles'], ['4','Jueves'], ['5','Viernes'], ['6','Sábado'], ['0','Domingo']];
const scheduleKinds = {rule: ['scheduleRules', 'Horario semanal'], exception: ['exceptions', 'Excepción'], block: ['scheduleBlocks', 'Bloqueo']};

function settingsWindowsFor(date, rules = state.scheduleRules, exceptions = state.exceptions) {
  const exception = exceptions.find(item => item.date === date);
  if (exception) return exception.kind === 'closed' ? [] : [{start: exception.start, end: exception.end}];
  const rule = rules.filter(item => item.from <= date && (!item.to || date <= item.to))
    .sort((a, b) => b.from.localeCompare(a.from))[0];
  return rule?.days.includes(String(dateObject(date).getUTCDay())) ? rule.intervals : [];
}

function scheduleSettings() {
  const date = value => titleCase(longDate(value)) + ' · ' + value.slice(0, 4);
  const rules = [...state.scheduleRules].sort((a, b) => b.from.localeCompare(a.from)).map(rule => [
    scheduleDays.filter(([key]) => rule.days.includes(key)).map(([, label]) => label).join(', '),
    rule.intervals.map(fromTo).join(' · '), 'Desde ' + date(rule.from) + (rule.to ? ' hasta ' + date(rule.to) : ''), rule.id,
  ]);
  const exceptions = [...state.exceptions].sort((a, b) => a.date.localeCompare(b.date)).map(row => [
    date(row.date), row.kind === 'closed' ? 'Día cerrado' : fromTo(row), row.label, row.id,
  ]);
  const blocks = [...state.scheduleBlocks].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start)).map(row => [
    row.scope === 'global' && !owner() ? 'Bloqueo de agenda' : row.label,
    date(row.date) + ' · ' + fromTo(row), row.scope === 'global' ? 'Toda la agenda del profesional' : 'Esta consulta', row.id,
  ]);
  const list = (entries, kind, emptyCopy) => entries.length ? `<ul class="record-list">${entries.map(([title, info, note, id]) => `<li>
    <div class="entry"><strong>${esc(title)}</strong><p>${esc(info)}</p><p class="small muted">${esc(note)}</p></div>
    ${owner() ? `<div class="group">
      ${button('Editar', 'settings-schedule-edit:' + kind + ':' + id, 'small-button', `aria-label="Editar ${esc(title)}"`)}
      ${button('Quitar', 'settings-schedule-remove:' + kind + ':' + id, 'quiet small-button', `aria-label="Quitar ${esc(title)}"`)}
    </div>` : ''}
  </li>`).join('')}</ul>` : `<p class="muted">${emptyCopy}</p>`;
  const add = (kind, label) => owner() ? button(icon('plus') + ' ' + label, 'settings-schedule-new:' + kind, 'small-button') : '';
  return settingsPanel('Horario semanal', 'Hora de la consulta · ' + practiceTimeZone + '. Si coinciden dos reglas, se aplica la de inicio más reciente.',
    add('rule', 'Añadir regla'), list(rules, 'rule', 'Sin horarios semanales.')) +
    settingsPanel('Excepciones por fecha', 'Cierra un día o cambia su horario habitual.', add('exception', 'Añadir excepción'),
      list(exceptions, 'exception', 'Sin excepciones registradas.')) +
    settingsPanel('Bloqueos', 'Reserva un tramo sin disponibilidad para citas.', add('block', 'Añadir bloqueo'),
      list(blocks, 'block', 'Sin bloqueos registrados.'));
}

function scheduleIntervalFields(label, start, end, value = {}, required = false) {
  const attrs = required ? 'required' : '';
  return `<fieldset class="clinical-editor-group"><legend>${label}</legend><div class="field-pair">
    ${inputField('Desde', start, value.start, 'time', attrs)}${inputField('Hasta', end, value.end, 'time', attrs)}
  </div></fieldset>`;
}

function scheduleSettingsAction(operation, token) {
  const [kind, id = ''] = token.split(':');
  if (state.settingsTab !== 'hours' || !Object.hasOwn(scheduleKinds, kind)) return;
  const [key, name] = scheduleKinds[kind];
  const record = state[key].find(item => item.id === id);
  if (operation !== 'new' && !record) return;
  let fields;
  if (operation === 'remove') {
    fields = `<p>${kind === 'rule' ? 'Se quitará esta regla del horario semanal.' : 'Se quitará este registro del horario.'}</p>
      <p class="small muted">Revisaremos las citas guardadas antes de aplicar el cambio.</p>`;
  } else if (kind === 'rule') {
    const days = record?.days ?? ['1', '2', '3', '4', '5'];
    fields = `<div class="field-pair">
      ${inputField('Vigente desde (obligatorio)', 'from', record?.from || TODAY, 'date', 'required autofocus')}
      ${inputField('Vigente hasta (opcional)', 'to', record?.to, 'date')}
      </div><fieldset class="clinical-editor-group"><legend>Días de atención</legend>
        <div class="settings-weekdays">${scheduleDays.map(([day, label]) => `<label>
          <input type="checkbox" name="day-${day}" value="yes"${days.includes(day) ? ' checked' : ''}>${label}</label>`).join('')}</div>
      </fieldset>` + scheduleIntervalFields('Primer tramo', 'start', 'end', record?.intervals[0], true) +
      scheduleIntervalFields('Segundo tramo (opcional)', 'lateStart', 'lateEnd', record?.intervals[1]);
  } else {
    fields = inputField('Fecha (obligatorio)', 'date', record?.date || TODAY, 'date', `required autofocus min="${record?.date || TODAY}"`);
    if (kind === 'exception') fields += chartSelect('Tipo de excepción', 'kind', {closed: 'Día cerrado', adjusted: 'Horario especial'},
      record?.kind || 'closed', 'data-settings-exception') +
      `<div data-settings-exception-hours${record?.kind === 'adjusted' ? '' : ' hidden'}>
        ${scheduleIntervalFields('Tramo de atención', 'start', 'end', record)}</div>`;
    else fields += chartSelect('Alcance', 'scope', {account: 'Esta consulta', global: 'Toda mi agenda'}, record?.scope || 'account') +
      scheduleIntervalFields('Tramo bloqueado', 'start', 'end', record, true);
    fields += inputField('Motivo administrativo (obligatorio)', 'label', record?.label, 'text', 'required maxlength="120"');
  }
  fields += '<div data-settings-impact hidden></div>';
  openDialog((operation === 'remove' ? 'Quitar ' : operation === 'edit' ? 'Editar ' : 'Añadir ') + name.toLowerCase(),
    draftForm('settings-schedule', fields, operation === 'remove' ? 'Comprobar y quitar' : 'Comprobar y guardar', 'Cancelar', operation === 'remove'));
  Object.assign($('[data-form="settings-schedule"]', overlay).dataset, {operation, kind, record: id});
}

function scheduleWindowFits(visit, windows, blocks) {
  return windows.some(item => item.start <= visit.start && visit.end <= item.end) &&
    !blocks.some(block => block.date === visit.date && block.start < visit.end && visit.start < block.end);
}

function readScheduleRecord(form, values, kind) {
  const fail = (message, field) => {
    formError(form, message, field);
    return null;
  };
  const interval = (start, end) => validTime(start || '') && validTime(end || '') && start < end;
  if (kind === 'rule') {
    const {from, to, start, end, lateStart, lateEnd} = values;
    if (!validDate(from) || !validClinicalKnownDate(from)) return fail('Indica una fecha de inicio válida.', 'from');
    if (to && (!validClinicalKnownDate(to) || to < from)) return fail('El fin debe ser igual o posterior al inicio.', 'to');
    const days = scheduleDays.filter(([day]) => values['day-' + day] === 'yes').map(([day]) => day);
    if (!days.length) return fail('Elige al menos un día de atención.', 'day-1');
    if (!interval(start, end)) return fail('La hora de fin debe ser posterior al inicio.', 'end');
    const intervals = [{start, end}];
    if (lateStart || lateEnd) {
      if (!interval(lateStart, lateEnd) || lateStart <= end) return fail('Completa un segundo tramo posterior al primero.', 'lateStart');
      intervals.push({start: lateStart, end: lateEnd});
    }
    return {from, to, days, intervals};
  }
  const {date, start, end} = values;
  const label = values.label.trim();
  if (!validDate(date) || !validClinicalKnownDate(date)) return fail('Indica una fecha válida.', 'date');
  if (!label) return fail('Escribe el motivo.', 'label');
  if (kind === 'exception' && !['closed', 'adjusted'].includes(values.kind)) return null;
  if (kind === 'block' && !['account', 'global'].includes(values.scope)) return null;
  if (kind === 'block' || values.kind === 'adjusted') {
    if (!interval(start, end)) return fail('La hora de fin debe ser posterior al inicio.', 'end');
  }
  return kind === 'block' ? {kind: 'block', date, start, end, scope: values.scope, label}
    : {date, kind: values.kind, start: values.kind === 'adjusted' ? start : '', end: values.kind === 'adjusted' ? end : '', label};
}

function saveScheduleSettings(form, values) {
  const {operation, kind, record: id} = form.dataset;
  if (state.settingsTab !== 'hours' || !Object.hasOwn(scheduleKinds, kind)) return;
  const [key] = scheduleKinds[kind];
  const rows = state[key];
  if (operation !== 'new' && !rows.some(item => item.id === id)) return formError(form, 'Este registro ya no está disponible.');
  const proposed = operation === 'remove' ? null : readScheduleRecord(form, values, kind);
  if (operation !== 'remove' && !proposed) return;
  if (proposed && kind !== 'block') {
    const dateField = kind === 'rule' ? 'from' : 'date';
    if (rows.some(item => item.id !== id && item[dateField] === proposed[dateField])) {
      return formError(form, 'Ya hay un registro para esa fecha.', dateField);
    }
  }
  const next = rows.filter(item => item.id !== id);
  if (proposed) next.push({id: id || 'schedule-' + (state.scheduleSequence + 1), ...proposed});
  const inputs = {scheduleRules: state.scheduleRules, exceptions: state.exceptions, scheduleBlocks: state.scheduleBlocks, [key]: next};
  const affected = state.appointments.filter(visit => visit.date >= TODAY && !closedStatuses.has(visit.status) &&
    scheduleWindowFits(visit, windowsFor(visit.date), state.scheduleBlocks) &&
    !scheduleWindowFits(visit, settingsWindowsFor(visit.date, inputs.scheduleRules, inputs.exceptions), inputs.scheduleBlocks));
  const impact = $('[data-settings-impact]', form);
  if (affected.length) {
    impact.hidden = false;
    impact.innerHTML = `<div class="settings-impact" role="alert" tabindex="-1">
      <h3>El cambio afecta ${affected.length} ${affected.length === 1 ? 'cita guardada' : 'citas guardadas'}</h3>
      <p class="small muted">Ajusta el horario o resuelve esas citas desde Agenda. Conservamos lo que escribiste aquí.</p>
      <ul class="settings-impact-list">${affected.map(visit => `<li>${esc(patientById(visit.patient)?.name || 'Cita')} ·
        ${esc(longDate(visit.date))} · ${esc(fromTo(visit))}</li>`).join('')}</ul></div>`;
    impact.firstElementChild.focus();
    return;
  }
  state[key] = next;
  if (proposed && !id) state.scheduleSequence += 1;
  return settingsSaved();
}
