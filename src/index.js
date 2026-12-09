import { DurableObject } from 'cloudflare:workers';

const roomCode = /^[A-Za-z0-9_-]{12}$/;

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/live') return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se requiere WebSocket.', { status: 426 });
    }
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) return new Response('Origen inválido.', { status: 403 });
    const invited = url.searchParams.get('sala');
    if (invited !== null && !roomCode.test(invited)) return new Response('Enlace inválido.', { status: 400 });
    const code = invited ?? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
      .replaceAll('+', '-').replaceAll('/', '_');
    url.searchParams.set('code', code);
    return env.ROOMS.getByName(code).fetch(new Request(url, request));
  }
};

const videoId = /^[\w-]{11}$/;

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}
function publicState(room) {
  const { code, host, current, queue, playback, members } = room;
  const state = {
    type: 'state', code, host, current, queue, playback, now: Date.now(),
    members: [...members.values()].map(({ id, name, mic }) => ({ id, name, mic }))
  };
  if (room.top) {
    const { title, size, clip, turns, cursor, revealed } = room.top;
    state.top = { title, size, clip, revealed, started: Boolean(turns), next: turns?.[cursor] ?? null };
    state.members = [...members.values()].map(({ id, name, picks }) => ({ id, name, ready: Boolean(picks) }));
  }
  return state;
}
function skipAbsentTurns(room) {
  const top = room.top;
  while (top.turns[top.cursor] && !room.members.has(top.turns[top.cursor].id)) top.cursor++;
}

function handleTop(room, member, msg, fail, broadcast) {
  const top = room.top;
  switch (msg.type) {
    case 'top-list':
      if (top.turns) return;
      if (!Array.isArray(msg.picks) || msg.picks.length !== top.size ||
          !msg.picks.every(id => typeof id === 'string' && videoId.test(id))) {
        return fail('Completa todos los puestos con enlaces válidos de YouTube.');
      }
      member.picks = msg.picks;
      break;
    case 'top-edit':
      if (top.turns) return;
      member.picks = null;
      break;
    case 'top-start':
      if (top.turns || room.host !== member.id) return;
      if (room.members.size < 2 || [...room.members.values()].some(person => !person.picks)) {
        return fail('Deben participar al menos dos personas y todas deben confirmar su lista.');
      }
      top.turns = Array.from({ length: top.size }, (_, index) => top.size - index)
        .flatMap(rank => [...room.members.keys()].map(id => ({ rank, id })));
      break;
    case 'top-reveal': {
      const next = top.turns?.[top.cursor];
      if (!next || next.id !== member.id || msg.rank !== next.rank) return;
      top.revealed.push({ rank: next.rank, name: member.name, video: member.picks[next.rank - 1] });
      top.cursor++;
      skipAbsentTurns(room);
      break;
    }
    default:
      return;
  }
  broadcast(room);
}

