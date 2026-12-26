'use strict';

const requestedGame = new URLSearchParams(location.search).get('modo');
let selectedMode = ['karaoke','tops', 'draw', 'stitch', 'thinkie', 'bingo'].includes(requestedGame) ? requestedGame : location.hostname.endsWith('.discordsays.com') ? 'tops' : 'karaoke';
let shownReveals = 0;
let ownPicks;
let cinemaPlayer;
let cinemaReady = false;
let cinemaKey;
let cinemaStarted = false;
let cinemaProbing = false;
let cinemaError;
let cinemaMuted = false;
let reportedDuration;
let reportedError;
let topSeeking = false;
let cinemaAnchor;

function watchUrl(video) {
  return 'https://www.youtube.com/watch?v=' + video;
}
function thumbnail(video) {
  return 'https://i.ytimg.com/vi/' + video + '/mqdefault.jpg';
}
function draftKey() {
  return sessionKey('draft:' + roomCode);
}
function restoreTopPicks(picks) {
  ownPicks = picks;
}

const gameNames = { karaoke: 'Karaoke', tops: 'Rankear', draw: 'Dibujar', stitch: 'Unicarta', thinkie: 'Thinkie', bingo: 'Bingo' };

function setMode(mode) {
  if (selectedMode !== mode) fadeGame($('entry'));
  selectedMode = mode;
  for (const key of Object.keys(gameNames)) {
    $('mode-' + key).setAttribute('aria-pressed', String(mode === key));
  }
  const tops = mode === 'tops';
  $('room-settings').hidden = Boolean(roomCode);
  $('karaoke-settings').hidden = mode !== 'karaoke' || Boolean(roomCode);
  $('drawing-settings').hidden = mode !== 'draw' || Boolean(roomCode);
  $('drawing-timing').hidden = $('drawing-mode').value !== 'normal';
  $('top-settings').hidden = !tops || Boolean(roomCode);
  $('top-name').required = tops && !roomCode;
  $('mode-picker').hidden = Boolean(roomCode);
  $('back-to-rooms').hidden = !roomCode;
  $('room-title-field').hidden = tops || Boolean(roomCode);
  $('lock-field').hidden = Boolean(roomCode);
  $('capacity').textContent = 'Las salas admiten hasta ' + (['karaoke', 'thinkie', 'bingo'].includes(mode) ? 20 : 10) + ' jugadores.';
  $('enter').textContent = roomCode ? (joiningRoom?.canReturn ? 'Volver' : 'Unirme') : 'Crear sala';
  $('headline').textContent = roomCode ? (joiningRoom?.title || 'Unirse a ' + gameNames[mode]) :
    'Tu sala de ' + gameNames[mode];
  $('intro-copy').textContent = roomCode ? 'Confirma para entrar a la partida.' : ({
    karaoke: $('karaoke-mode').value === 'points' ? 'Propongan canciones, canten por turnos y voten al final.' : 'Crea una sala para cantar con tus amigos.',
    tops: 'Elige cómo se presentará el top de tu sala.',
    bingo: 'Dibujen la figura ganadora, repartan los cartones y saquen las bolas.',
    thinkie: 'Jueguen cinco rondas de preguntas en vivo.',
    stitch: 'Combina cartas por color, número o símbolo.',
    draw: $('drawing-mode').value === 'normal' ? 'Alternen frases y dibujos. Al final, descubran cómo cambió cada idea.' : 'Dibujen juntos en la misma pizarra.'
  })[mode];
  if (!roomCode && mode === 'bingo') {
    $('intro-copy').textContent = canCreateBingo ? 'Organiza las rondas y el premio. Cualquier miembro puede unirse.' : 'Solo los Plushmakers pueden crear partidas. Puedes unirte a las disponibles.';
  }
  $('enter').disabled = !roomCode && mode === 'bingo' && !canCreateBingo;
  updatePasswordField();

}

for (const key of Object.keys(gameNames)) $('mode-' + key).onclick = () => setMode(key);
setMode(selectedMode);
$('karaoke-mode').onchange = () => setMode('karaoke');
$('drawing-mode').onchange = () => setMode('draw');

function topSettings() {
  return {
    mode: selectedMode, title: $('top-name').value,
    size: Number($('top-size').value), clip: $('top-clip').checked,
    karaokeMode: $('karaoke-mode').value, sharedVideoControls: $('karaoke-shared-controls').checked, drawingMode: $('drawing-mode').value, seconds: Number($('drawing-seconds').value)
  };
}

