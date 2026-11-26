const careGoalKinds = {narrative: 'Narrativo', measurable: 'Medible'};
const careGoalStatuses = {pending: 'Pendiente de evaluación', achieved: 'Alcanzado', not_achieved: 'No alcanzado'};

function careGoalSection(plan, items) {
  const goals = plan.goals || [];
  return `<section class="care-block" aria-labelledby="care-goals-title">
    <div class="clinical-history-head"><h4 id="care-goals-title">Objetivos</h4>
      ${careClosed(plan) ? '' : button(icon('plus') + ' Añadir objetivo', 'clinical-care-goal-new:' + plan.id, 'small-button')}</div>
    ${goals.length ? `<ul class="care-entries">${goals.map(goal => {
      const measurement = items.find(item => item.id === goal.measurementId && item.section === 'measurements');
      const evaluations = goal.evaluations || [];
      return `<li>
        <div class="od-field"><strong class="care-text">${esc(goal.name)}</strong>
          <p class="small muted">${[careGoalKinds[goal.kind], goal.dueDate && 'Plazo · ' + clinicalKnownDate(goal.dueDate)].filter(Boolean).join(' · ')}</p>
          ${goal.expected ? `<p class="clinical-prose">${esc(goal.expected)}${goal.unit ? ' · ' + esc(goal.unit) : ''}</p>` : ''}
          ${measurement ? button('Ver medición vinculada ' + icon('right'), 'clinical-jump:' + measurement.id, 'quiet small-button clinical-context-link') : ''}
          ${badge(careGoalStatuses[evaluations[0]?.status || 'pending'])}
          ${evaluations.length ? `<details class="care-disclosure"><summary>Evaluaciones (${evaluations.length})</summary>
            <ol class="care-entries">${evaluations.map(entry => `<li><div class="od-field">
              <p class="small muted">${esc(clinicalDate(entry.date, true))} · ${esc(entry.author)}</p>
              <strong>${careGoalStatuses[entry.status]}</strong>${entry.note ? `<p class="clinical-prose">${esc(entry.note)}</p>` : ''}
            </div></li>`).join('')}</ol></details>` : ''}
        </div>
        ${careClosed(plan) ? '' : `<div class="group">
          ${button('Editar', 'clinical-care-goal-edit:' + goal.id, 'quiet small-button', `aria-label="Editar objetivo ${esc(goal.name)}"`)}
          ${button('Evaluar', 'clinical-care-goal-evaluate:' + goal.id, 'small-button', `aria-label="Evaluar objetivo ${esc(goal.name)}"`)}
        </div>`}
      </li>`;
    }).join('')}</ul>` : '<p class="small muted">Aún no se han registrado objetivos.</p>'}
  </section>`;
}

function careGoalAction(operation, id, plan) {
  if (!plan || careClosed(plan)) return;
  const goal = plan.goals?.find(item => item.id === id);
  if (operation === 'new' ? plan.id !== id : !goal) return;
  const measurementChoices = {'': 'Sin vincular', ...Object.fromEntries(recordsFor(state.patientId)
    .filter(item => item.section === 'measurements').map(item => {
      const [label, unit] = clinicalMeasurementTypes[item.kind];
      return [item.id, label + ' · ' + clinicalMeasurementValue(item) + ' ' + unit + ' · ' + clinicalDate(item.date, true)];
    }))};
  const evaluation = operation === 'evaluate';
  const fields = `<p class="small muted">${esc(plan.name)}</p>` + (evaluation
    ? `<p><strong>${esc(goal.name)}</strong></p>` + chartSelect('Evaluación (obligatorio)', 'status',
      {'': 'Selecciona el resultado', ...careGoalStatuses}, '', 'required autofocus') +
      chartText('Nota de evaluación (opcional)', 'note')
    : inputField('Nombre del objetivo (obligatorio)', 'name', goal?.name, 'text', 'required maxlength="180" autofocus') +
      chartSelect('Tipo de objetivo', 'kind', careGoalKinds, goal?.kind || 'narrative') +
      chartText('Resultado esperado (opcional)', 'expected', goal?.expected) +
      inputField('Unidad (opcional)', 'unit', goal?.unit, 'text', 'maxlength="40"') +
      chartPartialDate('Plazo (opcional)', 'dueDate', goal?.dueDate) +
      chartSelect('Medición de referencia (opcional)', 'measurementId', measurementChoices, goal?.measurementId));
  openChartForm(evaluation ? 'Evaluar objetivo' : goal ? 'Editar objetivo' : 'Añadir objetivo', 'clinical-care-goal',
    fields, evaluation ? 'Guardar evaluación' : 'Guardar objetivo', {operation, plan: plan.id, goal: goal?.id || ''});
}

function saveCareGoal(form, values) {
  const {patient, plan: planId, goal: id, operation} = form.dataset;
  if (!chartCanWrite('carePlans') || clinicalDraft || state.patientTab !== 'clinical' || state.patientId !== patient ||
    chartFor(patient).section !== 'carePlans') return;
  const plan = carePlanFor(planId);
  if (!plan || careClosed(plan)) return formError(form, 'Este plan ya no admite cambios.');
  const goal = plan.goals?.find(item => item.id === id);
  if (id && !goal) return formError(form, 'Este objetivo ya no está disponible.');
  if (operation === 'evaluate') {
    if (!goal || !Object.hasOwn(careGoalStatuses, values.status)) return;
    (goal.evaluations ||= []).unshift({status: values.status, note: values.note.trim(), date: backgroundClock(), author: currentName()});
  } else if (['edit', 'new'].includes(operation)) {
    const {kind, measurementId} = values;
    const name = values.name.trim();
    const dueDate = values.dueDate.trim();
    if (!name) return formError(form, 'Escribe el objetivo.', 'name');
    if (!Object.hasOwn(careGoalKinds, kind)) return;
    if (dueDate && !validClinicalKnownDate(dueDate)) return formError(form, 'Escribe un plazo válido.', 'dueDate');
    if (measurementId && !recordsFor(patient).some(item => item.id === measurementId && item.section === 'measurements')) {
      return formError(form, 'Selecciona una medición de esta ficha.', 'measurementId');
    }
    const fields = {name, kind, measurementId, dueDate, expected: values.expected.trim(), unit: values.unit.trim()};
    if (goal) Object.assign(goal, fields);
    else {
      const goals = (plan.goals ||= []);
      goals.push({id: plan.id + '-goal-' + (goals.length + 1), ...fields});
    }
  } else return;
  closeDialog();
  chartOpenRecord(patient, plan.id);
  toast(operation === 'evaluate' ? 'Evaluación guardada.' : 'Objetivo guardado.');
}
