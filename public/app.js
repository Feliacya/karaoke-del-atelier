'use strict';

const $ = id => document.getElementById(id);
function invitationUrl() {
  return location.hostname.endsWith('.discordsays.com')
    ? 'https://atelierdepeluches.com'+location.pathname+location.search : location.href;
}
let roomCode = new URLSearchParams(location.search).get('sala');
let joiningRoom;
let lobbyTimer;
let lastListings;
const peers = new Map();
let socket;
let state;
let self;
let iceServers;
let player;
let ready = false;
let loadedKey;
let microphone;
let micInput;
let micContext;
let micGain;
let clockOffset = 0;
let clockSamples = [];
let clockTimer;
let turnTimer;
let noticeTimer;
let rangeActive = false;
let blocked = false;
let failedKey;

function notice(message) {
  $('notice').textContent = message;
  $('notice').hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { $('notice').hidden = true; }, 6500);
}
function fadeGame(element, duration = 220) {
  if (!element || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  element.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }],
    { duration, easing: 'ease-out' });
}

const moderation = $('room-moderation');
$('moderate-room').onclick = () => {
  const target = $('moderation-target');
  target.replaceChildren(new Option('Elige una persona', ''));
  for (const person of state.members) {
    if (person.id !== self) target.add(new Option(person.name + (person.username ? ' (@'+person.username+')' : ''), person.id));
  }
  moderation.returnValue = '';
  moderation.showModal();
};
moderation.onclose = () => {
  if (moderation.returnValue === 'remove') send('room-remove', {target:$('moderation-target').value});
};

function send(type, fields = {}) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, ...fields }));
}
function command(type, fields = {}) {
  if (state?.current) send(type, { key: state.current.key, ...fields });
}
function host() {
  return state?.host === self;
}

if (roomCode) $('enter').textContent = 'Unirme →';

function sessionKey(key) {
  return 'atelier:' + (gameAccount ? 'discord:' + gameAccount.id + ':' : '') + key;
}

const roomSessionMs = 8 * 60 * 60 * 1000;
function readSession(code) {
  try {
    const data = JSON.parse(sessionStorage.getItem(sessionKey('room:' + code)));
    if (data?.expires > Date.now() && data.id && data.token) return data;
    if (data) forgetSession(code);
  } catch {}
  return null;
}
function forgetSession(code) {
  try {
    sessionStorage.removeItem(sessionKey('room:' + code));
    if (sessionStorage.getItem(sessionKey('lastRoom')) === code) sessionStorage.removeItem(sessionKey('lastRoom'));
  } catch {}
}
function migrateRoomSession() {
  // Retain at most the current room across the upgrade, never drafts or settings.
  try {
    const last = roomCode || localStorage.getItem(sessionKey('lastRoom'));
    const prefix = sessionKey('room:');
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      localStorage.removeItem(key);
      if (key !== prefix + last || sessionStorage.getItem(key)) continue;
      let old;
      try { old = JSON.parse(raw); } catch { continue; }
      if (!old?.id || !old.token) continue;
      sessionStorage.setItem(key, JSON.stringify({...old,expires:Date.now()+300000}));
      sessionStorage.setItem(sessionKey('lastRoom'),last);
    }
    localStorage.removeItem(sessionKey('lastRoom'));
  } catch {}
}
function rememberSession(message) {
  if (!message.code || !message.token) return;
  roomCode = message.code;
  const url = new URL('/juegos', location.origin);
  if (!discordFrame) url.searchParams.set('sala', roomCode);
  if (message.mode !== 'karaoke' || message.discordVoice) url.searchParams.set('modo', message.mode);
  if (message.karaokeMode) url.searchParams.set('karaoke', message.karaokeMode);
  history.replaceState(null, '', url);
  try {
    sessionStorage.setItem(sessionKey('room:' + roomCode), JSON.stringify({
      expires: Date.now()+roomSessionMs, id: message.id, token: message.token, mode: message.mode, karaokeMode: message.karaokeMode
    }));
    sessionStorage.setItem(sessionKey('lastRoom'), roomCode);
  } catch {}
}

let reconnectUntil = 0;
let reconnectAttempts = 0;
let initialised = false;
let resumeSession;
let preferredName;
let gameAccount;
let canCreateBingo = false;

let latestThinkie;
let receivedThinkieReward;
const thinkieFrame = $('thinkie-frame');

function sendThinkieView() {
  if (!latestThinkie || !state?.thinkie) return;
  thinkieFrame.contentWindow?.postMessage({ type: 'thinkie-view', view: latestThinkie,
    moderation: state.moderation, members: state.members, host: state.host, offset: clockOffset, visibility: state.visibility,
    rewards: state.rewards }, location.origin);
  const receipt = state.rewards;
  if (receipt?.payouts?.[self] && receipt.code !== receivedThinkieReward) {
    receivedThinkieReward = receipt.code;
    api('/api/cami/saldo').then(data => updateHeaderBalance(data.balance)).catch(() => {});
  }
}

thinkieFrame.addEventListener('load', sendThinkieView);
window.addEventListener('message', event => {
  if (!state?.thinkie || event.origin !== location.origin || event.source !== thinkieFrame.contentWindow) return;
  const { type, choice, help, token } = event.data ?? {};
  if (type === 'thinkie-ready') sendThinkieView();
  if (type === 'thinkie-moderate' && !$('moderate-room').hidden) $('moderate-room').click();
  if (['thinkie-start', 'thinkie-replay', 'thinkie-answer', 'thinkie-help'].includes(type)) {
    send(type, { choice, help, token });
  }
  if (type === 'thinkie-share') {
    thinkieFrame.contentWindow.postMessage({ type: 'thinkie-link', link: invitationUrl() }, location.origin);
  }
  if (type === 'thinkie-exit') {
    forgetSession(roomCode);
    if (discordFrame?.leaveGame) return discordFrame.leaveGame();
    location.assign('/juegos');
  }
});

