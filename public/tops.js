'use strict';

const topInvite = new URLSearchParams(location.search).get('modo') === 'tops';
let selectedMode = topInvite ? 'tops' : 'karaoke';
let shownReveals = 0;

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
    row.append(number, input);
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
$('top-reveal').onclick = () => send('top-reveal', { rank: state.top.next?.rank });

function renderTop() {
  const { top, members } = state;
  const readyCount = members.filter(person => person.ready).length;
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
    status.textContent = [person.id === state.host && 'Anfitrión', person.ready ? 'Lista confirmada' : 'Preparando lista']
      .filter(Boolean).join(' · ');
    row.append(name, status);
    return row;
  }));
  $('top-prepare').hidden = top.started;
  $('top-reveals').hidden = !top.started;
  $('top-start').hidden = top.started || !host();
  $('top-start').disabled = members.length < 2 || readyCount !== members.length;
  $('top-wait').textContent = top.started ? '' : members.length < 2 ? 'Invita a otra persona para empezar.' :
    readyCount + ' de ' + members.length + ' listas confirmadas.';
  if (!top.started) {
    ensureTopFields(top.size);
    const locked = members.find(person => person.id === self)?.ready;
    $('top-form').hidden = locked;
    $('top-locked').hidden = !locked;
    return;
  }
  const myTurn = top.next?.id === self;
  const nextName = members.find(person => person.id === top.next?.id)?.name;
  $('top-rank').textContent = top.next ? 'Puesto ' + top.next.rank + ' de ' + top.size : 'Top completo';
  $('top-turn').textContent = myTurn ? 'Es tu turno' : nextName ? 'Turno de ' + nextName : 'Todos los puestos se revelaron';
  $('top-reveal').hidden = !myTurn;
  if (top.revealed.length === shownReveals) return;
  shownReveals = top.revealed.length;
  const latest = top.revealed.at(-1);
  $('top-player-wrap').hidden = false;
  $('top-history-card').hidden = false;
  $('top-history-count').textContent = shownReveals;
  $('top-current').textContent = describeReveal(latest);
  $('top-play').textContent = top.clip ? 'Reproducir 30 segundos' : 'Reproducir';
  $('top-play').onclick = () => playReveal(latest);
  $('top-history').replaceChildren(...top.revealed.slice().reverse().map(entry => {
    const row = document.createElement('li');
    row.className = 'track';
    const button = document.createElement('button');
    button.className = 'secondary history-play';
    button.textContent = '▶ ' + describeReveal(entry);
    button.onclick = () => playReveal(entry);
    row.append(button);
    return row;
  }));
}
function describeReveal(entry) {
  return 'Puesto ' + entry.rank + ' · ' + entry.name;
}

function playReveal(entry) {
  const iframe = document.createElement('iframe');
  const url = new URL('https://www.youtube.com/embed/' + entry.video);
  url.searchParams.set('autoplay', '1');
  url.searchParams.set('playsinline', '1');
  if (state.top.clip) {
    url.searchParams.set('end', '30');
    url.searchParams.set('controls', '0');
    url.searchParams.set('disablekb', '1');
  }
  iframe.title = describeReveal(entry);
  iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
  iframe.allowFullscreen = true;
  iframe.src = url.href;
  $('top-player').replaceChildren(iframe);
  $('top-player').hidden = false;
  $('top-playing').textContent = 'En reproducción · ' + describeReveal(entry);
  $('top-playing').hidden = false;
}
