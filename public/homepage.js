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
    element: image, slot: image.dataset.homeImage, original: image.dataset.original, defaultAlt: image.alt
  }));
  let current;
  let canEdit = false;

  const artCredit = document.getElementById('homepage-art-credit');
  const membership = document.getElementById('homepage-membership');
  const hero = images.find(image => image.slot === 'hero');
  const preview = document.getElementById('homepage-hero-preview');
  const frameFields = ['heroX', 'heroY', 'heroZoom'];
  const defaults = [50, 50, 100];
  let previewUrl;

  function frame(image, settings) {
    const [x, y, zoom] = frameFields.map((key, index) => settings[key] ?? defaults[index]);
    image.style.objectPosition = x + '% ' + y + '%';
    image.style.transformOrigin = x + '% ' + y + '%';
    image.style.scale = zoom / 100;
  }

  function previewFrame() {
    frame(preview, Object.fromEntries(frameFields.map(key => [key, Number(form.elements[key].value)])));
  }

  function previewImage() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const file = form.elements.heroImage.files[0];
    previewUrl = file ? URL.createObjectURL(file) : null;
    preview.src = form.elements.heroRestore.checked ? hero.original : (previewUrl ?? hero.element.getAttribute('src'));
  }

  for (const key of frameFields) form.elements[key].addEventListener('input', previewFrame);
  for (const key of ['heroImage', 'heroRestore']) form.elements[key].addEventListener('change', previewImage);
  dialog.addEventListener('close', () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  });

  async function refreshCounts() {
    try {
      let response = await fetch('/api/portada/discord');
      if (!response.ok) {
        response = await fetch('https://misuzu-production.up.railway.app/discord/conteos', {
          credentials: 'omit', referrerPolicy: 'no-referrer'
        });
      }
      if (!response.ok) return;
      const counts = await response.json();
      const format = new Intl.NumberFormat('es');
      for (const [key, id] of [['members', 'home-member-count'], ['online', 'home-online-count']]) {
        if (Number.isSafeInteger(counts[key])) document.getElementById(id).textContent = format.format(counts[key]);
      }
    } catch {
      // A later refresh can restore the counts.
    }
  }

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
    for (const { element, slot, original, defaultAlt } of images) {
      element.alt = data.content?.[slot + 'Alt'] ?? defaultAlt;
      const revision = data.images[slot];
      element.onerror = revision ? () => {
        element.onerror = null;
        element.src = original;
      } : null;
      element.src = revision ? imageUrl(slot, revision) : original;
    }
    const credit = data.content?.heroCredit;
    artCredit.textContent = credit ? 'Arte por ' + credit : '';
    artCredit.hidden = !credit;
    frame(hero.element, data.content ?? {});
    renderSections(data);
    tools.hidden = !canEdit;
  }

  document.addEventListener('atelier:account', event => {
    if (event.detail.user) {
      membership.href = '/perfil';
      membership.textContent = 'Mi perfil';
      membership.classList.remove('primary', 'home-join');
      membership.classList.add('secondary');
      document.getElementById('homepage-rules').hidden = true;
    }
    canEdit = event.detail.canEditHomepage === true;
    tools.hidden = !canEdit || !current;
  });

  async function load() {
    try {
      const response = await fetch('/api/portada');
      if (response.ok) {
        showPage(await response.json());
        return;
      }
    } catch {
      // Keep the initial public content available if it cannot be refreshed.
    }
    for (const { element, original } of images) element.src = original;
  }

  document.getElementById('homepage-edit').onclick = () => {
    form.reset();
    form.elements.heroCredit.value = current.content?.heroCredit ?? '';
    sectionFields.replaceChildren();
    for (const section of current.sections ?? []) addSectionFields(section);
    updateSectionLimit();
    for (const text of texts) form.elements[text.dataset.homeText].value = text.textContent.trim();
    for (const { element, slot } of images) form.elements[slot + 'Alt'].value = element.alt;
    for (const [index, key] of frameFields.entries()) form.elements[key].value = current.content?.[key] ?? defaults[index];
    previewImage();
    previewFrame();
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
  refreshCounts();
  setInterval(refreshCounts, 60_000);
})();