function connect(resume) {
  resumeSession = resume;
  $('enter').disabled = true;
  socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') +
    location.host + '/live?' + new URLSearchParams({
      ...(roomCode ? {sala:roomCode} : {}), ...(discordFrame ? {activityMode:selectedMode,...(selectedMode==='draw'?{drawingMode:$('drawing-mode').value}:{})} : {})
    }));
  const connection = socket;
  let joined = false;
  let lastMessageAt = Date.now();
  let lastClockAt = Date.now();
  let turnFailures = 0;
  let bingoSync = '';
  let stalled = false;
  function bingoOffline() {
    if (!state?.bingo) return;
    $('bingo-connection').hidden = false;
    $('bingo-card').inert = true;
  }
  const watchdog = setInterval(() => {
    if (document.hidden || stalled || socket !== connection) return;
    if (Date.now() - lastMessageAt > (joined ? 22000 : 12000) ||
        (joined && state?.bingo && Date.now() - lastClockAt > 15000)) {
      stalled = true;
      bingoOffline();
      connection.close();
      // A broken network can leave the close handshake pending.
      setTimeout(() => {
        if (socket === connection && connection.readyState === WebSocket.CLOSING) {
          const cleanup = connection.onclose;
          connection.onclose = null;
          cleanup({code:1006});
        }
      }, 2000);
    }
  }, 3000);
  socket.onopen = () => {
    if (resume) send('resume', { id: resume.id, token: resume.token });
    else send(roomCode ? 'join' : 'create', {
      name: preferredName, code: roomCode, fromActivity: document.documentElement.classList.contains('activity-launch'), ...topSettings(), visibility: $('room-visibility').value, roomTitle: $('room-name').value,
      password: $('password-field').hidden ? '' : $('room-password').value
    });
  };
  socket.onmessage = event => {
    if (socket !== connection || stalled) return;
    let msg;
    try { msg = JSON.parse(event.data); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    lastMessageAt = Date.now();
    if (msg.type === 'resume-unavailable') {
      forgetSession(roomCode);
      socket.close(4000);
      if (initialised) {
        const url = new URL(location.href);
        url.searchParams.set('conexion', 'perdida');
        location.replace(url);
      } else {
        $('enter').disabled = false;
        lastListings = null;
        refreshRooms();
        notice('La sesión anterior expiró. Puedes intentar entrar de nuevo.');
      }
      return;
    }
    if (msg.type === 'error') {
      if (!self && discordFrame?.leaveGame) return discordFrame.leaveGame(msg.message);
      notice(msg.message);
      if (!self) {
        if (roomCode && /contraseña/.test(msg.message)) {
          joiningRoom = { ...joiningRoom, locked: true };
          updatePasswordField();
          $('room-password').focus();
        }
        $('enter').disabled = false;
        connection.close(4000, 'Fallo al ingresar');
      }
    }
    if (msg.type === 'welcome') {
      joined = true;
      if (discordFrame) {
        discordFrame.entered?.();
        const game=$(msg.mode);
        const list=game?.querySelector('ul[id$="-members"]');
        const head=game?.querySelector('.room-head');
        if (head && list && !head.contains(list)) {
          list.classList.add('player-strip');
          list.setAttribute('aria-label','Participantes');
          head.insertBefore(list,head.lastElementChild);
        }
      }
      lastClockAt = Date.now();
      self = msg.id;
      iceServers = msg.iceServers;
      rememberSession(msg);
      resumeSession = {id:msg.id, token:msg.token};
      clockSamples = [];
      clearInterval(clockTimer);
      const probeClock = () => send('clock', { sent: Date.now(), ...(msg.mode === 'bingo' ? {bingoSync} : {}) });
      probeClock();
      for (const ms of [350, 950, 2000]) setTimeout(() => {
        if (socket === connection) probeClock();
      }, ms);
      clockTimer = setInterval(probeClock, 6000);
      if (resume || joiningRoom?.canReturn) notice('Volviste a la sala.');
      reconnectUntil = 0;
      reconnectAttempts = 0;
      $('lobby').hidden = true;
      const roomArea = $(msg.mode === 'karaoke' ? 'studio' : msg.mode);
      roomArea.hidden = false;
      if (!initialised) fadeGame(roomArea);
      $('room-password').value = '';
      clearInterval(lobbyTimer);
      if (msg.mode === 'draw') drawingBoard.open(msg.drawing);
      if (msg.mode === 'thinkie') {
        latestThinkie = undefined;
        if (!thinkieFrame.hasAttribute('src')) thinkieFrame.src = '/thinkie-escenario?sala=1&v=salas-reales';
      } else if (!discordFrame) roomChat.open(msg.mode, msg.chat ?? []);
      if (msg.mode === 'tops') restoreTopPicks(msg.picks);
      if (!initialised) {
        initialised = true;
        if (msg.mode === 'tops') loadTopPlayer();
        else if (msg.mode === 'karaoke' && !discordFrame) loadYouTube();
      }
    }
    if (msg.type === 'ice-servers') {
      clearTimeout(turnTimer);
      const configuredBefore = relayConfigured();
      iceServers = msg.iceServers;
      for (const peer of peers.values()) {
        try { peer.pc.setConfiguration({ ...peer.pc.getConfiguration(), iceServers }); } catch {}
      }
      if (!configuredBefore && relayConfigured()) retryVoices();
      if (msg.expiresAt) {
        const delay = Math.max(60000, Math.min(30 * 60000, msg.expiresAt - Date.now() - 10 * 60000));
        turnTimer = setTimeout(() => send('ice-refresh'), delay);
      }
      if (msg.turnError) {
        turnFailures++;
        if (turnFailures === 1 && !relayConfigured()) {
          notice('La voz está en modo directo. Algunas redes pueden tener problemas de audio. Reintentaremos la conexión.');
        }
        // The Worker accepts at most one refresh per minute.
        if (turnFailures <= 3) {
          turnTimer = setTimeout(() => {
            if (socket === connection) send('ice-refresh');
          }, 65000 * 2 ** (turnFailures - 1));
        } else if (!relayConfigured()) {
          notice('La retransmisión de voz sigue sin estar disponible. Avisa al equipo si no oyes a alguien.');
        }
      } else {
        turnFailures = 0;
      }
      refreshAudioStatus();
    }
    if (msg.type === 'clock') {
      lastClockAt = Date.now();
      clockSamples = roomClock.sample(clockSamples, msg.sent, msg.now, Date.now());
      if (clockSamples.length) clockOffset = roomClock.offset(clockSamples);
    }
    if (msg.type === 'state') {
      if (!clockSamples.length) clockOffset = msg.now - Date.now();
      state = msg;
      const canManage = msg.moderation && msg.host === self && msg.members.length > 1;
      $('moderate-room').hidden = !canManage;
      $('private-room-link').hidden = msg.visibility !== 'private';
      $('private-room-tools').hidden = msg.visibility !== 'private' && !canManage;
      if (!canManage && moderation.open) moderation.close('cancel');
      if (state.bingo) { bingoGame.members(); return; }
      if (state.stitch || state.thinkie) return;
      if (state.top) return renderTop();
      if (state.drawing) return drawingBoard.renderRoom(state);
      if (!discordFrame) syncPeers();
      render();
      syncVideo();
    }
    if (msg.type === 'bingo-state') {
      bingoGame.render(msg);
      bingoSync = msg.sync ?? '';
      $('bingo-connection').hidden = true;
      $('bingo-card').inert = false;
    }
    if (msg.type === 'karaoke-contest') renderKaraokeContest(msg);
    if (msg.type === 'karaoke-reaction') showKaraokeReaction(msg);
    if (msg.type === 'stitch-turn') renderStitch(msg);
    if (msg.type === 'thinkie-state') { latestThinkie = msg; sendThinkieView(); }
    if (msg.type === 'top-score') renderTopVotes(msg);
    if (msg.type === 'telephone') drawingBoard.telephone(msg);
    if (['draw-stroke', 'draw-reset', 'draw-history', 'draw-controls'].includes(msg.type)) drawingBoard.receive(msg);
    if (msg.type === 'signal') handleSignal(msg.from, msg.data);
    if (msg.type === 'chat-message' || msg.type === 'chat-result') roomChat.receive(msg);
  };
  socket.onclose = event => {
    clearInterval(watchdog);
    if (socket !== connection) return;
    clearInterval(clockTimer);
    clearTimeout(turnTimer);
    clearInterval(contestTicker);
    disconnectStitch();
    if (state?.thinkie) {
      thinkieFrame.contentWindow?.postMessage({ type: 'thinkie-disconnected' }, location.origin);
    }
    roomChat.disconnect();
    drawingBoard.disconnect();
    $('enter').disabled = false;
    for (const peer of peers.values()) closePeer(peer);
    peers.clear();
    loadedKey = null;
    player?.pauseVideo?.();
    uploadedVideo.pause();
    stopMicrophone();
    suspendTopPlayer();
    if (moderation.open) moderation.close('cancel');
    if (discordFrame?.leaveGame && [4001,4002,4004,4005,4006,4007].includes(event.code)) {
      forgetSession(roomCode);
      return discordFrame.leaveGame(event.code===4006?'Vuelve a abrir la actividad para renovar tu sesión.':'');
    }
    if (event.code === 4007) {
      forgetSession(roomCode);
      location.replace('/juegos?conexion=expulsion');
      return;
    }
    if (event.code === 4001) {
      location.replace('/juegos?conexion=trasladada');
      return;
    }
    if (event.code === 4006) {
      forgetSession(roomCode);
      location.replace('/juegos?conexion=sesion');
      return;
    }
    if (event.code === 4005) {
      forgetSession(roomCode);
      location.replace('/juegos?modo=bingo&conexion=finbingo');
      return;
    }
    if (event.code === 4004) {
      forgetSession(roomCode);
      location.replace('/juegos?conexion=borrada');
      return;
    }
    if (event.code === 4002) {
      forgetSession(roomCode);
      location.replace('/juegos?conexion=anfitrion');
      return;
    }
    if (event.code === 4000) return;
    const previous = readSession(roomCode) || resumeSession;
    if (!previous) {
      if (discordFrame?.leaveGame) return discordFrame.leaveGame('No se pudo conectar. Inténtalo de nuevo.');
      notice('No se pudo conectar con la sala.');
      return;
    }
    bingoOffline();
    reconnectUntil ||= Date.now() + (state?.thinkie && state.host === self ? 59000 : state?.originalHost === self ? 295000 : 115000);
    if (Date.now() < reconnectUntil) {
      notice('Se perdió la conexión. Intentando volver a la sala…');
      const delay = Math.min(10000, 1600 * 2 ** Math.min(reconnectAttempts++, 3)) + Math.random() * 500;
      setTimeout(() => { if (socket === connection) connect(previous); }, delay);
    } else {
      forgetSession(roomCode);
      if (discordFrame?.leaveGame) return discordFrame.leaveGame();
      location.replace(location.href);
    }
  };
}

$('entry').addEventListener('invalid', event => {
  const settings = $('room-settings');
  if (settings.contains(event.target)) settings.open = true;
}, true);

$('entry').addEventListener('submit', event => {
  event.preventDefault();
  preferredName = $('name').value.trim();
  if (!preferredName && !gameAccount) return notice('Escribe tu nombre.');
  if (!roomCode && selectedMode === 'bingo' && !canCreateBingo) return notice('Solo los Plushmakers pueden crear una partida de Bingo.');
  if (selectedMode === 'karaoke') unlockAudio();
  connect(null);
});

