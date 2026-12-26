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
  // List keys in small batches, without retaining up to 50 MiB of video.
  const prefix = 'video-chunk:' + id + ':';
  for (;;) {
    const keys = [];
    for (const [key] of storage.kv.list({prefix,limit:32})) {
      keys.push(key);
      if (keys.length === 32) break;
    }
    for (const key of keys) storage.kv.delete(key);
    if (keys.length < 32) break;
  }
  storage.kv.delete('video-meta:' + id);
}
const UPLOAD_TTL = 15 * 60 * 1000;

function segmentFits(head, at, size) {
  const width = Math.clz32(head[at]) - 23;
  if (width > 8 || at + width >= head.length) return false;
  const mask = 255 >> width;
  let length = head[at] & mask;
  let unknown = length === mask;
  for (let i=1; i<width; i++) {
    length = length*256 + head[at+i];
    unknown = unknown && head[at+i] === 255;
  }
  // Live recorders can write an unknown-length Segment.
  return unknown || (length > 0 && length <= size - at - width);
}

function validVideo(storage, id, type, size) {
  const chunk = index => storage.kv.get('video-chunk:' + id + ':' + index);
  let bytes = chunk(0);
  if (!bytes || size < 32) return false;
  if (type === 'video/webm') {
    // EBML header with a WebM DocType followed by a Segment.
    const head = bytes.subarray(0,4096);
    const width = Math.clz32(head[4]) - 23;
    if (new DataView(head.buffer,head.byteOffset).getUint32(0) !== 0x1a45dfa3 || width > 8) return false;
    let length = head[4] & (255 >> width);
    for (let i=1;i<width;i++) length = length*256 + head[4+i];
    const end = 4 + width + length;
    return end + 8 < head.length && new DataView(head.buffer,head.byteOffset).getUint32(end) === 0x18538067 &&
      segmentFits(head,end+4,size) && head.subarray(4+width,end).some((_,i,data) =>
        data[i]===0x42 && data[i+1]===0x82 && data[i+2]===0x84 &&
        String.fromCharCode(...data.subarray(i+3,i+7))==='webm');
  }
  // Walk MP4 boxes without loading the media payload into memory.
  let index = 0, movie = false, media = false, at = 0;
  for (let count=0; at < size && count < 4096; count++) {
    if (index !== Math.floor(at/CHUNK)) {
      index = Math.floor(at/CHUNK);
      bytes = chunk(index);
    }
    if (!bytes || size-at < 8) return false;
    let header = bytes.subarray(at%CHUNK,at%CHUNK+16);
    if (header.length < 16 && size-at > header.length) {
      const next = chunk(index+1);
      if (!next) return false;
      header = Uint8Array.of(...header,...next.subarray(0,16-header.length));
    }
    const view = new DataView(header.buffer,header.byteOffset,header.length);
    let length = view.getUint32(0) || size-at;
    const tag = String.fromCharCode(...header.subarray(4,8));
    const minimum = length === 1 ? 16 : 8;
    if (minimum === 16) {
      if (header.length < 16 || view.getUint32(8)) return false;
      length = view.getUint32(12);
    }
    if (length < minimum || length > size-at) return false;
    if (!at && (tag !== 'ftyp' || length < minimum+8)) return false;
    if (tag === 'moov' && length >= minimum+8) movie = true;
    if (tag === 'mdat' && length > minimum) media = true;
    at += length;
  }
  return at === size && movie && media;
}
export function cleanKaraokeVideos(storage, room) {
  if (room.top || room.drawing || room.thinkie || room.stitch || room.bingo) return;
  const used = new Set([room.current?.video, ...room.queue.map(item => item.video), ...Object.values(room.contest?.songs ?? {})]);
  for (const [key, meta] of [...storage.kv.list({ prefix: 'video-meta:' })]) {
    const id = key.slice('video-meta:'.length);
    if (meta.uploading ? (!meta.expiresAt || meta.expiresAt <= Date.now()) : !used.has(id)) remove(storage, id);
  }
}
export async function karaokeVideo(request, storage, room, guestMode, schedule) {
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
  const owner = member.discordId || member.id;
  cleanKaraokeVideos(storage, room);
  const files = [...storage.kv.list({ prefix: 'video-meta:' })].map(([,m])=>m);
  const own = files.filter(m=>m.owner===owner);
  const total = list => list.reduce((n,m)=>n+m.size,0);
  const available = Math.min(MAX_ROOM-total(files), MAX_FILE-total(own));
  const declared = Number(request.headers.get('Content-Length'));
  if (own.some(m=>m.uploading) || available <= 0 || declared > available)
    return Response.json({error:'Espera a que termine la subida o se libere espacio. Máximo 50 MiB por persona y 100 MiB por sala.'},{status:409});
  const reservation = declared > 0 ? declared : available;
  const id = 'upload:' + crypto.randomUUID();
  const expiresAt = Date.now()+UPLOAD_TTL;
  storage.kv.put('video-meta:' + id, { uploading:true, size:reservation, owner, expiresAt });
  let success = false;
  let size = 0, index = 0, used = 0;
  let buffer = new Uint8Array(CHUNK);
  const reader = request.body?.getReader();
  try {
    if (schedule) await schedule(room);
    if (!reader) return new Response(null, { status: 400 });
    while (true) {
      const { done, value } = await reader.read();
      if (Date.now() >= expiresAt || !storage.kv.get('video-meta:' + id)) {
        await reader.cancel();
        return new Response(null,{status:409});
      }
      if (done) break;
      size += value.byteLength;
      if (size > reservation) { await reader.cancel(); return Response.json({ error: 'El video debe pesar hasta 50 MB.' }, { status: 413 }); }
      let offset = 0;
      while (offset < value.length) {
        const count = Math.min(CHUNK - used, value.length - offset);
        buffer.set(value.subarray(offset, offset + count), used); used += count; offset += count;
        if (used === CHUNK) { storage.kv.put('video-chunk:' + id + ':' + index++, buffer); buffer = new Uint8Array(CHUNK); used = 0; }
      }
    }
    if (used) storage.kv.put('video-chunk:' + id + ':' + index, buffer.slice(0, used));
    if (!validVideo(storage,id,type,size)) return Response.json({ error: 'El archivo no es un MP4 o WebM válido.' }, { status: 400 });
    const current = storage.kv.get('room');
    if (!current || current.code !== room.code || current.queue.length >= 50 || !current.members.has(member.id) ||
        current.members.get(member.id).token !== token || current.members.get(member.id).disconnectedUntil ||
        (current.contest && (current.contest.phase !== 'songs' || current.contest.songs[member.id]))) return new Response(null, { status: 409 });
    const title = (url.searchParams.get('name') || 'Video subido').slice(0, 120);
    storage.kv.put('video-meta:' + id, { size, type, title, owner });
    if (current.contest) current.contest.songs[member.id] = id;
    else {
      const entry = { key: crypto.randomUUID(), video: id, title, addedBy: member.name };
      if (current.current) current.queue.push(entry);
      else { current.current = entry; current.playback = { position: 0, at: Date.now(), playing: current.singers?.length !== 0 }; }
    }
    storage.kv.put('room', current);
    success = true;
    return Response.json({ id });
  } finally {
    if (!success) remove(storage, id);
    reader?.releaseLock();
  }
}
