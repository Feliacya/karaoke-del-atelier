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
  const clock = $('telephone-clock');
  const answer = $('telephone-answer');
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

  function paint({ color, width, points, shape = 'line' }, ctx = context) {
    const x = index => points[index] / 1000 * board.width;
    const y = index => points[index] / 1000 * board.height;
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
    endGesture();
    showStrokes();
  }

  function enableDrawing(value) {
    connected = value;
    board.classList.toggle('connected', value);
    if (!value) endGesture();
  }

  function open(drawing) {
    normal = drawing.mode === 'normal';
    panel.hidden = !normal;
    tools.hidden = surface.hidden = normal;
    shownRound = undefined;
    if (!normal) {
      reset(drawing.version);
      showStrokes(drawing.strokes);
    }
    enableDrawing(!normal);
  }

  function disconnect() {
    enableDrawing(false);
    clearInterval(clockTimer);
  }

  function renderRoom(room) {
    $('drawing-title').textContent = room.title || (normal ? 'Teléfono dibujado' : 'Pizarra compartida');
    $('drawing-count').textContent = room.members.filter(member => member.online).length + ' / 10';
    $('drawing-members').replaceChildren(...room.members.map(member => {
      const row = document.createElement('li');
      row.textContent = member.name + (member.id === self ? ' (tú)' : '') +
        (room.host === member.id ? ' · Anfitrión' : '') + (member.online ? '' : ' · Reconectando');
      return row;
    }));
    clear.hidden = normal ? !connected : room.host !== self;
  }

  function telephone(view) {
    turn = view;
    const { phase, round, deadline, done } = view;
    const textPhase = phase === 'prompt' || phase === 'guess';
    const drawingPhase = phase === 'draw';
    const reveal = phase === 'reveal';
    const waiting = phase === 'waiting';
    const title = $('telephone-stage');
    const prompt = $('telephone-prompt');

    if (shownRound !== round || reveal || waiting || phase === 'finished') {
      shownRound = round;
      answer.value = '';
      endGesture();
      version = view.version;
      showStrokes(view.draft ?? view.reference ?? view.strokes);
    }
    const editable = drawingPhase && !done && deadline > Date.now() + clockOffset;
    enableDrawing(editable);
    tools.hidden = !editable;
    clear.hidden = !editable;
    surface.hidden = !(drawingPhase || phase === 'guess' || (reveal && view.kind === 'draw'));
    $('telephone-text').hidden = !textPhase || done;
    $('telephone-label').textContent = phase === 'guess' ? 'Tu interpretación del dibujo' : 'Tu palabra o frase';
    $('telephone-start').hidden = !waiting || !host();
    $('telephone-submit').hidden = !editable;
    $('telephone-next').hidden = !reveal || !host();
    $('telephone-next').textContent = view.book === view.books && view.step === view.steps ? 'Terminar revelación' : 'Siguiente revelación';
    clock.hidden = !deadline;

    if (waiting) {
      title.textContent = 'Teléfono dibujado';
      prompt.textContent = 'Cada persona comienza con una frase. Luego alternan dibujos e interpretaciones. Tienen ' +
        view.seconds + ' segundos por turno.';
    } else if (reveal) {
      title.textContent = 'Cadena de ' + view.owner + ' · ' + view.book + '/' + view.books + ' · Paso ' + view.step + '/' + view.steps;
      prompt.textContent = view.author + ' · ' + (view.kind === 'draw' ? (view.strokes?.length ? 'Dibujo' : 'Sin dibujo') :
        (view.text || 'Sin frase'));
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
    if (deadline) {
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

  function receive(message) {
    if (message.type === 'draw-reset') reset(message.version);
    else if (message.version === version) paint(message.stroke);
  }

  function point(event) {
    const rect = board.getBoundingClientRect();
    const unit = (value, start, span) => Math.max(0, Math.min(1000, Math.round((value - start) / span * 1000)));
    return [unit(event.clientX, rect.left, rect.width), unit(event.clientY, rect.top, rect.height)];
  }

  function flush() {
    if (!batch) return;
    send('draw-stroke', { ...batch, version, round: turn?.round });
    batch.points = batch.points.slice(-2);
  }

  function endGesture() {
    clearInterval(timer);
    pointer = null;
    batch = null;
    preview.clearRect(0, 0, board.width, board.height);
  }

  board.onpointerdown = event => {
    if (!connected || pointer != null || event.button !== 0) return;
    pointer = event.pointerId;
    board.setPointerCapture(pointer);
    const shape = ['circle', 'square'].includes(tool) ? tool : 'line';
    batch = { shape, color: tool === 'eraser' ? '#ffffff' : color.value, width: Number(width.value), points: point(event) };
    let sent = false;
    if (shape === 'line') {
      timer = setInterval(() => {
        if (!sent || batch.points.length > 2) {
          flush();
          sent = true;
        }
      }, 90);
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
    else {
      batch.points = [...batch.points.slice(0, 2), ...point(event)];
      preview.clearRect(0, 0, board.width, board.height);
      paint(batch, preview);
    }
  };
  board.onlostpointercapture = event => {
    if (event.pointerId === pointer) endGesture();
  };

  function selectTool(next) {
    tool = next;
    board.dataset.tool = next;
    for (const key of ['pencil', 'eraser', 'circle', 'square']) {
      $('drawing-' + key).setAttribute('aria-pressed', String(key === next));
    }
  }
  for (const key of ['pencil', 'eraser', 'circle', 'square']) $('drawing-' + key).onclick = () => selectTool(key);
  selectTool('pencil');
  color.oninput = () => { if (tool === 'eraser') selectTool('pencil'); };
  clear.onclick = () => {
    if (connected && confirm(normal ? '¿Limpiar tu dibujo?' : '¿Limpiar la pizarra para todos?')) {
      send('draw-clear', { round: turn?.round });
    }
  };
  $('telephone-start').onclick = () => send('telephone-start');
  $('telephone-next').onclick = () => send('telephone-next', { index: turn?.index });
  $('telephone-text').onsubmit = event => {
    event.preventDefault();
    send('telephone-submit', { round: turn?.round, text: answer.value });
  };
  $('telephone-submit').onclick = () => send('telephone-submit', { round: turn?.round });
  return { open, disconnect, receive, renderRoom, telephone };
})();
