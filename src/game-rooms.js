export const games = new Set(['karaoke', 'tops', 'draw']);
export const roomCode = /^[A-Za-z0-9_-]{12}$/;

export function directory(env) {
  return env.ROOMS.getByName('atelier-game-directory');
}

export function roomSummary(room) {
  const online = [...room.members.values()].filter(member => !member.disconnectedUntil);
  if (!online.length) return null;
  const drawingMode = room.drawing ? room.drawing.mode ?? 'free' : undefined;
  const defaultTitle = drawingMode === 'normal' ? 'Teléfono dibujado' :
    drawingMode === 'free' ? 'Pizarra compartida' : 'Sala de Karaoke';
  return {
    code: room.code, mode: room.top ? 'tops' : room.drawing ? 'draw' : 'karaoke',
    title: room.top?.title || room.title || defaultTitle,
    host: room.members.get(room.host)?.name || online[0].name,
    count: online.length, locked: Boolean(room.password), drawingMode,
    available: room.members.size < 10 && !room.top?.turns && !room.drawing?.telephone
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
  if (msg.type !== 'draw-stroke' || msg.version !== drawing.version) return;
  if (drawing.strokes.length >= 1800) return fail('La pizarra está llena. El anfitrión puede limpiarla.');
  const stroke = validatedStroke(msg);
  if (!stroke) return;
  drawing.strokes.push(stroke);
  return { type: 'draw-stroke', version: drawing.version, stroke, strokeId: strokeId(msg.strokeId), sender: member.id };
}

export function validatedStroke({ color, width, points, shape = 'line' }) {
  if (!['line', 'circle', 'square'].includes(shape) ||
      typeof color !== 'string' || !/^#[a-f0-9]{6}$/i.test(color) ||
      !Number.isInteger(width) || width < 2 || width > 32 ||
      !Array.isArray(points) || points.length < 2 || points.length > 48 || points.length % 2 ||
      (shape !== 'line' && points.length !== 4) ||
      !points.every(value => Number.isInteger(value) && value >= 0 && value <= 1000)) return;
  return { color, width, points, shape };
}

export function strokeId(value) {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value) ? value : undefined;
}
