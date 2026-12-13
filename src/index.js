import { DurableObject } from 'cloudflare:workers';
import { atelierOrigin, discordIdentity, discordMode, discordRoute } from './discord.js';
import { camiRoute } from './cami.js';
import { homepageRoute } from './homepage.js';
import { directory, drawInput, drawingHistory, games, lookupFriends, matchesPassword, passwordHash, roomCode, roomSummary, visibleRooms, visibleStrokes } from './game-rooms.js';
import { advanceTelephone, roundTimes, telephoneInput, telephoneView } from './telephone.js';
import { countLikes, createKaraokeContest, expireKaraoke, finishScore, karaokeInput, karaokeMicAllowed, karaokeView, publicResult, scoring, vote } from './scoring.js';
import { advanceStitch, stitchInput, stitchView } from './stitch.js';
import { isTopImage, isTopImageUrl, topImage } from './top-images.js';
export { AtelierHomepage } from './homepage.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/portada' || url.pathname.startsWith('/api/portada/')) return homepageRoute(request, env, url);
    if (url.pathname.startsWith('/api/cami/')) return camiRoute(request, env, url);
    if (/^\/(?:cuenta|ajustes|rankings|comandos|roles|boosters|tienda|saldo|niveles|perfil\/[0-9]{17,20})$/.test(url.pathname)) {
      url.pathname = '/perfil';
      return env.ASSETS.fetch(new Request(url, request));
    }
    if (url.pathname === '/api/juegos/salas' && request.method === 'GET') {
      const account = await discordIdentity(request, env, { reuseMember: true });
      if (account.mode !== 'guest' && !account.user) {
        return Response.json({ error: 'Inicia sesión en Discord para ver las salas.' },
          { status: account.problem === 'discord' || account.mode === 'unavailable' ? 503 : 401 });
      }
      const listed = await directory(env).fetch('https://rooms.internal/directory');
      const { rooms } = await listed.json();
      let friends = new Set();
      if (account.user && rooms.some(room => room.visibility === 'friends' && room.owner !== account.user.id)) {
        try { friends = await lookupFriends(env, account.user.id); } catch {}
      }
      return Response.json({ rooms: visibleRooms(rooms, account.user?.id, friends) },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (url.pathname === '/api/juegos/imagen' && ['GET', 'POST'].includes(request.method)) {
      const code = url.searchParams.get('sala');
      if (!roomCode.test(code ?? '')) return new Response(null, { status: 404 });
      const account = await discordIdentity(request, env, { reuseMember: true });
      if (account.mode !== 'guest' && !account.user) return new Response(null, { status: 401 });
      if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      url.pathname = '/top-image';
      const forwarded = new Request(url, request);
      forwarded.headers.delete('X-Game-Viewer');
      if (account.user) forwarded.headers.set('X-Game-Viewer', account.user.id);
      return env.ROOMS.getByName(code).fetch(forwarded);
    }
    if (url.pathname.startsWith('/auth/') || url.pathname.startsWith('/api/')) return discordRoute(request, env, url);
    if (url.pathname === '/' && url.searchParams.has('sala')) {
      url.pathname = '/juegos';
      return Response.redirect(url, 302);
    }
    if (['/juegos/', '/perfil/'].includes(url.pathname)) {
      url.pathname = url.pathname.slice(0, -1);
      return Response.redirect(url, 302);
    }
    if (url.pathname !== '/live') return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Se requiere WebSocket.', { status: 426 });
    }
    const origin = request.headers.get('Origin');
    const canonical = atelierOrigin(env);
    const expectedOrigin = canonical?.host === url.host ? canonical.origin : url.origin;
    if (origin && origin !== expectedOrigin) return new Response('Origen inválido.', { status: 403 });
    const invited = url.searchParams.get('sala');
    if (invited !== null && !roomCode.test(invited)) return new Response('Enlace inválido.', { status: 400 });
    const code = invited ?? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
      .replaceAll('+', '-').replaceAll('/', '_');
    url.searchParams.set('code', code);
    const account = await discordIdentity(request, env);
    if (account.mode !== 'guest' && !account.user) {
      const unavailable = account.mode === 'unavailable' || account.problem === 'discord';
      return new Response('Se requiere una sesión activa de Discord.', { status: unavailable ? 503 : 401 });
    }
    const forwarded = new Request(url, request);
    forwarded.headers.delete('Cookie');
    forwarded.headers.delete('x-atelier-user');
    forwarded.headers.set('x-room-client', account.user?.id ?? request.headers.get('CF-Connecting-IP') ?? 'guest');
    if (account.user) forwarded.headers.set('x-atelier-user', encodeURIComponent(JSON.stringify(account.user)));
    return env.ROOMS.getByName(code).fetch(forwarded);
  }
};

