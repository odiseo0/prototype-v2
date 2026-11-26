const careStatus = {active: 'Activo', suspended: 'Suspendido', closed: 'Cerrado', cancelled: 'Cancelado'};
const careClosed = plan => ['closed', 'cancelled'].includes(plan.planStatus);
const careToday = () => new Date(appointmentDemoTime).toISOString().slice(0, 16);
const carePending = plan => (plan.actions || []).filter(action => !action.completedAt)
  .sort((a, b) => (a.dueDate || '\uffff').localeCompare(b.dueDate || '\uffff'));
const careReviews = plan => (plan.reviews || []).slice().sort((a, b) => b.date.localeCompare(a.date));
const careBadge = plan => badge(careStatus[plan.planStatus] || 'Sin estado',
  plan.planStatus === 'active' ? 'blue' : plan.planStatus === 'suspended' ? 'amber' : 'neutral');

function careDate(date, withTime = false) {
  if (/^\d{4}-\d{2}$/.test(date) && validDate(date + '-01')) {
    return dateFormat(date + '-01', {month: 'long', year: 'numeric'});
  }
  return clinicalDate(date, withTime);
}

function careFollowup(items) {
  const plans = items.filter(plan => plan.section === 'carePlans' && plan.planStatus === 'active');
  if (!plans.length) return '';
  const scheduled = plans.flatMap(plan => [
    ...carePending(plan).filter(action => action.dueDate).map(action => ({plan, label: action.name, date: action.dueDate})),
    ...careReviews(plan).slice(0, 1).filter(review => review.nextDate)
      .map(review => ({plan, label: 'Revisión del plan', date: review.nextDate})),
  ]).sort((a, b) => a.date.localeCompare(b.date));
  const next = scheduled[0];
  const pending = plans.reduce((total, plan) => total + carePending(plan).length, 0);
  return `<section class="clinical-context-group care-overview" aria-labelledby="care-overview-title">
    <div class="clinical-history-head">
      <h3 id="care-overview-title">Seguimiento</h3>
      ${next ? button('Abrir plan ' + icon('right'), 'clinical-jump:' + next.plan.id, 'quiet small-button clinical-context-link')
        : chartSectionLink('Ver planes', 'carePlans')}
    </div>
    ${next ? `<div class="od-field"><strong>${esc(next.label)}</strong>
      <p class="small muted">${esc(careDate(next.date))} · ${esc(next.plan.name)}</p></div>`
      : `<p class="small muted">${pending ? (pending === 1 ? '1 acción pendiente' : pending + ' acciones pendientes') + ' · Sin fecha programada' : 'Sin acciones pendientes ni revisiones programadas.'}</p>`}
  </section>`;
}

function carePlanPage(plans, plan, items) {
  return `<section class="chart-section-panel panel" aria-labelledby="clinical-section-title">
    <div class="clinical-history-head">
      <h2 id="clinical-section-title" tabindex="-1">Planes de cuidados</h2>
      ${plan ? button('Volver a la lista', 'clinical-section-back', 'quiet small-button')
        : button(icon('plus') + ' Nuevo plan', 'clinical-care-new', 'primary small-button')}
    </div>
    ${plan ? carePlanDetail(plan, items) : carePlanList(plans)}
  </section>`;
}

function carePlanList(plans) {
  if (!plans.length) return '<p class="clinical-empty muted">Aún no hay planes de cuidados para este paciente.</p>';
  const current = plans.filter(plan => !careClosed(plan));
  const past = plans.filter(careClosed);
  const list = (heading, entries) => entries.length ? `<section class="care-list-group">
    <h3>${heading}</h3>
    <ul class="chart-record-list">${entries.map(plan => {
      const pending = carePending(plan).length;
      const review = careReviews(plan)[0]?.nextDate;
      const context = [pending === 1 ? '1 acción pendiente' : pending > 1 ? pending + ' acciones pendientes' : '',
        review && !careClosed(plan) ? 'Próxima revisión · ' + careDate(review) : ''].filter(Boolean).join(' · ');
      return `<li>${button(`<span class="od-field"><strong>${esc(plan.name)}</strong>
        ${context ? `<span class="small muted">${esc(context)}</span>` : ''}</span>
        <span class="care-row-end">${careBadge(plan)}${icon('right')}</span>`,
        'clinical-jump:' + plan.id, 'quiet chart-record-button')}</li>`;
    }).join('')}</ul>
  </section>` : '';
  return list('Planes abiertos', current) + list('Planes cerrados o cancelados', past);
}

