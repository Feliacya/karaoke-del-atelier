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
let stitchConnected = false;

function stitchCard(card, playable) {
  const [symbol, title] = stitchFaces[card.face] ?? [card.face, String(card.face)];
  const color = stitchColors[card.color];
  const element = document.createElement(playable === undefined ? 'div' : 'button');
  element.className = 'stitch-card';
  element.dataset.color = card.color ?? 'wild';
  element.dataset.card = card.id;
  element.dataset.face = card.face;
  element.setAttribute('aria-label', color ? title + ' · ' + color[0] : title);
  const center = document.createElement('strong');
  center.textContent = symbol;
  const patch = document.createElement('span');
  patch.className = 'stitch-patch';
  patch.setAttribute('aria-hidden', 'true');
  const corner = document.createElement('span');
  corner.className = 'stitch-corner';
  corner.textContent = color?.[1] ?? '✽';
  corner.setAttribute('aria-hidden', 'true');
  element.append(corner, center, patch);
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
  stitchConnected = false;
  clearInterval(stitchClock);
  if (!stitchTurn) return;
  $('stitch-draw').disabled = true;
  $('stitch-start').disabled = true;
  $('stitch-hand').querySelectorAll('button').forEach(button => { button.disabled = true; });
  $('stitch-colors').hidden = true;
  $('stitch-clock').hidden = true;
}

function stitchSeat(id) {
  return [...$('stitch-seats').children].find(seat => seat.dataset.player === id);
}

function renderStitchSeats(members, view) {
  const opponents = members.filter(member => member.id !== self);
  $('stitch-seats').replaceChildren(...opponents.map((member, index) => {
    const seat = document.createElement('li');
    const row = participantRow(member, '');
    const name = document.createElement('span');
    const count = document.createElement('span');
    const x = opponents.length === 1 ? 0 : index * 2 / (opponents.length - 1) - 1;
    seat.className = 'stitch-seat';
    seat.dataset.player = member.id;
    seat.classList.toggle('is-active', member.id === view.active && Boolean(view.deadline));
    seat.classList.toggle('is-away', member.online === false);
    seat.style.setProperty('--seat-x', 50 + x * 42 + '%');
    seat.style.setProperty('--seat-y', 9 + x * x * 18 + '%');
    name.className = 'stitch-seat-name';
    name.textContent = member.name;
    name.title = member.name;
    const total = view.counts[member.id] ?? 0;
    count.className = 'stitch-seat-count';
    count.textContent = total + (total === 1 ? ' carta' : ' cartas');
    seat.append(row.firstElementChild, name, count);
    return seat;
  }));
}

function stitchCenter(element) {
  const box = element?.getBoundingClientRect();
  if (!box?.width || box.bottom < 0 || box.top > innerHeight) return;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width };
}

function stitchFlight(card, from, to, { delay = 0, back = false } = {}) {
  if (!from || !to) return;
  const x = from.x - to.x;
  const y = from.y - to.y;
  card.classList.add('stitch-flight');
  card.setAttribute('aria-hidden', 'true');
  card.style.width = Math.min(92, to.width) + 'px';
  card.style.left = to.x + 'px';
  card.style.top = to.y + 'px';
  document.body.append(card);
  const motion = card.animate([
    { transform: `translate(-50%, -50%) translate(${x}px, ${y}px) scale(.78) rotate(-14deg)` },
    { transform: `translate(-50%, -50%) translate(${x * .48}px, ${y * .48 - 26}px) scale(1.13) rotate(${back ? 18 : 7}deg)`, offset: .48 },
    { transform: 'translate(-50%, -50%) scale(1) rotate(0)', offset: .9 },
    { transform: 'translate(-50%, -50%) scale(.98)', opacity: 0 }
  ], { duration: 560, delay, easing: 'cubic-bezier(.22,.6,.3,1)', fill: 'backwards' });
  motion.onfinish = () => card.remove();
  motion.oncancel = () => card.remove();
}

