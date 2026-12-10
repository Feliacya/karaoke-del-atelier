'use strict';

(() => {
  const dialog = document.getElementById('homepage-dialog');
  const form = document.getElementById('homepage-form');
  const status = document.getElementById('homepage-editor-status');
  const tools = document.getElementById('homepage-tools');
  const update = document.getElementById('homepage-update');
  const publish = form.querySelector('button[type="submit"]');
  const texts = [...document.querySelectorAll('[data-home-text]')];
  const images = [...document.querySelectorAll('[data-home-image]')].map(image => ({
    element: image, slot: image.dataset.homeImage, original: image.getAttribute('src')
  }));
  let current;
  let canEdit = false;

  function showPage(data) {
    current = data;
    for (const text of texts) {
      const value = data.content?.[text.dataset.homeText];
      if (typeof value === 'string') text.textContent = value;
    }
    for (const { element, slot, original } of images) {
      element.alt = data.content?.[slot + 'Alt'] ?? '';
      const revision = data.images[slot];
      element.src = revision ? '/api/portada/imagen/' + slot + '?v=' + revision : original;
    }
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
