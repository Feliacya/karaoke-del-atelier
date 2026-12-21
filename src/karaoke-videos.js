const MAX_FILE = 50 * 1024 * 1024;
const MAX_ROOM = 100 * 1024 * 1024;
const CHUNK = 64 * 1024;
const uploadId = /^upload:([a-f0-9-]{36})$/;
export function isUploadedVideo(value) { return typeof value === 'string' && uploadId.test(value); }

export function videoRange(header, size) {
  if (!header) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  let start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  let end = match[1] ? (match[2] ? Math.min(size - 1, Number(match[2])) : size - 1) : size - 1;
  return Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0 && start < size && end >= start ? [start, end] : null;
}
function remove(storage, id) {
  for (const [key] of [...storage.kv.list({ prefix: 'video-chunk:' + id + ':' })]) storage.kv.delete(key);
  storage.kv.delete('video-meta:' + id);
}
function videoType(bytes) {
  if (bytes.length >= 12 && new TextDecoder().decode(bytes.subarray(4, 8)) === 'ftyp') return 'video/mp4';
  if ([0x1a, 0x45, 0xdf, 0xa3].every((v, i) => bytes[i] === v)) return 'video/webm';
  return null;
}
export function cleanKaraokeVideos(storage, room) {
  if (room.top || room.drawing || room.thinkie || room.stitch || room.bingo) return;
  const used = new Set([room.current?.video, ...room.queue.map(item => item.video), ...Object.values(room.contest?.songs ?? {})]);
  for (const [key, meta] of [...storage.kv.list({ prefix: 'video-meta:' })]) {
    const id = key.slice('video-meta:'.length);
    if (!meta.uploading && !used.has(id)) remove(storage, id);
  }
}
export async function karaokeVideo(request, storage, room, guestMode) {
  if (!room || room.top || room.drawing || room.thinkie || room.stitch || room.bingo) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const viewer = request.headers.get('X-Game-Viewer');
  const token = request.headers.get('X-Room-Token') || url.searchParams.get('token');
  const member = [...room.members.values()].find(person => !person.disconnectedUntil &&
    (guestMode ? token && token === person.token : viewer && viewer === person.discordId));
  if (!member) return new Response(null, { status: 403 });
  if (request.method === 'GET') {
    const id = url.searchParams.get('video');
    const meta = isUploadedVideo(id) && storage.kv.get('video-meta:' + id);
    if (!meta || meta.uploading) return new Response(null, { status: 404 });
    const range = videoRange(request.headers.get('Range'), meta.size);
    if (!range) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + meta.size } });
    const [start, end] = range;
    let position = start;
    const stream = new ReadableStream({
      pull(controller) {
        if (position > end) return controller.close();
        const index = Math.floor(position / CHUNK);
        const bytes = storage.kv.get('video-chunk:' + id + ':' + index);
        if (!bytes) return controller.error(new Error('El video ya no está disponible.'));
        const offset = position % CHUNK;
        const chunk = bytes.subarray(offset, Math.min(bytes.length, offset + end - position + 1));
        position += chunk.length;
        controller.enqueue(chunk);
      }
    });
    const headers = { 'Content-Type': meta.type, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    if (request.headers.has('Range')) headers['Content-Range'] = `bytes ${start}-${end}/${meta.size}`;
    return new Response(stream, { status: request.headers.has('Range') ? 206 : 200, headers });
  }
  if (request.method !== 'POST') return new Response(null, { status: 405 });
  if (token !== member.token || room.queue.length >= 50 || (room.contest && (room.contest.phase !== 'songs' || room.contest.songs[member.id]))) {
    return Response.json({ error: 'No puedes agregar otro video en este momento.' }, { status: 409 });
  }
  const type = request.headers.get('Content-Type')?.split(';')[0];
  if (!['video/mp4', 'video/webm'].includes(type)) return Response.json({ error: 'Selecciona un video MP4 o WebM.' }, { status: 400 });
  if (Number(request.headers.get('Content-Length')) > MAX_FILE) return Response.json({ error: 'El video debe pesar hasta 50 MB.' }, { status: 413 });
  const reserved = [...storage.kv.list({ prefix: 'video-meta:' })].reduce((n, [, m]) => n + m.size, 0);
  if (reserved + MAX_FILE > MAX_ROOM) return Response.json({ error: 'La sala alcanzó el espacio disponible para videos (100 MB).' }, { status: 409 });
  const id = 'upload:' + crypto.randomUUID();
  storage.kv.put('video-meta:' + id, { uploading: true, size: MAX_FILE });
  let success = false;
  let size = 0, index = 0, used = 0;
  let buffer = new Uint8Array(CHUNK);
  const reader = request.body?.getReader();
  try {
    if (!reader) return new Response(null, { status: 400 });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_FILE) { await reader.cancel(); return Response.json({ error: 'El video debe pesar hasta 50 MB.' }, { status: 413 }); }
      let offset = 0;
      while (offset < value.length) {
        const count = Math.min(CHUNK - used, value.length - offset);
        buffer.set(value.subarray(offset, offset + count), used); used += count; offset += count;
        if (used === CHUNK) { storage.kv.put('video-chunk:' + id + ':' + index++, buffer); buffer = new Uint8Array(CHUNK); used = 0; }
      }
    }
    if (used) storage.kv.put('video-chunk:' + id + ':' + index, buffer.slice(0, used));
    const first = storage.kv.get('video-chunk:' + id + ':0');
    if (!first || videoType(first) !== type) return Response.json({ error: 'El archivo no es un MP4 o WebM válido.' }, { status: 400 });
    const current = storage.kv.get('room');
    if (!current || current.code !== room.code || current.queue.length >= 50 || !current.members.has(member.id) ||
        current.members.get(member.id).token !== token || current.members.get(member.id).disconnectedUntil ||
        (current.contest && (current.contest.phase !== 'songs' || current.contest.songs[member.id]))) return new Response(null, { status: 409 });
    const title = (url.searchParams.get('name') || 'Video subido').slice(0, 120);
    storage.kv.put('video-meta:' + id, { size, type, title });
    if (current.contest) current.contest.songs[member.id] = id;
    else {
      const entry = { key: crypto.randomUUID(), video: id, title, addedBy: member.name };
      if (current.current) current.queue.push(entry);
      else { current.current = entry; current.playback = { position: 0, at: Date.now(), playing: true }; }
    }
    storage.kv.put('room', current);
    success = true;
    return Response.json({ id });
  } finally {
    if (!success) remove(storage, id);
    reader?.releaseLock();
  }
}