function carePlanDetail(plan, items) {
  const pending = carePending(plan);
  const completed = (plan.actions || []).filter(action => action.completedAt)
    .sort((a, b) => b.completedAt.localeCompare(a.completedAt));
  const reviews = careReviews(plan);
  const editable = !careClosed(plan);
  const visit = items.find(item => item.id === plan.encounterId && item.section === 'encounters');
  const rows = (entries, done) => `<ul class="care-entries">${entries.map(action => `<li>
    <div class="od-field">
      <strong class="care-text" ${done ? 'data-completed-action="' + esc(action.id) + '" tabindex="-1"' : ''}>${esc(action.name)}</strong>
      ${action.goalId ? `<span class="small muted">Objetivo · ${esc(plan.goals?.find(goal => goal.id === action.goalId)?.name)}</span>` : ''}
      ${done ? `<span class="small muted">Completada · ${esc(careDate(action.completedAt, true))}</span>`
        : action.dueDate ? `<span class="small muted">${action.dueDate < TODAY ? 'Vencida' : 'Fecha prevista'} · ${esc(careDate(action.dueDate))}</span>` : ''}
    </div>
    ${!done && editable ? button('Completar', 'clinical-care-complete:' + action.id, 'small-button',
      `aria-label="Completar ${esc(action.name)}"`) : ''}
  </li>`).join('')}</ul>`;
  return `<article id="clinical-detail" class="care-detail" aria-labelledby="clinical-detail-title">
    <div class="clinical-history-head">
      <div class="od-field"><h3 class="care-text" id="clinical-detail-title" tabindex="-1">${esc(plan.name)}</h3>
        ${plan.purpose ? `<p class="care-text muted">${esc(plan.purpose)}</p>` : ''}</div>
      ${careBadge(plan)}
    </div>
    <dl class="clinical-entry-fields">
      ${editable ? fact('Próxima revisión', reviews[0]?.nextDate ? careDate(reviews[0].nextDate) : 'Sin fecha programada') : ''}
      ${plan.startDate ? fact('Inicio', careDate(plan.startDate)) : ''}
      ${plan.statusReason ? fact('Motivo del estado', plan.statusReason) : ''}
    </dl>
    ${visit ? button('Ver atención vinculada ' + icon('right'), 'clinical-jump:' + visit.id, 'quiet small-button clinical-context-link') : ''}
    ${careGoalSection(plan, items)}
    <section class="care-block" aria-labelledby="care-actions-title">
      <div class="clinical-history-head"><h4 id="care-actions-title">Acciones pendientes</h4>
        ${editable ? button(icon('plus') + ' Añadir acción', 'clinical-care-action:' + plan.id, 'small-button') : ''}</div>
      ${pending.length ? rows(pending, false) : '<p class="small muted">Sin acciones pendientes.</p>'}
      ${completed.length ? `<details class="care-disclosure" ${plan.showCompleted ? 'open' : ''}><summary>Acciones completadas (${completed.length})</summary>
        ${rows(completed, true)}</details>` : ''}
    </section>
    <section class="care-block" aria-labelledby="care-reviews-title">
      <div class="clinical-history-head"><h4 id="care-reviews-title">Revisiones</h4>
        ${editable ? button('Registrar revisión', 'clinical-care-review:' + plan.id, 'primary small-button') : ''}</div>
      ${reviews.length ? `<ol class="care-entries">${reviews.map(review => `<li><div class="od-field">
        <p class="small muted"><time datetime="${esc(review.date)}">${esc(careDate(review.date, true))}</time>
          ${review.reviewer ? ' · ' + esc(review.reviewer) : ''}</p>
        <p class="care-text">${esc(review.summary)}</p>
        ${review.nextDate ? `<p class="small muted">Próxima revisión acordada · ${esc(careDate(review.nextDate))}</p>` : ''}
      </div></li>`).join('')}</ol>` : '<p class="small muted">Aún no se han registrado revisiones.</p>'}
    </section>
    ${editable ? `<div class="group care-block care-management">
      ${button('Editar plan', 'clinical-care-edit:' + plan.id, 'quiet small-button')}
      ${button('Cambiar estado', 'clinical-care-status:' + plan.id, 'quiet small-button')}
    </div>` : ''}
  </article>`;
}

