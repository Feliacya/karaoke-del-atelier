import { startActivity } from './activity-start.js';
import { singingTurn } from './singing.js';
import { activityRoute } from './activity.js';
import { cinemaRoute } from './cinema-route.js';
export { CinemaRoom } from './cinema-room.js';
import { actionAllowed, allowed, entrance, network, roomAdmission, slowDown } from './traffic.js';
import { bingoPermission, bingoAccess } from './bingo-access.js';
import { createBingo, advanceBingo, bingoInput, bingoSync, bingoView, joinBingo } from './bingo.js';
import { TurnCredentials, staticIceServers, turnConfigured } from './turn-credentials.js';
import { karaokeVideo, cleanKaraokeVideos } from './karaoke-videos.js';
import { DurableObject } from 'cloudflare:workers';
import { atelierOrigin, discordIdentity, discordMode, discordRoute, sessionActive } from './discord.js';
import { camiRoute } from './cami.js';
import { homepageRoute } from './homepage.js';
import { directory, drawInput, drawingHistory, games, matchesPassword, passwordHash, roomCode, roomCapacity, roomMode, roomSummary, visibleRooms, visibleStrokes } from './game-rooms.js';
import { advanceTelephone, roundTimes, telephoneInput, telephoneView } from './telephone.js';
import { countLikes, createKaraokeContest, expireKaraoke, finishScore, karaokeInput, karaokeMicAllowed, karaokeView, publicResult, scoring, vote } from './scoring.js';
import { advanceStitch, stitchInput, stitchView } from './stitch.js';
import { advanceThinkie, thinkieHostGrace, thinkieInput, thinkieView } from './thinkie.js';
import { gameRewardState, prepareGameReward, rewardDeadlines, rewardHealth, settleGameRewards } from './game-rewards.js';
import { isTopImage, isTopImageUrl, releaseTopImages, topImage } from './top-images.js';
export { AtelierHomepage } from './homepage.js';

export { SessionRevocation } from './session-revocation.js';

export default {
  async fetch(request, env, ctx) {
    const response = await routes.fetch(request, env, ctx);
    if (response.status === 101) return response;
    const result = new Response(response.body, response);
    const h = result.headers;
    if (request.url.startsWith('https:')) h.set('Strict-Transport-Security','max-age=31536000');
    h.set('X-Content-Type-Options','nosniff');
    const path = new URL(request.url).pathname;
    if (path.startsWith('/api/cine/') || path.startsWith('/cine-activity/')) h.set('Cache-Control','private, no-store');
    if (path.startsWith('/api/') || path.startsWith('/cine-activity/api/')) {
      h.set('Content-Security-Policy', "default-src 'none'; sandbox; frame-ancestors 'none'; base-uri 'none'");
      h.set('Cross-Origin-Resource-Policy', 'same-origin');
      h.set('Referrer-Policy','no-referrer');
    }
    if (!h.has('Referrer-Policy')) h.set('Referrer-Policy','strict-origin-when-cross-origin');
    if (!/^\/cine-activity(?:\/(?:juegos|thinkie-escenario|cine)?)?$/.test(path) && !h.has('X-Frame-Options')) h.set('X-Frame-Options','SAMEORIGIN');
    if (!h.has('Permissions-Policy')) h.set('Permissions-Policy','camera=(), geolocation=(), microphone=(self), display-capture=()');
    return result;
  }
};