function animateStitchAction(view, playedFrom, previous) {
  const action = view.last;
  const discard = $('stitch-discard').firstElementChild;
  const deck = $('stitch-draw');
  const target = id => id === self ? $('stitch-hand-title') : stitchSeat(id);
  const played = !['draw', 'timeout'].includes(action.face);
  const center = stitchCenter(discard);
  const deckCenter = stitchCenter(deck) ?? center;
  if (played && view.top) {
    const from = playedFrom ?? stitchCenter(target(action.player)) ?? deckCenter;
    stitchFlight(stitchCard(view.top), from, center);
    if (from && center) discard.animate([{ opacity: 0 }, { opacity: 0, offset: .9 }, { opacity: 1 }], 560);
  }
  const destination = played ? action.target : action.player;
  if (action.count && destination) {
    const oldHand = new Set(previous.hand.map(card => card.id));
    const newCards = destination === self ? view.hand.filter(card => !oldHand.has(card.id)) : [];
    for (let index = 0; index < action.count; index++) {
      const dealt = newCards[index] && $('stitch-hand').querySelector('[data-card="' + newCards[index].id + '"]');
      const arrived = stitchCenter(dealt);
      const to = arrived ?? stitchCenter(target(destination)) ?? center;
      const back = document.createElement('div');
      back.className = 'stitch-card stitch-back';
      const emblem = document.createElement('span');
      emblem.className = 'stitch-patch stitch-patch-teddy';
      back.append(emblem);
      const delay = (played ? 380 : 0) + index * 85;
      stitchFlight(back, deckCenter, to, { delay, back: true });
      if (dealt && arrived && deckCenter) dealt.animate([
        { opacity: 0 }, { opacity: 0, offset: .85 }, { opacity: 1 }
      ], { duration: 560, delay, fill: 'backwards' });
    }
    deck.animate([{ scale: '1' }, { scale: '.93' }, { scale: '1' }], 280);
  }
  const effect = action.face === 'reverse' ? $('stitch-direction') : action.face === 'wild' ? $('stitch-color') :
    action.face === 'skip' || action.target ? target(action.target) : null;
  effect?.animate([{ opacity: .55, transform: 'scale(.85)' }, { opacity: 1, transform: 'scale(1.13)' },
    { opacity: 1, transform: 'scale(1)' }], { duration: 430, easing: 'ease-out' });
}

function renderStitch(view) {
  const previous = stitchTurn;
  const action = view.last;
  const canAnimate = stitchConnected && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const freshAction = canAnimate && action?.at && action.turn !== previous?.last?.turn;
  const playedFrom = freshAction && action.player === self && view.top
    ? stitchCenter($('stitch-hand').querySelector('[data-card="' + view.top.id + '"]')) : undefined;
  stitchConnected = true;
  if (stitchTurn?.turn !== view.turn || !view.canPlay) stitchWildCard = undefined;
  stitchTurn = view;
  const { members } = state;
  const playerName = id => members.find(member => member.id === id)?.name ?? 'Un participante';
  const waiting = view.phase === 'waiting';
  renderWaitingPlayers('stitch-waiting-players', waiting);
  const finished = view.phase === 'finished';
  const present = members.filter(member => member.online !== false).length;
  $('stitch-status').textContent = waiting ? 'Esperando jugadores' : finished ?
    (view.winner ? '¡Ganó ' + playerName(view.winner) + '!' : 'Partida terminada') :
    !view.deadline ? 'Esperando a que vuelva otro jugador' :
      view.active === self ? 'Tu turno' : 'Turno de ' + playerName(view.active);
  $('stitch-start').hidden = !waiting || !host();
  $('stitch-start').disabled = present < 2;
  $('stitch-board').hidden = waiting;
  if (!waiting) renderStitchSeats(members, view);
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
    const message = playerName(player) + (face === 'timeout'
      ? (view.last.count === 0 ? ' agotó su turno.' : ' agotó su turno y robó una carta.')
      : face === 'draw' ? (view.last.count === 0 ? ' pasó el turno. El mazo está vacío.' : ' robó una carta.')
      : ' jugó ' + (stitchFaces[face]?.[0] ?? face) + '.');
    if (event.textContent !== message) event.textContent = message;
    if (freshAction) fadeGame(event, 320);
  }
  $('stitch-colors').hidden = stitchWildCard === undefined;
  $('stitch-hand').replaceChildren(...view.hand.map(card => stitchCard(card, card.playable)));
  if (view.top) {
    $('stitch-discard').replaceChildren(stitchCard(view.top));
    const [name, icon] = stitchColors[view.color];
    $('stitch-color').textContent = icon + ' ' + name;
    $('stitch-color').dataset.color = view.color;
    $('stitch-direction').textContent = view.direction > 0 ? '↻ Horario' : '↺ Antihorario';
  }
  if (freshAction) animateStitchAction(view, playedFrom, previous);
  if (canAnimate && previous?.phase === 'waiting' && view.phase === 'playing') {
    $('stitch-hand').querySelectorAll('.stitch-card').forEach((card, index) => card.animate([
      { opacity: 0, transform: 'translateY(-22px) rotate(-8deg)' },
      { opacity: 1, transform: 'none' }
    ], { duration: 260, delay: index * 45, fill: 'backwards', easing: 'ease-out' }));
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