function carePlanFor(id) {
  return recordsFor(state.patientId).find(plan => plan.section === 'carePlans' && plan.id === id);
}

function careAction(operation, id) {
  const chart = chartFor(state.patientId);
  if (chart.section !== 'carePlans') return;
  const plan = carePlanFor(chart.sectionRecords.carePlans);
  if (operation.startsWith('goal-')) return careGoalAction(operation.slice('goal-'.length), id, plan);
  if (operation === 'new') return openCareForm(operation);
  if (!plan || careClosed(plan)) return;
  if (operation === 'complete') {
    const action = (plan.actions || []).find(item => item.id === id && !item.completedAt);
    if (action) openCareForm(operation, plan, action);
    return;
  }
  if (plan.id === id) openCareForm(operation, plan);
}

function openCareForm(operation, plan, action) {
  const person = patientById(state.patientId);
  const title = {new: 'Nuevo plan de cuidados', edit: 'Editar plan de cuidados', action: 'Añadir acción',
    complete: 'Completar acción', review: 'Registrar revisión', status: 'Cambiar estado del plan'}[operation];
  if (!person || !title) return;
  const textarea = (label, name, value = '', required = false, autofocus = false) =>
    `<label class="field"><span>${label}${required ? ' (obligatorio)' : ' <small>(opcional)</small>'}</span>
      <textarea name="${name}" rows="3" maxlength="1500"${required ? ' required' : ''}${autofocus ? ' autofocus' : ''}>${esc(value)}</textarea></label>`;
  let fields;
  if (operation === 'new' || operation === 'edit') {
    const encounters = recordsFor(person.id).filter(item => item.section === 'encounters');
    fields = inputField('Nombre (obligatorio)', 'name', plan?.name, 'text', 'required maxlength="120" autofocus') +
      textarea('Propósito', 'purpose', plan?.purpose) +
      inputField('Inicio <small>(opcional)</small>', 'startDate', plan ? plan.startDate || '' : TODAY,
        plan?.startDate && !validDate(plan.startDate) ? 'text' : 'date',
        plan?.startDate && !validDate(plan.startDate) ? 'maxlength="10" aria-describedby="care-partial-date"'
          : '') +
      (plan?.startDate && !validDate(plan.startDate) ? '<p class="small muted" id="care-partial-date">Usa AAAA-MM o AAAA-MM-DD.</p>' : '') +
      (encounters.length ? `<label class="field"><span>Atención vinculada <small>(opcional)</small></span>
        <select name="encounterId">${option('', 'Sin atención vinculada')}
          ${encounters.map(item => option(item.id, careDate(item.date) + ' · ' + item.name, item.id === plan?.encounterId)).join('')}
        </select></label>` : '');
  } else if (operation === 'action') {
    fields = inputField('Acción (obligatorio)', 'name', '', 'text', 'required maxlength="180" autofocus') +
      inputField('Fecha prevista <small>(opcional)</small>', 'dueDate', '', 'date') +
      (plan.goals?.length ? chartSelect('Objetivo (opcional)', 'goalId',
        {'': 'Sin vincular', ...Object.fromEntries(plan.goals.map(goal => [goal.id, goal.name]))}) : '');
  } else if (operation === 'review') {
    fields = textarea('Resumen y acuerdos', 'summary', '', true, true) +
      inputField('Próxima revisión <small>(opcional)</small>', 'nextDate', '', 'date', `min="${TODAY}"`);
  } else if (operation === 'complete') {
    fields = `<p class="care-text"><strong>${esc(action.name)}</strong></p>
      <p class="muted">Se registrará como completada el ${esc(careDate(careToday(), true))}.</p>`;
  } else {
    fields = `<label class="field"><span>Nuevo estado (obligatorio)</span><select name="planStatus" required autofocus>
      ${option('', 'Selecciona el estado')}
      ${Object.entries(careStatus).filter(([key]) => key !== plan.planStatus)
        .map(([key, label]) => option(key, label)).join('')}
      </select></label>
      <p class="small muted">Cerrar o cancelar el plan fija su estado y conserva las acciones y revisiones para consulta.</p>` +
      textarea('Motivo del cambio', 'statusReason', '', true);
  }
  const context = `<p class="small muted care-text">${esc(person.name)}${plan ? ' · ' + esc(plan.name) : ''}</p>`;
  const save = {new: 'Crear plan', edit: 'Guardar cambios', action: 'Añadir acción',
    complete: 'Confirmar acción completada', review: 'Guardar revisión', status: 'Confirmar estado'}[operation];
  const form = draftForm('clinical-care', context + fields, save, 'Cancelar', operation === 'complete');
  openDialog(title, form);
  Object.assign($('[data-form="clinical-care"]', overlay).dataset, {operation, patient: person.id, plan: plan?.id || '', action: action?.id || ''});
}

