'use strict';

const stitchColors = {
  berry: ['Frambuesa', '✿'], leaf: ['Hoja', '❧'], gold: ['Estrella', '★'], plum: ['Lavanda', '✦']
};
const stitchFaces = {
  draw2: ['+2', 'Roba dos'], draw4: ['+4', 'Roba cuatro'], reverse: ['⇄', 'Reversa'],
  skip: ['⊘', 'Salto'], wild: ['✽', 'Cambio de color']
};
let stitchTurn;
let stitchClock;
let stitchWildCard;

function stitchCard(card, playable) {
  const [symbol, title] = stitchFaces[card.face] ?? [card.face, String(card.face)];
  const color = stitchColors[card.color];
  const element = document.createElement(playable === undefined ? 'div' : 'button');
  element.className = 'stitch-card';
  element.dataset.color = card.color ?? 'wild';
  element.setAttribute('aria-label', color ? title + ' · ' + color[0] : title);
  const center = document.createElement('strong');
  center.textContent = symbol;
  const corner = document.createElement('span');
  corner.textContent = color?.[1] ?? '🧵';
  corner.setAttribute('aria-hidden', 'true');
  element.append(center, corner);
  if (playable !== undefined) {
    element.type = 'button';
    element.disabled = !playable;
    element.onclick = () => {
      if (card.face === 'wild') {
        stitchWildCard = card.id;
        $('stitch-colors').hidden = false;
        $('stitch-colors').querySelector('button').focus();
      } else {
        send('stitch-play', { card: card.id, turn: stitchTurn.turn });
      }
    };
  }
  return element;
}

function updateStitchClock() {
  const clock = $('stitch-clock');
  clock.hidden = !stitchTurn?.deadline;
  if (clock.hidden) return;
  const seconds = Math.max(0, Math.ceil((stitchTurn.deadline - Date.now() - clockOffset) / 1000));
  clock.textContent = '0:' + String(seconds).padStart(2, '0');
}

function disconnectStitch() {
  clearInterval(stitchClock);
  if (!stitchTurn) return;
  $('stitch-draw').disabled = true;
  $('stitch-start').disabled = true;
  $('stitch-hand').querySelectorAll('button').forEach(button => { button.disabled = true; });
  $('stitch-colors').hidden = true;
  $('stitch-clock').hidden = true;
}

function renderStitch(view) {
  if (stitchTurn?.turn !== view.turn || !view.canPlay) stitchWildCard = undefined;
  stitchTurn = view;
  const { members } = state;
  const playerName = id => members.find(member => member.id === id)?.name ?? 'Un participante';
  const waiting = view.phase === 'waiting';
  const finished = view.phase === 'finished';
  const present = members.filter(member => member.online !== false).length;
  $('stitch-status').textContent = waiting ? 'Esperando jugadores' : finished ?
    (view.winner ? '¡Ganó ' + playerName(view.winner) + '!' : 'Partida terminada') :
    !view.deadline ? 'Esperando a que vuelva otro jugador' :
      view.active === self ? 'Tu turno' : 'Turno de ' + playerName(view.active);
  $('stitch-start').hidden = !waiting || !host();
  $('stitch-start').disabled = present < 2;
  $('stitch-board').hidden = waiting;
  $('stitch-draw').disabled = !view.canPlay;
  $('stitch-draw').hidden = finished;
  $('stitch-count').textContent = present + ' / 10';
  $('stitch-members').replaceChildren(...members.map(member => participantRow(member, [
    member.id === state.host && 'Anfitrión',
    member.id === view.active && view.deadline && 'En turno',
    view.counts[member.id] !== undefined && view.counts[member.id] + ' cartas',
    member.online === false && 'Reconectando'
  ].filter(Boolean).join(' · '))));
  const event = $('stitch-event');
  event.hidden = !view.last;
  if (view.last) {
    const { player, face } = view.last;
    event.textContent = playerName(player) + (face === 'timeout' ? ' agotó su turno y robó una carta.' :
      face === 'draw' ? ' robó una carta.' : ' jugó ' + (stitchFaces[face]?.[0] ?? face) + '.');
  }
  $('stitch-colors').hidden = stitchWildCard === undefined;
  $('stitch-hand').replaceChildren(...view.hand.map(card => stitchCard(card, card.playable)));
  if (view.top) {
    $('stitch-discard').replaceChildren(stitchCard(view.top));
    $('stitch-color').textContent = 'Color: ' + stitchColors[view.color][0] +
      ' · ' + (view.direction > 0 ? 'Sentido horario' : 'Sentido antihorario');
  }
  clearInterval(stitchClock);
  updateStitchClock();
  if (view.deadline) stitchClock = setInterval(updateStitchClock, 250);
}

for (const [id, [name, symbol]] of Object.entries(stitchColors)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = symbol + ' ' + name;
  button.onclick = () => {
    if (stitchWildCard === undefined || !stitchTurn?.canPlay) return;
    send('stitch-play', { card: stitchWildCard, color: id, turn: stitchTurn.turn });
    stitchWildCard = undefined;
    $('stitch-colors').hidden = true;
  };
  $('stitch-colors').append(button);
}
$('stitch-start').onclick = () => send('stitch-start');
$('stitch-draw').onclick = () => send('stitch-draw', { turn: stitchTurn.turn });
