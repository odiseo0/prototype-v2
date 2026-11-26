const chartRoleLabels = {owner: 'Médica · Titular', assistant: 'Asistente', reader: 'Consulta clínica', offline: 'Consulta sin conexión'};
const chartReadActions = new Set(['clinical-section', 'clinical-jump', 'clinical-section-back', 'clinical-tooth', 'clinical-dentition',
  'clinical-date-apply', 'clinical-date-clear', 'clinical-page', 'clinical-history-close', 'clinical-history-open', 'clinical-history-return', 'clinical-item',
  'clinical-measurement-kind', 'clinical-measurement-window', 'clinical-measurement-page', 'clinical-measurement-view', 'clinical-medication-view',
  'clinical-pediatric-reading', 'clinical-pediatric-metric', 'clinical-pediatric-return']);

function canReadClinicalChart() {
  return ['owner', 'reader', 'offline'].includes(state.role) ||
    (state.role === 'assistant' && Object.values(currentAssistant()?.clinical || {}).some(level => level !== 'none'));
}

function chartCanRead(section) {
  const key = section === 'dental' ? 'specialtyTemplates' : section;
  if (state.role === 'assistant') return ['read', 'read_write'].includes(currentAssistant()?.clinical[key]);
  return canReadClinicalChart() && (state.role !== 'reader' || !['diagnosticReports', 'declaredMedications'].includes(key));
}

function chartCanWrite(section) {
  const key = section === 'dental' ? 'specialtyTemplates' : section;
  return owner() || (state.role === 'assistant' && currentAssistant()?.clinical[key] === 'read_write');
}

function chartCanUseAction(action, arg) {
  if (owner() || chartReadActions.has(action)) return true;
  if (action === 'clinical-pediatric-start') return chartCanWrite('encounters');
  if (action === 'clinical-pediatric-catalog') return chartCanWrite('specialtyTemplates');
  if (action === 'clinical-report-file-open' || action === 'clinical-report-file-download') {
    return state.role !== 'offline' && chartCanRead('diagnosticReports');
  }
  if (action === 'clinical-correct') {
    const source = recordsFor(state.patientId).find(item => item.id === arg);
    return Boolean(source && ['encounters', 'notes'].includes(source.section) && chartCanWrite(source.section));
  }
  if (['clinical-measure-add', 'clinical-measure-remove'].includes(action)) {
    return chartCanWrite('encounters') && chartCanWrite('measurements');
  }
  if (action.startsWith('clinical-instruction-')) return chartCanWrite('encounters');
  if (clinicalDraft) return chartCanWrite(clinicalDraft.kind);
  return chartCanWrite(chartFor(state.patientId).section);
}

function trimChartActions() {
  if (owner()) return;
  const workspace = $('[data-clinical-workspace]');
  if (!workspace) return;
  for (const control of workspace.querySelectorAll('[data-act]')) {
    const [action, ...args] = control.dataset.act.split(':');
    if (!chartCanUseAction(action, args.join(':'))) control.hidden = true;
  }
  if (state.role === 'offline') {
    for (const history of workspace.querySelectorAll('.clinical-version-history')) {
      history.replaceWith(Object.assign(document.createElement('p'), {
        className: 'small muted', textContent: 'Conéctate para consultar el historial completo de versiones.',
      }));
    }
  }
}