function saveCareForm(form, values) {
  const {operation, patient, plan: id, action: actionId} = form.dataset;
  if (!chartCanWrite('carePlans') || clinicalDraft || state.patientTab !== 'clinical' || state.patientId !== patient ||
    chartFor(patient).section !== 'carePlans') return;
  let plan = carePlanFor(id);
  if (operation !== 'new' && (!plan || careClosed(plan))) return formError(form, 'Este plan ya no admite cambios.');
  if (operation === 'new' || operation === 'edit') {
    const name = values.name.trim();
    const startDate = values.startDate.trim();
    const fullDate = startDate.length === 7 ? startDate + '-01' : startDate;
    if (!name) return formError(form, 'Escribe el nombre del plan.', 'name');
    if (startDate && !validDate(fullDate)) return formError(form, 'Indica una fecha de inicio válida.', 'startDate');
    const encounterId = values.encounterId || '';
    if (encounterId && !recordsFor(patient).some(item => item.id === encounterId && item.section === 'encounters')) {
      return formError(form, 'Selecciona una atención de este paciente.', 'encounterId');
    }
    if (!plan) {
      plan = {id: 'record-' + (state.clinical.length + 1), patientId: patient, section: 'carePlans', date: careToday(), planStatus: 'active'};
      state.clinical.push(plan);
    }
    Object.assign(plan, {name, purpose: values.purpose.trim(), startDate, encounterId});
  } else if (operation === 'action') {
    const name = values.name.trim();
    if (!name) return formError(form, 'Describe la acción pendiente.', 'name');
    if (values.dueDate && !validDate(values.dueDate)) return formError(form, 'Indica una fecha válida.', 'dueDate');
    if (values.goalId && !plan.goals?.some(goal => goal.id === values.goalId)) return formError(form, 'Selecciona un objetivo de este plan.', 'goalId');
    const actions = (plan.actions ||= []);
    actions.push({id: plan.id + '-action-' + (actions.length + 1), name, dueDate: values.dueDate, goalId: values.goalId || ''});
  } else if (operation === 'complete') {
    const action = (plan.actions || []).find(item => item.id === actionId && !item.completedAt);
    if (!action) return formError(form, 'Esta acción ya no está pendiente.');
    action.completedAt = careToday();
    plan.showCompleted = true;
  } else if (operation === 'review') {
    const summary = values.summary.trim();
    if (!summary) return formError(form, 'Escribe el resumen de la revisión.', 'summary');
    if (values.nextDate && (!validDate(values.nextDate) || values.nextDate < TODAY)) {
      return formError(form, 'Elige hoy o una fecha posterior.', 'nextDate');
    }
    (plan.reviews ||= []).unshift({summary, date: careToday(), nextDate: values.nextDate, reviewer: currentName()});
  } else if (operation === 'status') {
    const reason = values.statusReason.trim();
    if (!Object.hasOwn(careStatus, values.planStatus) || values.planStatus === plan.planStatus) {
      return formError(form, 'Elige un estado distinto al actual.', 'planStatus');
    }
    if (!reason) return formError(form, 'Escribe el motivo del cambio.', 'statusReason');
    Object.assign(plan, {planStatus: values.planStatus, statusReason: reason});
  } else return;
  closeDialog();
  chartOpenRecord(patient, plan.id);
  if (operation === 'complete') document.querySelector('[data-completed-action="' + CSS.escape(actionId) + '"]')?.focus({preventScroll: true});
  toast({new: 'Plan creado en el ejemplo.', edit: 'Plan actualizado en el ejemplo.', action: 'Acción añadida.',
    complete: 'Acción completada.', review: 'Revisión registrada.', status: 'Estado actualizado.'}[operation]);
}
