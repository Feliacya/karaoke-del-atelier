'use strict';

const $ = id => document.getElementById(id);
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

function readSession(code) {
  try { return JSON.parse(localStorage.getItem(sessionKey('room:' + code))); }
  catch { return null; }
}
function forgetSession(code) {
  try {
    localStorage.removeItem(sessionKey('room:' + code));
    if (localStorage.getItem(sessionKey('lastRoom')) === code) localStorage.removeItem(sessionKey('lastRoom'));
  } catch {}
}
function rememberSession(message) {
  if (!message.code || !message.token) return;
  roomCode = message.code;
  const url = new URL('/juegos', location.origin);
  url.searchParams.set('sala', roomCode);
  if (message.mode !== 'karaoke') url.searchParams.set('modo', message.mode);
  if (message.karaokeMode) url.searchParams.set('karaoke', message.karaokeMode);
  history.replaceState(null, '', url);
  try {
    localStorage.setItem(sessionKey('room:' + roomCode), JSON.stringify({
      id: message.id, token: message.token, mode: message.mode, karaokeMode: message.karaokeMode
    }));
    localStorage.setItem(sessionKey('lastRoom'), roomCode);
  } catch {}
}

let reconnectUntil = 0;
let initialised = false;
let resumeSession;
let preferredName;
let gameAccount;

let latestThinkie;
let receivedThinkieReward;
const thinkieFrame = $('thinkie-frame');

function sendThinkieView() {
  if (!latestThinkie || !state?.thinkie) return;
  thinkieFrame.contentWindow?.postMessage({ type: 'thinkie-view', view: latestThinkie,
    members: state.members, host: state.host, offset: clockOffset, visibility: state.visibility,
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
  if (['thinkie-start', 'thinkie-replay', 'thinkie-answer', 'thinkie-help'].includes(type)) {
    send(type, { choice, help, token });
  }
  if (type === 'thinkie-share') {
    thinkieFrame.contentWindow.postMessage({ type: 'thinkie-link', link: location.href }, location.origin);
  }
  if (type === 'thinkie-exit') {
    forgetSession(roomCode);
    location.assign('/juegos');
  }
});

function connect(resume) {
  resumeSession = resume;
  $('enter').disabled = true;
  socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') +
    location.host + '/live' + (roomCode ? '?sala=' + encodeURIComponent(roomCode) : ''));
  const connection = socket;
  let joined = false;
  let lastMessageAt = Date.now();
  const watchdog = setInterval(() => {
    if (!document.hidden && Date.now() - lastMessageAt > (joined ? 22000 : 12000)) connection.close();
  }, 3000);
  socket.onopen = () => {
    if (resume) send('resume', { id: resume.id, token: resume.token });
    else send(roomCode ? 'join' : 'create', {
      name: preferredName, code: roomCode, ...topSettings(), visibility: $('room-visibility').value, roomTitle: $('room-name').value,
      password: $('password-field').hidden ? '' : $('room-password').value
    });
  };
  socket.onmessage = event => {
    if (socket !== connection) return;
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
      } else notice('La sesión anterior expiró. Puedes intentar entrar de nuevo.');
      return;
    }
    if (msg.type === 'error') {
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
      self = msg.id;
      iceServers = msg.iceServers;
      rememberSession(msg);
      clockSamples = [];
      clearInterval(clockTimer);
      const probeClock = () => send('clock', { sent: Date.now() });
      probeClock();
      clockTimer = setInterval(probeClock, 6000);
      if (resume) notice('Volviste a la sala.');
      reconnectUntil = 0;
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
      } else roomChat.open(msg.mode, msg.chat ?? []);
      if (msg.mode === 'tops') restoreTopPicks(msg.picks);
      if (!initialised) {
        initialised = true;
        if (msg.mode === 'tops') loadTopPlayer();
        else if (msg.mode === 'karaoke') loadYouTube();
      }
    }
    if (msg.type === 'clock') {
      const now = Date.now();
      const delay = now - msg.sent;
      if (delay >= 0 && delay < 5000) {
        clockSamples = [...clockSamples.slice(-4), { delay, offset: msg.now - (msg.sent + now) / 2 }];
        clockOffset = clockSamples.reduce((best, sample) => sample.delay < best.delay ? sample : best).offset;
      }
    }
    if (msg.type === 'state') {
      if (!clockSamples.length) clockOffset = msg.now - Date.now();
      state = msg;
      $('private-room-tools').hidden = msg.visibility !== 'private';
      if (state.stitch || state.thinkie) return;
      if (state.top) return renderTop();
      if (state.drawing) return drawingBoard.renderRoom(state);
      syncPeers();
      render();
      syncVideo();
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
    if (microphone) stopMicrophone();
    suspendTopPlayer();
    if (event.code === 4001) {
      notice('La sala se abrió en otra pestaña.');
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
      notice('No se pudo conectar con la sala.');
      return;
    }
    reconnectUntil ||= Date.now() + (state?.thinkie && state.host === self ? 59000 : state?.originalHost === self ? 295000 : 115000);
    if (Date.now() < reconnectUntil) {
      notice('Se perdió la conexión. Intentando volver a la sala…');
      setTimeout(() => connect(previous), 1600);
    } else {
      forgetSession(roomCode);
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
  connect(null);
});