const discordFrame=location.hostname.endsWith('.discordsays.com') && window.frameElement;
function launchActivityRoom() {
  let intent=discordFrame?.takeRoom?.();
  if (!intent) {
    if (!location.hash.startsWith('#launch=')) return false;
    const key=location.hash.slice(8);
    history.replaceState(null,'',location.pathname+location.search);
    try {
      intent=JSON.parse(sessionStorage.getItem('atelier:launch'));
      if (!intent || intent.key!==key) return false;
      sessionStorage.removeItem('atelier:launch');
    } catch { return false; }
  }
  if (intent.expires<Date.now() || intent.game!==selectedMode || intent.code!==roomCode) return false;
  document.documentElement.classList.add('activity-launch');
  $('back-to-rooms').addEventListener('click',event=>{
    event.stopImmediatePropagation();
    if (discordFrame?.leaveGame) return discordFrame.leaveGame();
    location.assign(window.parent===window?'/cine-activity':'/juegos');
  },{capture:true});
  if (roomCode) {
    joiningRoom={code:roomCode,mode:selectedMode,locked:intent.locked};
    setMode(selectedMode);
    const previous=readSession(roomCode);
    if (previous) { connect(previous); return true; }
    if (intent.locked) { $('room-password').focus(); return true; }
  } else {
    $('room-lock').checked=Boolean(intent.protect);
    $('room-name').value=intent.title;
    $('room-visibility').value=intent.visibility;
    $('top-name').value=intent.title || 'Top del Atelier';
    if (selectedMode==='tops') $('top-size').value=intent.size;
    if (selectedMode==='draw') {
      $('drawing-mode').value=intent.kind;
      if (intent.seconds) $('drawing-seconds').value=intent.seconds;
    }
    if (selectedMode==='tops') $('top-clip').checked=Boolean(intent.clip);
    if (intent.protect && intent.password) $('room-password').value=intent.password;
    setMode(selectedMode);
    if (intent.protect && !intent.password) {
      $('room-settings').open=true;
      $('room-password').focus();
      return true;
    }
  }
  if (discordFrame) {
    preferredName=gameAccount?.name;
    if(selectedMode==='karaoke') unlockAudio();
    connect(null);
  } else $('entry').requestSubmit();
  return true;
}

async function prepareGameAccount() {
  if (discordFrame) {
    document.querySelectorAll('.room-head a[href="/juegos"]').forEach(link=>{
      link.textContent='Volver a juegos';
      link.onclick=event=>{if (discordFrame.leaveGame) {event.preventDefault();discordFrame.leaveGame();}};
    });
  }
  const link = $('game-login-link');
  const url = new URL('/auth/discord', location.origin);
  url.searchParams.set('volver', location.pathname + location.search);
  link.href = url.href;
  try {
    const { mode, user, problem } = await loadPortalAccount();
    if (mode !== 'guest' && !user) {
      $('game-login').hidden = false;
      $('game-login-message').textContent = problem === 'membership' ?
        'Tu cuenta debe pertenecer al servidor de El Atelier.' :
        mode === 'unavailable' ? 'El acceso con Discord todavía se está configurando.' : 'Entra con Discord para jugar.';
      link.hidden = mode === 'unavailable';
      return;
    }
    gameAccount = user;
    migrateRoomSession();
    if (user) {
      try { canCreateBingo = (await api('/api/juegos/bingo/permisos')).canCreate === true; } catch {}
    }
    if (!roomCode) setMode(selectedMode);
    if (user) {
      if (user.avatar) {
        const avatar = $('game-avatar');
        const mascot = $('game-mascot');
        avatar.onload = () => {
          mascot.hidden = true;
          avatar.hidden = false;
        };
        avatar.onerror = () => {
          avatar.hidden = true;
          mascot.hidden = false;
        };
        avatar.src = user.avatar;
      }
      $('name').required = false;
      $('name').hidden = true;
      $('name-label').hidden = true;
      $('game-account').textContent = user.name;
      $('game-account').hidden = false;
    }
    $('entry').hidden = false;
    if (user && launchActivityRoom()) return;
    if (discordFrame?.leaveGame) return discordFrame.leaveGame();
    $('room-directory').hidden = false;
    refreshRooms();
    lobbyTimer = setInterval(() => {
      if (!document.hidden && (roomCode || $('room-directory').open)) refreshRooms();
    }, 9000);
    resumeOnEntry();
  } catch {
    $('game-login').hidden = false;
    $('game-login-message').textContent = 'No pudimos comprobar tu sesión. Recarga la página para volver a intentarlo.';
    link.hidden = true;
  }
}

function resumeOnEntry() {
  const previous = roomCode && readSession(roomCode);
  if (previous) return connect(previous);
  if (roomCode) return;
  try {
    const last = sessionStorage.getItem(sessionKey('lastRoom'));
    const session = last && readSession(last);
    if (!session) return;
    const url = new URL('/juegos', location.origin);
    url.searchParams.set('sala', last);
    if (session.mode && session.mode !== 'karaoke') url.searchParams.set('modo', session.mode);
    if (session.karaokeMode) url.searchParams.set('karaoke', session.karaokeMode);
    $('return-room').href = url.href;
    $('return-room').hidden = false;
  } catch {}
}
const connectionStatus = new URLSearchParams(location.search).get('conexion');
if (connectionStatus) notice({
  sesion: 'Tu sesión de Discord se cerró o caducó. Vuelve a iniciar sesión.',
  finbingo: 'La partida de Bingo terminó y la sala se cerró.',
  anfitrion: 'La sala se cerró porque el anfitrión no volvió en cinco minutos.',
  expulsion: 'El anfitrión te ha expulsado de esta sala.',
  trasladada: 'Continuaste la partida en otra pestaña o dispositivo.',
  borrada: 'El anfitrión cerró la sala.'
}[connectionStatus] ?? 'La sesión anterior expiró. Puedes intentar entrar de nuevo.');

function updatePasswordField() {
  const needsPassword = roomCode ? joiningRoom?.locked : $('room-lock').checked;
  const passwordField = $('password-field');
  if (roomCode) $('join-settings').append(passwordField);
  else $('lock-field').after(passwordField);
  passwordField.hidden = !needsPassword;
  const password = $('room-password');
  password.required = Boolean(needsPassword);
  password.minLength = roomCode ? 1 : 4;
}

function selectRoom(room) {
  // Creating Bingo is restricted to organizers. Joining is independent.
  if (socket && socket.readyState <= WebSocket.OPEN) return;
  const previous = readSession(room.code);
  if (previous || (room.canReturn && !room.locked)) {
    roomCode = room.code;
    joiningRoom = room;
    setMode(room.mode);
    connect(room.canReturn && !room.locked ? null : previous);
    return;
  }
  roomCode = room.code;
  joiningRoom = room;
  $('room-password').value = '';
  setMode(room.mode);
  (room.locked ? $('room-password') : gameAccount ? $('enter') : $('name')).focus();
}

async function deleteListedRoom(room, button, row) {
  if (!window.confirm('¿Borrar «' + room.title + '»? La sala se cerrará para todos.')) return;
  button.disabled = true;
  try {
    const session = readSession(room.code);
    await api('/api/juegos/salas?sala=' + encodeURIComponent(room.code), {
      method: 'DELETE',
      headers: session?.token ? { 'X-Room-Token': session.token } : {}
    });
    forgetSession(room.code);
    if (roomCode === room.code) $('back-to-rooms').click();
    if (new URL($('return-room').href, location.origin).searchParams.get('sala') === room.code) $('return-room').hidden = true;
    lastListings = undefined;
    row.remove();
    notice('Sala borrada.');
  } catch (error) {
    notice(error.message);
  } finally {
    button.disabled = false;
    refreshRooms();
  }
}

async function refreshRooms() {
  if (initialised || $('refresh-rooms').disabled) return;
  const status = $('room-directory-status');
  $('refresh-rooms').disabled = true;
  try {
    const { rooms } = await api('/api/juegos/salas');
    if (initialised) return;
    status.textContent = rooms.length ? '' : 'Todavía no hay partidas. Puedes crear una.';
    const current = rooms.find(room => room.code === roomCode);
    if (current && !joiningRoom) {
      joiningRoom = current;
      setMode(current.mode);
    }
    const signature = JSON.stringify(rooms);
    if (signature === lastListings) return;
    lastListings = signature;
    $('available-rooms').replaceChildren(...rooms.map(room => {
      const row = document.createElement('li');
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = room.title;
      const caption = document.createElement('small');
      caption.textContent = gameNames[room.mode] + ' · ' + room.host + ' · ' + room.count + '/' + (room.capacity ?? (room.mode === 'karaoke' ? 20 : 10)) +
        (room.karaokeMode ? ' · Por puntos' : '') +
        (room.hostReturnsBy ? ' · Esperando al anfitrión' : '') +
        (room.drawingMode ? ' · ' + (room.drawingMode === 'normal' ? 'Normal' : 'Libre') : '') +
        (room.locked ? ' · Con contraseña' : '');
      details.append(name, caption);
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'secondary';
      const returning = room.canReturn || (!gameAccount && Boolean(readSession(room.code)));
      join.textContent = returning ? 'Volver' : room.available ? 'Unirme' : 'En curso o llena';
      join.disabled = !returning && !room.available;
      join.setAttribute('aria-label', join.textContent + ' a ' + room.title);
      join.onclick = () => selectRoom(room);
      const actions = document.createElement('div');
      actions.className = 'room-list-actions';
      actions.append(join);
      if (room.canDelete || (room.guestHost && readSession(room.code)?.id === room.guestHost)) {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'secondary room-delete';
        remove.textContent = 'Borrar sala';
        remove.setAttribute('aria-label', 'Borrar sala ' + room.title);
        remove.onclick = () => deleteListedRoom(room, remove, row);
        actions.append(remove);
      }
      row.append(details, actions);
      return row;
    }));
  } catch (error) {
    status.textContent = error.message;
  } finally {
    $('refresh-rooms').disabled = false;
  }
}