for (const idea of $('top-ideas').querySelectorAll('button')) {
  idea.onclick = () => {
    $('top-name').value = 'Top de ' + idea.textContent;
    $('top-name').focus();
  };
}

function rankImageUrl(id, rank) {
  const params = new URLSearchParams({ sala: roomCode });
  if (id) params.set('image', id);
  if (rank) params.set('rank', rank);
  return '/api/juegos/imagen?' + params;
}

function topImageSource(pick) {
  if (pick.startsWith('image:')) return rankImageUrl(pick);
  if (pick.startsWith('image-url:')) return pick.slice('image-url:'.length);
}

function parseImageUrl(value) {
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        /\.[a-z]{2,}$/i.test(url.hostname) && !/\.(?:localhost|local|internal|test|invalid)$/i.test(url.hostname) &&
        url.href.length <= 2048) return 'image-url:' + url.href;
  } catch {}
  return null;
}

function topPick(row, draft = false) {
  const { value: mode } = row.querySelector('select');
  if (mode === 'file') return row.dataset.image ?? null;
  const value = row.querySelector(mode === 'url' ? '.rank-image-url' : '.rank-video-url').value;
  if (mode === 'url') return draft ? 'image-url:' + value : parseImageUrl(value);
  return draft ? value : parseVideo(value);
}

