'use strict';

const drawingBoard = (() => {
  const board = $('drawing-board');
  const context = board.getContext('2d');
  const preview = $('drawing-preview').getContext('2d');
  const surface = $('drawing-surface');
  const panel = $('telephone-panel');
  const tools = $('drawing-tools');
  const color = $('drawing-color');
  const width = $('drawing-width');
  const clear = $('drawing-clear');
  const undo = $('drawing-undo');
  const redo = $('drawing-redo');
  let history = {};
  const clock = $('telephone-clock');
  const answer = $('telephone-answer');
  const story = $('telephone-story');
  const previous = $('telephone-previous');
  const pending = new Map();
  let previewFrame;
  let shownPhase;
  let shownBook;
  let shownEntries = 0;
  let tool = 'pencil';
  let version;
  let pointer;
  let batch;
  let timer;
  let clockTimer;
  let connected = false;
  let normal = false;
  let turn;
  let shownRound;

  function flood(ctx, x, y, color) {
    const { width, height } = ctx.canvas;
    const image = ctx.getImageData(0, 0, width, height);
    const pixels = new Uint32Array(image.data.buffer);
    const start = Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x));
    const original = pixels[start];
    const rgba = new Uint8ClampedArray([parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16),
      parseInt(color.slice(5, 7), 16), 255]);
    const replacement = new Uint32Array(rgba.buffer)[0];
    if (original === replacement) return;
    const queue = new Uint32Array(pixels.length);
    const visited = new Uint8Array(pixels.length);
    const components = offset => {
      const alpha = image.data[offset + 3] / 255;
      return [0, 1, 2].map(channel => 255 - (255 - image.data[offset + channel]) * alpha);
    };
    const reference = components(start * 4);
    let tail = 0;
    const add = index => {
      if (visited[index]) return;
      visited[index] = 1;
      const offset = index * 4;
      const alpha = image.data[offset + 3] / 255;
      for (let channel = 0; channel < 3; channel++) {
        const value = 255 - (255 - image.data[offset + channel]) * alpha;
        if (Math.abs(value - reference[channel]) > 24) return;
      }
      pixels[index] = replacement;
      queue[tail++] = index;
    };
    add(start);
    const feather = index => {
      // Preserve the original outline while replacing the white showing through antialiased edges.
      const offset = index * 4;
      const alpha = image.data[offset + 3] / 255;
      if (visited[index] !== 1 || alpha <= 0 || alpha >= 1 || reference.some(channel => channel < 244)) return;
      visited[index] = 2;
      for (let channel = 0; channel < 3; channel++) {
        image.data[offset + channel] = image.data[offset + channel] * alpha + rgba[channel] * (1 - alpha);
      }
      image.data[offset + 3] = 255;
    };
    for (let head = 0; head < tail; head++) {
      const index = queue[head];
      if (index % width) add(index - 1);
      if (index % width !== width - 1) add(index + 1);
      if (index >= width) add(index - width);
      if (index < pixels.length - width) add(index + width);
    }
    for (let head = 0; head < tail; head++) {
      const index = queue[head];
      if (index % width) feather(index - 1);
      if (index % width !== width - 1) feather(index + 1);
      if (index >= width) feather(index - width);
      if (index < pixels.length - width) feather(index + width);
    }
    ctx.putImageData(image, 0, 0);
  }

  function downloadDrawing(canvas) {
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const exportContext = copy.getContext('2d');
    exportContext.fillStyle = '#ffffff';
    exportContext.fillRect(0, 0, copy.width, copy.height);
    exportContext.drawImage(canvas, 0, 0);
    copy.toBlob(blob => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'dibujo-del-atelier.png';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  function paint({ color, width, points, shape = 'line' }, ctx = context) {
    const x = index => points[index] / 1000 * ctx.canvas.width;
    const y = index => points[index] / 1000 * ctx.canvas.height;
    if (shape === 'fill') return flood(ctx, x(0), y(1), color);
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    if (shape !== 'line') {
      const dx = x(2) - x(0);
      const dy = y(3) - y(1);
      const size = Math.min(Math.abs(dx), Math.abs(dy));
      if (!size) return;
      const left = x(0) + (dx < 0 ? -size : 0);
      const top = y(1) + (dy < 0 ? -size : 0);
      if (shape === 'circle') ctx.arc(left + size / 2, top + size / 2, size / 2, 0, 2 * Math.PI);
      else ctx.rect(left, top, size, size);
    } else if (points.length === 2) {
      ctx.arc(x(0), y(1), width / 2, 0, 2 * Math.PI);
      ctx.fill();
      return;
    } else {
      ctx.moveTo(x(0), y(1));
      for (let index = 2; index < points.length; index += 2) ctx.lineTo(x(index), y(index + 1));
    }
    ctx.stroke();
  }

  function showStrokes(strokes = []) {
    context.clearRect(0, 0, board.width, board.height);
    strokes.forEach(stroke => paint(stroke));
  }

  function reset(nextVersion) {
    version = nextVersion;
    dropPending();
    endGesture();
    showStrokes();
  }

  function enableDrawing(value) {
    connected = value;
    board.classList.toggle('connected', value);
    if (!value) endGesture();
    updateHistory(history);
  }

  function open(drawing) {
    normal = drawing.mode === 'normal';
    panel.hidden = !normal;
    tools.hidden = surface.hidden = normal;
    shownRound = shownPhase = undefined;
    if (!normal) {
      reset(drawing.version);
      showStrokes(drawing.strokes);
    }
    updateHistory(drawing.history ?? {});
    enableDrawing(!normal);
  }

  function disconnect() {
    dropPending();
    enableDrawing(false);
    clearInterval(clockTimer);
  }

  function renderRoom(room) {
    $('drawing-title').textContent = room.title || (normal ? 'Dibujos del Atelier' : 'Pizarra compartida');
    $('drawing-count').textContent = room.members.filter(member => member.online).length + ' / 10';
    $('drawing-members').replaceChildren(...room.members.map(member => participantRow(member, [
      room.host === member.id && 'Anfitrión', !member.online && 'Reconectando'
    ].filter(Boolean).join(' · '))));
    clear.hidden = normal ? !connected : room.host !== self;
  }

  function renderStory(view) {
    if (!view.entries) return;
    if (shownBook !== view.book || shownEntries > view.entries.length) {
      shownBook = view.book;
      shownEntries = 0;
      story.replaceChildren();
      fadeGame(story, 300);
    }
    let fresh;
    for (const entry of view.entries.slice(shownEntries)) {
      const article = entry.kind === 'guess' ? story.lastElementChild : document.createElement('article');
      if (entry.kind !== 'guess') {
        article.className = 'telephone-story-card';
        story.append(article);
      }
      const item = document.createElement('div');
      item.className = 'telephone-story-entry';
      const caption = document.createElement('strong');
      caption.textContent = ({
        prompt: 'Frase inicial de ', draw: 'Dibujo de ', guess: 'Respuesta de '
      })[entry.kind] + entry.author;
      item.append(caption);
      if (entry.strokes?.length) {
        const canvas = document.createElement('canvas');
        canvas.width = board.width;
        canvas.height = board.height;
        canvas.setAttribute('aria-label', caption.textContent);
        const ctx = canvas.getContext('2d');
        entry.strokes.forEach(stroke => paint(stroke, ctx));
        item.append(canvas);
        const download = document.createElement('button');
        download.type = 'button';
        download.className = 'secondary story-download';
        download.textContent = 'Descargar dibujo';
        download.onclick = () => downloadDrawing(canvas);
        const actions = document.createElement('div');
        actions.className = 'telephone-story-actions';
        actions.append(download);
        const like = document.createElement('button');
        like.type = 'button';
        like.className = 'secondary story-like';
        like.textContent = '♡ Me gusta';
        actions.append(like);
        item.append(actions);
      } else {
        const text = document.createElement('p');
        text.textContent = entry.text || (entry.kind === 'draw' ? 'Sin dibujo' : 'Sin frase');
        item.append(text);
      }
      article.append(item);
      fresh = item;
    }
    shownEntries = view.entries.length;
    [...story.querySelectorAll('.telephone-story-entry')].forEach((node, step) => {
      const button = node.querySelector('.story-like');
      if (!button) return;
      const entry = view.entries[step];
      button.hidden = !entry.canVote;
      button.setAttribute('aria-pressed', String(entry.liked));
      button.onclick = () => send('draw-like', { book: view.book, step, value: !entry.liked });
    });
    if (fresh) previous.setAttribute('aria-expanded', 'false');
    previous.hidden = story.childElementCount < 3;
    showPrevious();
    if (fresh) fadeGame(fresh, 340);
  }

  function showPrevious() {
    const expanded = previous.getAttribute('aria-expanded') === 'true';
    previous.textContent = expanded ? 'Ocultar dibujos anteriores' : 'Ver dibujos anteriores';
    [...story.children].forEach((card, index) => {
      card.hidden = !expanded && index !== 0 && card !== story.lastElementChild;
    });
  }

  previous.onclick = () => {
    previous.setAttribute('aria-expanded', String(previous.getAttribute('aria-expanded') !== 'true'));
    showPrevious();
  };

  function renderLikes(activity = []) {
    const panel = $('drawing-likes');
    const log = $('drawing-likes-log');
    panel.hidden = activity.length === 0;
    const ids = new Set(activity.map(entry => entry.id));
    for (const row of [...log.children]) if (!ids.has(row.dataset.id)) row.remove();
    const existing = new Set([...log.children].map(row => row.dataset.id));
    for (const entry of activity) {
      if (existing.has(entry.id)) continue;
      const row = participantRow({ id: entry.sender, name: entry.name, avatar: entry.avatar }, '');
      row.dataset.id = entry.id;
      row.querySelector('.participant-name').textContent = entry.name + ' le dio like al dibujo.';
      log.prepend(row);
      fadeGame(row, 360);
    }
  }

  function telephone(view) {
    turn = view;
    const { phase, round, deadline, done } = view;
    const textPhase = phase === 'prompt' || phase === 'guess';
    const drawingPhase = phase === 'draw';
    const reveal = phase === 'reveal';
    const waiting = phase === 'waiting';
    renderWaitingPlayers('drawing-waiting-players', waiting);
    panel.classList.toggle('telephone-waiting', waiting);
    panel.classList.toggle('telephone-draw-turn', drawingPhase && !done);
    $('telephone-welcome-art').hidden = !waiting;
    const title = $('telephone-stage');
    const prompt = $('telephone-prompt');

    if (shownRound !== round || shownPhase !== phase) {
      shownRound = round;
      shownPhase = phase;
      answer.value = '';
      reset(view.version);
      showStrokes(view.draft ?? view.reference);
      fadeGame(panel);
      if (drawingPhase || phase === 'guess') fadeGame(surface);
    }
    const editable = drawingPhase && !done && deadline > Date.now() + clockOffset;
    updateHistory(view.history ?? {});
    enableDrawing(editable);
    tools.hidden = !editable;
    clear.hidden = !editable;
    surface.hidden = !(drawingPhase || phase === 'guess');
    const paper = panel.closest('.drawing-paper');
    paper.classList.toggle('is-revealing', reveal);
    paper.classList.toggle('is-finished', phase === 'finished');
    story.hidden = !reveal;
    if (!reveal) previous.hidden = true;
    if (reveal) renderStory(view);
    else if (phase === 'finished') {
      story.replaceChildren();
      shownBook = undefined;
      shownEntries = 0;
    }
    renderLikes(view.activity);
    showGameResult('drawing-results', view.result, 'likes');
    $('telephone-text').hidden = !textPhase || done;
    $('telephone-label').textContent = phase === 'guess' ? 'Tu interpretación del dibujo' : 'Tu palabra o frase';
    $('telephone-start').hidden = Boolean(discordFrame) || !waiting || !host();
    $('telephone-submit').hidden = !editable;
    $('telephone-next').hidden = !reveal || !host();
    $('telephone-next').textContent = view.book === view.books && view.step === view.steps ? 'Terminar revelación' : 'Siguiente revelación';
    clock.hidden = !deadline;

    if (waiting) {
      title.textContent = '¡Vamos a dibujar!';
      prompt.textContent = 'Cada persona comienza con una frase y luego alternan dibujos e interpretaciones. Tienen ' +
        view.seconds + ' segundos por turno.';
    } else if (reveal) {
      title.textContent = 'Cadena de ' + view.owner + ' · ' + view.book + '/' + view.books + ' · Paso ' + view.step + '/' + view.steps;
      prompt.textContent = '';
    } else if (phase === 'finished') {
      title.textContent = 'Partida terminada';
      prompt.textContent = 'Se mostraron todas las cadenas.';
    } else {
      title.textContent = 'Turno ' + (round + 1) + '/' + view.rounds + ' · ' + ({
        prompt: 'Escribe una frase', draw: 'Dibuja la frase', guess: 'Describe el dibujo'
      })[phase];
      if (done) prompt.textContent = 'Entregado. Esperando al resto (' + view.ready + '/' + view.players + ').';
      else if (drawingPhase) prompt.textContent = view.prompt || 'El turno anterior quedó sin frase. Dibuja lo que quieras.';
      else if (phase === 'guess') prompt.textContent = view.reference?.length ? 'Mira la imagen y escribe lo que crees que representa.' :
        'El turno anterior quedó sin dibujo. Puedes escribir una frase para seguir la cadena.';
      else prompt.textContent = 'Escribe algo que otra persona pueda dibujar.';
    }

    clearInterval(clockTimer);
    if (waiting && discordFrame) {
      const tick=()=>{
        title.textContent=view.startAt?'Empezamos en '+Math.max(0,Math.ceil((view.startAt-Date.now()-clockOffset)/1000))+' s':'Esperando a otra persona';
      };
      tick();
      if(view.startAt) clockTimer=setInterval(tick,250);
    } else if (deadline) {
      const tick = () => {
        const seconds = Math.max(0, Math.ceil((deadline - Date.now() - clockOffset) / 1000));
        clock.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
        if (!seconds) {
          enableDrawing(false);
          $('telephone-text').hidden = $('telephone-submit').hidden = true;
        }
      };
      tick();
      clockTimer = setInterval(tick, 250);
    }
  }

  function updateHistory(next) {
    history = next;
    undo.disabled = !connected || !history.undo;
    redo.disabled = !connected || !history.redo;
  }

  function receive(message) {
    if (message.type === 'draw-controls') {
      updateHistory(message);
    } else if (message.type === 'draw-reset') {
      reset(message.version);
      updateHistory({});
    } else if (message.version === version) {
      if (message.type === 'draw-history') {
        showStrokes(message.strokes);
      } else {
        if (!message.sender || message.sender === self) {
          const entry = pending.get(message.strokeId);
          if (entry) clearTimeout(entry.timeout);
          pending.delete(message.strokeId);
        }
        paint(message.stroke);
      }
      if (typeof message.undo === 'boolean') updateHistory(message);
      schedulePreview();
    }
  }

  function schedulePreview() {
    if (previewFrame) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      preview.clearRect(0, 0, board.width, board.height);
      if ([...pending.values()].some(({ stroke }) => stroke.shape === 'fill')) preview.drawImage(board, 0, 0);
      for (const { stroke } of pending.values()) paint(stroke, preview);
      if (batch && (batch.points.length > 2 || batch.shape === 'line')) paint(batch, preview);
    });
  }

  function dropPending() {
    for (const entry of pending.values()) clearTimeout(entry.timeout);
    pending.clear();
  }

  function point(event) {
    const rect = board.getBoundingClientRect();
    const unit = (value, start, span) => Math.max(0, Math.min(1000, Math.round((value - start) / span * 1000)));
    return [unit(event.clientX, rect.left, rect.width), unit(event.clientY, rect.top, rect.height)];
  }

  function flush() {
    if (!batch) return;
    const stroke = { ...batch };
    const strokeId = crypto.randomUUID();
    const timeout = setTimeout(() => {
      pending.delete(strokeId);
      schedulePreview();
    }, 2500);
    pending.set(strokeId, { stroke, timeout });
    send('draw-stroke', { ...stroke, strokeId, version, round: turn?.round });
    batch.points = batch.points.slice(-2);
    schedulePreview();
  }

  function endGesture() {
    clearInterval(timer);
    const released = pointer;
    pointer = null;
    if (released != null && board.hasPointerCapture(released)) board.releasePointerCapture(released);
    batch = null;
    schedulePreview();
  }

  board.onpointerdown = event => {
    if (!connected || pointer != null || event.button !== 0) return;
    pointer = event.pointerId;
    board.setPointerCapture(pointer);
    const shape = ['circle', 'square', 'fill'].includes(tool) ? tool : 'line';
    batch = { gesture: crypto.randomUUID(), shape, color: tool === 'eraser' ? '#ffffff' : color.value, width: Number(width.value), points: point(event) };
    if (shape === 'fill') {
      flush();
      endGesture();
      return;
    }
    schedulePreview();
    let sent = false;
    if (shape === 'line') {
      timer = setInterval(() => {
        if (!sent || batch.points.length > 2) {
          flush();
          sent = true;
        }
      }, 45);
    }
    board.onpointerup = release => {
      if (release.pointerId !== pointer) return;
      if (shape !== 'line') batch.points = [...batch.points.slice(0, 2), ...point(release)];
      if (!sent || batch.points.length > 2) flush();
      endGesture();
    };
  };

  board.onpointermove = event => {
    if (event.pointerId !== pointer || batch.points.length >= 48) return;
    if (batch.shape === 'line') batch.points.push(...point(event));
    else batch.points = [...batch.points.slice(0, 2), ...point(event)];
    schedulePreview();
  };
  board.onlostpointercapture = event => {
    if (event.pointerId === pointer) endGesture();
  };

  function selectTool(next) {
    tool = next;
    board.dataset.tool = next;
    for (const key of ['pencil', 'eraser', 'circle', 'square', 'fill']) {
      $('drawing-' + key).setAttribute('aria-pressed', String(key === next));
    }
  }
  for (const key of ['pencil', 'eraser', 'circle', 'square', 'fill']) $('drawing-' + key).onclick = () => selectTool(key);
  selectTool('pencil');
  color.oninput = () => { if (tool === 'eraser') selectTool('pencil'); };
  clear.onclick = () => {
    if (connected && confirm(normal ? '¿Limpiar tu dibujo?' : '¿Limpiar la pizarra para todos?')) {
      send('draw-clear', { round: turn?.round });
    }
  };
  $('drawing-download').onclick = () => downloadDrawing(board);
  undo.onclick = () => send('draw-undo', { version, round: turn?.round });
  redo.onclick = () => send('draw-redo', { version, round: turn?.round });
  $('telephone-start').onclick = () => send('telephone-start');
  $('telephone-next').onclick = () => send('telephone-next', { index: turn?.index });
  $('telephone-text').onsubmit = event => {
    event.preventDefault();
    send('telephone-submit', { round: turn?.round, text: answer.value });
  };
  $('telephone-submit').onclick = () => send('telephone-submit', { round: turn?.round });
  return { open, disconnect, receive, renderRoom, telephone };
})();

