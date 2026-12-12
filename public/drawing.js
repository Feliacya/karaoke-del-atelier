'use strict';

const drawingBoard = (() => {
  const board = $('drawing-board');
  const context = board.getContext('2d');
  const color = $('drawing-color');
  const width = $('drawing-width');
  const eraser = $('drawing-eraser');
  const clear = $('drawing-clear');
  let version;
  let pointer;
  let batch;
  let timer;
  let connected = false;

  function paint({ color, width, points }) {
    const x = index => points[index] / 1000 * board.width;
    const y = index => points[index] / 1000 * board.height;
    context.strokeStyle = context.fillStyle = color;
    context.lineWidth = width;
    context.lineCap = context.lineJoin = 'round';
    context.beginPath();
    if (points.length === 2) {
      context.arc(x(0), y(1), width / 2, 0, 2 * Math.PI);
      context.fill();
      return;
    }
    context.moveTo(x(0), y(1));
    for (let index = 2; index < points.length; index += 2) context.lineTo(x(index), y(index + 1));
    context.stroke();
  }

  function reset(nextVersion) {
    version = nextVersion;
    endGesture();
    context.clearRect(0, 0, board.width, board.height);
  }

  function open(drawing) {
    reset(drawing.version);
    drawing.strokes.forEach(paint);
    connected = true;
    board.classList.add('connected');
  }

  function disconnect() {
    connected = false;
    endGesture();
    board.classList.remove('connected');
  }

  function renderRoom(room) {
    $('drawing-title').textContent = room.title || 'Pizarra compartida';
    $('drawing-count').textContent = room.members.filter(member => member.online).length + ' / 10';
    $('drawing-members').replaceChildren(...room.members.map(member => {
      const row = document.createElement('li');
      row.textContent = member.name + (member.id === self ? ' (tú)' : '') +
        (room.host === member.id ? ' · Anfitrión' : '') + (member.online ? '' : ' · Reconectando');
      return row;
    }));
    clear.hidden = room.host !== self;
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
    send('draw-stroke', { ...batch, version });
    batch.points = batch.points.slice(-2);
  }

  function endGesture() {
    clearInterval(timer);
    pointer = null;
    batch = null;
  }

  board.onpointerdown = event => {
    if (!connected || pointer != null || event.button !== 0) return;
    pointer = event.pointerId;
    board.setPointerCapture(pointer);
    batch = {
      color: eraser.getAttribute('aria-pressed') === 'true' ? '#ffffff' : color.value,
      width: Number(width.value), points: point(event)
    };
    let sent = false;
    timer = setInterval(() => {
      if (!sent || batch.points.length > 2) {
        flush();
        sent = true;
      }
    }, 90);
    board.onpointerup = release => {
      if (release.pointerId !== pointer) return;
      if (!sent || batch.points.length > 2) flush();
      endGesture();
    };
  };

  board.onpointermove = event => {
    if (event.pointerId !== pointer || batch.points.length >= 48) return;
    batch.points.push(...point(event));
  };
  board.onlostpointercapture = event => {
    if (event.pointerId === pointer) endGesture();
  };
  eraser.onclick = () => eraser.setAttribute('aria-pressed', String(eraser.getAttribute('aria-pressed') !== 'true'));
  color.oninput = () => eraser.setAttribute('aria-pressed', 'false');
  clear.onclick = () => {
    if (connected && confirm('¿Limpiar la pizarra para todos?')) send('draw-clear');
  };
  return { open, disconnect, receive, renderRoom };
})();