const routes = {
  async fetch(request, env, ctx, activity = false) {
    const url = new URL(request.url);
    if (/^\/cine-activity(?:\/|$)/.test(url.pathname) && !url.pathname.startsWith('/cine-activity/api/cine/'))
      return activityRoute(request,env,url,inner=>routes.fetch(inner,env,ctx,true));
    const limited = await entrance(request, env, url.pathname);
    if (limited) return limited;
    if (/^\/(?:cine-activity(?:\/|$)|api\/cine\/)/.test(url.pathname)) return cinemaRoute(request,env,url);
    if (url.pathname === '/api/portada' || url.pathname.startsWith('/api/portada/')) return homepageRoute(request, env, url);
    if (url.pathname.startsWith('/api/cami/')) return camiRoute(request, env, url);
    if (/^\/(?:cuenta|ajustes|rankings|comandos|roles|boosters|tienda|saldo|niveles|plushmaker|perfil\/[0-9]{17,20})$/.test(url.pathname)) {
      url.pathname = '/perfil';
      return env.ASSETS.fetch(new Request(url, request));
    }
    if (url.pathname === '/api/juegos/estado-premios' && request.method === 'GET') {
      const key = new Request(url.origin + url.pathname + '?v=2');
      const cached = await caches.default.match(key);
      if (cached) return cached;
      const response = Response.json(await rewardHealth(env), { headers: { 'Cache-Control': 'public, max-age=60' } });
      ctx.waitUntil(caches.default.put(key, response.clone()));
      return response;
    }
    if (activity && url.pathname==='/api/activity/presence') {
      const {grant,user}=await discordIdentity(request,env,{reuseMember:true});
      const {mode,active}=await request.json();
      if (!user || !grant?.channel || !['cine','poker'].includes(mode)) return new Response(null,{status:403});
      return directory(env).fetch('https://rooms.internal/presence',{method:'POST',
        body:JSON.stringify({mode,channel:grant.channel,user:user.id,active})});
    }
    if (url.pathname === '/api/juegos/salas' && ['GET', 'DELETE'].includes(request.method)) {
      const account = await discordIdentity(request, env, { reuseMember: true });
      if (account.mode !== 'guest' && !account.user) {
        return Response.json({ error: 'Inicia sesión en Discord para ver las salas.' },
          { status: account.problem === 'discord' || account.mode === 'unavailable' ? 503 : 401 });
      }
      if (request.method === 'DELETE') {
        if (request.headers.get('Origin') !== url.origin) {
          return Response.json({ error: 'Origen inválido.' }, { status: 403 });
        }
        const code = url.searchParams.get('sala');
        if (!roomCode.test(code ?? '')) return Response.json({ error: 'Sala inválida.' }, { status: 400 });
        const headers = new Headers();
        if (account.user) headers.set('X-Game-Viewer', account.user.id);
        else headers.set('X-Room-Token', request.headers.get('X-Room-Token') ?? '');
        return env.ROOMS.getByName(code).fetch('https://rooms.internal/close-public-room', { method: 'DELETE', headers });
      }
      const listed = await directory(env).fetch('https://rooms.internal/directory');
      const { rooms } = await listed.json();
      const listings = visibleRooms(rooms.filter(r=>Boolean(r.channel)===activity && (r.mode !== 'karaoke' || Boolean(r.discordVoice) === activity)), account);
      return Response.json({ rooms: listings },
        { headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (url.pathname === '/api/juegos/audio-config' && request.method === 'GET') {
      return Response.json({ turnConfigured: turnConfigured(env), provider: env.TURN_KEY_ID && env.TURN_KEY_API_TOKEN ? 'cloudflare' : env.TURN_URL ? 'static' : 'none' },
        { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/api/juegos/video' && ['GET', 'POST'].includes(request.method)) {
      const code = url.searchParams.get('sala');
      if (!roomCode.test(code ?? '')) return new Response(null, { status: 404 });
      const account = await discordIdentity(request, env, { reuseMember: true });
      if (account.mode !== 'guest' && !account.user) return new Response(null, { status: 401 });
      if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      if (request.method === 'POST' && !await allowed(env.UPLOAD_LIMIT, 'video:' + (account.user?.id ?? network(request)))) return slowDown();
      url.pathname = '/karaoke-video';
      const forwarded = new Request(url, request);
      forwarded.headers.delete('X-Game-Viewer');
      if (account.user) forwarded.headers.set('X-Game-Viewer', account.user.id);
      return env.ROOMS.getByName(code).fetch(forwarded);
    }
    if (url.pathname === '/api/juegos/imagen' && ['GET', 'POST'].includes(request.method)) {
      const code = url.searchParams.get('sala');
      if (!roomCode.test(code ?? '')) return new Response(null, { status: 404 });
      const account = await discordIdentity(request, env, { reuseMember: true });
      if (account.mode !== 'guest' && !account.user) return new Response(null, { status: 401 });
      if (request.method === 'POST' && request.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 });
      if (request.method === 'POST' && !await allowed(env.UPLOAD_LIMIT, 'image:' + (account.user?.id ?? network(request)))) return slowDown();
      url.pathname = '/top-image';
      const forwarded = new Request(url, request);
      forwarded.headers.delete('X-Game-Viewer');
      if (account.user) forwarded.headers.set('X-Game-Viewer', account.user.id);
      return env.ROOMS.getByName(code).fetch(forwarded);
    }
    if (url.pathname === '/api/juegos/bingo/permisos' && request.method === 'GET') {
      const account = await discordIdentity(request, env);
      const allowed = await bingoPermission(account.user?.id, env);
      return Response.json({canCreate: allowed}, {headers: {'Cache-Control':'no-store'}});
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
    let code = invited ?? btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
      .replaceAll('+', '-').replaceAll('/', '_');
    url.searchParams.set('code', code);
    const account = await discordIdentity(request, env);
    if (account.mode !== 'guest' && !account.user) {
      const unavailable = account.mode === 'unavailable' || account.problem === 'discord';
      return new Response('Se requiere una sesión activa de Discord.', { status: unavailable ? 503 : 401 });
    }
    const denied = await roomAdmission(request, env, account.user, activity || invited !== null);
    if (denied) return denied;
    const mode=url.searchParams.get('activityMode');
    if (activity) {
      if (!account.grant?.channel || !games.has(mode)) return new Response(null,{status:403});
      const slot=await directory(env).fetch('https://rooms.internal/slot',{method:'POST',
        body:JSON.stringify({id:account.grant.channel.id,mode:mode==='draw' && url.searchParams.get('drawingMode')==='free'?'draw-free':mode,code:invited ? null : code})});
      code=await slot.text();
      if (!code || (invited && invited!==code)) return new Response(null,{status:410});
      url.searchParams.set('code',code);
    }
    const forwarded = new Request(url, request);
    forwarded.headers.delete('Cookie');
    forwarded.headers.set('x-activity', activity ? '1' : '0');
    forwarded.headers.delete('x-atelier-user');
    forwarded.headers.delete('x-room-grant');
    if (account.grant) forwarded.headers.set('x-room-grant', encodeURIComponent(JSON.stringify(account.grant)));
    forwarded.headers.set('x-room-client', account.user?.id ?? request.headers.get('CF-Connecting-IP') ?? 'guest');
    if (account.user) forwarded.headers.set('x-atelier-user', encodeURIComponent(JSON.stringify(account.user)));
    return env.ROOMS.getByName(code).fetch(forwarded);
  }
};

const reconnectMs = 120000;
const hostReconnectMs = 300000;
const karaokeReactions = new Set(['applause', 'hundred', 'celebrate', 'heart', 'fire']);
const chatLimit = 50;
const chatLength = 500;
const videoId = /^[\w-]{11}$/;

function send(socket, payload) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
}
// Do not change a competing roster while scores or turns are in progress.
function moderationOpen(room) {
  if (room.bingo) return room.bingo.phase === 'waiting';
  if (room.thinkie) return room.thinkie.phase === 'waiting';
  if (room.stitch) return room.stitch.phase === 'waiting';
  if (room.contest) return room.contest.phase === 'songs';
  return !room.top?.turns && !room.drawing?.telephone;
}

function publicState(room) {
  const { code, host, current, queue, playback, members } = room;
  const state = {
    type: 'state', code, host,
    moderation: moderationOpen(room) && Boolean(members.get(host)?.discordId) && host === (room.originalHost ?? host),
    originalHost: room.originalHost ?? host, visibility: room.visibility ?? 'public', title: room.title, drawing: Boolean(room.drawing), drawingMode: room.drawing?.mode ?? 'free', current, queue, playback, volume: room.volume ?? 100, sharedVideoControls: room.sharedVideoControls === true, now: Date.now(),
    members: [...members.values()].map(({ id, name, username, avatar, mic, disconnectedUntil, generation }) => ({ id, name, username, avatar, mic, online: !disconnectedUntil, generation }))
  };
  if (room.singers) state.singers=room.singers;
  if (room.stitch) state.stitch = true;
  if (room.thinkie) state.thinkie = true;
  if (room.bingo) state.bingo = true;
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
      for (const person of players) releaseTopImages(room, person, kv, person.picks);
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
  room.playback = { position: 0, at: Date.now(), playing: Boolean(room.current) && room.singers?.length !== 0 };
}
export class KaraokeRoom extends DurableObject {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/close-public-room' && request.method === 'DELETE') {
      const room = this.ctx.storage.kv.get('room');
      if (!room) return Response.json({ closed: true }, { headers: { 'Cache-Control': 'no-store' } });
      const host = room.members.get(room.originalHost) ?? room.members.get(room.host);
      const viewer = request.headers.get('X-Game-Viewer');
      const authorized = host && (discordMode(this.env) === 'guest'
        ? host.token && request.headers.get('X-Room-Token') === host.token
        : viewer && viewer === host.discordId);
      if (!authorized || (room.visibility && room.visibility !== 'public')) {
        return Response.json({ error: 'Solo el titular de la sala pública puede borrarla.' }, { status: 403 });
      }
      await this.closeRoom(room, 4004);
      return Response.json({ closed: true }, { headers: { 'Cache-Control': 'no-store' } });
    }
    if (url.pathname === '/karaoke-video') {
      const response = await karaokeVideo(request, this.ctx.storage, this.ctx.storage.kv.get('room'),
        discordMode(this.env) === 'guest', current => this.scheduleRoom(current));
      const room = this.ctx.storage.kv.get('room');
      if (request.method === 'POST' && response.ok && room) await this.broadcast(room);
      return response;
    }
    if (url.pathname === '/top-image') return topImage(request, this.ctx.storage, this.ctx.storage.kv.get('room'), discordMode(this.env) === 'guest');
    if (url.pathname==='/slot') {
      const {id,mode,code}=await request.json();
      const key='slot:'+id+':'+mode;
      const current=this.ctx.storage.kv.get(key);
      if (request.method==='DELETE') {
        if (current===code) this.ctx.storage.kv.delete(key);
        return new Response(null);
      }
      if (!current && code) this.ctx.storage.kv.put(key,code);
      return new Response(current || code);
    }
    if (url.pathname==='/presence') {
      const {mode,channel,user,active}=await request.json();
      const key='presence:'+mode+':'+channel.id+':'+user;
      if (active) this.ctx.storage.kv.put(key,{mode,channel,until:Date.now()+35000});
      else this.ctx.storage.kv.delete(key);
      return new Response(null);
    }
    if (url.pathname === '/directory') {
      if (request.method === 'PUT') {
        const { code, summary } = await request.json();
        if (!roomCode.test(code)) return new Response(null, { status: 400 });
        if (summary) this.ctx.storage.kv.put('listing:' + code, summary);
        else this.ctx.storage.kv.delete('listing:' + code);
        return new Response(null, { status: 204 });
      }
      const live=new Map();
      for (const [key,{mode,channel,until}] of this.ctx.storage.kv.list({prefix:'presence:'})) {
        if (until<=Date.now()) { this.ctx.storage.kv.delete(key); continue; }
        const group=mode+channel.id;
        if (!live.has(group)) live.set(group,{mode,channel,count:0});
        live.get(group).count++;
      }
      const rooms = [...live.values()];
      for (const [key, summary] of this.ctx.storage.kv.list({ prefix: 'listing:' })) {
        const expired = summary.hostReturnsBy && summary.hostReturnsBy <= Date.now();
        const emptyThinkie = summary.mode === 'thinkie' && summary.count === 0;
        if (expired || emptyThinkie) this.ctx.storage.kv.delete(key);
        else rooms.push(summary);
      }
      return Response.json({ rooms }, { headers: { 'Cache-Control': 'no-store' } });
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      code: url.searchParams.get('code'),
      activity: request.headers.get('x-activity') === '1',
      clientKey: request.headers.get('x-room-client'),
      grant: JSON.parse(decodeURIComponent(request.headers.get('x-room-grant') || 'null')),
      activityMode: url.searchParams.get('activityMode'),
      drawingMode:url.searchParams.get('drawingMode')==='free'?'free':'normal',
      checkedAt: Date.now(),
      joining: url.searchParams.has('sala'),
      identity: request.headers.has('x-atelier-user') ?
        JSON.parse(decodeURIComponent(request.headers.get('x-atelier-user'))) : null,
      windowStart: Date.now(),
      count: 0
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  iceServers() { return staticIceServers(this.env); }

  queueTurnCredentials(socket, room, member) {
    if (room.singers || room.top || room.drawing || room.stitch || room.thinkie || room.bingo) return;
    const task = Promise.resolve().then(async () => {
      const connected = () => {
        const current = this.ctx.storage.kv.get('room');
        return current?.code === room.code && this.activeId(current, socket) === member.id &&
          current.members.get(member.id).token === member.token;
      };
      if (!connected()) return;
      const credentials = this.turnCredentials ??= new TurnCredentials(this.env);
      try {
        const result = await credentials.get(member.discordId || member.id, Date.now(),
          member.discordId ? undefined : socket.deserializeAttachment().clientKey);
        if (!connected()) return;
        send(socket, { type: 'ice-servers', ...result, turnConfigured: turnConfigured(this.env) });
      } catch {
        if (!connected()) return;
        console.warn('No se pudieron generar las credenciales temporales TURN. Se mantiene la configuración de respaldo.');
        send(socket, { type: 'ice-servers', iceServers: this.iceServers(), expiresAt: null, turnError: true });
      }
    });
    this.ctx.waitUntil(task);
  }

  syncDirectory(code, summary) {
    const signature = JSON.stringify(summary);
    if (this.ctx.storage.kv.get('listingSignature') === signature) return;
    this.ctx.storage.kv.put('listingSignature', signature);
    const update = directory(this.env).fetch('https://rooms.internal/directory', {
      method: 'PUT', body: JSON.stringify({ code, summary })
    }).then(response => {
      if (!response.ok) throw new Error('No se pudo actualizar la lista de salas.');
    }).catch(error => {
      if (this.ctx.storage.kv.get('listingSignature') === signature) this.ctx.storage.kv.delete('listingSignature');
      console.error(error);
    });
    this.ctx.waitUntil(update);
    return update;
  }

  async scheduleRoom(room) {
    const deadlines = [...room.members.values()].map(member => member.disconnectedUntil).filter(Boolean);
    if (Number.isFinite(room.top?.active?.endsAt)) deadlines.push(room.top.active.endsAt);
    if (room.drawing?.telephone?.deadline) deadlines.push(room.drawing.telephone.deadline);
    if (room.contest?.deadline) deadlines.push(room.contest.deadline);
    if (room.bingo?.closesAt) deadlines.push(room.bingo.closesAt);
    if (room.bingo?.deadline) deadlines.push(room.bingo.deadline);
    if (room.startAt) deadlines.push(room.startAt);
    if (room.stitch?.restartAt) deadlines.push(room.stitch.restartAt);
    if (room.stitch?.deadline) deadlines.push(room.stitch.deadline);
    if (room.thinkie?.deadline) deadlines.push(room.thinkie.deadline);
    if (!(room.top || room.bingo || room.thinkie || room.stitch || room.drawing)) {
      for (const [,file] of this.ctx.storage.kv.list({prefix:'video-meta:'})) {
        if (file.uploading && file.expiresAt) deadlines.push(file.expiresAt);
      }
    }
    deadlines.push(...rewardDeadlines(this.ctx.storage.kv));
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(...deadlines)));
    else await this.ctx.storage.deleteAlarm();
  }

  async broadcast(room) {
    cleanKaraokeVideos(this.ctx.storage, room);
    const now = Date.now();
    if (room.current?.video?.startsWith('upload:') && !room.current.title) {
      room.current.title = this.ctx.storage.kv.get('video-meta:' + room.current.video)?.title || 'Video subido';
    }
    advanceBingo(room, now);
    advanceStitch(room, now);
    startActivity(room, now, this.ctx.storage.kv);
    advanceThinkie(room, now);
    expireKaraoke(room, now);
    this.ctx.storage.kv.put('room', room);
    this.syncDirectory(room.code, roomSummary(room));
    prepareGameReward(room, this.ctx.storage.kv, now);
    await this.scheduleRoom(room);
    // A newer input may have arrived while the alarm write was pending.
    room = this.ctx.storage.kv.get('room');
    if (!room) return;
    this.sendToRoom(room, { ...publicState(room), rewards: gameRewardState(room, this.ctx.storage.kv) });
    if (room.contest || room.top?.scoring || room.stitch || room.thinkie || room.bingo) {
      for (const peer of this.ctx.getWebSockets()) {
        const id = this.activeId(room, peer);
        if (!room.members.has(id)) continue;
        if (room.bingo) send(peer, {...bingoView(room, id, Date.now()), reward: gameRewardState(room, this.ctx.storage.kv)});
        if (room.stitch) send(peer, { type: 'stitch-turn', ...stitchView(room, id) });
        if (room.thinkie) send(peer, thinkieView(room, id, Date.now()));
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
        const id = this.activeId(room, peer);
        if (room.members.has(id)) send(peer, { type: 'telephone', ...(shared ?? telephoneView(room, id, this.ctx.storage.kv)) });
      }
    }
  }

  activeId(room, peer) {
    const session = peer.deserializeAttachment();
    const member = room.members.get(session?.id);
    if (!member || member.disconnectedUntil || session.replaced || peer.readyState !== WebSocket.OPEN) return;
    if (member.discordId !== session.identity?.id ||
        session.generation !== undefined && session.generation !== member.generation) return;
    const mode = discordMode(this.env);
    if (mode !== 'guest' && (mode !== 'discord' || !member.discordId ||
        session.grant?.userId !== member.discordId || !(session.grant.exp > Date.now()) ||
        !(Date.now() - session.checkedAt < 65000))) return;
    return member.id;
  }

  sendToRoom(room, payload) {
    for (const peer of this.ctx.getWebSockets()) {
      if (this.activeId(room, peer)) send(peer, payload);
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

    const recent = (member.chatTimes ?? []).filter(at => now - at < 15000);
    if (recent.length >= 8)
      return respond('Has enviado muchos mensajes. Espera unos segundos.');
    const message = { id, sender: member.id, name: member.name, avatar: member.avatar, text, at: now };
    member.lastChatAt = now;
    member.chatTimes = [...recent, now];
    room.chat = [...(room.chat ?? []), message].slice(-chatLimit);
    this.ctx.storage.kv.put('room', room);
    this.sendToRoom(room, { type: 'chat-message', message });
    respond();
  }

  restoreMember(socket, session, room, restored) {
    if (!joinBingo(room,restored)) return send(socket,{type:'error',message:'No se pudo preparar tu cartón. Vuelve a intentarlo.'});
    for (const previous of this.ctx.getWebSockets()) {
      if (previous === socket || previous.deserializeAttachment()?.id !== restored.id) continue;
      previous.serializeAttachment({ ...previous.deserializeAttachment(), id: null, replaced: true });
      if (previous.readyState === WebSocket.OPEN) previous.close(4001, 'Sesión reemplazada');
    }
    restored.disconnectedUntil = null;
    if (session.identity) {
      restored.name = session.identity.name;
      restored.avatar = session.identity.avatar;
      restored.username = session.identity.username;
    }
    restored.mic = false;
    if (room.thinkie ? !room.members.has(room.host) :
      room.originalHost === restored.id || (!room.bingo && room.members.get(room.host)?.disconnectedUntil)) room.host = restored.id;
    restored.generation = (restored.generation || 0) + 1;
    session.generation = restored.generation;
    session.id = restored.id;
    socket.serializeAttachment(session);
    this.welcome(socket, room, restored);
    return this.broadcast(room);
  }

  async webSocketMessage(socket, raw) {
    let session = socket.deserializeAttachment();
    if (session.replaced) return;
    if (typeof raw !== 'string' || raw.length > 65536) return socket.close(1009);
    const mode = discordMode(this.env);
    if (mode !== 'guest') {
      if (mode !== 'discord' || !session.identity || session.grant?.userId !== session.identity.id ||
          !(session.grant.exp > Date.now())) return socket.close(4006, 'Sesión caducada');
      if (!Number.isFinite(session.checkedAt) || Date.now() - session.checkedAt >= 60000) {
        try {
          if (!await sessionActive(this.env, session.grant)) return socket.close(4006, 'Sesión cerrada');
        } catch {
          return socket.close(1011, 'No se pudo verificar la sesión');
        }
        session = socket.deserializeAttachment();
        if (session.replaced || socket.readyState !== WebSocket.OPEN) return;
        session.checkedAt = Date.now();
      }
    }
    const now = Date.now();
    if (!session.id && now - session.windowStart > 20000) return socket.close(1008);
    if (session.id && now - session.windowStart >= 10000) {
      session.windowStart = now;
      session.count = 0;
    }
    if (++session.count > (session.id ? 300 : 12)) return socket.close(1008);
    let msg;
    try { msg = JSON.parse(raw); } catch { /* Count malformed messages too. */ }
    if (!msg || typeof msg.type !== 'string') {
      socket.serializeAttachment(session);
      return;
    }
    const accept = actionAllowed(session, msg.type, now);
    socket.serializeAttachment(session);
    if (!accept) {
      if (!session.actions.warned) {
        session.actions.warned = true;
        socket.serializeAttachment(session);
        send(socket, {type:'error',message:'Demasiadas acciones. Espera dos segundos.'});
      }
      return;
    }
    const fail = message => send(socket, { type: 'error', message });
    const broadcast = room => this.broadcast(room);
    let room = this.ctx.storage.kv.get('room');
    if (room?.bingo?.closesAt && room.bingo.closesAt <= now) {
      await this.closeRoom(room, 4005);
      if (!session.id) return fail('La partida de Bingo ha terminado.');
      return;
    }
    if (room && this.hostExpired(room, now)) {
      await this.closeRoom(room, 4002);
      if (!session.id) return fail('La sala se cerró porque el anfitrión no volvió.');
      return;
    }
    let member = room?.members.get(session.id);
    if (session.id && (!room || this.activeId(room, socket) !== session.id))
      return socket.close(4001, 'Conexión anterior');
    if (!member) {
      if (room?.channel && (!session.activity || room.channel.id!==session.grant?.channel?.id ||
          roomMode(room)!==session.activityMode || (room.drawing && room.drawing.mode!==session.drawingMode))) return fail('Entra desde el canal de la partida.');
      if (session.activity) {
        if (!session.grant?.channel || !games.has(session.activityMode) || (room && !room.channel))
          return fail('Vuelve a abrir la actividad.');
        if (msg.type==='create') {
          Object.assign(msg,{mode:session.activityMode,drawingMode:session.drawingMode,visibility:'public',password:'',roomTitle:''});
          if (room) {
            session.joining=true;
            Object.assign(msg,{type:'join',code:session.code});
          }
        }
      }
      if (room && roomMode(room)==='karaoke' && Boolean(room.singers)!==Boolean(session.activity))
        return fail(room.singers ? 'Entra desde la actividad de Discord.' : 'Entra desde la web del Atelier.');
      if (room?.excluded?.has(session.identity?.id)) return socket.close(4007, 'Acceso retirado');
      if (msg.type === 'resume') {
        const restored = room?.members.get(msg.id);
        if (!session.joining || !restored?.token || restored.token !== msg.token ||
            restored.discordId !== session.identity?.id ||
            (restored.disconnectedUntil && restored.disconnectedUntil <= now)) {
          return send(socket, { type: 'resume-unavailable' });
        }
        return this.restoreMember(socket, session, room, restored);
      }
      if (!['create', 'join'].includes(msg.type)) return;
      const name = session.identity?.name ??
        (typeof msg.name === 'string' ? msg.name.trim().slice(0, 30) : '');
      if (!name) return fail('Escribe tu nombre para continuar.');
      if (msg.type === 'join') {
        if (!session.joining || msg.code !== session.code) return fail('Enlace de sala inválido.');
        if (!room) return fail('Esta sala ya no está disponible.');
        if (msg.fromActivity && msg.mode !== roomMode(room))
          return fail('El enlace pertenece a otro juego.');
        if (room.visibility === 'friends') return fail('Crea una sala pública o privada para enviar un enlace nuevo.');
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
        if (room.excluded?.has(session.identity?.id)) return socket.close(4007, 'Acceso retirado');
        const joinedAt = Date.now();
        if (this.hostExpired(room, joinedAt)) return fail('La sala se cerró porque el anfitrión no volvió.');
        // Only the Discord identity verified by the Worker can reclaim an existing seat.
        const accountId = session.identity?.id;
        const returning = accountId && [...room.members.values()].find(person => person.discordId === accountId);
        if (returning) {
          if (returning.disconnectedUntil && returning.disconnectedUntil <= joinedAt) {
            return fail('Tu reserva venció. Actualiza la lista de salas para volver a entrar.');
          }
          // A delayed automatic reconnect on the old device must not interrupt this one.
          returning.token = crypto.randomUUID();
          return this.restoreMember(socket, session, room, returning);
        }
        const capacity = roomCapacity(room);
        if (room.members.size >= capacity) return fail('La sala está llena (' + capacity + ' personas).');
        if (room.thinkie && room.thinkie.phase !== 'waiting') return fail('La partida ya empezó. Puedes entrar cuando vuelvan a la sala de espera.');
        if (room.top?.turns || room.drawing?.telephone || (room.stitch && room.stitch.phase !== 'waiting') || (room.contest && room.contest.phase !== 'songs')) return fail('La partida ya empezó. Espera a la siguiente ronda.');
      } else {
        if (session.joining || room) return fail('No se pudo crear la sala.');
        const code = session.code;
        if (msg.mode !== undefined && !games.has(msg.mode)) return fail('Elige un juego disponible.');
        const title = typeof msg.roomTitle === 'string' ? msg.roomTitle.trim().slice(0, 70) : '';
        const visibility = msg.visibility ?? 'public';
        if (!['public', 'private'].includes(visibility)) return fail('Acceso de sala inválido.');
        room = { code, channel:session.activity ? session.grant.channel : undefined, title, visibility, sharedVideoControls: msg.sharedVideoControls === true, members: new Map(), queue: [], current: null, playback: null };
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
        if (msg.mode === 'bingo') {
          const access = await bingoAccess(session.identity?.id, this.env);
          if (!access) return fail('Solo los Plushmakers pueden crear una partida de Bingo.');
          if (socket.deserializeAttachment()?.id || socket.readyState !== WebSocket.OPEN) return;
          if (this.ctx.storage.kv.get('room')) return fail('Ya se inició Bingo. Pulsa «Unirse a Bingo» de nuevo.');
          room.bingo = createBingo();
          room.bingoItems = access.items;
          room.bingoOrganizer = session.identity.id;
        }
        if (msg.mode === 'stitch') room.stitch = { phase: 'waiting' };
        if (msg.mode === 'thinkie') room.thinkie = { phase: 'waiting' };
        if (session.activity && msg.mode === 'karaoke') room.singers=[];
        else if (msg.mode === 'karaoke' && msg.karaokeMode === 'points') room.contest = createKaraokeContest();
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
      if (!joinBingo(room,member)) return fail('No se pudo preparar tu cartón. Vuelve a intentarlo.');
      session.generation = member.generation;
      session.id = member.id;
      socket.serializeAttachment(session);
      room.originalHost ??= room.host ?? member.id;
      room.members.set(member.id, member);
      if (!room.host || (!room.thinkie && !room.bingo && room.members.get(room.host)?.disconnectedUntil)) room.host = member.id;
      this.welcome(socket, room, member);
      return broadcast(room);
    }
    if (msg.type === 'room-remove') {
      if (!member.discordId || member.id !== room.host || member.id !== (room.originalHost ?? room.host) ||
          !moderationOpen(room)) return fail('No puedes expulsar participantes en este momento.');
      const target = room.members.get(msg.target);
      if (!target?.discordId || target.id === member.id) return fail('Participante no disponible.');
      (room.excluded ??= new Set()).add(target.discordId);
      releaseTopImages(room, target, this.ctx.storage.kv);
      singingTurn(room,target.id,'leave-song');
      room.members.delete(target.id);
      if (room.contest) delete room.contest.songs[target.id];
      for (const peer of this.ctx.getWebSockets()) {
        const attachment = peer.deserializeAttachment();
        if (attachment?.identity?.id !== target.discordId) continue;
        peer.serializeAttachment({...attachment, id:null, replaced:true});
        if (peer.readyState === WebSocket.OPEN) peer.close(4007, 'Acceso retirado');
      }
      return broadcast(room);
    }
    if (msg.type === 'clock' && Number.isFinite(msg.sent)) {
      if (room.bingo && typeof msg.bingoSync === 'string' && msg.bingoSync !== bingoSync(room.bingo, member.id)) {
        send(socket, {...bingoView(room, member.id, now), reward: gameRewardState(room, this.ctx.storage.kv)});
      }
      return send(socket, { type: 'clock', sent: msg.sent, now: Date.now() });
    }
    if (msg.type === 'ice-refresh') {
      if (now - (session.lastIceRefresh ?? 0) < 60000) return;
      session.lastIceRefresh = now;
      socket.serializeAttachment(session);
      this.queueTurnCredentials(socket, room, member);
      return;
    }
    if (msg.type === 'chat-send') return this.addChatMessage(socket, room, member, msg, now);
    if (room.bingo) {
      if (bingoInput(room, member, msg, now, fail)) return broadcast(room);
      return;
    }
    if (room.drawing?.mode === 'normal') {
      const reply = update => send(socket, update);
      if (room.channel && msg.type==='telephone-start') return;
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
    if (room.thinkie) {
      const phase = room.thinkie.phase;
      advanceThinkie(room, now);
      if (!thinkieInput(room, member, msg, now) && phase === room.thinkie.phase) return;
      return broadcast(room);
    }
    if (room.stitch) {
      if (room.channel && msg.type==='stitch-start') return;
      if (stitchInput(room, member, msg, now)) return broadcast(room);
      return;
    }
    if (room.top) return handleTop(room, member, msg, fail, broadcast, this.ctx.storage.kv);
    if (room.singers) {
      if (msg.type==='mic' || msg.type==='signal') return;
      if (singingTurn(room, member.id, msg.type)) return broadcast(room);
    }
    if (msg.type === 'karaoke-controls') {
      if (room.host !== member.id || typeof msg.shared !== 'boolean') return;
      room.sharedVideoControls = msg.shared;
      return broadcast(room);
    }
    if (msg.type === 'karaoke-volume') {
      if ((room.host !== member.id && room.singers?.[0] !== member.id && room.sharedVideoControls !== true) || !Number.isInteger(msg.value) || msg.value < 0 || msg.value > 100) return;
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
        if (room.singers) return fail('Discord bloquea YouTube. Sube un MP4 o WebM.');
        if (typeof msg.video !== 'string' || !videoId.test(msg.video)) return fail('Usa un enlace válido de YouTube.');
        if (room.queue.length >= 50) return fail('La cola alcanzó el límite de 50 videos.');
        room.queue.push({ key: crypto.randomUUID(), video: msg.video, addedBy: member.name });
        if (!room.current) advance(room);
        break;
      }
      case 'skip':
      case 'ended':
        if ((room.host !== member.id && (msg.type !== 'skip' || room.sharedVideoControls !== true)) || !room.current || msg.key !== room.current.key) return;
        room.singers?.shift();
        advance(room);
        break;
      case 'playback':
        if ((room.host !== member.id && room.singers?.[0] !== member.id) || !room.current || msg.key !== room.current.key ||
            !Number.isFinite(msg.position) || typeof msg.playing !== 'boolean') return;
        room.playback = { position: Math.max(0, Math.min(43200, msg.position)), at: Date.now(), playing: msg.playing };
        break;
      case 'mic':
        member.mic = msg.active === true && karaokeMicAllowed(room.contest, member.id);
        break;
      case 'signal': {
        const target = room.members.get(msg.to);
        if (target && target !== member && msg.data && typeof msg.data === 'object') {
          const recipient = this.ctx.getWebSockets().find(peer => this.activeId(room, peer) === target.id);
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
      const id = this.activeId(room, peer);
      if (room.members.has(id)) send(peer, { type: 'draw-controls', ...drawingHistory(room.drawing.strokes, id) });
    }
  }

  welcome(socket, room, member) {
    send(socket, {
      type: 'welcome', discordVoice: Boolean(room.singers), karaokeMode: room.contest ? 'points' : undefined, id: member.id, code: room.code, token: member.token,
      picks: member.picks, chat: room.chat ?? [], iceServers: room.singers || room.top || room.drawing || room.stitch || room.thinkie || room.bingo ? [] : this.iceServers(),
      drawing: room.drawing?.mode === 'normal' ? { mode: 'normal' } : room.drawing && {
        ...room.drawing, strokes: visibleStrokes(room.drawing.strokes),
        history: drawingHistory(room.drawing.strokes, member.id)
      }, mode: roomMode(room)
    });
    this.queueTurnCredentials(socket, room, member);
  }

  async removeMember(socket) {
    const attachment = socket.deserializeAttachment();
    const id = attachment?.id;
    if (!id || attachment.replaced) return;
    const room = this.ctx.storage.kv.get('room');
    const member = room?.members.get(id);
    if (!member || member.disconnectedUntil || member.discordId !== attachment.identity?.id ||
        attachment.generation !== undefined && attachment.generation !== member.generation) return;
    room.originalHost ??= room.host;
    const grace = room.thinkie ? (id === room.host ? thinkieHostGrace : reconnectMs) :
      (id === room.originalHost ? hostReconnectMs : reconnectMs);
    singingTurn(room,member.id,'leave-song');
    member.disconnectedUntil = Date.now() + grace;
    member.mic = false;
    if (!room.thinkie && !room.bingo && room.host === id) {
      room.host = [...room.members.values()].find(person => !person.disconnectedUntil)?.id ?? id;
    }
    return this.broadcast(room);
  }

  hostExpired(room, now) {
    if (room.thinkie) return false;
    const deadline = room.members.get(room.originalHost)?.disconnectedUntil;
    return Boolean(deadline && deadline <= now);
  }

  async scheduleRemainingReward() {
    const deadlines = rewardDeadlines(this.ctx.storage.kv);
    if (deadlines.length) await this.ctx.storage.setAlarm(Math.max(Date.now(), Math.min(...deadlines)));
    else await this.ctx.storage.deleteAlarm();
  }

  async closeRoom(room, closeCode) {
    if (room.channel) this.ctx.waitUntil(directory(this.env).fetch('https://rooms.internal/slot',{
      method:'DELETE',body:JSON.stringify({id:room.channel.id,mode:room.drawing?.mode==='free'?'draw-free':roomMode(room),code:room.code})
    }));
    const update = this.syncDirectory(room.code, null);
    this.ctx.storage.kv.delete('room');
    for (const prefix of ['telephone:', 'image:', 'video-meta:', 'video-chunk:']) {
      for (const [key] of this.ctx.storage.kv.list({ prefix })) this.ctx.storage.kv.delete(key);
    }
    if (closeCode) {
      for (const peer of this.ctx.getWebSockets()) {
        if (peer.readyState === WebSocket.OPEN && room.members.has(peer.deserializeAttachment()?.id)) {
          peer.close(closeCode, closeCode === 4005 ? 'Bingo finalizado' : closeCode === 4004 ? 'El anfitrión cerró la sala' : 'El anfitrión no volvió');
        }
      }
    }
    await Promise.all([update, this.scheduleRemainingReward()]);
  }

  async alarm() {
    const initial = this.ctx.storage.kv.get('room');
    if (initial?.bingo?.closesAt && initial.bingo.closesAt <= Date.now()) await this.closeRoom(initial, 4005);
    else if (initial && this.hostExpired(initial, Date.now())) await this.closeRoom(initial, 4002);
    await settleGameRewards(this.ctx, this.env);
    const room = this.ctx.storage.kv.get('room');
    if (!room) return this.scheduleRemainingReward();
    const now = Date.now();
    if (room.bingo?.closesAt && room.bingo.closesAt <= now) return this.closeRoom(room, 4005);
    if (this.hostExpired(room, now)) return this.closeRoom(room, 4002);
    for (const [id, member] of room.members) {
      if (member.disconnectedUntil && member.disconnectedUntil <= now) {
        releaseTopImages(room, member, this.ctx.storage.kv);
        room.members.delete(id);
      }
    }
    if (!room.members.size) return this.closeRoom(room);
    if (!room.members.has(room.host)) {
      room.host = ([...room.members.values()].find(person => !person.disconnectedUntil) ??
        room.members.values().next().value).id;
    }
    if (room.thinkie) room.originalHost = room.host;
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