$('private-room-link').onclick = async () => {
  try {
    await navigator.clipboard.writeText(invitationUrl());
    notice('Enlace privado copiado.');
  } catch {
    window.prompt('Copia este enlace privado', invitationUrl());
  }
};

$('room-lock').onchange = updatePasswordField;
$('refresh-rooms').onclick = refreshRooms;
$('room-directory').addEventListener('toggle', () => {
  if ($('room-directory').open) refreshRooms();
});
$('back-to-rooms').onclick = () => {
  if ($('enter').disabled) return;
  roomCode = null;
  joiningRoom = null;
  $('room-password').value = '';
  history.replaceState(null, '', '/juegos');
  setMode(selectedMode);
  $('room-directory').open = true;
  $('room-directory').querySelector('summary').focus();
};

function parseVideo(value) {
  try {
    const input = value.trim();
    const url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input);
    const parts = url.pathname.split('/');
    const domain = url.hostname.replace(/^(www\.|m\.|music\.)/, '');
    const id = domain === 'youtu.be' ? parts[1] :
      domain === 'youtube.com' && (parts[1] === 'watch' ? url.searchParams.get('v') :
        ['embed', 'shorts', 'live'].includes(parts[1]) && parts[2]);
    if (typeof id === 'string' && /^[\w-]{11}$/.test(id)) return id;
  } catch {}
  return null;
}

$('queue-form').onsubmit = event => {
  event.preventDefault();
  const video = parseVideo($('link').value);
  if (!video) return notice('Pega un enlace válido de un video de YouTube.');
  send('add', { video });
  $('link').value = '';
};

const uploadedVideo = $('uploaded-video');
let uploadedKey;
let uploadedCorrection = -Infinity;
let uploadInProgress = false;
function uploadedTrack() { return state?.current?.video?.startsWith('upload:'); }
function uploadedPlay() {
  if (!uploadedVideo.paused) return;
  uploadedVideo.play().catch(error => {
    if (uploadedTrack() && state.playback?.playing && error.name === 'NotAllowedError') {
      blocked = true;
      $('enable-video').hidden = false;
    }
  });
}
function syncUploadedVideo() {
  if (!state || socket?.readyState !== WebSocket.OPEN) return;
  const current = state.current;
  if (uploadedKey !== current.key) {
    uploadedKey = current.key;
    uploadedCorrection = -Infinity;
    blocked = false;
    const url = new URL('/api/juegos/video', location.origin);
    url.searchParams.set('sala', roomCode);
    url.searchParams.set('video', current.video);
    const session = readSession(roomCode);
    if (!gameAccount && session?.token) url.searchParams.set('token', session.token);
    uploadedVideo.src = url.href;
    uploadedVideo.load();
  }
  if (!uploadedVideo.readyState) return;
  const target = Math.min(position(), Number.isFinite(uploadedVideo.duration) ? Math.max(0, uploadedVideo.duration - .05) : position());
  if (roomClock.shouldSeek(Math.abs(uploadedVideo.currentTime - target), state.playback.playing, performance.now() - uploadedCorrection)) {
    uploadedVideo.currentTime = target;
    uploadedCorrection = performance.now();
  }
  if (!state.playback.playing) { uploadedVideo.pause(); blocked = false; $('enable-video').hidden = true; }
  else if (!blocked) uploadedPlay();
}
uploadedVideo.onloadedmetadata = () => { if (uploadedTrack()) syncUploadedVideo(); };
uploadedVideo.onended = () => {
  if (uploadedTrack() && uploadedKey === state.current.key && state.playback?.playing &&
      (host() || (contestTurn?.phase === 'singing' && contestTurn.singerId === self))) command('ended');
};
uploadedVideo.onerror = () => { if (uploadedTrack()) notice('No se pudo reproducir el archivo. Prueba un MP4 con video H.264 y audio AAC.'); };
$('video-upload-form').onsubmit = async event => {
  event.preventDefault();
  if (uploadInProgress || !roomCode || socket?.readyState !== WebSocket.OPEN) return;
  const file = $('video-upload').files[0];
  if (!file || !/\.(mp4|webm)$/i.test(file.name) || file.size > 50 * 1024 * 1024 || !file.size) return notice('Selecciona un MP4 o WebM de hasta 50 MB.');
  const session = resumeSession || readSession(roomCode);
  if (!session?.token) return notice('Vuelve a entrar a la sala antes de subir el video.');
  const code = roomCode;
  uploadInProgress = true;
  $('video-upload-button').disabled = true;
  $('video-upload-status').textContent = 'Subiendo video…';
  try {
    const url = '/api/juegos/video?sala=' + encodeURIComponent(code) + '&name=' + encodeURIComponent(file.name);
    const response = await fetch(url, { method: 'POST', headers: { 'X-Room-Token': session.token,
      'Content-Type': /\.webm$/i.test(file.name) ? 'video/webm' : 'video/mp4' }, body: file });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || (response.status === 413 ? 'El video supera el tamaño permitido de 50 MB.' : response.status === 401 ? 'Tu sesión venció. Vuelve a iniciar sesión con Discord.' : response.status === 403 ? 'Vuelve a entrar a la sala antes de subir el video.' : 'No se pudo guardar el video en el servidor. Inténtalo de nuevo en un momento.'));
    if (code === roomCode) { $('video-upload').value = ''; $('video-upload-status').textContent = 'Video compartido con la sala.'; }
  } catch (error) { $('video-upload-status').textContent = error.message; }
  finally { uploadInProgress = false; $('video-upload-button').disabled = false; }
};

const karaokeVolume = $('karaoke-volume');
let appliedKaraokeVolume;
function applyKaraokeVolume(value) {
  $('karaoke-volume-value').value = value + ' %';
  if (state?.singers?.length && state.singers[0] !== self) value = Math.round(value * .55);
  uploadedVideo.volume = value / 100;
  if (ready && appliedKaraokeVolume !== value) {
    player.setVolume?.(value);
    appliedKaraokeVolume = value;
  }
}
karaokeVolume.oninput = () => applyKaraokeVolume(Number(karaokeVolume.value));
karaokeVolume.onchange = () => send('karaoke-volume', { value: Number(karaokeVolume.value) });
$('video-shared-controls').onchange = event => send('karaoke-controls', { shared: event.target.checked });

function renderKaraokeControls() {
  const canControl = Boolean((host() || (state.singers && state.singers[0] === self)) && state.current && (!contestTurn || contestTurn.phase === 'singing'));
  $('seek').disabled = $('play').disabled = !canControl || Boolean(state.singers && !uploadedTrack());
  $('skip').disabled = !((host() || state.sharedVideoControls) && state.current && (!contestTurn || contestTurn.phase === 'singing'));
}

let visibleSong;
$('sing-now').onclick = () => {
  if (state?.singers) send(state.singers.includes(self) ? 'leave-song' : 'sing');
};
const studio = $('studio');
function setFocusMode(active) {
  studio.classList.toggle('song-focus',active);
  $('song-layout').textContent = active ? 'Cola y ajustes' : 'Ver vídeo';
  wakeControls();
}
let hideControls;
function wakeControls() {
  clearTimeout(hideControls);
  studio.classList.remove('song-quiet');
  if (studio.classList.contains('song-focus') && state?.playback?.playing)
    hideControls = setTimeout(()=>studio.classList.add('song-quiet'), 2800);
}
$('song-layout').onclick = () => setFocusMode(!studio.classList.contains('song-focus'));
for (const event of ['pointermove','pointerdown','keydown','focusin'])
  studio.addEventListener(event,wakeControls);
