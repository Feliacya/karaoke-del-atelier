const imageKey = /^image:([a-f0-9-]{36}):(\d{1,2})$/;

export function isTopImage(value) {
  return typeof value === 'string' && imageKey.test(value);
}

export function isTopImageUrl(value) {
  if (typeof value !== 'string' || !value.startsWith('image-url:') || value.length > 2058) return false;
  const url = URL.parse(value.slice('image-url:'.length));
  return Boolean(url && url.protocol === 'https:' && !url.username && !url.password && !url.port &&
    /\.[a-z]{2,}$/i.test(url.hostname) && !/\.(?:localhost|local|internal|test|invalid)$/i.test(url.hostname));
}

export async function topImage(request, storage, room, guestMode) {
  if (!room?.top) return new Response(null, { status: 404 });
  const url = new URL(request.url);
  const key = url.searchParams.get('image');
  const viewer = request.headers.get('X-Game-Viewer');
  const members = [...room.members.values()];
  if (!guestMode && (!viewer || !members.some(member => member.discordId === viewer))) return new Response(null, { status: 403 });
  if (request.method === 'GET') {
    if (!isTopImage(key) || !room.top.revealed.some(entry => entry.video === key)) return new Response(null, { status: 404 });
    const image = storage.kv.get(key);
    if (!image) return new Response(null, { status: 404 });
    return new Response(image.bytes, { headers: { 'Content-Type': image.type, 'Cache-Control': 'private, max-age=60', 'X-Content-Type-Options': 'nosniff' } });
  }
  const token = request.headers.get('X-Room-Token');
  const member = members.find(person => person.token === token && (guestMode || person.discordId === viewer));
  const rank = Number(url.searchParams.get('rank'));
  if (!member || room.top.turns || !Number.isInteger(rank) || rank < 1 || rank > room.top.size) return new Response(null, { status: 403 });
  const max = 1572864;
  const reader = request.body?.getReader();
  if (!reader) return new Response(null, { status: 400 });
  const chunks = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > max) {
      await reader.cancel();
      return Response.json({ error: 'La imagen debe pesar hasta 1,5 MB.' }, { status: 413 });
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const gif = new TextDecoder().decode(bytes.subarray(0, 6));
  const type = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? 'image/jpeg' :
    [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value) ? 'image/png' :
    /^GIF8[79]a$/.test(gif) ? 'image/gif' : null;
  if (!type) return Response.json({ error: 'Escoge una imagen JPG, PNG o GIF.' }, { status: 400 });
  const current = storage.kv.get('room');
  if (!current?.top || current.top.turns || !current.members.has(member.id)) return new Response(null, { status: 409 });
  const id = 'image:' + member.id + ':' + rank;
  storage.kv.put(id, { type, bytes });
  return Response.json({ id });
}