function advance(room) {
  room.current = room.queue.shift() || null;
  room.playback = { position: 0, at: Date.now(), playing: Boolean(room.current) };
}
export class KaraokeRoom extends DurableObject {
  fetch(request) {
    const url = new URL(request.url);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      code: url.searchParams.get('code'),
      joining: url.searchParams.has('sala'),
      windowStart: Date.now(),
      count: 0
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  iceServers() {
    const servers = [{ urls: 'stun:stun.l.google.com:19302' }];
    const { TURN_URL, TURN_USERNAME, TURN_CREDENTIAL } = this.env;
    if (TURN_URL && TURN_USERNAME && TURN_CREDENTIAL) {
      servers.push({
        urls: TURN_URL.split(',').map(url => url.trim()),
        username: TURN_USERNAME,
        credential: TURN_CREDENTIAL
      });
    }
    return servers;
  }

  broadcast(room) {
    this.ctx.storage.kv.put('room', room);
    const state = publicState(room);
    for (const peer of this.ctx.getWebSockets()) {
      if (room.members.has(peer.deserializeAttachment()?.id)) send(peer, state);
    }
  }

  webSocketMessage(socket, raw) {
    const session = socket.deserializeAttachment();
    if (typeof raw !== 'string' || raw.length > 65536) return socket.close(1009);
    const now = Date.now();
    if (!session.id && now - session.windowStart > 20000) return socket.close(1008);
    if (session.id && now - session.windowStart >= 10000) {
      session.windowStart = now;
      session.count = 0;
    }
    if (++session.count > 300) return socket.close(1008);
    socket.serializeAttachment(session);
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    const fail = message => send(socket, { type: 'error', message });
    const broadcast = room => this.broadcast(room);
    let room = this.ctx.storage.kv.get('room');
    let member = room?.members.get(session.id);
    if (!member) {
      if (!['create', 'join'].includes(msg.type)) return;
      const name = typeof msg.name === 'string' ? msg.name.trim().slice(0, 30) : '';
      if (!name) return fail('Escribe tu nombre para continuar.');
      if (msg.type === 'join') {
        if (!session.joining || msg.code !== session.code) return fail('Enlace de sala inválido.');
        if (!room) return fail('Esta sala ya no está disponible.');
        if (room.members.size >= 10) return fail('La sala está llena (10 personas).');
        if (room.top?.turns) return fail('El top ya empezó. Podrás entrar en una nueva sala.');
      } else {
        if (session.joining || room) return fail('No se pudo crear la sala.');
        const code = session.code;
        room = { code, members: new Map(), queue: [], current: null, playback: null };
        if (msg.mode === 'tops') {
          const title = typeof msg.title === 'string' ? msg.title.trim().slice(0, 70) : '';
          if (!title || !Number.isInteger(msg.size) || msg.size < 10 || msg.size > 15) {
            return fail('Ponle un nombre al top y elige entre 10 y 15 puestos.');
          }
          room.top = { title, size: msg.size, clip: msg.clip === true, turns: null, cursor: 0, revealed: [] };
        }
      }
      member = { id: crypto.randomUUID(), name, mic: false };
      session.id = member.id;
      socket.serializeAttachment(session);
      room.members.set(member.id, member);
      room.host ??= member.id;
      send(socket, { type: 'welcome', id: member.id, iceServers: room.top ? [] : this.iceServers(), mode: room.top ? 'tops' : 'karaoke' });
      broadcast(room);
      return;
    }
    if (room.top) return handleTop(room, member, msg, fail, broadcast);
    switch (msg.type) {
      case 'add': {
        if (typeof msg.video !== 'string' || !videoId.test(msg.video)) return fail('Usa un enlace válido de YouTube.');
        if (room.queue.length >= 50) return fail('La cola alcanzó el límite de 50 videos.');
        room.queue.push({ key: crypto.randomUUID(), video: msg.video, addedBy: member.name });
        if (!room.current) advance(room);
        break;
      }
      case 'skip':
      case 'ended':
        if (room.host !== member.id || !room.current || msg.key !== room.current.key) return;
        advance(room);
        break;
      case 'playback':
        if (room.host !== member.id || !room.current || msg.key !== room.current.key ||
            !Number.isFinite(msg.position) || typeof msg.playing !== 'boolean') return;
        room.playback = { position: Math.max(0, Math.min(43200, msg.position)), at: Date.now(), playing: msg.playing };
        break;
      case 'mic':
        member.mic = msg.active === true;
        break;
      case 'signal': {
        const target = room.members.get(msg.to);
        if (target && target !== member && msg.data && typeof msg.data === 'object') {
          const recipient = this.ctx.getWebSockets().find(peer => peer.deserializeAttachment()?.id === target.id);
          if (recipient) send(recipient, { type: 'signal', from: member.id, data: msg.data });
        }
        return;
      }
      default:
        return;
    }
    broadcast(room);
  }

  removeMember(socket) {
    const id = socket.deserializeAttachment()?.id;
    if (!id) return;
    const room = this.ctx.storage.kv.get('room');
    if (!room?.members.delete(id)) return;
    if (!room.members.size) {
      this.ctx.storage.kv.delete('room');
      return;
    }
    if (room.host === id) room.host = room.members.keys().next().value;
    if (room.top?.turns) skipAbsentTurns(room);
    this.broadcast(room);
  }

  webSocketClose(socket) {
    this.removeMember(socket);
  }

  webSocketError(socket) {
    this.removeMember(socket);
  }
}