const reconnectMs = 120000;
const hostReconnectMs = 300000;
const rewardTimeoutMs = 10000;
const maxRewardAttempts = 8;
const karaokeReactions = new Set(['applause', 'hundred', 'celebrate', 'heart', 'fire']);
const chatLimit = 50;
const chatLength = 500;
const videoId = /^[\w-]{11}$/;

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}
function publicState(room) {
  const { code, host, current, queue, playback, members } = room;
  const state = {
    type: 'state', code, host, originalHost: room.originalHost ?? host, visibility: room.visibility ?? 'public', title: room.title, drawing: Boolean(room.drawing), drawingMode: room.drawing?.mode ?? 'free', current, queue, playback, volume: room.volume ?? 100, now: Date.now(),
    members: [...members.values()].map(({ id, name, username, avatar, mic, disconnectedUntil, generation }) => ({ id, name, username, avatar, mic, online: !disconnectedUntil, generation }))
  };
  if (room.stitch) state.stitch = true;
  if (room.top) {
    const { title, size, clip, turns, revealed, active } = room.top;
    state.top = { title, size, clip, volume: room.top.volume ?? 100, revealed, started: Boolean(turns), active: active ?? null };
    state.members = [...members.values()].map(({ id, name, username, avatar, picks, disconnectedUntil }) => ({ id, name, username, avatar, ready: Boolean(picks), online: !disconnectedUntil }));
  }
  return state;
}
function skipAbsentTurns(room) {
  const top = room.top;
  while (top.turns[top.cursor] && !room.members.has(top.turns[top.cursor].id)) top.cursor++;
}

function revealNext(room, now) {
  const top = room.top;
  skipAbsentTurns(room);
  const next = top.turns[top.cursor];
  if (!next) {
    top.active = null;
    if (top.scoring) finishScore(top.scoring, top.revealed.map(entry => entry.author), id => countLikes(top.scoring, top.revealed, id));
    return;
  }
  const member = room.members.get(next.id);
  const entry = { rank: next.rank, name: member.name, video: member.picks[next.rank - 1], author: next.id, key: crypto.randomUUID() };
  top.revealed.push(entry);
  top.cursor++;
  const image = isTopImage(entry.video) || isTopImageUrl(entry.video);
  const startsAt = now + 1800;
  top.active = {
    ...entry, startsAt, position: 0, playing: true, image,
    offset: top.clip && !image ? null : 0, duration: image ? 20 : undefined,
    endsAt: image ? startsAt + 20000 : top.clip ? now + 20000 : startsAt + 45000
  };
}

