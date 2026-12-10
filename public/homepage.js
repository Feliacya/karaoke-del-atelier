'use strict';

(() => {
  const dialog = document.getElementById('homepage-dialog');
  const form = document.getElementById('homepage-form');
  const status = document.getElementById('homepage-editor-status');
  const tools = document.getElementById('homepage-tools');
  const update = document.getElementById('homepage-update');
  const sections = document.getElementById('homepage-sections');
  const sectionFields = document.getElementById('homepage-section-fields');
  const sectionTemplate = document.getElementById('homepage-section-template');
  const addSection = document.getElementById('homepage-add-section');
  const sectionLimit = document.getElementById('homepage-section-limit');
  const publish = form.querySelector('button[type="submit"]');
  const texts = [...document.querySelectorAll('[data-home-text]')];
  const images = [...document.querySelectorAll('[data-home-image]')].map(image => ({
    element: image, slot: image.dataset.homeImage, original: image.getAttribute('src')
  }));
  let current;
  let canEdit = false;

  function imageUrl(slot, revision) {
    return '/api/portada/imagen/' + slot + '?v=' + revision;
  }

  function renderSections(data) {
    sections.replaceChildren();
    for (const section of data.sections ?? []) {
      const item = document.createElement('section');
      item.className = 'card homepage-extra';
      if (section.title) {
        const heading = document.createElement('h2');
        heading.textContent = section.title;
        item.append(heading);
      }
      if (section.text) {
        const text = document.createElement('p');
        text.textContent = section.text;
        item.append(text);
      }
      if (data.images[section.id]) {
        const image = document.createElement('img');
        image.src = imageUrl(section.id, data.images[section.id]);
        image.alt = section.alt;
        image.loading = 'lazy';
        item.append(image);
      }
      sections.append(item);
    }
  }

  function updateSectionLimit() {
    const full = sectionFields.childElementCount >= 8;
    addSection.disabled = full;
    sectionLimit.hidden = !full;
  }

  function addSectionFields(section) {
    const fieldset = sectionTemplate.content.firstElementChild.cloneNode(true);
    fieldset.querySelector('[name=sectionId]').value = section.id;
    for (const field of fieldset.querySelectorAll('[data-section-field]')) {
      const fieldName = field.dataset.sectionField;
      field.name = section.id + fieldName;
      if (['Title', 'Text', 'Alt'].includes(fieldName)) field.value = section[fieldName.toLowerCase()] ?? '';
    }
    const preview = fieldset.querySelector('[data-section-preview]');
    const revision = current.images[section.id];
    if (revision) {
      preview.src = imageUrl(section.id, revision);
      preview.alt = section.alt;
      preview.hidden = false;
      fieldset.querySelector('[data-section-remove-image]').hidden = false;
    }
    fieldset.querySelector('[data-section-remove]').onclick = () => {
      fieldset.remove();
      updateSectionLimit();
      addSection.focus();
    };
    sectionFields.append(fieldset);
    updateSectionLimit();
    return fieldset;
  }

  addSection.onclick = () => {
    const fieldset = addSectionFields({ id: 'section-' + crypto.randomUUID() });
    fieldset.querySelector('[data-section-field=Title]').focus();
  };

  function showPage(data) {
    current = data;
    for (const text of texts) {
      const value = data.content?.[text.dataset.homeText];
      if (typeof value === 'string') text.textContent = value;
    }
    for (const { element, slot, original } of images) {
      element.alt = data.content?.[slot + 'Alt'] ?? '';
      const revision = data.images[slot];
      element.src = revision ? imageUrl(slot, revision) : original;
    }
    renderSections(data);
    tools.hidden = !canEdit;
  }

  document.addEventListener('atelier:account', event => {
    canEdit = event.detail.canEditHomepage === true;
    tools.hidden = !canEdit || !current;
  });

  async function load() {
    try {
      const response = await fetch('/api/portada');
      if (response.ok) showPage(await response.json());
    } catch {
      // Keep the initial public content available if it cannot be refreshed.
    }
  }

  document.getElementById('homepage-edit').onclick = () => {
    form.reset();
    sectionFields.replaceChildren();
    for (const section of current.sections ?? []) addSectionFields(section);
    updateSectionLimit();
    for (const text of texts) form.elements[text.dataset.homeText].value = text.textContent.trim();
    for (const { element, slot } of images) form.elements[slot + 'Alt'].value = element.alt;
    status.textContent = '';
    dialog.showModal();
  };
  document.getElementById('homepage-close').onclick = () => dialog.close();

  form.onsubmit = async event => {
    event.preventDefault();
    if (publish.disabled) return;
    const data = new FormData(form);
    data.set('version', String(current.version));
    publish.disabled = true;
    status.textContent = 'Publicando…';
    try {
      const response = await fetch('/api/portada', { method: 'PUT', body: data });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'No pudimos publicar la portada.');
      showPage(result);
      dialog.close();
      update.textContent = 'Los cambios ya están publicados.';
      update.hidden = false;
    } catch (error) {
      status.textContent = error.message || 'No pudimos publicar la portada.';
    } finally {
      publish.disabled = false;
    }
  };
  load();
})();