let lastPlaying;
function showSinger() {
  const turns = state.singers;
  if (!turns) return;
  $('song-layout').hidden = !state.current;
  $('queue-form').hidden = true;
  $('empty').querySelector('p').textContent = 'Sube un MP4 o WebM para empezar.';
  $('video-upload-form').querySelector('label').textContent = 'Subir vídeo a la sala';
  if (state.current?.key !== visibleSong) {
    $('song-error').hidden = !state.current || uploadedTrack();
    setFocusMode(Boolean(state.current));
  }
  if (lastPlaying !== state.playback?.playing) {
    lastPlaying = state.playback?.playing;
    wakeControls();
  }
  const index = turns.indexOf(self);
  const name = id => state.members.find(person => person.id === id)?.name || 'Participante';
  $('discord-song').hidden = false;
  $('song-turn').textContent = !turns.length ? '¿Quién canta?' :
    index === 0 ? '♫ Es tu turno' : '♫ Canta ' + name(turns[0]);
  $('song-wait').textContent = turns.length > 1 ? 'En espera · ' + turns.slice(1).map(name).join(', ') :
    'Usa tu micro de Discord' + (turns.length && index !== 0 ? ' · Acompañamiento reducido' : '');
  $('sing-now').textContent = index === 0 ? 'Ceder turno' : index > 0 ? 'Salir de la fila' : 'Cantar';
}
function render() {
  showSinger();
  const { current, queue, members } = state;
  $('member-count').textContent = members.length + ' / 20';
  $('queue-count').textContent = queue.length;
  $('queue-empty').hidden = Boolean(queue.length);
  $('empty').hidden = Boolean(current);
  renderWaitingPlayers('karaoke-waiting-players', !current && !contestTurn);
  $('player').style.visibility = current && !uploadedTrack() ? 'visible' : 'hidden';
  uploadedVideo.hidden = !uploadedTrack();
  if (visibleSong !== current?.key) {
    visibleSong = current?.key;
    fadeGame($('player').closest('.stage'));
  }
  $('video-room-settings').hidden = !host();
  $('video-shared-controls').checked = state.sharedVideoControls === true;
  const mayMix = host() || state.sharedVideoControls || state.singers?.[0] === self;
  if (document.activeElement !== karaokeVolume || !mayMix) karaokeVolume.value = state.volume ?? 100;
  karaokeVolume.disabled = !mayMix;
  applyKaraokeVolume(Number(karaokeVolume.value));
  renderKaraokeControls();
  updateVideoTitle();
  $('play').textContent = state.playback?.playing ? 'Pausar' : 'Reproducir';
  $('queue').replaceChildren(...queue.map((item, index) => {
    const row = document.createElement('li');
    row.className = 'track';
    const thumb = document.createElement('img');
    thumb.src = item.video.startsWith('upload:') ? '/atelier/portada/karaoke.webp' : 'https://i.ytimg.com/vi/' + item.video + '/default.jpg';
    thumb.alt = '';
    thumb.loading = 'lazy';
    const details = document.createElement('div');
    const link = document.createElement(item.video.startsWith('upload:') ? 'span' : 'a');
    if (!item.video.startsWith('upload:')) link.href = 'https://www.youtube.com/watch?v=' + item.video;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = (index + 1) + '. ' + (item.title || (item.video.startsWith('upload:') ? 'Video subido' : 'Video de YouTube'));
    const credit = document.createElement('small');
    credit.textContent = 'Agregado por ' + item.addedBy;
    details.append(link, credit);
    row.append(thumb, details);
    return row;
  }));
  $('members').replaceChildren(...members.map(member => {
    const row = participantRow(member, [member.id === state.host && 'Anfitrión', member.mic && 'Mic activo',
      member.online === false && 'Reconectando'].filter(Boolean).join(' · '));
    if (!discordFrame && member.id !== self) row.append(volumeControl(member));
    return row;
  }));
  refreshAudioStatus();
  updateTimeline();
}

function renderWaitingPlayers(id, waiting, statusFor = () => '') {
  const list = $(id);
  list.hidden = !waiting;
  if (!waiting) {
    list.replaceChildren();
    return;
  }
  list.replaceChildren(...state.members.map(member => participantRow(member, [
    member.id === state.host && 'Anfitrión',
    member.online === false ? 'Reconectando' : statusFor(member)
  ].filter(Boolean).join(' · '))));
}

function participantRow(member, status) {
  const row = document.createElement('li');
  row.className = 'person';
  const avatar = document.createElement('span');
  avatar.className = 'avatar';
  avatar.setAttribute('aria-hidden', 'true');
  const initial = Array.from(member.name)[0]?.toUpperCase() ?? '?';
  if (member.avatar) {
    const image = document.createElement('img');
    image.src = member.avatar;
    image.alt = '';
    image.onerror = () => { avatar.textContent = initial; };
    avatar.append(image);
  } else avatar.textContent = initial;
  const name = document.createElement('span');
  name.className = 'participant-name';
  name.textContent = member.name + (member.id === self ? ' (tú)' : '');
  if (member.username) {
    const handle = document.createElement('small');
    handle.textContent = '@' + member.username;
    name.append(handle);
  }
  const role = document.createElement('span');
  role.className = 'role';
  role.textContent = status;
  if (discordFrame) {
    row.title=[member.name,status].filter(Boolean).join(' · ');
    row.setAttribute('aria-label',row.title);
    row.classList.toggle('away',member.online===false);
  }
  row.append(avatar, name, role);
  return row;
}

function loadYouTube() {
  loadYouTubeApi(() => {
    player = new YT.Player('player', {
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, origin: location.origin, rel: 0 },
      events: {
        onReady: () => {
          ready = true;
          if (!state) return;
          render();
          syncVideo();
        },
        onAutoplayBlocked: () => {
          if (!state?.current || uploadedTrack() || !state.playback.playing) return;
          blocked = true;
          $('enable-video').hidden = false;
        },
        onError: () => {
          if (!state?.current || uploadedTrack()) return;
          failedKey = state.current.key;
          notice('YouTube no pudo reproducir este video en la sala.');
        },
        onStateChange: event => {
          const reportsEnd = host() || (contestTurn?.phase === 'singing' && contestTurn.singerId === self);
          if (event.data === 0 && reportsEnd && state?.current?.key === loadedKey && state?.playback?.playing &&
              player.getVideoData()?.video_id === state.current?.video) command('ended');
        }
      }
    });
  });
}

function loadYouTubeApi(onReady) {
  if (window.YT?.Player) return onReady();
  window.onYouTubeIframeAPIReady = onReady;
  const script = document.createElement('script');
  script.src = 'https://www.youtube.com/iframe_api';
  script.onerror = () => notice(discordFrame ? 'YouTube no está disponible. Salta el video y sube un MP4 o WebM.' : 'No se pudo cargar el reproductor de YouTube.');
  document.head.append(script);
}

function position() {
  if (!state?.current) return 0;
  return roomClock.position(state.playback, Date.now() + clockOffset);
}
let lastCorrection = -Infinity;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state?.playback) {
    send('clock', { sent: Date.now() });
    syncVideo();
  }
});
function syncVideo() {
  if (uploadedTrack()) { player?.pauseVideo?.(); loadedKey = null; syncUploadedVideo(); return; }
  uploadedVideo.pause();
  if (uploadedKey) { uploadedKey = null; uploadedVideo.removeAttribute('src'); uploadedVideo.load(); }
  if (!ready || !state || socket?.readyState !== WebSocket.OPEN) return;
  const current = state.current;
  if (!current) {
    if (loadedKey) player.stopVideo();
    loadedKey = null;
    $('enable-video').hidden = true;
    return;
  }
  const target = position();
  const playing = state.playback.playing;
  if (loadedKey !== current.key) {
    loadedKey = current.key;
    lastCorrection = -Infinity;
    blocked = false;
    $('enable-video').hidden = true;
    const args = { videoId: current.video, startSeconds: target };
    if (playing) player.loadVideoById(args);
    else player.cueVideoById(args);
    return;
  }
  if (!playing) {
    blocked = false;
    $('enable-video').hidden = true;
  }
  if (failedKey === current.key || blocked) return;
  const playerState = player.getPlayerState();
  if (playerState === -1 || playerState === 3 || playerState === undefined) return;
  const duration = player.getDuration();
  const drift = Math.abs(player.getCurrentTime() - target);
  if (roomClock.shouldSeek(drift, playing, performance.now() - lastCorrection)) {
    lastCorrection = performance.now();
    player.seekTo(duration ? Math.min(duration, target) : target, true);
  }
  if (!playing && playerState === 1) player.pauseVideo();
  if (playing && [2, 5].includes(playerState)) player.playVideo();
}
$('enable-video').onclick = () => {
  blocked = false;
  $('enable-video').hidden = true;
  if (uploadedTrack()) uploadedPlay();
  else player?.playVideo?.();
  syncVideo();
};
$('play').onclick = () => {
  const playing = !state.playback.playing;
  if (uploadedTrack()) {
    blocked = false;
    if (playing) uploadedPlay(); else uploadedVideo.pause();
    command('playback', { position: position(), playing });
    return;
  }
  if (ready && playing) {
    blocked = false;
    player.playVideo();
  }
  if (ready && !playing) player.pauseVideo();
  command('playback', { position: position(), playing });
};
$('skip').onclick = () => command('skip');
$('seek').onpointerdown = () => { rangeActive = true; };
$('seek').onpointerup = $('seek').onpointercancel = () => { rangeActive = false; };
$('seek').onchange = event => {
  rangeActive = false;
  command('playback', { position: Number(event.target.value), playing: state.playback.playing });
};

