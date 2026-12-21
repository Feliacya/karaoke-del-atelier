'use strict';

const roomChat = (() => {
  const timeFormat = new Intl.DateTimeFormat('es', { hour: '2-digit', minute: '2-digit' });
  let panel;
  let form;
  let input;
  let button;
  let log;
  let empty;
  let status;
  let draft;
  let pending = false;

  function showStatus(message) {
    status.textContent = message;
    status.hidden = !message;
  }

  function submit(event) {
    event.preventDefault();
    const text = input.value.trim();
    if (!text || pending || socket?.readyState !== WebSocket.OPEN) return;
    if (draft?.text !== text) draft = { requestId: crypto.randomUUID(), text };
    pending = true;
    button.disabled = true;
    showStatus('');
    send('chat-send', draft);
  }

  function append(message) {
    const entry = document.createElement('article');
    entry.className = 'chat-message';
    if (message.sender === self) entry.classList.add('own');
    const meta = document.createElement('header');
    const name = document.createElement('strong');
    name.textContent = message.name + (message.sender === self ? ' (tú)' : '');
    const time = document.createElement('time');
    const date = new Date(message.at);
    time.dateTime = date.toISOString();
    time.textContent = timeFormat.format(date);
    const text = document.createElement('div');
    text.textContent = message.text;
    meta.append(name, time);
    entry.append(meta, text);
    log.append(entry);
    if (log.childElementCount > 50) log.firstElementChild.remove();
    empty.hidden = true;
  }

  function open(mode, history) {
    if (!panel) {
      const mount = $(({ tops: 'tops-chat', draw: 'draw-chat', stitch: 'stitch-chat', karaoke: 'studio-chat', bingo: 'bingo-chat' })[mode]);
      mount.append($('chat-template').content.cloneNode(true));
      panel = mount.firstElementChild;
      form = panel.querySelector('form');
      input = form.elements.message;
      button = form.querySelector('button');
      log = panel.querySelector('.chat-log');
      empty = panel.querySelector('.chat-empty');
      status = panel.querySelector('.chat-status');
      form.addEventListener('submit', submit);
    }
    log.replaceChildren();
    empty.hidden = Boolean(history.length);
    for (const message of history) append(message);
    log.scrollTop = log.scrollHeight;
    if (draft && history.some(message => message.id === self + ':' + draft.requestId)) {
      if (input.value.trim() === draft.text) input.value = '';
      draft = null;
    }
    pending = false;
    button.disabled = false;
    showStatus('');
  }

  function receive(payload) {
    if (!panel) return;
    if (payload.type === 'chat-message') {
      const pinned = log.scrollHeight - log.clientHeight - log.scrollTop < 28;
      append(payload.message);
      if (pinned || payload.message.sender === self) log.scrollTop = log.scrollHeight;
      return;
    }
    if (draft?.requestId !== payload.requestId) return;
    pending = false;
    button.disabled = false;
    if (payload.error) return showStatus(payload.error);
    if (input.value.trim() === draft.text) input.value = '';
    draft = null;
  }

  function disconnect() {
    if (!panel) return;
    pending = false;
    button.disabled = true;
    showStatus('Reconectando al chat…');
  }

  return { open, receive, disconnect };
})();
