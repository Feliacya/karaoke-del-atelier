'use strict';

const topInvite = new URLSearchParams(location.search).get('modo') === 'tops';
let selectedMode = topInvite ? 'tops' : 'karaoke';
let shownReveals = 0;
let ownPicks;
let cinemaPlayer;
let cinemaReady = false;
let cinemaKey;
let cinemaStarted = false;
let cinemaError;
let cinemaMuted = false;
let reportedDuration;
let reportedError;

function watchUrl(video) {
  return 'https://www.youtube.com/watch?v=' + video;
}
function thumbnail(video) {
  return 'https://i.ytimg.com/vi/' + video + '/mqdefault.jpg';
}
function draftKey() {
  return 'atelier:draft:' + roomCode;
}
function restoreTopPicks(picks) {
  ownPicks = picks;
}

function setMode(mode) {
  selectedMode = mode;
  const tops = mode === 'tops';
  $('mode-karaoke').setAttribute('aria-pressed', String(!tops));
  $('mode-tops').setAttribute('aria-pressed', String(tops));
  $('top-settings').hidden = !tops || Boolean(roomCode);
  $('top-name').required = tops && !roomCode;
  if (tops) {
    $('headline').innerHTML = roomCode ? 'Te toca<br><em>elegir.</em>' : 'Puesto<br>por <em>puesto.</em>';
    $('intro-copy').textContent = roomCode
      ? 'Te invitaron a un top. Entra y prepara tu lista privada de videos.'
      : 'Crea un ranking de YouTube con tus amigos. Guarden sus elecciones y descúbranlas por turnos.';
  } else if (!roomCode) {
    $('headline').innerHTML = 'La noche<br>suena <em>mejor<br>juntos.</em>';
    $('intro-copy').textContent = 'Pon tus canciones favoritas, comparte el enlace y canta con tu gente. La pista y los micrófonos, en la misma sala.';
  }
}

$('mode-picker').hidden = Boolean(roomCode);
$('mode-karaoke').onclick = () => setMode('karaoke');
$('mode-tops').onclick = () => setMode('tops');
setMode(selectedMode);

function topSettings() {
  return {
    mode: selectedMode, title: $('top-name').value,
    size: Number($('top-size').value), clip: $('top-clip').checked
  };
}

function ensureTopFields(size) {
  const fields = $('top-fields');
  if (fields.childElementCount) return;
  let draft;
  try { draft = JSON.parse(localStorage.getItem(draftKey())); } catch {}
  for (let rank = 1; rank <= size; rank++) {
    const row = document.createElement('label');
    row.className = 'rank-field';
    const number = document.createElement('span');
    number.textContent = 'Puesto ' + rank;
    const input = document.createElement('input');
    input.required = true;
    input.inputMode = 'url';
    input.maxLength = 512;
    input.placeholder = 'Enlace de YouTube';
    const preview = document.createElement('img');
    preview.className = 'rank-preview';
    preview.alt = '';
    preview.loading = 'lazy';
    preview.hidden = true;
    function updatePreview() {
      const video = parseVideo(input.value);
      preview.hidden = !video;
      if (video) preview.src = thumbnail(video);
      else preview.removeAttribute('src');
    }
    preview.onerror = () => { preview.hidden = true; };
    input.value = draft?.[rank - 1] ?? (ownPicks?.[rank - 1] ? watchUrl(ownPicks[rank - 1]) : '');
    updatePreview();
    input.addEventListener('input', () => {
      updatePreview();
      try {
        localStorage.setItem(draftKey(), JSON.stringify([...fields.querySelectorAll('input')].map(field => field.value)));
      } catch {}
    });
    row.append(number, input, preview);
    fields.append(row);
  }
}

$('top-form').onsubmit = event => {
  event.preventDefault();
  const fields = Array.from($('top-fields').querySelectorAll('input'));
  const picks = fields.map(field => parseVideo(field.value));
  const invalid = picks.indexOf(null);
  if (invalid !== -1) {
    notice('Revisa el enlace de YouTube del puesto ' + (invalid + 1) + '.');
    fields[invalid].focus();
    return;
  }
  send('top-list', { picks });
};

$('top-edit').onclick = () => send('top-edit');
$('top-start').onclick = () => send('top-start');
$('top-skip').onclick = () => send('top-skip', { key: state.top.active?.key });
$('top-fullscreen').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else $('top-reveals').requestFullscreen?.()?.catch(() => {});
};
$('top-fullscreen').hidden = !document.fullscreenEnabled;
$('top-sound').onclick = () => {
  if (!cinemaReady || !state.top.active) return;
  cinemaMuted = false;
  cinemaPlayer.unMute();
  const active = state.top.active;
  if (cinemaStarted && active.key === cinemaKey && !active.blocked && !cinemaError) {
    cinemaPlayer.seekTo(cinemaPosition(active), true);
    cinemaPlayer.playVideo();
  }
  $('top-sound').hidden = true;
};