function handleTop(room, member, msg, fail, broadcast, kv) {
  const top = room.top;
  switch (msg.type) {
    case 'top-list':
      if (top.turns) return;
      if (!Array.isArray(msg.picks) || msg.picks.length !== top.size ||
          !msg.picks.every((id, index) => typeof id === 'string' && (videoId.test(id) || isTopImageUrl(id) ||
            (id === 'image:' + member.id + ':' + (index + 1) && kv.get(id))))) {
        return fail('Completa cada puesto con un video de YouTube o una imagen.');
      }
      member.picks = msg.picks;
      break;
    case 'top-edit':
      if (top.turns) return;
      member.picks = null;
      break;
    case 'top-start':
      if (top.turns || room.host !== member.id) return;
      const players = [...room.members.values()].filter(person => !person.disconnectedUntil);
      if (players.length < 2 || players.some(person => !person.picks)) {
        return fail('Deben participar al menos dos personas y todas deben confirmar su lista.');
      }
      top.scoring = scoring(players);
      top.turns = Array.from({ length: top.size }, (_, index) => top.size - index)
        .flatMap(rank => players.map(({ id }) => ({ rank, id })));
      revealNext(room, Date.now());
      break;
    case 'top-volume':
      if (room.host !== member.id || !Number.isInteger(msg.value) || msg.value < 0 || msg.value > 100) return;
      top.volume = msg.value;
      break;
    case 'top-vote':
      if (!top.active || top.active.key !== msg.key || typeof msg.value !== 'boolean' ||
          !vote(top.scoring, member.id, msg.key, top.active.author, msg.value)) return;
      break;
    case 'top-duration': {
      const active = top.active;
      if (room.host !== member.id || !active || active.image || active.key !== msg.key ||
          active.blocked || active.duration || !Number.isFinite(msg.seconds) ||
          msg.seconds < 1 || msg.seconds > 43200) return;
      if (active.offset === null) {
        active.duration = Math.min(msg.seconds, 30);
        active.offset = Math.random() * (msg.seconds - active.duration);
        active.startsAt = Date.now() + 1800;
      } else {
        active.duration = top.clip ? Math.min(msg.seconds, 30) : msg.seconds;
      }
      active.endsAt = active.playing === false ? null :
        Math.max(Date.now() + 500, active.startsAt + (active.duration - (active.position ?? 0)) * 1000);
      break;
    }
    case 'top-playback': {
      const active = top.active;
      if (room.host !== member.id || !active || active.image || active.key !== msg.key ||
          active.offset === null || active.blocked) return;
      const now = Date.now();
      if (active.endsAt != null && now >= active.endsAt) return;
      const playing = active.playing !== false;
      const duration = active.duration ?? 45;
      const elapsed = (active.position ?? 0) + (playing ? Math.max(0, (now - active.startsAt) / 1000) : 0);
      if (typeof msg.playing !== 'boolean' && !Number.isFinite(msg.position)) return;
      active.position = Math.max(0, Math.min(duration, Number.isFinite(msg.position) ? msg.position : elapsed));
      active.playing = typeof msg.playing === 'boolean' ? msg.playing : playing;
      active.startsAt = now + (active.playing ? 350 : 0);
      active.endsAt = active.playing ? active.startsAt + (duration - active.position) * 1000 : null;
      break;
    }
    case 'top-error': {
      const active = top.active;
      if (room.host !== member.id || !active || active.image || active.key !== msg.key || active.blocked) return;
      active.blocked = true;
      active.endsAt = Date.now() + 6500;
      break;
    }
    case 'top-skip':
      if (room.host !== member.id || !top.active || top.active.key !== msg.key) return;
      revealNext(room, Date.now());
      break;
    default:
      return;
  }
  return broadcast(room);
}