function updateVideoTitle() {
  const current = state?.current;
  let title = current?.title || '';
  if (current && !title && !uploadedTrack() && ready) {
    const data = player.getVideoData?.();
    if (data?.video_id === current.video) title = data.title || '';
  }
  $('video-title').textContent = title || (current ? uploadedTrack() ? 'Video subido' : 'Cargando título del video…' : '');
  $('video-title').hidden = !current;
}
function updateTimeline() {
  updateVideoTitle();
  const seconds = Math.floor(position());
  if (!rangeActive) {
    $('seek').max = uploadedTrack() ? (Number.isFinite(uploadedVideo.duration) ? uploadedVideo.duration : 0) : state?.current && ready ? player.getDuration() || 0 : 0;
    $('seek').value = seconds;
  }
  $('time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
setInterval(() => {
  if (!state || state.top || state.drawing || state.stitch || state.thinkie || state.bingo) return;
  syncVideo();
  updateTimeline();
}, 500);

const mixLevels = new Map();
let playbackContext;
function unlockAudio() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return;
  try {
    if (!playbackContext) {
      playbackContext = new Audio();
      playbackContext.onstatechange = () => {
        for (const [id, peer] of peers) applyMix(id, peer);
      };
    }
    if (playbackContext.state !== 'running') playbackContext.resume().catch(() => { $('listen').hidden = false; });
  } catch { $('listen').hidden = false; }
}
document.addEventListener('pointerdown', () => {
  if (!$('studio').hidden) unlockAudio();
}, true);

function applyMix(id, peer) {
  const level = canUseMic(id) ? (mixLevels.get(id) ?? 1) : 0;
  // Keep a muted media element for browsers that require it for WebRTC playout.
  const webAudio = peer.gain && playbackContext.state === 'running';
  if (peer.gain) {
    if (!level) peer.gain.gain.setValueAtTime(0, playbackContext.currentTime);
    else peer.gain.gain.setTargetAtTime(webAudio ? level : 0, playbackContext.currentTime, .015);
  }
  peer.audio.muted = Boolean(webAudio) || !level;
  peer.audio.volume = Math.min(1, level);
  if (!webAudio && peer.audio.srcObject && level) {
    peer.audio.play().catch(() => { $('listen').hidden = false; });
  }
}

function volumeControl(member) {
  const label = document.createElement('label');
  label.className = 'mix';
  label.dataset.listener = member.id;
  const input = document.createElement('input');
  const output = document.createElement('output');
  input.type = 'range';
  input.max = 300;
  input.step = 5;
  input.value = Math.round((mixLevels.get(member.id) ?? 1) * 100);
  input.setAttribute('aria-label', 'Volumen local de ' + member.name);
  output.value = input.value + ' %';
  input.oninput = () => {
    unlockAudio();
    output.value = input.value + ' %';
    mixLevels.set(member.id, Number(input.value) / 100);
    const peer = peers.get(member.id);
    if (peer) applyMix(member.id, peer);
  };
  label.append('Solo para mí', input, output);
  return label;
}

const pendingAudioSignals = new Map();
const maxVoiceRetries = 3;
function relayConfigured() {
  return iceServers?.some(server => [server.urls].flat().some(url => /^turns?:/.test(url)));
}
async function tuneVoiceSender(peer) {
  const sender = peer.sender;
  if (!sender?.getParameters || !sender.setParameters) return;
  const parameters = sender.getParameters();
  if (!parameters.encodings?.length) return;
  for (const encoding of parameters.encodings) encoding.maxBitrate = 48000;
  try { await sender.setParameters(parameters); } catch {} // Not supported by every browser.
}


// The same participant owns offers and resets, so the pair never creates colliding offers.
function rebuildPeer(id, peer, attempts = peer.attempts) {
  if (peers.get(id) !== peer || self >= id) return;
  const epoch = peer.epoch + 1;
  if (epoch > 10000) return;
  closePeer(peer);
  peers.delete(id);
  send('signal', { to: id, data: { reset: epoch, attempts } });
  connectPeer(id, peer.generation, epoch, attempts);
}
function recoverPeer(id, peer) {
  const { pc } = peer;
  clearTimeout(peer.retry);
  if (peers.get(id) !== peer || pc.connectionState === 'closed') return;
  if (pc.connectionState === 'connected' && !['failed', 'disconnected'].includes(pc.iceConnectionState)) {
    peer.attempts = 0;
    peer.exhausted = false;
    refreshAudioStatus();
    return;
  }
  if (peer.exhausted) return;
  const delay = pc.connectionState === 'failed' || pc.iceConnectionState === 'failed' ? 2500 : pc.connectionState === 'disconnected' ? 4000 : 12000;
  peer.retry = setTimeout(() => {
    if (peers.get(id) !== peer || pc.connectionState === 'connected' && !['failed', 'disconnected'].includes(pc.iceConnectionState)) return;
    if (peer.attempts >= maxVoiceRetries) {
      peer.exhausted = true;
      refreshAudioStatus();
      return;
    }
    peer.attempts++;
    if (self < id) rebuildPeer(id, peer);
    else {
      send('signal', { to: id, data: { restart: true } });
      recoverPeer(id, peer);
    }
  }, Math.min(15000, delay * 2 ** Math.min(3, peer.attempts)));
}
function retryVoices() {
  for (const [id, peer] of peers) {
    if (peer.pc.connectionState === 'connected' && !['failed', 'disconnected'].includes(peer.pc.iceConnectionState)) continue;
    peer.attempts = 0;
    peer.exhausted = false;
    if (self < id) rebuildPeer(id, peer, 0);
    else {
      send('signal', { to: id, data: { restart: true, manual: true } });
      recoverPeer(id, peer);
    }
  }
  refreshAudioStatus();
}
$('retry-voices').onclick = retryVoices;
window.addEventListener('online', retryVoices);

function offer(id, peer, restart) {
  const { pc } = peer;
  peer.tasks = peer.tasks.then(async () => {
    if (peers.get(id) !== peer || (restart && Date.now() - peer.lastOffer < 1000)) return;
    peer.lastOffer = Date.now();
    if (pc.signalingState !== 'stable') return;
    await peer.sender.replaceTrack(microphone || null);
    await pc.setLocalDescription(await pc.createOffer({ iceRestart: restart }));
    await tuneVoiceSender(peer);
    if (peers.get(id) === peer) send('signal', { to: id, data: { description: pc.localDescription, epoch: peer.epoch } });
  }).catch(error => { if (peers.get(id) === peer) reportAudioError(error); });
}

function closePeer(peer) {
  clearTimeout(peer.retry);
  peer.pc.onconnectionstatechange = peer.pc.oniceconnectionstatechange = peer.pc.onicecandidate = peer.pc.ontrack = null;
  peer.source?.disconnect();
  peer.gain?.disconnect();
  peer.audio.srcObject = null;
  peer.pc.close();
  clearTimeout(peer.statusTimer);
  peer.audio.remove();
}
function connectPeer(id, generation, epoch = 0, attempts = 0) {
  const pc = new RTCPeerConnection({ iceServers, bundlePolicy: 'max-bundle', iceTransportPolicy: epoch > 0 && relayConfigured() ? 'relay' : 'all' });
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.playsInline = true;
  audio.muted = true;
  document.body.append(audio);
  const peer = { pc, audio, generation, epoch, attempts, exhausted: false, lastOffer: 0, created: Date.now(), candidates: [], tasks: Promise.resolve(), sender: null };
  peers.set(id, peer);
  pc.ontrack = event => {
    audio.srcObject = new MediaStream([event.track]);
    unlockAudio();
    try {
      peer.source?.disconnect();
      peer.gain?.disconnect();
      peer.source = playbackContext.createMediaStreamSource(audio.srcObject);
      peer.gain = playbackContext.createGain();
      peer.gain.gain.value = 0;
      peer.source.connect(peer.gain).connect(playbackContext.destination);
    } catch {
      peer.gain = null;
      notice('Audio básico disponible. El volumen de recepción se limita al 100 %.');
    }
    applyMix(id, peer);
    audio.play().catch(() => { $('listen').hidden = false; });
  };
  pc.onicecandidate = event => {
    if (event.candidate) send('signal', { to: id, data: { candidate: event.candidate.toJSON(), epoch: peer.epoch } });
  };
  pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => {
    refreshAudioStatus();
    recoverPeer(id, peer);
  };
  recoverPeer(id, peer);
  peer.statusTimer = setTimeout(refreshAudioStatus, 12000);
  if (self < id) {
    peer.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    offer(id, peer, false);
  }
  return peer;
}
function syncPeers() {
  if (!window.RTCPeerConnection) return;
  const others = new Map(state.members.filter(member => member.id !== self && member.online !== false)
    .map(member => [member.id, member.generation]));
  for (const [id, peer] of peers) {
    if (!others.has(id) || others.get(id) !== peer.generation) {
      closePeer(peer);
      peers.delete(id);
    }
  }
  for (const [id, generation] of others) {
    if (!peers.has(id)) connectPeer(id, generation);
  }
  for (const [id, queued] of pendingAudioSignals) {
    if (peers.has(id) && Date.now() - queued.at < 10000) {
      pendingAudioSignals.delete(id);
      for (const data of queued.items) handleSignal(id, data);
    } else if (!others.has(id) || Date.now() - queued.at >= 10000) pendingAudioSignals.delete(id);
  }
  refreshAudioStatus();
}
function handleSignal(id, data) {
  if (!data || typeof data !== 'object') return;
  let peer = peers.get(id);
  if (!peer) {
    if (id === self || pendingAudioSignals.size >= 20) return;
    const queued = pendingAudioSignals.get(id) ?? { at: Date.now(), items: [] };
    if (queued.items.length < 50) queued.items.push(data);
    pendingAudioSignals.set(id, queued);
    return;
  }
  if (Number.isInteger(data.reset)) {
    if (self <= id || data.reset <= peer.epoch || data.reset > peer.epoch + 10 || data.reset > 10000) return;
    const attempts = Number.isInteger(data.attempts) && data.attempts >= 0 && data.attempts <= maxVoiceRetries ? data.attempts : 0;
    closePeer(peer);
    peers.delete(id);
    connectPeer(id, peer.generation, data.reset, attempts);
    return;
  }
  if (data.restart) {
    if (self < id && (!peer.exhausted || data.manual === true) && Date.now() - peer.lastOffer > 1000) {
      if (data.manual === true) peer.attempts = 0;
      else if (peer.attempts >= maxVoiceRetries) { peer.exhausted = true; refreshAudioStatus(); return; }
      else peer.attempts++;
      rebuildPeer(id, peer);
    }
    return;
  }
  if ((data.epoch ?? 0) !== peer.epoch) return;
  const { pc } = peer;
  peer.tasks = peer.tasks.then(async () => {
    if (peers.get(id) !== peer || pc.signalingState === 'closed') return;
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      if (data.description.type === 'offer') {
        const transceiver = pc.getTransceivers()[0];
        transceiver.direction = 'sendrecv';
        peer.sender = transceiver.sender;
        await peer.sender.replaceTrack(microphone || null);
        await pc.setLocalDescription(await pc.createAnswer());
        await tuneVoiceSender(peer);
        send('signal', { to: id, data: { description: pc.localDescription, epoch: peer.epoch } });
      }
      for (const candidate of peer.candidates.splice(0)) await pc.addIceCandidate(candidate);
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else peer.candidates.push(data.candidate);
    }
  }).catch(error => { if (peers.get(id) === peer) reportAudioError(error); });
}
function reportAudioError(error) {
  console.warn('WebRTC', error);
  notice('Hubo un problema al conectar el audio con un participante.');
}
function refreshAudioStatus() {
  const connections = [...peers.values()];
  const interrupted = peer => ['failed', 'disconnected'].includes(peer.pc.connectionState) ||
    (peer.pc.connectionState !== 'connected' && Date.now() - peer.created >= 12000);
  const unavailable = connections.some(interrupted);
  const exhausted = connections.some(peer => peer.exhausted);
  $('retry-voices').hidden = !unavailable && !exhausted;
  for (const label of $('members').querySelectorAll('[data-listener]')) {
    const peer = peers.get(label.dataset.listener);
    label.firstChild.textContent = peer?.exhausted ? 'Sin conexión' : peer && interrupted(peer) ? 'Reconectando…' : 'Solo para mí';
  }
  const waiting = connections.some(peer => ['new', 'connecting'].includes(peer.pc.connectionState));
  const relay = relayConfigured();
  const connected = connections.filter(peer => peer.pc.connectionState === 'connected').length;
  const progress = connections.length ? ` Voces conectadas: ${connected}/${connections.length}.` : '';
  $('audio-status').textContent = exhausted ? 'No se pudo conectar con algunas voces. Pulsa «Reconectar voces» para volver a intentarlo.' + progress +
    (!relay ? ' Esta red puede necesitar un servidor TURN configurado por el administrador.' : '') : unavailable ? 'Reconectando voces…' +
    progress + (!relay ? ' La sala necesita TURN para cubrir redes que bloquean el audio directo o ciertas VPN.' : ' Se intentará una conexión retransmitida.') :
    waiting ? 'Conectando el audio de la sala…' : 'Usa auriculares para reducir el eco.';
}
$('listen').onclick = async () => {
  unlockAudio();
  const tracks = [...peers.values()].map(peer => peer.audio).filter(audio => audio.srcObject);
  const results = await Promise.allSettled(tracks.map(audio => audio.play()));
  $('listen').hidden = (!playbackContext || playbackContext.state === 'running') && results.every(result => result.status === 'fulfilled');
};
const micVolume = $('mic-volume');
const device = $('mic-device');
const monitorVoice = $('monitor');
let preferredDevice = '';
let capture;
let requestNumber = 0;
try {
  micVolume.value = localStorage.getItem('atelier:mic-volume') ?? 200;
  preferredDevice = localStorage.getItem('atelier:mic-device') || '';
} catch {}
micVolume.oninput = () => {
  $('mic-volume-value').value = micVolume.value + ' %';
  micGain?.gain.setTargetAtTime(Number(micVolume.value) / 100, micContext.currentTime, .02);
  try { localStorage.setItem('atelier:mic-volume', micVolume.value); } catch {}
};
micVolume.oninput();