async function prepareGameAccount() {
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
    const last = localStorage.getItem(sessionKey('lastRoom'));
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
  anfitrion: 'La sala se cerró porque el anfitrión no volvió en cinco minutos.',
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
  if ($('enter').disabled) return;
  const previous = readSession(room.code);
  if (previous) {
    roomCode = room.code;
    joiningRoom = room;
    setMode(room.mode);
    connect(previous);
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
      caption.textContent = gameNames[room.mode] + ' · ' + room.host + ' · ' + room.count + '/' + (room.capacity ?? 10) +
        (room.karaokeMode ? ' · Por puntos' : '') +
        (room.hostReturnsBy ? ' · Esperando al anfitrión' : '') +
        (room.drawingMode ? ' · ' + (room.drawingMode === 'normal' ? 'Normal' : 'Libre') : '') +
        (room.locked ? ' · Con contraseña' : '');
      details.append(name, caption);
      const join = document.createElement('button');
      join.type = 'button';
      join.className = 'secondary';
      join.textContent = room.available ? 'Unirme' : 'En curso o llena';
      join.disabled = !room.available;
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
    await navigator.clipboard.writeText(location.href);
    notice('Enlace privado copiado.');
  } catch {
    window.prompt('Copia este enlace privado', location.href);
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

const karaokeVolume = $('karaoke-volume');
let appliedKaraokeVolume;
function applyKaraokeVolume(value) {
  $('karaoke-volume-value').value = value + ' %';
  if (ready && appliedKaraokeVolume !== value) {
    player.setVolume?.(value);
    appliedKaraokeVolume = value;
  }
}
karaokeVolume.oninput = () => applyKaraokeVolume(Number(karaokeVolume.value));
karaokeVolume.onchange = () => send('karaoke-volume', { value: Number(karaokeVolume.value) });

function renderKaraokeControls() {
  const canControl = Boolean(host() && state.current && (!contestTurn || contestTurn.phase === 'singing'));
  $('play').disabled = $('skip').disabled = $('seek').disabled = !canControl;
}

let visibleSong;
function render() {
  const { current, queue, members } = state;
  $('member-count').textContent = members.length + ' / 10';
  $('queue-count').textContent = queue.length;
  $('queue-empty').hidden = Boolean(queue.length);
  $('empty').hidden = Boolean(current);
  renderWaitingPlayers('karaoke-waiting-players', !current && !contestTurn);
  $('player').style.visibility = current ? 'visible' : 'hidden';
  if (visibleSong !== current?.key) {
    visibleSong = current?.key;
    fadeGame($('player').closest('.stage'));
  }
  if (document.activeElement !== karaokeVolume || !host()) karaokeVolume.value = state.volume ?? 100;
  karaokeVolume.disabled = !host();
  applyKaraokeVolume(Number(karaokeVolume.value));
  renderKaraokeControls();
  $('play').textContent = state.playback?.playing ? 'Pausar' : 'Reproducir';
  $('queue').replaceChildren(...queue.map((item, index) => {
    const row = document.createElement('li');
    row.className = 'track';
    const thumb = document.createElement('img');
    thumb.src = 'https://i.ytimg.com/vi/' + item.video + '/default.jpg';
    thumb.alt = '';
    thumb.loading = 'lazy';
    const details = document.createElement('div');
    const link = document.createElement('a');
    link.href = 'https://www.youtube.com/watch?v=' + item.video;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = (index + 1) + '. Video de YouTube';
    const credit = document.createElement('small');
    credit.textContent = 'Agregado por ' + item.addedBy;
    details.append(link, credit);
    row.append(thumb, details);
    return row;
  }));
  $('members').replaceChildren(...members.map(member => {
    return participantRow(member, [member.id === state.host && 'Anfitrión', member.mic && 'Mic activo',
      member.online === false && 'Reconectando'].filter(Boolean).join(' · '));
  }));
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
          if (!state?.current || !state.playback.playing) return;
          blocked = true;
          $('enable-video').hidden = false;
        },
        onError: () => {
          if (!state?.current) return;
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
  script.onerror = () => notice('No se pudo cargar el reproductor de YouTube.');
  document.head.append(script);
}

function position() {
  if (!state?.current) return 0;
  const playback = state.playback;
  return playback.position + (playback.playing ? Math.max(0, (Date.now() + clockOffset - playback.at) / 1000) : 0);
}
function syncVideo() {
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
  if (Math.abs(player.getCurrentTime() - target) > (playing ? 0.85 : 0.18)) {
    player.seekTo(duration ? Math.min(duration, target) : target, true);
  }
  if (!playing && playerState === 1) player.pauseVideo();
  if (playing && [2, 5].includes(playerState)) player.playVideo();
}
$('enable-video').onclick = () => {
  blocked = false;
  $('enable-video').hidden = true;
  player?.playVideo?.();
  syncVideo();
};
$('play').onclick = () => {
  const playing = !state.playback.playing;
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

function updateTimeline() {
  const seconds = Math.floor(position());
  if (!rangeActive) {
    $('seek').max = state?.current && ready ? player.getDuration() || 0 : 0;
    $('seek').value = seconds;
  }
  $('time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
setInterval(() => {
  if (!state || state.top || state.drawing || state.stitch || state.thinkie) return;
  syncVideo();
  updateTimeline();
}, 500);

function closePeer(peer) {
  peer.pc.close();
  clearTimeout(peer.statusTimer);
  peer.audio.remove();
}
function connectPeer(id, generation) {
  const pc = new RTCPeerConnection({ iceServers });
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.playsInline = true;
  audio.muted = !canUseMic(id);
  document.body.append(audio);
  const peer = { pc, audio, generation, created: Date.now(), candidates: [], tasks: Promise.resolve(), sender: null };
  peers.set(id, peer);
  pc.ontrack = event => {
    audio.srcObject = new MediaStream([event.track]);
    audio.play().catch(() => { $('listen').hidden = false; });
  };
  pc.onicecandidate = event => {
    if (event.candidate) send('signal', { to: id, data: { candidate: event.candidate.toJSON() } });
  };
  pc.onconnectionstatechange = () => refreshAudioStatus();
  peer.statusTimer = setTimeout(refreshAudioStatus, 12000);
  if (self < id) {
    peer.sender = pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
    peer.tasks = peer.tasks.then(async () => {
      await peer.sender.replaceTrack(microphone || null);
      await pc.setLocalDescription(await pc.createOffer());
      send('signal', { to: id, data: { description: pc.localDescription } });
    }).catch(reportAudioError);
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
  refreshAudioStatus();
}
function handleSignal(id, data) {
  const peer = peers.get(id);
  if (!peer) return;
  const { pc } = peer;
  peer.tasks = peer.tasks.then(async () => {
    if (pc.signalingState === 'closed') return;
    if (data.description) {
      await pc.setRemoteDescription(data.description);
      if (data.description.type === 'offer') {
        const transceiver = pc.getTransceivers()[0];
        transceiver.direction = 'sendrecv';
        peer.sender = transceiver.sender;
        await peer.sender.replaceTrack(microphone || null);
        await pc.setLocalDescription(await pc.createAnswer());
        send('signal', { to: id, data: { description: pc.localDescription } });
      }
      for (const candidate of peer.candidates.splice(0)) await pc.addIceCandidate(candidate);
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
      else peer.candidates.push(data.candidate);
    }
  }).catch(reportAudioError);
}
function reportAudioError(error) {
  console.warn('WebRTC', error);
  notice('Hubo un problema al conectar el audio con un participante.');
}
function refreshAudioStatus() {
  const connections = [...peers.values()];
  const unavailable = connections.some(peer => ['failed', 'disconnected'].includes(peer.pc.connectionState) ||
    (peer.pc.connectionState !== 'connected' && Date.now() - peer.created >= 12000));
  const waiting = connections.some(peer => ['new', 'connecting'].includes(peer.pc.connectionState));
  $('audio-status').textContent = unavailable ? 'Hay participantes sin conexión de audio.' :
    waiting ? 'Conectando el audio de la sala…' : 'Usa auriculares para reducir el eco.';
}
$('listen').onclick = async () => {
  const tracks = [...peers.values()].map(peer => peer.audio).filter(audio => audio.srcObject);
  const results = await Promise.allSettled(tracks.map(audio => audio.play()));
  $('listen').hidden = results.every(result => result.status === 'fulfilled');
};
const micVolume = $('mic-volume');
try { micVolume.value = localStorage.getItem('atelier:mic-volume') ?? 100; } catch {}
micVolume.oninput = () => {
  const value = Number(micVolume.value);
  $('mic-volume-value').value = value + ' %';
  if (micGain) micGain.gain.setTargetAtTime(value / 100, micContext.currentTime, 0.03);
  try { localStorage.setItem('atelier:mic-volume', value); } catch {}
};
micVolume.oninput();

function stopMicrophone() {
  micInput?.stop();
  if (microphone !== micInput) microphone?.stop();
  if (micContext) micContext.close().catch(() => {});
  microphone = micInput = micContext = micGain = null;
  updateMic();
}

function canUseMic(id = self) {
  return !contestTurn || contestTurn.phase === 'songs' ||
    (['preparing', 'singing'].includes(contestTurn.phase) && contestTurn.singerId === id);
}

$('mic').onclick = async () => {
  if (!canUseMic()) return;
  $('listen').click();
  const button = $('mic');
  const connection = socket;
  button.disabled = true;
  let context;
  try {
    if (microphone) return stopMicrophone();
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      return notice('Abre la sala por HTTPS en un navegador compatible para usar el micrófono.');
    }
    try {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (Audio) {
        context = new Audio();
        context.resume().catch(() => {});
      }
    } catch {}
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: false,
        autoGainControl: { ideal: matchMedia('(pointer: coarse)').matches } }
    });
    if (connection !== socket || socket?.readyState !== WebSocket.OPEN || !canUseMic()) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    const input = stream.getAudioTracks()[0];
    micInput = microphone = input;
    if (context?.state === 'running') {
      try {
        const gain = context.createGain();
        gain.gain.value = Number(micVolume.value) / 100;
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.ratio.value = 12;
        const output = context.createMediaStreamDestination();
        context.createMediaStreamSource(stream).connect(gain).connect(limiter).connect(output);
        microphone = output.stream.getAudioTracks()[0];
        micGain = gain;
        micContext = context;
      } catch {}
    }
    micVolume.disabled = !micGain;
    if (!micGain) notice('Este navegador transmite el micrófono directamente y no admite el ajuste de volumen.');
    input.onended = () => { if (micInput === input) stopMicrophone(); };
    updateMic();
  } catch {
    notice('No se pudo abrir el micrófono. Revisa el permiso del navegador.');
  } finally {
    if (context && context !== micContext) context.close().catch(() => {});
    button.disabled = !canUseMic();
  }
};
function updateMic() {
  for (const { sender } of peers.values()) sender?.replaceTrack(microphone || null).catch(reportAudioError);
  send('mic', { active: Boolean(microphone) });
  $('mic').textContent = microphone ? 'Silenciar micrófono' : 'Activar micrófono';
  $('mic').setAttribute('aria-pressed', Boolean(microphone));
}
