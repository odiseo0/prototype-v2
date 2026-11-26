const dentalFieldKinds = {reason: 'Texto obligatorio', material: 'Texto opcional', followup: 'Sí / No'};
const templateStorageKey = 'nightingale-v2-downloaded-templates';
const pediatricTemplate = {
  id: 'pediatrics', version: 1, name: 'Control pediátrico',
  fields: [['', 'Acompañante y motivo'], ['', 'Mediciones y curvas OMS'],
    ['', 'Alimentación y desarrollo'], ['', 'Revisión de vacunas'], ['', 'Seguimiento']],
};

// Nightingale publishes each definition. The device stores only the selected version.
const dentalTemplateCatalog = [
  {id: dentalTemplate.id, description: 'Registra el motivo de la consulta y los acuerdos de seguimiento.', versions: [
    dentalTemplate,
    {...dentalTemplate, version: 2, fields: [
      ['reason', 'Motivo registrado'], ['material', 'Material utilizado'], ['followup', 'Seguimiento acordado'],
    ]},
  ]},
  {id: 'dentistry-followup', description: 'Documenta lo revisado durante una consulta de seguimiento.', versions: [
    {id: 'dentistry-followup', version: 1, name: 'Seguimiento odontológico', fields: [
      ['reason', 'Motivo del control'], ['material', 'Material registrado'], ['followup', 'Nuevo control acordado'],
    ]},
  ]},
];

const clinicalTemplateCatalog = [
  {id: pediatricTemplate.id, specialty: 'Pediatría',
    description: 'Control del lactante, con curvas de crecimiento de la OMS. Se activa en la ficha al guardar el primer control.',
    versions: [pediatricTemplate]},
  ...dentalTemplateCatalog,
];

function findDentalTemplate(id, version) {
  return dentalTemplateCatalog.find(item => item.id === id)?.versions.find(item => item.version === version);
}

function readDownloadedDentalTemplates() {
  const installed = {[dentalTemplate.id]: dentalTemplate.version};
  try {
    const stored = JSON.parse(localStorage.getItem(templateStorageKey) || '{}');
    for (const {id, versions} of clinicalTemplateCatalog) {
      if (versions.some(template => template.version === stored?.[id])) installed[id] = stored[id];
    }
  } catch {
    // The example includes the original template when device storage is unavailable.
  }
  return installed;
}

function downloadedDentalTemplates() {
  return dentalTemplateCatalog.flatMap(({id}) => {
    const version = findDentalTemplate(id, state.downloadedTemplateVersions[id]);
    return version ? [version] : [];
  });
}

function templateSettings() {
  const offline = state.role === 'offline';
  return settingsPanel('Plantillas clínicas', 'Descarga las plantillas publicadas por Nightingale para tu especialidad.', '',
    `<div class="od-stack">
      ${state.templateOriginPatient && canReadClinicalChart() ? `<div>
        ${button('Volver a la ficha', 'settings-template-return', 'small-button')}</div>` : ''}
      ${offline ? '<p class="small muted settings-access-note">Se necesita conexión para descargar plantillas y actualizaciones.</p>' : ''}
      <ul class="record-list">${clinicalTemplateCatalog.map(template => {
        const latest = template.versions.at(-1);
        const installed = state.downloadedTemplateVersions[template.id];
        const update = installed && installed < latest.version;
        const actionLabel = update ? 'Descargar actualización' : 'Descargar plantilla';
        const action = installed !== latest.version && chartCanWrite('specialtyTemplates')
          ? button(actionLabel, 'settings-template-download:' + template.id, 'small-button',
            `aria-label="${actionLabel}: ${esc(latest.name)}"`)
          : '';
        return `<li>
          <div class="entry">
            <strong id="catalog-template-${template.id}" tabindex="-1">${esc(latest.name)}</strong>
            <p class="small muted">${template.specialty || 'Odontología'} · Nightingale · Versión ${latest.version}</p>
            <p>${esc(template.description)}</p>
            <details class="care-disclosure"><summary>Ver campos de la versión ${latest.version}</summary>
              <ul class="small muted">${latest.fields.map(([key, label]) =>
                `<li>${esc(label)}${key ? ' · ' + dentalFieldKinds[key] : ''}</li>`).join('')}</ul>
            </details>
          </div>
          <div class="group">
            ${badge(installed ? 'Versión ' + installed + ' descargada' : 'Sin descargar', installed ? 'green' : 'neutral')}
            ${update ? badge('Actualización disponible', 'blue') : ''}
            ${action}
          </div>
        </li>`;
      }).join('')}</ul>
      <p class="small muted">Las descargas quedan disponibles para nuevos registros. Cada registro conserva la versión que utilizó.</p>
    </div>`);
}

function downloadClinicalTemplate(id) {
  if (state.page !== 'configuracion' || state.settingsTab !== 'templates' || state.role === 'offline' ||
    !chartCanWrite('specialtyTemplates')) return;
  const latest = clinicalTemplateCatalog.find(template => template.id === id)?.versions.at(-1);
  if (!latest || state.downloadedTemplateVersions[id] === latest.version) return;
  state.downloadedTemplateVersions[id] = latest.version;
  let persisted = false;
  try {
    localStorage.setItem(templateStorageKey, JSON.stringify(state.downloadedTemplateVersions));
    persisted = true;
  } catch {
    // A preview can block device storage. The downloaded version remains available in memory.
  }
  render();
  document.getElementById('catalog-template-' + id)?.focus({preventScroll: true});
  toast(persisted ? 'Plantilla disponible en este equipo.' : 'Plantilla disponible durante esta sesión.');
}