const micDelay = $('mic-delay');
const micHold = $('mic-hold');
const filters = { noiseSuppression: $('mic-noise'), echoCancellation: $('mic-echo') };
const supportedFilters = navigator.mediaDevices?.getSupportedConstraints?.() ?? {};
function micOptions() {
  const audio = { channelCount: 1, sampleRate: { ideal: 48000 }, autoGainControl: false };
  for (const [key, control] of Object.entries(filters)) {
    if (supportedFilters[key]) audio[key] = control.checked;
  }
  return audio;
}
function showFilters(track) {
  const settings = track?.getSettings() ?? {};
  const warnings = [];
  for (const [key, control] of Object.entries(filters)) {
    const name = control.parentElement.textContent.trim();
    if (!supportedFilters[key]) warnings.push(name + ' no está disponible en este navegador.');
    else if (typeof settings[key] === 'boolean' && settings[key] !== control.checked) {
      control.checked = settings[key];
      warnings.push('El dispositivo no admite el cambio de «' + name + '».');
    }
  }
  $('filter-status').textContent = warnings.join(' ');
}
for (const [key, control] of Object.entries(filters)) {
  try {
    const saved = localStorage.getItem('atelier:' + control.id);
    if (saved !== null) control.checked = saved === 'true';
  } catch {}
  control.disabled = !supportedFilters[key];
  control.onchange = async () => {
    if (capture) {
      // Release the device first. Chromium can reuse the previous processor while
      // a track is still open, even if the new constraints request different filters.
      const live = Boolean(microphone);
      const monitoring = monitorVoice.checked;
      stopMicrophone();
      await openMic(live);
      if (capture && monitoring) {
        monitorVoice.checked = true;
        monitorVoice.onchange();
      }
    }
    try { localStorage.setItem('atelier:' + control.id, control.checked); } catch {}
  };
}
showFilters(null);
for (const control of [micDelay, micHold]) {
  try { control.value = localStorage.getItem('atelier:' + control.id) ?? control.defaultValue; } catch {}
  control.oninput = () => {
    $(control.id + '-value').value = control.value + ' ms';
    if (control === micHold && capture?.gate) capture.gate.parameters.get('holdMs').value = Number(control.value);
    if (control === micDelay && capture) capture.delay.delayTime.value = Number(control.value) / 1000;
    try { localStorage.setItem('atelier:' + control.id, control.value); } catch {}
  };
  control.oninput();
}
const sensitivity = $('mic-sensitivity');
const sensitivityHelp = $('sensitivity-help').textContent;
try { sensitivity.value = localStorage.getItem('atelier:mic-sensitivity') ?? 100; } catch {}
sensitivity.oninput = () => {
  $('sensitivity-value').value = sensitivity.value + ' %';
  micHold.disabled = sensitivity.disabled || sensitivity.value === '100';
  if (capture?.gate) capture.gate.parameters.get('sensitivity').value = Number(sensitivity.value);
  try { localStorage.setItem('atelier:mic-sensitivity', sensitivity.value); } catch {}
};
sensitivity.oninput();

async function createMicGate(ctx) {
  try {
    await ctx.audioWorklet.addModule('/mic-gate.js?v=2');
    return new AudioWorkletNode(ctx, 'mic-gate', {
      channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1],
      parameterData: { sensitivity: Number(sensitivity.value), holdMs: Number(micHold.value) }
    });
  } catch {
    return null;
  }
}

// Two moving delay lines, half a cycle apart, crossfade at the wrap points.
// At zero semitones the audio takes a direct path without added delay.
function pitchPath(ctx, input, destination, semitones) {
  const controls = [];
  const branches = [];
  if (!semitones) input.connect(destination);
  else {
    const ratio = 2 ** (semitones / 12);
    const span = .045;
    const frames = Math.round(ctx.sampleRate * span / Math.abs(1 - ratio));
    const start = ctx.currentTime + .005;
    for (const phase of [0, .5]) {
      const delay = ctx.createDelay(.1);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      input.connect(delay).connect(gain).connect(destination);
      branches.push(delay, gain);
      for (const param of [delay.delayTime, gain.gain]) {
        const buffer = ctx.createBuffer(1, frames, ctx.sampleRate);
        const values = buffer.getChannelData(0);
        for (let n = 0; n < frames; n++) {
          const t = (n / frames + phase) % 1;
          values[n] = param === gain.gain ? Math.sin(Math.PI * t) ** 2 : span * (ratio > 1 ? 1 - t : t);
        }
        const source = ctx.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(param);
        source.start(start);
        controls.push(source);
      }
    }
  }
  return () => {
    input.disconnect();
    for (const source of controls) { source.stop(); source.disconnect(); }
    for (const branch of branches) branch.disconnect();
  };
}
const voiceModes = {
  normal: { pitch: 0, hint: 'Tu voz natural, sin efectos.' },
  sing: { pitch: 0, hint: 'Reduce los graves muy bajos y realza la claridad sin cambiar la afinación.' },
  chip: { pitch: 12, hint: 'Una octava más arriba, con el mismo ritmo.' },
  low: { pitch: -5, hint: 'Una voz más profunda.' },
  high: { pitch: 4, hint: 'Un toque más agudo que tu voz natural.' },
  manual: { hint: 'Ajusta el tono a tu gusto. Este modo recuerda tu último ajuste.' }
};
const voicePanel = $('voice-modes');
const pitchSlider = $('pitch');
let manualPitch = 0;
let voiceMode = 'normal';