function renderTop() {
  const { top, members } = state;
  const online = members.filter(person => person.online !== false);
  const readyCount = online.filter(person => person.ready).length;
  $('top-title').textContent = top.title;
  $('top-count').textContent = members.length + ' / 10';
  $('invite').hidden = top.started;
  $('top-members').replaceChildren(...members.map(person => {
    const row = document.createElement('li');
    row.className = 'person';
    const name = document.createElement('span');
    name.textContent = person.name + (person.id === self ? ' (tú)' : '');
    const status = document.createElement('span');
    status.className = 'role';
    status.textContent = [person.id === state.host && 'Anfitrión', person.online === false ? 'Reconectando' : person.ready ? 'Lista confirmada' : 'Preparando lista']
      .filter(Boolean).join(' · ');
    row.append(name, status);
    return row;
  }));
  $('top-prepare').hidden = top.started;
  $('top-reveals').hidden = !top.started;
  $('top-start').hidden = top.started || !host();
  $('top-start').disabled = online.length < 2 || readyCount !== online.length;
  $('top-wait').textContent = top.started ? '' : online.length < 2 ? 'Invita a otra persona para empezar.' :
    readyCount + ' de ' + online.length + ' listas confirmadas.';
  if (!top.started) {
    ensureTopFields(top.size);
    const locked = members.find(person => person.id === self)?.ready;
    $('top-form').hidden = locked;
    $('top-locked').hidden = !locked;
    return;
  }
  const { active } = top;
  $('top-rank').textContent = active ? 'Puesto ' + active.rank + ' de ' + top.size : 'Top completo';
  $('top-turn').textContent = active ? 'Selección de ' + active.name : 'Todos los puestos se revelaron';
  $('top-player-wrap').hidden = !active;
  $('top-skip').hidden = !host() || !active;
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
    link.href = watchUrl(entry.video);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const preview = document.createElement('img');
    preview.src = thumbnail(entry.video);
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
          syncCinema();
        },
        onAutoplayBlocked: () => {
          if (!cinemaStarted || cinemaError) return;
          if (!cinemaMuted) {
            cinemaMuted = true;
            cinemaPlayer.mute();
            cinemaPlayer.playVideo();
          }
          $('top-sound').hidden = false;
        },
        onError: () => {
          if (!cinemaStarted) return;
          cinemaError = cinemaKey;
          syncCinema();
        }
      }
    });
  });
}

function suspendTopPlayer() {
  if (cinemaReady) cinemaPlayer.stopVideo();
  cinemaKey = null;
  cinemaStarted = false;
}

function cinemaPosition(active) {
  return Math.max(0, (Date.now() + clockOffset - active.startsAt) / 1000);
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
    $('top-poster').src = thumbnail(active.video);
    $('top-sound').hidden = !cinemaMuted;
  }
  const now = Date.now() + clockOffset;
  const elapsed = cinemaPosition(active);
  const progress = Math.min(1, elapsed * 1000 / Math.max(1, active.endsAt - active.startsAt));
  $('top-progress').firstElementChild.style.width = progress * 100 + '%';
  const failed = cinemaError === active.key || active.blocked;
  const waiting = now < active.startsAt || !cinemaReady;
  $('top-curtain').hidden = !failed && !waiting;
  $('top-curtain-text').textContent = failed ? 'YouTube no permite reproducir este video aquí. Puedes abrirlo en YouTube.' :
    'La siguiente selección está por empezar';
  if (failed) {
    $('top-sound').hidden = true;
    if (cinemaStarted) {
      cinemaStarted = false;
      cinemaPlayer.stopVideo();
    }
    if (host() && !active.blocked && reportedError !== active.key) {
      reportedError = active.key;
      send('top-error', { key: active.key });
    }
    return;
  }
  if (waiting || now >= active.endsAt) return;
  if (!cinemaStarted) {
    cinemaStarted = true;
    const args = { videoId: active.video, startSeconds: elapsed };
    if (clip) args.endSeconds = 30;
    cinemaPlayer.loadVideoById(args);
    return;
  }
  const playing = cinemaPlayer.getPlayerState() === 1;
  if (!playing || cinemaPlayer.getVideoData()?.video_id !== active.video) return;
  if (host() && !active.duration && reportedDuration !== active.key) {
    const seconds = cinemaPlayer.getDuration();
    if (seconds >= 1) {
      reportedDuration = active.key;
      send('top-duration', { key: active.key, seconds });
    }
  }
  if (Math.abs(cinemaPlayer.getCurrentTime() - elapsed) > 1.5) {
    cinemaPlayer.seekTo(elapsed, true);
  }
}

setInterval(syncCinema, 350);
resumeOnEntry();
