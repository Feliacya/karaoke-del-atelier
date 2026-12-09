'use strict';

const $ = id => document.getElementById(id);
const roomCode = new URLSearchParams(location.search).get('sala');
const peers = new Map();
let socket;
let state;
let self;
let iceServers;
let player;
let ready = false;
let loadedKey;
let microphone;
let clockOffset = 0;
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
function send(type, fields = {}) {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type, ...fields }));
}
function command(type, fields = {}) {
  if (state?.current) send(type, { key: state.current.key, ...fields });
}
function host() {
  return state?.host === self;
}

if (roomCode) {
  $('headline').innerHTML = 'Te toca<br><em>cantar.</em>';
  $('intro-copy').textContent = 'Te invitaron a una sala de karaoke. Escribe tu nombre para entrar y escuchar a tu gente.';
  $('enter').textContent = 'Unirme ↗';
}

$('entry').addEventListener('submit', event => {
  event.preventDefault();
  const name = $('name').value.trim();
  if (!name) return notice('Escribe tu nombre.');
  $('enter').disabled = true;
  socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/live' + (roomCode ? '?sala=' + encodeURIComponent(roomCode) : ''));
  socket.onopen = () => send(roomCode ? 'join' : 'create', { name, code: roomCode, ...topSettings() });
  socket.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.type === 'error') {
      notice(msg.message);
      if (!self) socket.close(4000, 'Fallo al ingresar');
    }
    if (msg.type === 'welcome') {
      self = msg.id;
      iceServers = msg.iceServers;
      $('lobby').hidden = true;
      $(msg.mode === 'tops' ? 'tops' : 'studio').hidden = false;
      $('invite').hidden = false;
      if (msg.mode !== 'tops') loadYouTube();
    }
    if (msg.type === 'state') {
      clockOffset = msg.now - Date.now();
      state = msg;
      if (state.top) return renderTop();
      syncPeers();
      render();
      syncVideo();
    }
    if (msg.type === 'signal') handleSignal(msg.from, msg.data);
  };
  socket.onclose = event => {
    $('enter').disabled = false;
    if (!self) {
      if (event.code !== 4000) notice('No se pudo conectar con la sala.');
      return;
    }
    if (microphone) microphone.stop();
    for (const peer of peers.values()) closePeer(peer);
    peers.clear();
    player?.pauseVideo?.();
    location.replace(location.pathname + '?sala=' + encodeURIComponent(state?.code || roomCode || '') + '&conexion=perdida' + (state?.top ? '&modo=tops' : ''));
  };
});

if (new URLSearchParams(location.search).has('conexion')) notice('Se perdió la conexión. Intenta volver a unirte.');

$('invite').onclick = async () => {
  if (!state) return;
  const url = new URL('/', location.origin);
  url.searchParams.set('sala', state.code);
  if (state.top) url.searchParams.set('modo', 'tops');
  try {
    await navigator.clipboard.writeText(url.href);
    notice('Enlace de invitación copiado.');
  } catch {
    window.prompt('Copia el enlace de invitación', url.href);
  }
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

function render() {
  const { current, queue, members } = state;
  $('member-count').textContent = members.length + ' / 10';
  $('invite').disabled = false;
  $('queue-count').textContent = queue.length;
  $('queue-empty').hidden = Boolean(queue.length);
  $('empty').hidden = Boolean(current);
  $('player').style.visibility = current ? 'visible' : 'hidden';
  $('play').disabled = !host() || !current;
  $('play').textContent = state.playback?.playing ? 'Pausar' : 'Reproducir';
  $('skip').disabled = !host() || !current;
  $('seek').disabled = !host() || !current;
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
    const row = document.createElement('li');
    row.className = 'person';
    const avatar = document.createElement('span');
    avatar.className = 'avatar';
    avatar.textContent = Array.from(member.name)[0].toUpperCase();
    avatar.setAttribute('aria-hidden', 'true');
    const name = document.createElement('span');
    name.textContent = member.name + (member.id === self ? ' (tú)' : '');
    const role = document.createElement('span');
    role.className = 'role';
    role.textContent = [member.id === state.host && 'Anfitrión', member.mic && 'Mic activo'].filter(Boolean).join(' · ');
    row.append(avatar, name, role);
    return row;
  }));
  updateTimeline();
}

function loadYouTube() {
  window.onYouTubeIframeAPIReady = () => {
    player = new YT.Player('player', {
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, origin: location.origin, rel: 0 },
      events: {
        onReady: () => {
          ready = true;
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
          if (event.data === 0 && host() && state?.playback?.playing &&
              player.getVideoData()?.video_id === state.current?.video) command('ended');
        }
      }
    });
  };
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
  if (!ready || !state) return;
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
  if (!state || state.top) return;
  syncVideo();
  updateTimeline();
}, 500);

function closePeer(peer) {
  peer.pc.close();
  clearTimeout(peer.statusTimer);
  peer.audio.remove();
}
function connectPeer(id) {
  const pc = new RTCPeerConnection({ iceServers });
  const audio = document.createElement('audio');
  audio.autoplay = true;
  audio.playsInline = true;
  document.body.append(audio);
  const peer = { pc, audio, created: Date.now(), candidates: [], tasks: Promise.resolve(), sender: null };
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
  const others = new Set(state.members.map(member => member.id).filter(id => id !== self));
  for (const [id, peer] of peers) {
    if (!others.has(id)) {
      closePeer(peer);
      peers.delete(id);
    }
  }
  for (const id of others) {
    if (!peers.has(id)) connectPeer(id);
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
$('mic').onclick = async () => {
  $('listen').click();
  const button = $('mic');
  button.disabled = true;
  try {
    if (microphone) {
      microphone.stop();
      microphone = null;
    } else {
      if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
        return notice('Abre la sala por HTTPS en un navegador compatible para usar el micrófono.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: false }
      });
      microphone = stream.getAudioTracks()[0];
      microphone.onended = () => {
        if (!microphone || microphone.readyState !== 'ended') return;
        microphone = null;
        updateMic();
      };
    }
    updateMic();
  } catch {
    notice('No se pudo abrir el micrófono. Revisa el permiso del navegador.');
  } finally {
    button.disabled = false;
  }
};
function updateMic() {
  for (const { sender } of peers.values()) sender?.replaceTrack(microphone || null).catch(reportAudioError);
  send('mic', { active: Boolean(microphone) });
  $('mic').textContent = microphone ? 'Silenciar micrófono' : 'Activar micrófono';
  $('mic').setAttribute('aria-pressed', Boolean(microphone));
}