function voicePath(ctx, input, destination) {
  if (voiceMode !== 'sing') return pitchPath(ctx, input, destination, Number(pitchSlider.value));
  const lowCut = ctx.createBiquadFilter();
  lowCut.type = 'highpass';
  lowCut.frequency.value = 70;
  lowCut.Q.value = -3;
  const presence = ctx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.gain.value = 2.5;
  presence.Q.value = .85;
  input.connect(lowCut).connect(presence).connect(destination);
  return () => {
    input.disconnect(lowCut);
    lowCut.disconnect();
    presence.disconnect();
  };
}

function selectVoice(mode) {
  voiceMode = mode;
  const preset = voiceModes[mode];
  voicePanel.querySelector('input[value="' + mode + '"]').checked = true;
  $('voice-description').textContent = preset.hint;
  const value = preset.pitch ?? manualPitch;
  pitchSlider.value = value;
  $('pitch-value').value = value ? (value > 0 ? '+' : '') + value + (Math.abs(value) === 1 ? ' semitono' : ' semitonos') : 'Natural';
  if (capture) {
    capture.clearPitch();
    capture.clearPitch = voicePath(micContext, micGain, capture.limiter);
  }
}
voicePanel.onchange = event => selectVoice(event.target.value);
pitchSlider.oninput = () => {
  manualPitch = Number(pitchSlider.value);
  try { localStorage.setItem('atelier:manual-pitch', manualPitch); } catch {}
  selectVoice('manual');
};
try {
  const saved = Number(localStorage.getItem('atelier:manual-pitch'));
  if (Number.isInteger(saved) && Math.abs(saved) <= 12) manualPitch = saved;
} catch {}
selectVoice('normal');

async function listDevices() {
  if (discordFrame || !navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'audioinput' && d.deviceId);
    device.replaceChildren(new Option('Predeterminada del sistema', ''),
      ...devices.map((d, i) => new Option(d.label || 'Micrófono ' + (i + 1), d.deviceId)));
    device.value = devices.some(d => d.deviceId === preferredDevice) ? preferredDevice : '';
  } catch { notice('No se pudo consultar la lista de micrófonos.'); }
}
navigator.mediaDevices?.addEventListener?.('devicechange', listDevices);
$('mic-panel').ontoggle = () => {
  if ($('mic-panel').open) listDevices();
  else if (capture && !microphone) stopMicrophone();
  else {
    monitorVoice.checked = false;
    monitorVoice.onchange();
  }
};
monitorVoice.onchange = () => {
  if (capture) capture.monitor.gain.setTargetAtTime(monitorVoice.checked ? .65 : 0, micContext.currentTime, .01);
};
function canUseMic(id = self) {
  return !contestTurn || contestTurn.phase === 'songs' ||
    (['preparing', 'singing'].includes(contestTurn.phase) && contestTurn.singerId === id);
}

function disposeCapture() {
  if (!capture) return;
  clearInterval(capture.timer);
  capture.clearPitch();
  capture.output.stop();
  micInput.stop();
  micContext.close().catch(() => {});
  capture = micInput = micGain = micContext = null;
  $('mic-meter').value = 0;
}

function stopMicrophone() {
  requestNumber++;
  const live = Boolean(microphone);
  disposeCapture();
  microphone = null;
  monitorVoice.checked = false;
  updateMic(live);
}

function updateMic(notify) {
  if (notify) {
    for (const peer of peers.values()) {
      peer.tasks = peer.tasks.then(async () => { await peer.sender?.replaceTrack(microphone || null); await tuneVoiceSender(peer); }).catch(reportAudioError);
    }
    send('mic', { active: Boolean(microphone) });
  }
  const testing = Boolean(capture && !microphone);
  $('mic').textContent = microphone ? 'Silenciar micrófono' : 'Activar micrófono';
  $('mic').setAttribute('aria-pressed', Boolean(microphone));
  $('mic').disabled = !canUseMic();
  $('test-mic').disabled = Boolean(microphone);
  $('test-mic').textContent = testing ? 'Terminar prueba' : 'Probar en privado';
  $('test-mic').setAttribute('aria-pressed', testing);
  monitorVoice.disabled = !capture;
  device.disabled = false;
  for (const [key, control] of Object.entries(filters)) control.disabled = !supportedFilters[key];
  $('test-status').textContent = microphone ? 'En vivo · La sala escucha tu voz.' :
    testing ? 'Prueba privada · Solo tú puedes escucharte. Usa auriculares.' :
    'Usa auriculares para evitar el eco. La prueba es privada.';
}

async function openMic(live, selected = preferredDevice) {
  if (live && !canUseMic()) return;
  if (discordFrame) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
    return notice('Abre la sala por HTTPS en un navegador compatible.');
  }
  const connection = socket;
  const request = ++requestNumber;
  device.disabled = $('test-mic').disabled = true;
  for (const control of Object.values(filters)) control.disabled = true;
  $('mic').disabled = !microphone;
  let ctx, stream;
  try {
    const Audio = window.AudioContext || window.webkitAudioContext;
    ctx = new Audio({ latencyHint: 'interactive' });
    await ctx.resume();
    const audio = micOptions();
    if (selected) audio.deviceId = { exact: selected };
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio });
    } catch (error) {
      if (!selected || capture || !['NotFoundError', 'OverconstrainedError'].includes(error.name)) throw error;
      selected = '';
      delete audio.deviceId;
      stream = await navigator.mediaDevices.getUserMedia({ audio });
      notice('Micrófono guardado no disponible. Se usa el predeterminado.');
    }
    const gate = await createMicGate(ctx);
    if (request !== requestNumber || connection !== socket || socket?.readyState !== WebSocket.OPEN ||
        (live ? !canUseMic() : !$('mic-panel').open)) return;
    const input = stream.getAudioTracks()[0];
    const gain = ctx.createGain();
    gain.gain.value = Number(micVolume.value) / 100;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -5;
    limiter.knee.value = 4;
    limiter.ratio.value = 16;
    limiter.attack.value = .003;
    limiter.release.value = .12;
    const output = ctx.createMediaStreamDestination();
    const monitor = ctx.createGain();
    monitor.gain.value = monitorVoice.checked ? .65 : 0;
    const meter = ctx.createAnalyser();
    meter.fftSize = 1024;
    const samples = new Float32Array(meter.fftSize);
    const source = ctx.createMediaStreamSource(stream);
    if (gate) source.connect(gate).connect(gain);
    else source.connect(gain);
    const clearPitch = voicePath(ctx, gain, limiter);
    const delay = ctx.createDelay(1);
    delay.delayTime.value = Number(micDelay.value) / 1000;
    limiter.connect(delay).connect(output);
    // Preview the delay privately. Keep the singer's live monitor immediate.
    (live ? limiter : delay).connect(monitor).connect(ctx.destination);
    limiter.connect(meter);
    disposeCapture();
    micContext = ctx;
    micGain = gain;
    micInput = input;
    showFilters(input);
    sensitivity.disabled = !gate;
    micHold.disabled = !gate || sensitivity.value === '100';
    $('sensitivity-help').textContent = gate ? sensitivityHelp :
      'Este navegador no admite el filtro de sensibilidad. El micrófono funciona sin filtro.';
    const processed = output.stream.getAudioTracks()[0];
    if ('contentHint' in processed) processed.contentHint = 'music';
    capture = { delay, gate, limiter, monitor, clearPitch, output: processed,
      timer: setInterval(() => {
        meter.getFloatTimeDomainData(samples);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
        $('mic-meter').value = Math.sqrt(peak);
      }, 80) };
    input.onended = () => {
      if (micInput === input) { stopMicrophone(); notice('Se desconectó el micrófono. Elige otra entrada.'); }
    };
    preferredDevice = selected;
    try { localStorage.setItem('atelier:mic-device', selected); } catch {}
    listDevices();
    microphone = live ? capture.output : null;
    updateMic(live);
  } catch {
    device.value = preferredDevice;
    notice('No se pudo abrir el micrófono. Revisa el dispositivo y los permisos del navegador.');
  } finally {
    if (ctx && ctx !== micContext) {
      stream?.getTracks().forEach(track => track.stop());
      ctx.close().catch(() => {});
    }
    if (request === requestNumber) updateMic(false);
  }
}
device.onchange = () => {
  if (capture) return openMic(Boolean(microphone), device.value);
  preferredDevice = device.value;
  try { localStorage.setItem('atelier:mic-device', preferredDevice); } catch {}
};
$('test-mic').onclick = () => capture ? stopMicrophone() : openMic(false);
$('mic').onclick = () => {
  if (!canUseMic()) return;
  if (microphone) return stopMicrophone();
  $('listen').click();
  // Start with empty buffers so no private preview audio can reach the room.
  if (capture) stopMicrophone();
  return openMic(true);
};