function ensureTopFields(size) {
  const fields = $('top-fields');
  if (fields.childElementCount) return;
  let draft;
  try { draft = JSON.parse(localStorage.getItem(draftKey())); } catch {}
  const saveDraft = () => {
    try {
      localStorage.setItem(draftKey(), JSON.stringify([...fields.children].map(row => topPick(row, true))));
    } catch {}
  };
  for (let rank = 1; rank <= size; rank++) {
    const row = document.createElement('div');
    row.className = 'rank-field';
    const mode = document.createElement('select');
    mode.id = 'rank-source-' + rank;
    mode.add(new Option('Video de YouTube', 'video'));
    mode.add(new Option('Imagen por URL', 'url'));
    mode.add(new Option('Subir imagen', 'file'));
    const number = document.createElement('label');
    number.textContent = 'Puesto ' + rank;
    number.htmlFor = mode.id;
    const input = document.createElement('input');
    input.id = 'rank-video-' + rank;
    input.className = 'rank-video-url';
    input.inputMode = 'url';
    input.maxLength = 512;
    input.placeholder = 'https://youtu.be/…';
    input.setAttribute('aria-label', 'Enlace de YouTube para el puesto ' + rank);
    const imageUrl = document.createElement('input');
    imageUrl.className = 'rank-image-url';
    imageUrl.inputMode = 'url';
    imageUrl.maxLength = 2048;
    imageUrl.placeholder = 'https://ejemplo.com/imagen.jpg';
    imageUrl.setAttribute('aria-label', 'URL de imagen para el puesto ' + rank);
    const upload = document.createElement('input');
    upload.type = 'file';
    upload.accept = 'image/jpeg,image/png,image/gif';
    upload.id = 'rank-image-' + rank;
    upload.setAttribute('aria-label', 'Subir imagen para el puesto ' + rank);
    const status = document.createElement('small');
    status.setAttribute('role', 'status');
    const previous = draft?.[rank - 1] ?? ownPicks?.[rank - 1] ?? '';
    if (previous.startsWith('image:')) {
      row.dataset.image = previous;
      mode.value = 'file';
    } else if (previous.startsWith('image-url:')) {
      imageUrl.value = previous.slice('image-url:'.length);
      mode.value = 'url';
    } else input.value = /^[\w-]{11}$/.test(previous) ? watchUrl(previous) : previous;
    const preview = document.createElement('img');
    preview.className = 'rank-preview';
    preview.alt = '';
    preview.referrerPolicy = 'no-referrer';
    function updatePreview() {
      const video = parseVideo(input.value);
      const source = mode.value === 'video' && video ? thumbnail(video) : null;
      preview.hidden = !source;
      if (source) preview.src = source;
      else preview.removeAttribute('src');
    }
    function updateMode() {
      input.hidden = mode.value !== 'video';
      imageUrl.hidden = mode.value !== 'url';
      upload.hidden = mode.value !== 'file';
      status.textContent = mode.value === 'file' && row.dataset.image ? 'Imagen guardada.' : '';
      updatePreview();
    }
    updateMode();
    mode.onchange = () => { updateMode(); saveDraft(); };
    input.oninput = () => { updatePreview(); saveDraft(); };
    imageUrl.oninput = saveDraft;
    upload.onchange = async () => {
      const file = upload.files[0];
      if (!file) return;
      row.dataset.loading = 'true';
      upload.disabled = mode.disabled = true;
      status.textContent = 'Subiendo imagen…';
      try {
        if (file.size > 1572864) throw new Error('La imagen debe pesar hasta 1,5 MB.');
        const response = await fetch(rankImageUrl(null, rank), {
          method: 'POST', headers: { 'X-Room-Token': readSession(roomCode)?.token ?? '' }, body: file
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'No se pudo subir la imagen.');
        row.dataset.image = data.id;
        status.textContent = 'Imagen guardada.';
        saveDraft();
      } catch (error) {
        status.textContent = error.message;
        upload.value = '';
      } finally {
        delete row.dataset.loading;
        upload.disabled = mode.disabled = false;
      }
    };
    row.append(number, mode, input, imageUrl, upload, status, preview);
    fields.append(row);
  }
}

$('top-form').onsubmit = event => {
  event.preventDefault();
  const rows = Array.from($('top-fields').children);
  if (rows.some(row => row.dataset.loading)) return notice('Espera a que terminen las subidas.');
  const picks = rows.map(row => topPick(row));
  const invalid = picks.indexOf(null);
  if (invalid !== -1) {
    const row = rows[invalid];
    const mode = row.querySelector('select').value;
    notice((mode === 'url' ? 'Pega un enlace HTTPS directo a la imagen del puesto ' :
      'Completa el puesto ') + (invalid + 1) + '.');
    row.querySelector('input:not([hidden])').focus();
    return;
  }
  send('top-list', { picks });
};

$('top-edit').onclick = () => send('top-edit');
$('top-start').onclick = () => send('top-start');
$('top-playback').onclick = () => {
  const active = state.top.active;
  if (active) send('top-playback', { key: active.key, playing: active.playing === false });
};
$('top-seek').oninput = () => {
  topSeeking = true;
  $('top-time').textContent = rankTime(Number($('top-seek').value));
};
$('top-seek').onchange = () => {
  topSeeking = false;
  const active = state.top.active;
  if (active) send('top-playback', { key: active.key, position: Number($('top-seek').value) });
};
$('top-seek').onblur = () => { topSeeking = false; };
$('top-skip').onclick = () => send('top-skip', { key: state.top.active?.key });
$('top-fullscreen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else $('top-reveals').requestFullscreen?.()?.catch(() => {});
};
$('top-fullscreen').hidden = !document.fullscreenEnabled;
$('top-sound').onclick = () => {
  if (!cinemaReady || !state.top.active || cinemaProbing) return;
  cinemaMuted = false;
  cinemaPlayer.unMute();
  const active = state.top.active;
  if (cinemaStarted && active.key === cinemaKey && !active.blocked && !cinemaError) {
    cinemaPlayer.seekTo((active.offset ?? 0) + cinemaPosition(active), true);
    if (active.playing !== false) cinemaPlayer.playVideo();
  }
  $('top-sound').hidden = true;
};

const topVolume = $('top-volume');
function applyTopVolume(value) {
  $('top-volume-value').value = value + ' %';
  if (cinemaReady) cinemaPlayer.setVolume(value);
}
topVolume.oninput = () => applyTopVolume(Number(topVolume.value));
topVolume.onchange = () => send('top-volume', { value: Number(topVolume.value) });

let visibleRank;
function renderTop() {
  const { top, members } = state;
  const online = members.filter(person => person.online !== false);
  const readyCount = online.filter(person => person.ready).length;
  $('top-title').textContent = top.title;
  $('top-count').textContent = members.length + ' / 10';
  $('top-members').replaceChildren(...members.map(person => participantRow(person, [
    person.id === state.host && 'Anfitrión', person.online === false ? 'Reconectando' : person.ready ? 'Lista confirmada' : 'Preparando lista'
  ].filter(Boolean).join(' · '))));
  $('top-prepare').hidden = top.started;
  renderWaitingPlayers('top-waiting-players', !top.started, member => member.ready ? 'Lista confirmada' : 'Preparando lista');
  $('top-reveals').hidden = !top.started;
  $('top-start').hidden = top.started || !host();
  $('top-start').disabled = online.length < 2 || readyCount !== online.length;
  $('top-wait').textContent = top.started ? '' : online.length < 2 ? 'Espera a que se una otra persona para empezar.' :
    readyCount + ' de ' + online.length + ' listas confirmadas.';
  if (!top.started) {
    ensureTopFields(top.size);
    const locked = members.find(person => person.id === self)?.ready;
    $('top-form').hidden = locked;
    $('top-locked').hidden = !locked;
    return;
  }
  const { active } = top;
  if (visibleRank !== (active?.key ?? 'finished')) {
    visibleRank = active?.key ?? 'finished';
    fadeGame($('top-reveals'));
  }
  $('top-rank').textContent = active ? 'Puesto ' + active.rank + ' de ' + top.size : 'Top completo';
  $('top-turn').textContent = active ? 'Selección de ' + active.name : 'Todos los puestos se revelaron';
  $('top-player-wrap').hidden = !active;
  $('top-skip').hidden = !host() || !active;
  $('top-playback').hidden = !host() || !active || active.image;
  $('top-volume-control').hidden = Boolean(active?.image);
  topVolume.disabled = !host();
  if (!topVolume.matches(':active')) {
    topVolume.value = top.volume ?? 100;
    applyTopVolume(Number(topVolume.value));
  }
  $('top-external').hidden = Boolean(active?.image);
  if (active) $('top-external').href = watchUrl(active.video);
  syncCinema();
  if (top.revealed.length === shownReveals) return;
  shownReveals = top.revealed.length;
  $('top-history-card').hidden = !shownReveals;
  $('top-history-count').textContent = shownReveals;
  $('top-history').replaceChildren(...top.revealed.slice().reverse().map(entry => {
    const row = document.createElement('li');
    row.className = 'track';
    const link = document.createElement('a');
    link.className = 'history-reveal';
    const image = topImageSource(entry.video);
    link.href = image || watchUrl(entry.video);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const preview = document.createElement('img');
    preview.referrerPolicy = 'no-referrer';
    preview.src = image || thumbnail(entry.video);
    preview.alt = '';
    preview.loading = 'lazy';
    link.append(preview, document.createTextNode('Puesto ' + entry.rank + ' · ' + entry.name));
    row.append(link);
    return row;
  }));
}

function loadTopPlayer() {
  loadYouTubeApi(() => {
    cinemaPlayer = new YT.Player('top-youtube', {
      playerVars: { controls: 0, disablekb: 1, playsinline: 1, origin: location.origin, rel: 0 },
      events: {
        onReady: () => {
          cinemaReady = true;
          applyTopVolume(Number(topVolume.value));
          syncCinema();
        },
        onAutoplayBlocked: () => {
          if (!cinemaStarted || cinemaProbing || cinemaError || state?.top?.active?.playing === false) return;
          if (!cinemaMuted) {
            cinemaMuted = true;
            cinemaPlayer.mute();
            cinemaPlayer.playVideo();
          }
          $('top-sound').hidden = false;
        },
        onError: () => {
          if (!cinemaStarted && !cinemaProbing) return;
          cinemaError = cinemaKey;
          syncCinema();
        }
      }
    });
  });
}

function stopCinemaPlayback() {
  if (cinemaReady) {
    cinemaPlayer.stopVideo();
    if (cinemaProbing && !cinemaMuted) cinemaPlayer.unMute();
  }
  cinemaProbing = false;
  cinemaStarted = false;
}

function suspendTopPlayer() {
  stopCinemaPlayback();
  cinemaKey = null;
  cinemaAnchor = null;
}

function reportCinemaDuration(active) {
  if (!host() || active.duration || reportedDuration === active.key ||
      cinemaPlayer.getVideoData()?.video_id !== active.video) return;
  const seconds = cinemaPlayer.getDuration();
  if (seconds >= 1) {
    reportedDuration = active.key;
    send('top-duration', { key: active.key, seconds });
  }
}

function cinemaPosition(active) {
  return (active.position ?? 0) + (active.playing === false ? 0 : Math.max(0, (Date.now() + clockOffset - active.startsAt) / 1000));
}

function rankTime(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

function syncCinema() {
  if (!state?.top || socket?.readyState !== WebSocket.OPEN) return;
  const { active, clip } = state.top;
  if (!active) {
    if (cinemaKey) suspendTopPlayer();
    return;
  }
  if (cinemaKey !== active.key) {
    suspendTopPlayer();
    cinemaKey = active.key;
    cinemaError = null;
    $('top-image').hidden = !active.image;
    if (active.image) $('top-image').src = topImageSource(active.video);
    else $('top-poster').src = thumbnail(active.video);
    $('top-sound').hidden = !cinemaMuted;
  }
  const now = Date.now() + clockOffset;
  const elapsed = cinemaPosition(active);
  const preparing = active.offset === null;
  const paused = active.playing === false;
  const ended = active.endsAt != null && now >= active.endsAt;
  const duration = active.duration ?? (preparing ? 0 : 45);
  const progress = preparing ? 0 : Math.min(1, elapsed / Math.max(1, duration));
  const seek = $('top-seek');
  seek.max = duration;
  seek.disabled = !host() || active.image || preparing || ended || Boolean(active.blocked);
  const toggle = $('top-playback');
  toggle.disabled = seek.disabled;
  toggle.textContent = paused ? 'Reproducir' : 'Pausar';
  if (!topSeeking) {
    seek.value = Math.min(elapsed, duration);
    $('top-time').textContent = rankTime(Math.min(elapsed, duration));
  }
  $('top-progress').firstElementChild.style.width = progress * 100 + '%';
  if (active.image) {
    $('top-curtain').hidden = $('top-sound').hidden = true;
    return;
  }
  const failed = cinemaError === active.key || active.blocked;
  const waiting = preparing || now < active.startsAt || !cinemaReady || ended;
  $('top-curtain').hidden = !failed && !waiting;
  $('top-curtain-text').textContent = failed ? 'YouTube no permite reproducir este video aquí. Puedes abrirlo en YouTube.' :
    preparing ? 'Seleccionando un fragmento del video…' : 'La siguiente selección está por empezar';
  if (failed) {
    $('top-sound').hidden = true;
    if (cinemaStarted || cinemaProbing) stopCinemaPlayback();
    if (host() && !active.blocked && reportedError !== active.key) {
      reportedError = active.key;
      send('top-error', { key: active.key });
    }
    return;
  }
  if (ended) {
    $('top-sound').hidden = true;
    if (cinemaStarted || cinemaProbing) stopCinemaPlayback();
    return;
  }
  if (preparing) {
    $('top-sound').hidden = true;
    if (!cinemaReady || !host()) {
      if (cinemaProbing) stopCinemaPlayback();
      return;
    }
    if (!cinemaProbing) {
      // YouTube may only report the duration after playback begins.
      cinemaProbing = true;
      cinemaPlayer.mute();
      cinemaPlayer.loadVideoById({ videoId: active.video });
    } else {
      reportCinemaDuration(active);
    }
    return;
  }
  if (cinemaProbing) {
    stopCinemaPlayback();
    $('top-sound').hidden = !cinemaMuted;
  }
  if (waiting) return;
  const offset = active.offset ?? 0;
  const current = offset + elapsed;
  const anchor = [active.startsAt, active.position, active.playing].join(':');
  if (!cinemaStarted) {
    cinemaStarted = true;
    cinemaAnchor = anchor;
    const args = { videoId: active.video, startSeconds: current };
    if (clip) args.endSeconds = offset + (active.duration ?? 30);
    if (paused) cinemaPlayer.cueVideoById(args);
    else cinemaPlayer.loadVideoById(args);
    return;
  }
  if (cinemaPlayer.getVideoData()?.video_id !== active.video) return;
  const playerState = cinemaPlayer.getPlayerState();
  if (cinemaAnchor !== anchor) {
    cinemaAnchor = anchor;
    cinemaPlayer.seekTo(current, true);
    if (paused) cinemaPlayer.pauseVideo();
    else cinemaPlayer.playVideo();
    return;
  }
  if (paused) {
    if (playerState === 1) cinemaPlayer.pauseVideo();
    return;
  }
  if (playerState !== 1) return;
  reportCinemaDuration(active);
  if (Math.abs(cinemaPlayer.getCurrentTime() - current) > 1.25) cinemaPlayer.seekTo(current, true);
}

setInterval(syncCinema, 350);
prepareGameAccount();
