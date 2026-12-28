export const games = new Set(['karaoke', 'tops', 'draw', 'stitch', 'thinkie', 'bingo']);
export const roomCode = /^[A-Za-z0-9_-]{12}$/;

export function directory(env) {
  return env.ROOMS.getByName('atelier-game-directory');
}

export function roomCapacity(room) {
  return room.top || room.drawing || room.stitch ? 10 : 20;
}

export function roomMode(room) {
  return room.top ? 'tops' : room.drawing ? 'draw' : room.stitch ? 'stitch' : room.thinkie ? 'thinkie' : room.bingo ? 'bingo' : 'karaoke';
}

export function roomSummary(room) {
  if (room.visibility && room.visibility !== 'public') return null;
  const online = [...room.members.values()].filter(member => !member.disconnectedUntil);
  const originalHost = room.members.get(room.originalHost);
  const currentHost = room.members.get(room.host);
  const hostReturnsBy = originalHost?.disconnectedUntil || undefined;
  const capacity = roomCapacity(room);
  if (!online.length && (room.thinkie || !hostReturnsBy)) return null;
  const drawingMode = room.drawing ? room.drawing.mode ?? 'free' : undefined;
  const defaultTitle = drawingMode === 'normal' ? 'Dibujos del Atelier' :
    drawingMode === 'free' ? 'Pizarra compartida' : room.stitch ? 'Unicarta' : room.thinkie ? 'Thinkie' : room.bingo ? 'Bingo' : 'Sala de Karaoke';
  return {
    code: room.code, channel:room.channel, visibility: room.visibility ?? 'public',
    mode: roomMode(room), ...(room.singers ? {discordVoice:true} : {}),
    title: room.top?.title || room.title || defaultTitle,
    host: currentHost?.name || originalHost?.name || online[0]?.name,
    hostMemberId: originalHost?.id ?? currentHost?.id, hostDiscordId: (originalHost ?? currentHost)?.discordId, hostReturnsBy: room.thinkie ? undefined : hostReturnsBy,
    // Internal directory only. The public response exposes just the viewer's canReturn flag.
    excluded: [...(room.excluded ?? [])],
    seats: [...room.members.values()].filter(member => member.discordId)
      .map(member => [member.discordId, member.disconnectedUntil || null]),
    capacity, count: online.length, locked: Boolean(room.password), drawingMode,
    available: room.members.size < capacity && (!room.thinkie || room.thinkie.phase === 'waiting') && !room.top?.turns && !room.drawing?.telephone && (!room.stitch || room.stitch.phase === 'waiting') && (!room.contest || room.contest.phase === 'songs'),
    karaokeMode: room.contest ? 'points' : undefined
  };
}

const passwordEncoder = new TextEncoder();

export async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', passwordEncoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({
    name: 'PBKDF2', salt: new Uint8Array(salt), iterations: 100000, hash: 'SHA-256'
  }, key, 256);
}

export async function matchesPassword(password, record) {
  if (typeof password !== 'string' || !password.length || password.length > 64) return false;
  const candidate = await passwordHash(password, record.salt);
  return crypto.subtle.timingSafeEqual(candidate, new Uint8Array(record.hash));
}

export function drawInput(room, member, msg, fail) {
  const drawing = room.drawing;
  if (msg.type === 'draw-clear' && room.host === member.id) {
    drawing.version++;
    drawing.strokes = [];
    return { type: 'draw-reset', version: drawing.version };
  }
  if (msg.version !== drawing.version) return;
  if (['draw-undo', 'draw-redo'].includes(msg.type)) {
    if (changeDrawingHistory(drawing.strokes, member.id, msg.type)) {
      return { type: 'draw-history', version: drawing.version, strokes: visibleStrokes(drawing.strokes) };
    }
    return;
  }
  if (msg.type !== 'draw-stroke') return;
  if (drawing.strokes.length >= 1800 && !drawing.strokes.some(stroke => stroke.author === member.id && stroke.undone)) {
    return fail('La pizarra está llena. El anfitrión puede limpiarla.');
  }
  const stroke = validatedStroke(msg);
  if (!stroke) return;
  appendStroke(drawing.strokes, member.id, msg, stroke);
  return { type: 'draw-stroke', version: drawing.version, stroke, strokeId: strokeId(msg.strokeId), sender: member.id };
}

export function validatedStroke({ color, width, points, shape = 'line' }) {
  if (!['line', 'circle', 'square', 'fill'].includes(shape) ||
      typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color) ||
      !Number.isInteger(width) || width < 2 || width > 32 ||
      !Array.isArray(points) || points.length < 2 || points.length > 48 || points.length % 2 ||
      (shape === 'fill' && points.length !== 2) ||
      (['circle', 'square'].includes(shape) && points.length !== 4) ||
      !points.every(value => Number.isInteger(value) && value >= 0 && value <= 1000)) return;
  return { color, width, points, shape };
}

export function strokeId(value) {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value) ? value : undefined;
}

export function visibleStrokes(strokes = []) {
  return strokes.filter(stroke => !stroke.undone);
}

export function drawingHistory(strokes, author) {
  return {
    undo: strokes.some(stroke => stroke.author === author && !stroke.undone),
    redo: strokes.some(stroke => stroke.author === author && stroke.undone)
  };
}

export function appendStroke(strokes, author, message, stroke) {
  for (let index = strokes.length - 1; index >= 0; index--) {
    if (strokes[index].author === author && strokes[index].undone) strokes.splice(index, 1);
  }
  stroke.author = author;
  stroke.gesture = strokeId(message.gesture) ?? crypto.randomUUID();
  strokes.push(stroke);
}

export function changeDrawingHistory(strokes, author, action) {
  const own = strokes.filter(stroke => stroke.author === author);
  const newestUndo = Math.max(0, ...own.map(stroke => stroke.undone ?? 0));
  const target = action === 'draw-undo' ? own.findLast(stroke => !stroke.undone) :
    own.find(stroke => newestUndo && stroke.undone === newestUndo);
  if (!target) return false;
  for (const stroke of own) {
    if (stroke.gesture === target.gesture) stroke.undone = action === 'draw-undo' ? newestUndo + 1 : 0;
  }
  return true;
}

export function visibleRooms(rooms, account, now = Date.now()) {
  const viewer = account.user?.id;
  return rooms.filter(room => !room.visibility || room.visibility === 'public')
    .filter(room => !viewer || !room.excluded?.includes(viewer))
    .map(({ hostDiscordId, hostMemberId, seats, excluded, ...room }) => ({
      ...room,
      canReturn: Boolean(viewer && seats?.some(([id, until]) => id === viewer && (!until || until > now))),
      canDelete: Boolean(viewer && hostDiscordId === viewer),
      guestHost: account.mode === 'guest' ? hostMemberId : undefined
    }));
}