function advance(room) {
  room.current = room.queue.shift() || null;
  room.playback = { position: 0, at: Date.now(), playing: Boolean(room.current) };
}
export class KaraokeRoom extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/top-image') return topImage(request, this.ctx.storage, this.ctx.storage.kv.get('room'), discordMode(this.env) === 'guest');
    if (url.pathname === '/directory') {
      if (request.method === 'PUT') {
        const { code, summary } = await request.json();
        if (!roomCode.test(code)) return new Response(null, { status: 400 });
        if (summary) this.ctx.storage.kv.put('listing:' + code, summary);
        else this.ctx.storage.kv.delete('listing:' + code);
        return new Response(null, { status: 204 });
      }
      const rooms = [];
      for (const [key, summary] of this.ctx.storage.kv.list({ prefix: 'listing:' })) {
        if (summary.hostReturnsBy && summary.hostReturnsBy <= Date.now()) this.ctx.storage.kv.delete(key);
        else rooms.push(summary);
      }
      return Response.json({ rooms }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      code: url.searchParams.get('code'),
      clientKey: request.headers.get('x-room-client'),
      joining: url.searchParams.has('sala'),
      identity: request.headers.has('x-atelier-user') ?
        JSON.parse(decodeURIComponent(request.headers.get('x-atelier-user'))) : null,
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

  syncDirectory(code, summary) {
    const signature = JSON.stringify(summary);
    if (this.ctx.storage.kv.get('listingSignature') === signature) return;
    this.ctx.storage.kv.put('listingSignature', signature);
    this.ctx.waitUntil(directory(this.env).fetch('https://rooms.internal/directory', {
      method: 'PUT', body: JSON.stringify({ code, summary })
    }).then(response => {
      if (!response.ok) throw new Error('No se pudo actualizar la lista de salas.');
    }).catch(error => {
      if (this.ctx.storage.kv.get('listingSignature') === signature) this.ctx.storage.kv.delete('listingSignature');
      console.error(error);
    }));
  }

  async broadcast(room) {
    const now = Date.now();
    advanceStitch(room, now);
    expireKaraoke(room, now);
    this.ctx.storage.kv.put('room', room);
    this.syncDirectory(room.code, roomSummary(room));
    const newReward = this.prepareRewards(room);
    const deadlines = [...room.members.values()].map(member => member.disconnectedUntil).filter(Boolean);
    if (Number.isFinite(room.top?.active?.endsAt)) deadlines.push(room.top.active.endsAt);
    if (room.drawing?.telephone?.deadline) deadlines.push(room.drawing.telephone.deadline);
    if (room.contest?.deadline) deadlines.push(room.contest.deadline);
    if (room.stitch?.deadline) deadlines.push(room.stitch.deadline);
    const reward = this.ctx.storage.kv.get('reward');
    if (reward?.next) deadlines.push(newReward ? reward.next + rewardTimeoutMs + 2000 : reward.next);
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(...deadlines)));
    else await this.ctx.storage.deleteAlarm();
    // A newer input may have arrived while the alarm write was pending.
    room = this.ctx.storage.kv.get('room');
    if (!room) return;
    this.sendToRoom(room, { ...publicState(room), rewards: this.rewardState(room) });
    if (room.contest || room.top?.scoring || room.stitch) {
      for (const peer of this.ctx.getWebSockets()) {
        const id = peer.deserializeAttachment()?.id;
        if (!room.members.has(id)) continue;
        if (room.stitch) send(peer, { type: 'stitch-turn', ...stitchView(room, id) });
        if (room.contest) send(peer, { type: 'karaoke-contest', ...karaokeView(room, id) });
        if (room.top?.scoring) {
          const { active, scoring } = room.top;
          send(peer, { type: 'top-score', key: active?.key, canVote: Boolean(active && active.author !== id && scoring.players[id]),
            value: scoring.votes[active?.key]?.[id], result: publicResult(scoring) });
        }
      }
    }
    if (room.drawing?.mode === 'normal') {
      const shared = !room.drawing.telephone ? telephoneView(room, null, this.ctx.storage.kv) : null;
      for (const peer of this.ctx.getWebSockets()) {
        const id = peer.deserializeAttachment()?.id;
        if (room.members.has(id)) send(peer, { type: 'telephone', ...(shared ?? telephoneView(room, id, this.ctx.storage.kv)) });
      }
    }
    if (newReward) {
      await this.settleRewards();
      const latest = this.ctx.storage.kv.get('room');
      if (latest) await this.broadcast(latest);
    }
  }

  prepareRewards(room) {
    if (this.ctx.storage.kv.get('reward')) return;
    const game = room.stitch ? 'stitch' : room.contest ? 'karaoke' : room.top ? 'tops' : 'draw';
    const result = room.stitch?.result ?? (room.contest?.scores ?? room.top?.scoring ?? room.drawing?.telephone?.scoring)?.result;
    if (!result) return;
    const players = result.filter(player => player.discordId).map(player => ({
      id: player.discordId, score: game === 'stitch' ? Number(player.id === room.stitch.winner) : player.score
    }));
    if (game === 'stitch' && (!room.stitch.playedOut || !players.some(player => player.score === 1))) {
      this.ctx.storage.kv.put('reward', { skipped: true });
      return;
    }
    this.ctx.storage.kv.put('reward', players.length >= 2 ?
      { game, code: room.code, players, next: Date.now(), attempts: 0 } : { skipped: true });
    return players.length >= 2;
  }

  rewardState(room) {
    const reward = this.ctx.storage.kv.get('reward');
    if (!reward) return;
    if (reward.payouts) {
      const players = room.stitch ? Object.fromEntries(room.stitch.result.map(player => [player.id, player])) :
        (room.contest?.scores ?? room.top?.scoring ?? room.drawing?.telephone?.scoring).players;
      return { payouts: Object.fromEntries(Object.entries(players).map(([id, player]) => [id, reward.payouts[player.discordId] ?? 0])) };
    }
    return { status: reward.skipped ? 'skipped' : reward.failed ? 'failed' : reward.attempts ? 'retrying' : 'pending' };
  }

  async settleRewards() {
    const job = this.ctx.storage.kv.get('reward');
    if (!job?.next || job.next > Date.now()) return;
    // Keep a durable fallback if the request is interrupted before saving the receipt.
    job.next = Date.now() + rewardTimeoutMs + 2000;
    this.ctx.storage.kv.put('reward', job);
    await this.ctx.storage.setAlarm(job.next);
    let retryAfterMs = 0;
    try {
      const origin = URL.parse(this.env.CAMI_API_ORIGIN?.trim() || '');
      if (origin?.protocol !== 'https:' || !this.env.ATELIER_WEB_TOKEN) {
        this.ctx.storage.kv.put('reward', { failed: true });
        console.error('Recompensas sin configurar', job.code);
        return;
      }
      const url = new URL('/juegos/recompensas', origin);
      const response = await fetch(url, {
        method: 'POST', headers: { Authorization: 'Bearer ' + this.env.ATELIER_WEB_TOKEN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ game: job.game, code: job.code, players: job.players }),
        redirect: 'error', signal: AbortSignal.timeout(rewardTimeoutMs)
      });
      if (response.status >= 400 && response.status < 500 && ![408, 429].includes(response.status)) {
        this.ctx.storage.kv.put('reward', { failed: true });
        console.error('Resultado de juego rechazado', job.game, job.code, response.status);
        return;
      }
      if (!response.ok) {
        const retryAfter = response.headers.get('Retry-After');
        if (retryAfter) {
          retryAfterMs = /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 :
            Math.max(0, Date.parse(retryAfter) - Date.now()) || 0;
        }
        throw new Error('Cami respondió ' + response.status);
      }
      const { payouts } = await response.json();
      if (!payouts || job.players.some(player => !Number.isSafeInteger(payouts[player.id]))) throw new Error('Recibo inválido');
      this.ctx.storage.kv.put('reward', { payouts });
    } catch (error) {
      job.attempts++;
      if (job.attempts >= maxRewardAttempts) {
        this.ctx.storage.kv.put('reward', { failed: true });
        console.error('Se agotaron los intentos de abono', job.code, error.message);
        return;
      }
      job.next = Date.now() + Math.min(3600000, Math.max(retryAfterMs, 5000 * 2 ** job.attempts));
      this.ctx.storage.kv.put('reward', job);
      console.error('Premios pendientes', job.game, job.code, job.attempts, error.message);
    }
  }

  sendToRoom(room, payload) {
    for (const peer of this.ctx.getWebSockets()) {
      if (room.members.has(peer.deserializeAttachment()?.id)) send(peer, payload);
    }
  }

  addChatMessage(socket, room, member, msg, now) {
    const { requestId } = msg;
    if (typeof requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(requestId)) return;
    const respond = error => send(socket, { type: 'chat-result', requestId, error });
    const text = typeof msg.text === 'string' ? msg.text.trim() : '';
    if (!text || text.length > chatLength) return respond('Escribe un mensaje de hasta 500 caracteres.');
    const id = member.id + ':' + requestId;
    if (room.chat?.some(message => message.id === id)) return respond();
    if (now - (member.lastChatAt ?? 0) < 900) return respond('Espera un momento antes de enviar otro mensaje.');

    const message = { id, sender: member.id, name: member.name, avatar: member.avatar, text, at: now };
    member.lastChatAt = now;
    room.chat = [...(room.chat ?? []), message].slice(-chatLimit);
    this.ctx.storage.kv.put('room', room);
    this.sendToRoom(room, { type: 'chat-message', message });
    respond();
  }

  async webSocketMessage(socket, raw) {
    const session = socket.deserializeAttachment();
    if (discordMode(this.env) !== 'guest' && !session.identity) return socket.close(1008, 'Conéctate con Discord');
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
    if (room && this.hostExpired(room, now)) {
      await this.closeRoom(room, true);
      if (!session.id) return fail('La sala se cerró porque el anfitrión no volvió.');
      return;
    }
    let member = room?.members.get(session.id);
    if (!member) {
      if (msg.type === 'resume') {
        let restored = room?.members.get(msg.id);
        if (!session.joining || !restored?.token || restored.token !== msg.token ||
            restored.discordId !== session.identity?.id ||
            (restored.disconnectedUntil && restored.disconnectedUntil <= now)) {
          return send(socket, { type: 'resume-unavailable' });
        }
        if (room.visibility === 'friends' && session.identity?.id !== room.owner) {
          try {
            if (!session.identity || !(await lookupFriends(this.env, session.identity.id)).has(room.owner)) {
              return send(socket, { type: 'resume-unavailable' });
            }
          } catch {
            return socket.close(1013, 'No se pudo comprobar la amistad');
          }
          if (socket.deserializeAttachment()?.id || socket.readyState !== WebSocket.OPEN) return;
          room = this.ctx.storage.kv.get('room');
          restored = room?.members.get(msg.id);
          if (!restored || this.hostExpired(room, Date.now()) || restored.token !== msg.token || (restored.disconnectedUntil && restored.disconnectedUntil <= Date.now())) {
            return send(socket, { type: 'resume-unavailable' });
          }
        }
        const previous = this.ctx.getWebSockets().find(peer => peer.deserializeAttachment()?.id === restored.id);
        if (previous) {
          previous.serializeAttachment({ ...previous.deserializeAttachment(), id: null });
          if (previous.readyState === WebSocket.OPEN) previous.close(4001, 'Sesión reemplazada');
        }
        restored.disconnectedUntil = null;
        if (session.identity) {
          restored.name = session.identity.name;
          restored.avatar = session.identity.avatar;
          restored.username = session.identity.username;
        }
        restored.mic = false;
        if (room.originalHost === restored.id || room.members.get(room.host)?.disconnectedUntil) room.host = restored.id;
        restored.generation = (restored.generation || 0) + 1;
        session.id = restored.id;
        socket.serializeAttachment(session);
        this.welcome(socket, room, restored);
        return broadcast(room);
      }
      if (!['create', 'join'].includes(msg.type)) return;
      const name = session.identity?.name ??
        (typeof msg.name === 'string' ? msg.name.trim().slice(0, 30) : '');
      if (!name) return fail('Escribe tu nombre para continuar.');
      if (msg.type === 'join') {
        if (!session.joining || msg.code !== session.code) return fail('Enlace de sala inválido.');
        if (!room) return fail('Esta sala ya no está disponible.');
        if (room.visibility === 'friends' && session.identity?.id !== room.owner) {
          if (!session.identity) return fail('Esta sala es solo para amistades del anfitrión.');
          let friends;
          try { friends = await lookupFriends(this.env, session.identity.id); }
          catch { return fail('No se pudo comprobar la amistad. Inténtalo de nuevo.'); }
          if (!friends.has(room.owner)) return fail('Esta sala es solo para amistades del anfitrión.');
          if (socket.deserializeAttachment()?.id || socket.readyState !== WebSocket.OPEN) return;
          room = this.ctx.storage.kv.get('room');
          if (!room) return fail('Esta sala ya no está disponible.');
        }
        if (room.password) {
          const attempts = this.passwordAttempts ??= new Map();
          for (const [client, record] of attempts) {
            if (record.until <= now) attempts.delete(client);
          }
          const record = attempts.get(session.clientKey) ?? { count: 0, until: now + 60000 };
          if (record.count >= 6) return fail('Demasiados intentos. Espera un minuto y vuelve a probar.');
          record.count++;
          attempts.set(session.clientKey, record);
          if (!await matchesPassword(msg.password, room.password)) return fail('La contraseña de la sala es incorrecta.');
          attempts.delete(session.clientKey);
          if (socket.deserializeAttachment()?.id || socket.readyState !== WebSocket.OPEN) return;
          room = this.ctx.storage.kv.get('room');
          if (!room) return fail('Esta sala ya no está disponible.');
        }
        if (session.identity && [...room.members.values()].some(person => person.discordId === session.identity.id)) {
          return fail('Ya tienes una sesión en esta sala. Vuelve desde el navegador donde entraste.');
        }
        if (this.hostExpired(room, Date.now())) return fail('La sala se cerró porque el anfitrión no volvió.');
        if (room.members.size >= 10) return fail('La sala está llena (10 personas).');
        if (room.top?.turns || room.drawing?.telephone || (room.stitch && room.stitch.phase !== 'waiting') || (room.contest && room.contest.phase !== 'songs')) return fail('La partida ya empezó. Puedes entrar en una nueva sala.');
      } else {
        if (session.joining || room) return fail('No se pudo crear la sala.');
        const code = session.code;
        if (msg.mode !== undefined && !games.has(msg.mode)) return fail('Elige un juego disponible.');
        const title = typeof msg.roomTitle === 'string' ? msg.roomTitle.trim().slice(0, 70) : '';
        const visibility = msg.visibility ?? 'public';
        if (!['public', 'private', 'friends'].includes(visibility)) return fail('Acceso de sala inválido.');
        if (visibility === 'friends' && !session.identity) return fail('Entra con Discord para usar salas de amigos.');
        room = { code, title, visibility, owner: session.identity?.id, members: new Map(), queue: [], current: null, playback: null };
        if (msg.password !== undefined && msg.password !== '') {
          if (typeof msg.password !== 'string' || msg.password.length < 4 || msg.password.length > 64) {
            return fail('La contraseña debe tener entre 4 y 64 caracteres.');
          }
          const salt = crypto.getRandomValues(new Uint8Array(16));
          const hash = await passwordHash(msg.password, salt);
          if (socket.deserializeAttachment()?.id || socket.readyState !== WebSocket.OPEN) return;
          if (this.ctx.storage.kv.get('room')) return fail('No se pudo crear la sala.');
          room.password = { salt: [...salt], hash: [...new Uint8Array(hash)] };
        }
        if (msg.mode === 'stitch') room.stitch = { phase: 'waiting' };
        if (msg.mode === 'karaoke' && msg.karaokeMode === 'points') room.contest = createKaraokeContest();
        if (msg.mode === 'draw') {
          if (msg.drawingMode === 'normal') {
            if (!roundTimes.includes(msg.seconds)) return fail('Elige un tiempo válido por turno.');
            room.drawing = { mode: 'normal', seconds: msg.seconds };
          } else room.drawing = { mode: 'free', version: 0, strokes: [] };
        }
        if (msg.mode === 'tops') {
          const title = typeof msg.title === 'string' ? msg.title.trim().slice(0, 70) : '';
          if (!title || !Number.isInteger(msg.size) || msg.size < 5 || msg.size > 20) {
            return fail('Ponle un nombre al top y elige entre 5 y 20 puestos.');
          }
          room.top = { title, size: msg.size, clip: msg.clip === true, turns: null, cursor: 0, revealed: [] };
        }
      }
      member = {
        id: crypto.randomUUID(), token: crypto.randomUUID(), name, mic: false, generation: 0,
        discordId: session.identity?.id, avatar: session.identity?.avatar, username: session.identity?.username
      };
      session.id = member.id;
      socket.serializeAttachment(session);
      room.originalHost ??= room.host ?? member.id;
      room.members.set(member.id, member);
      if (!room.host || room.members.get(room.host)?.disconnectedUntil) room.host = member.id;
      this.welcome(socket, room, member);
      return broadcast(room);
    }
    if (msg.type === 'clock' && Number.isFinite(msg.sent)) {
      return send(socket, { type: 'clock', sent: msg.sent, now: Date.now() });
    }
    if (msg.type === 'chat-send') return this.addChatMessage(socket, room, member, msg, now);
    if (room.drawing?.mode === 'normal') {
      const reply = update => send(socket, update);
      if (telephoneInput(room, member, msg, this.ctx.storage.kv, now, fail, reply)) return broadcast(room);
      return;
    }
    if (room.drawing) {
      const update = drawInput(room, member, msg, fail);
      if (update) {
        this.ctx.storage.kv.put('room', room);
        this.sendToRoom(room, update);
        if (msg.type !== 'draw-stroke') this.sendDrawingHistory(room);
        else send(socket, { type: 'draw-controls', ...drawingHistory(room.drawing.strokes, member.id) });
      }
      return;
    }
    if (room.stitch) {
      if (stitchInput(room, member, msg, now)) return broadcast(room);
      return;
    }
    if (room.top) return handleTop(room, member, msg, fail, broadcast, this.ctx.storage.kv);
    if (msg.type === 'karaoke-volume') {
      if (room.host !== member.id || !Number.isInteger(msg.value) || msg.value < 0 || msg.value > 100) return;
      room.volume = msg.value;
      return broadcast(room);
    }
    if (msg.type === 'karaoke-reaction') {
      if (!room.contest || room.contest.phase === 'finished' || !karaokeReactions.has(msg.reaction) ||
          now - (session.lastKaraokeReaction ?? 0) < 750) return;
      session.lastKaraokeReaction = now;
      socket.serializeAttachment(session);
      this.sendToRoom(room, { type: 'karaoke-reaction', from: member.id, reaction: msg.reaction });
      return;
    }
    if (room.contest && msg.type !== 'mic' && msg.type !== 'signal') {
      if (karaokeInput(room, member, msg, now, fail)) return broadcast(room);
      return;
    }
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
        member.mic = msg.active === true && karaokeMicAllowed(room.contest, member.id);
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
    return broadcast(room);
  }

  sendDrawingHistory(room) {
    for (const peer of this.ctx.getWebSockets()) {
      const id = peer.deserializeAttachment()?.id;
      if (room.members.has(id)) send(peer, { type: 'draw-controls', ...drawingHistory(room.drawing.strokes, id) });
    }
  }

  welcome(socket, room, member) {
    send(socket, {
      type: 'welcome', karaokeMode: room.contest ? 'points' : undefined, id: member.id, code: room.code, token: member.token,
      picks: member.picks, chat: room.chat ?? [], iceServers: room.top || room.drawing || room.stitch ? [] : this.iceServers(),
      drawing: room.drawing?.mode === 'normal' ? { mode: 'normal' } : room.drawing && {
        ...room.drawing, strokes: visibleStrokes(room.drawing.strokes),
        history: drawingHistory(room.drawing.strokes, member.id)
      }, mode: room.top ? 'tops' : room.drawing ? 'draw' : room.stitch ? 'stitch' : 'karaoke'
    });
  }

  async removeMember(socket) {
    const id = socket.deserializeAttachment()?.id;
    if (!id) return;
    const room = this.ctx.storage.kv.get('room');
    const member = room?.members.get(id);
    if (!member || member.disconnectedUntil) return;
    room.originalHost ??= room.host;
    member.disconnectedUntil = Date.now() + (id === room.originalHost ? hostReconnectMs : reconnectMs);
    member.mic = false;
    if (room.host === id) {
      room.host = [...room.members.values()].find(person => !person.disconnectedUntil)?.id ?? id;
    }
    return this.broadcast(room);
  }

  hostExpired(room, now) {
    const deadline = room.members.get(room.originalHost)?.disconnectedUntil;
    return Boolean(deadline && deadline <= now);
  }

  async scheduleRemainingReward() {
    const reward = this.ctx.storage.kv.get('reward');
    if (reward?.next) await this.ctx.storage.setAlarm(reward.next);
    else this.ctx.storage.kv.delete('reward');
  }

  async closeRoom(room, hostExpired = false) {
    this.syncDirectory(room.code, null);
    this.ctx.storage.kv.delete('room');
    for (const prefix of ['telephone:', 'image:']) {
      for (const [key] of this.ctx.storage.kv.list({ prefix })) this.ctx.storage.kv.delete(key);
    }
    if (hostExpired) {
      for (const peer of this.ctx.getWebSockets()) {
        if (peer.readyState === WebSocket.OPEN && room.members.has(peer.deserializeAttachment()?.id)) {
          peer.close(4002, 'El anfitrión no volvió');
        }
      }
    }
    await this.scheduleRemainingReward();
  }

  async alarm() {
    const initial = this.ctx.storage.kv.get('room');
    if (initial && this.hostExpired(initial, Date.now())) await this.closeRoom(initial, true);
    await this.settleRewards();
    const room = this.ctx.storage.kv.get('room');
    if (!room) return this.scheduleRemainingReward();
    const now = Date.now();
    if (this.hostExpired(room, now)) return this.closeRoom(room, true);
    for (const [id, member] of room.members) {
      if (member.disconnectedUntil && member.disconnectedUntil <= now) room.members.delete(id);
    }
    if (!room.members.size) return this.closeRoom(room);
    if (!room.members.has(room.host)) {
      room.host = ([...room.members.values()].find(person => !person.disconnectedUntil) ??
        room.members.values().next().value).id;
    }
    if (Number.isFinite(room.top?.active?.endsAt) && room.top.active.endsAt <= now) revealNext(room, now);
    advanceTelephone(room, now, this.ctx.storage.kv);
    expireKaraoke(room, now);
    return this.broadcast(room);
  }

  webSocketClose(socket) {
    return this.removeMember(socket);
  }

  webSocketError(socket) {
    return this.removeMember(socket);
  }
}
