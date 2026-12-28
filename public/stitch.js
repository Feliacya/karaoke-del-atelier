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

const stitchChoosesColor = face => face === 'wild' || face === 'draw4';

function stitchCard(card, playable) {
  const [symbol, title] = stitchFaces[card.face] ?? [card.face, String(card.face)];
  const color = stitchColors[card.color];
  const element = document.createElement(playable === undefined ? 'div' : 'button');
  element.className = 'stitch-card';
  element.dataset.color = stitchChoosesColor(card.face) ? 'wild' : card.color;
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
    if (stitchChoosesColor(card.face)) element.setAttribute('aria-expanded', String(card.id === stitchWildCard));
    element.type = 'button';
    element.disabled = !playable;
    element.onclick = () => {
      if (stitchChoosesColor(card.face)) {
        $('stitch-hand').querySelector('[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
        stitchWildCard = card.id;
        element.setAttribute('aria-expanded', 'true');
        $('stitch-colors').hidden = false;
        $('stitch-color-cards').querySelector('button').focus();
      } else {
        send('stitch-play', { card: card.id, turn: stitchTurn.turn });
      }
    };
  }
  return element;
}

function updateStitchClock() {
  if (stitchTurn?.startAt) {
    const left=Math.max(0,Math.ceil((stitchTurn.startAt-Date.now()-clockOffset)/1000));
    $('stitch-status').textContent='Reparto en '+left+' s';
  }
  const timer = $('stitch-next');
  if (timer && stitchTurn?.restartAt) {
    const left = Math.max(0, Math.ceil((stitchTurn.restartAt - Date.now() - clockOffset)/1000));
    const text = left ? 'Nueva partida en ' + left + ' s' : 'Preparando la mesa…';
    if (timer.textContent !== text) timer.textContent = text;
  }
  const clock = $('stitch-clock');
  clock.hidden = !stitchTurn?.deadline;
  if (clock.hidden) return;
  const seconds = Math.max(0, Math.ceil((stitchTurn.deadline - Date.now() - clockOffset) / 1000));
  clock.classList.toggle('is-urgent', seconds <= 5);
  clock.textContent = '0:' + String(seconds).padStart(2, '0');
}

function disconnectStitch() {
  stitchConnected = false;
  clearInterval(stitchClock);
  if (!stitchTurn) return;
  $('stitch-draw').disabled = true;
  $('stitch-start').disabled = true;
  $('stitch-pass').hidden = true;
  $('stitch-drawn-note').hidden = true;
  $('stitch-hand').querySelectorAll('button').forEach(button => { button.disabled = true; });
  $('stitch-colors').hidden = true;
  $('stitch-clock').hidden = true;
}

function stitchSeat(id) {
  return [...$('stitch-seats').children].find(seat => seat.dataset.player === id);
}

function renderStitchSeats(members, view) {
  const opponents = (view.order?.length ? view.order.map(id => members.find(member => member.id === id)) : members)
    .filter(member => member && member.id !== self);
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
    if (document.documentElement.classList.contains('activity')) {
      const angle = opponents.length === 1 ? 42 : x * (opponents.length > 3 ? 106 : 62);
      seat.style.setProperty('--orbit', angle + 'deg');
      const fan = document.createElement('span');
      fan.className = 'rival-fan';
      fan.setAttribute('aria-hidden','true');
      const shown = Math.min(total, 5);
      for (let i=0; i<shown; i++) {
        const back = document.createElement('i');
        back.style.rotate = (i-(shown-1)/2)*15+'deg';
        fan.append(back);
      }
      seat.append(fan);
    }
    count.className = 'stitch-seat-count';
    count.dataset.total = total;
    count.textContent = stitchCountLabel(total);
    seat.classList.toggle('has-last-card', total === 1);
    seat.append(row.firstElementChild, name, count);
    return seat;
  }));
}

function stitchCountLabel(total) {
  return total + (total === 1 ? ' carta' : ' cartas');
}

function stitchPlayerAnchor(id) {
  return id === self ? $('stitch-hand-title') : stitchSeat(id);
}

function stitchDuration() {
  return matchMedia('(max-width: 600px)').matches ? 340 : 520;
}

function stitchCenter(element) {
  const box = element?.getBoundingClientRect();
  if (!box?.width || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) return;
  return { x: box.left + box.width / 2, y: box.top + box.height / 2, width: box.width };
}

function stitchFlight(card, from, to, { delay = 0, back = false } = {}) {
  if (!from || !to) return false;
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
  ], { duration: stitchDuration(), delay, easing: 'cubic-bezier(.22,.6,.3,1)', fill: 'backwards' });
  motion.onfinish = () => card.remove();
  motion.oncancel = () => card.remove();
  return true;
}

function animateStitchAction(view, playedFrom, previous) {
  const action = view.last;
  const discard = $('stitch-discard').firstElementChild;
  const deck = $('stitch-draw');
  const played = !['draw', 'timeout', 'pass', 'penalty'].includes(action.face);
  const center = stitchCenter(discard);
  const deckCenter = stitchCenter(deck) ?? center;
  if (played && view.top) {
    const from = playedFrom ?? stitchCenter(stitchPlayerAnchor(action.player)) ?? deckCenter;
    stitchFlight(stitchCard(view.top), from, center);
    if (from && center) discard.animate([
      { opacity: 0 }, { opacity: 0, offset: .65 },
      { opacity: 1, scale: '1.06', offset: .8 }, { opacity: 1, scale: '1' }
    ], stitchDuration() + 160);
  }
  const destination = played ? action.target : action.player;
  if (action.count && destination) {
    const oldHand = new Set(previous.hand.map(card => card.id));
    const newCards = destination === self ? view.hand.filter(card => !oldHand.has(card.id)) : [];
    const counter = destination === self ? $('stitch-hand-count') : stitchSeat(destination)?.querySelector('.stitch-seat-count');
    const total = view.counts[destination];
    const stagger = matchMedia('(max-width: 600px)').matches ? 55 : 90;
    const start = played ? stitchDuration() * .65 : 0;
    const countAnimates = counter && deckCenter && stitchCenter(stitchPlayerAnchor(destination));
    if (countAnimates) counter.textContent = stitchCountLabel(total - action.count);
    const flights = Math.min(action.count, 8);
    for (let index = 0; index < flights; index++) {
      const delay = start + index * stagger;
      flyStitchBack(destination, newCards[index]?.id, delay);
      if (countAnimates) setTimeout(() => {
        if (counter.isConnected && stitchTurn === view) {
          counter.textContent = stitchCountLabel(index === flights - 1 ? total : total - action.count + index + 1);
          counter.animate([{ scale: '1.18' }, { scale: '1' }], { duration: 180, easing: 'ease-out' });
        }
      }, stitchDuration() + delay);
    }
    deck.animate([{ scale: '1' }, { scale: '.93' }, { scale: '1' }], 280);
  }
  if (action.face === 'reverse' && view.direction !== previous.direction) {
    $('stitch-direction').animate([
      { transform: 'rotate(0) scale(.85)' },
      { transform: `rotate(${view.direction * 360}deg) scale(1.12)` },
      { transform: `rotate(${view.direction * 360}deg) scale(1)` }
    ], { duration: stitchDuration(), easing: 'ease-out' });
  }
  if (['penalty', 'timeout'].includes(action.face) || (['skip', 'reverse'].includes(action.face) && action.target)) {
    const seat = stitchPlayerAnchor(action.target ?? action.player);
    seat?.animate([{ outline: '3px dashed #ffbfcd' }, { outline: '3px dashed transparent' }],
      { duration: 680, delay: stitchDuration() * .55, easing: 'ease-out' });
  }
  if (['wild', 'draw4'].includes(action.face)) {
    const flash = document.createElement('span');
    flash.className = 'stitch-color-wave';
    flash.dataset.color = view.color;
    $('stitch-seats').parentElement.append(flash);
    const animation = flash.animate([
      { transform: 'scale(.15)', opacity: .8 }, { transform: 'scale(1.3)', opacity: 0 }
    ], { duration: 620, delay: stitchDuration() * .62, fill: 'backwards', easing: 'ease-out' });
    animation.onfinish = animation.oncancel = () => flash.remove();
  }
}

function flyStitchBack(player, cardId, delay) {
  const dealt = cardId && $('stitch-hand').querySelector('[data-card="' + cardId + '"]');
  const arrived = stitchCenter(dealt);
  const to = arrived ?? stitchCenter(stitchPlayerAnchor(player));
  const back = document.createElement('div');
  back.className = 'stitch-card stitch-back';
  const emblem = document.createElement('span');
  emblem.className = 'stitch-patch stitch-patch-teddy';
  back.append(emblem);
  if (stitchFlight(back, stitchCenter($('stitch-draw')), to, { delay, back: true }) && arrived) {
    dealt.animate([{ opacity: 0 }, { opacity: 0, offset: .9 }, { opacity: 1 }],
      { duration: stitchDuration(), delay, fill: 'backwards' });
  }
}

function animateStitchTurn(view, from, delay) {
  const order = view.order ?? [];
  const start = order.indexOf(from);
  if (!order.includes(view.active) || !view.deadline) return;
  const points = [];
  if (start < 0) {
    points.push(stitchCenter($('stitch-draw')), stitchCenter(stitchPlayerAnchor(view.active)));
  }
  for (let step = 0; start >= 0 && step <= order.length; step++) {
    const id = order[(start + step * view.direction + order.length) % order.length];
    const point = stitchCenter(stitchPlayerAnchor(id));
    if (point) points.push(point);
    if (step && id === view.active) break;
  }
  if (points.length < 2 || points.some(point => !point)) return;
  const marker = document.createElement('span');
  marker.className = 'stitch-turn-marker';
  document.body.append(marker);
  const animation = marker.animate(points.map(({ x, y }, index) => ({
    transform: `translate(${x}px, ${y}px)`, opacity: index === points.length - 1 ? 0 : 1
  })), { duration: stitchDuration(), delay, fill: 'backwards' });
  animation.onfinish = animation.oncancel = () => marker.remove();
}

function renderStitchVictory(winner, animate) {
  const panel = $('stitch-victory');
  panel.hidden = !winner;
  if (!winner) {
    panel.replaceChildren();
    return;
  }
  if (panel.dataset.winner === winner.id && panel.firstChild && !animate) return;
  panel.dataset.winner = winner.id;
  const title = document.createElement('strong');
  const label = document.createElement('span');
  label.textContent = '🏆 ¡Ganó la partida!';
  title.textContent = winner.name;
  const timer = document.createElement('small');
  timer.id = 'stitch-next';
  panel.setAttribute('role','status');
  panel.replaceChildren(label, participantRow(winner, '').firstElementChild, title, timer);
  if (animate) {
    panel.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }],
      { duration: stitchDuration() + 350, fill: 'backwards' });
    for (let index = 0; index < 16; index++) {
      const thread = document.createElement('i');
      thread.className = 'stitch-confetti';
      thread.style.left = (5 + index * 6) + '%';
      thread.style.setProperty('--thread-color', ['#f6a8be', '#9bd5c1', '#ffcf72', '#d6b1ed'][index % 4]);
      panel.append(thread);
      const animation = thread.animate([
        { transform: 'translateY(-30px) rotate(0)', opacity: 0 },
        { opacity: 1, offset: .15 },
        { transform: `translateY(${55 + index % 4 * 13}px) rotate(${index % 2 ? -240 : 240}deg)`, opacity: 0 }
      ], { duration: 670, delay: stitchDuration() + index % 5 * 40, fill: 'backwards' });
      animation.onfinish = animation.oncancel = () => thread.remove();
    }
  }
}

function renderStitch(view) {
  const previous = stitchTurn;
  const action = view.last;
  const canAnimate = stitchConnected && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const newAction = action?.at && action.turn !== previous?.last?.turn;
  const freshAction = canAnimate && newAction;
  const playedFrom = freshAction && action.player === self && view.top
    ? stitchCenter($('stitch-hand').querySelector('[data-card="' + view.top.id + '"]')) : undefined;
  stitchConnected = true;
  if (stitchTurn?.turn !== view.turn || !view.canPlay) stitchWildCard = undefined;
  stitchTurn = view;
  const { members } = state;
  const playerName = id => members.find(member => member.id === id)?.name ?? 'Un participante';
  const waiting = view.phase === 'waiting';
  const lobby = $('stitch-waiting-players');
  const prior = new Set([...lobby.children].filter(row => !row.classList.contains('is-away')).map(row => row.dataset.player));
  renderWaitingPlayers('stitch-waiting-players', waiting);
  if (waiting) members.forEach((member, index) => {
    const row = lobby.children[index];
    row.dataset.player = member.id;
    row.classList.toggle('is-host', member.id === state.host);
    row.classList.toggle('is-away', member.online === false);
    if (canAnimate && member.online !== false && !prior.has(member.id)) {
      row.animate([{ opacity: 0, transform: 'translateY(12px) scale(.92)' }, { opacity: 1, transform: 'none' }],
        { duration: 300, easing: 'ease-out' });
    }
  });
  const finished = view.phase === 'finished';
  document.body.classList.toggle('unicarta-table-view', !waiting && !$('stitch').hidden);
  const playArea = $('stitch-play-area');
  if (!finished) playArea.hidden = false;
  else if (freshAction) {
    setTimeout(() => { if (stitchTurn?.phase === 'finished') playArea.hidden = true; }, stitchDuration());
  } else if (previous?.phase !== 'finished') playArea.hidden = true;
  const present = members.filter(member => member.online !== false).length;
  $('stitch-status').textContent = waiting ? 'Esperando jugadores' : finished ?
    'Fin de partida' :
    !view.deadline ? 'Esperando a que vuelva otro jugador' :
      view.active === self ? 'Tu turno' : 'Turno de ' + playerName(view.active);
  $('stitch-start').hidden = Boolean(discordFrame) || !waiting || !host();
  $('stitch-start').disabled = present < 2;
  $('stitch-board').hidden = waiting;
  if (!waiting) renderStitchSeats(members, view);
  $('stitch-draw').disabled = !(view.canDraw ?? view.canPlay);
  $('stitch-pass').hidden = !view.afterDraw;
  $('stitch-drawn-note').hidden = !view.afterDraw;
  $('stitch-draw').hidden = finished;
  $('stitch-draw').querySelector('.stitch-draw-label').textContent =
    view.penalty && view.canPlay ? 'Recibir ' + view.penalty.total : 'Robar carta';
  const penalty = $('stitch-penalty');
  penalty.hidden = !view.penalty;
  penalty.textContent = view.penalty ? '+' + view.penalty.total + ' acumuladas' : '';
  $('stitch-count').textContent = present + ' / 10';
  $('stitch-members').replaceChildren(...members.map(member => participantRow(member, [
    member.id === state.host && 'Anfitrión',
    member.id === view.active && view.deadline && 'En turno',
    view.counts[member.id] !== undefined && view.counts[member.id] + ' cartas',
    member.online === false && 'Reconectando'
  ].filter(Boolean).join(' · '))));
  const event = $('stitch-event');
  if (document.documentElement.classList.contains('activity') && event.parentElement !== playArea) playArea.append(event);
  event.hidden = !view.last || finished;
  if (view.last) {
    const { player, face } = view.last;
    const drawText = count => count ? ' roba ' + stitchCountLabel(count) + ' y pierde el turno.' :
      ' pierde el turno. El mazo está vacío.';
    const message = playerName(player) + (face === 'timeout'
      ? (action.count ? ' agotó su turno y robó ' + stitchCountLabel(action.count) + '.' : ' agotó su turno.')
      : face === 'draw' ? (action.count === 0 ? ' pasó el turno. El mazo está vacío.' : ' robó una carta.')
      : face === 'pass' ? ' saltó su turno.'
      : face === 'penalty' ? drawText(action.count)
      : ' jugó ' + (stitchFaces[face]?.[0] ?? face) + '.');
    let detail = '';
    if (action.target && face === 'skip') detail = ' ' + playerName(action.target) + ' pierde el turno.';
    if (action.target && ['draw2', 'draw4'].includes(face)) {
      if (action.count !== undefined) detail = ' ' + playerName(action.target) + drawText(action.count);
      else detail = ' ' + playerName(action.target) + ' puede responder o recibir ' + stitchCountLabel(action.penaltyTotal) + '.';
    }
    if (face === 'reverse' && !finished) {
      detail = ' Cambió el sentido de juego.';
      if (action.target) detail += ' ' + playerName(action.target) + ' pierde el turno.';
    }
    if (stitchChoosesColor(face)) detail += ' Nuevo color: ' + stitchColors[view.color][0] + '.';
    if (event.textContent !== message + detail) event.textContent = message + detail;
    event.dataset.face = face;
    event.dataset.symbol = face === 'timeout' ? '◷' : ['draw', 'penalty'].includes(face) ? '↥' : (stitchFaces[face]?.[0] ?? '');
    if (freshAction) fadeGame(event, 320);
  }
  $('stitch-colors').hidden = stitchWildCard === undefined;
  const hand = $('stitch-hand');
  const focusedCard = hand.contains(document.activeElement) ? document.activeElement.dataset.card : undefined;
  const handScroll = hand.scrollLeft;
  hand.replaceChildren(...view.hand.map((card,i) => {
    const button = stitchCard(card, card.playable);
    const offset = (i-(view.hand.length-1)/2)/Math.max(3, (view.hand.length-1)/2);
    button.style.setProperty('--tilt',offset*14+'deg');
    button.style.setProperty('--drop',offset*offset*2+'dvh');
    return button;
  }));
  const drewPlayable = newAction && action.face === 'draw' && action.player === self && view.afterDraw;
  hand.scrollLeft = drewPlayable ? hand.scrollWidth : handScroll;
  if (focusedCard !== undefined) hand.querySelector('[data-card="' + focusedCard + '"]:enabled')?.focus({ preventScroll: true });
  if (view.top) {
    $('stitch-discard').replaceChildren(stitchCard(view.top));
    const [name, icon] = stitchColors[view.color];
    $('stitch-color').textContent = icon + ' ' + name;
    $('stitch-color').dataset.color = view.color;
    $('stitch-direction').textContent = view.direction > 0 ? '↻ Horario' : '↺ Antihorario';
  }
  const handTitle = $('stitch-hand-title');
  $('stitch-hand-count').textContent = stitchCountLabel(view.hand.length);
  handTitle.classList.toggle('has-last-card', view.hand.length === 1);
  handTitle.classList.toggle('is-active', view.canPlay);
  const winner = finished && (view.result?.[0] ?? members.find(member => member.id === view.winner));
  renderStitchVictory(winner, canAnimate && previous?.phase === 'playing');
  showGameResult('stitch-results', finished && view.result?.length ? view.result : null, 'cartas restantes', {
    compact: (view.result?.length ?? 0) <= 3,
    skippedMessage: view.playedOut === false ? 'La partida terminó por abandono.' : undefined,
    heading: view.result?.length > 1 && view.result.length <= 3
      ? view.result[0].name + ' le ganó a ' + new Intl.ListFormat('es').format(view.result.slice(1).map(player => player.name))
      : view.result?.length > 3 ? 'Podio de Unicarta' : 'Resultado de Unicarta',
    playerTotal: player => stitchCountLabel(player.cards) + (player.cards === 1 ? ' restante' : ' restantes')
  });
  if (freshAction) {
    animateStitchAction(view, playedFrom, previous);
    if (action.face !== 'draw' || view.active !== action.player) {
      animateStitchTurn(view, action.player, ['draw', 'timeout', 'pass', 'penalty'].includes(action.face) ? 0 : stitchDuration() * .7);
    }
  }
  if (canAnimate && ['waiting', 'finished'].includes(previous?.phase) && view.phase === 'playing') {
    const order = view.order?.length ? view.order : members.map(member => member.id);
    const interval = Math.min(48, (stitchDuration() * 2.5) / (order.length * view.hand.length));
    for (let round = 0; round < view.hand.length; round++) {
      order.forEach((player, seat) => {
        if (round < view.counts[player]) flyStitchBack(player, player === self ? view.hand[round].id : undefined,
          (round * order.length + seat) * interval);
      });
    }
    animateStitchTurn(view, null, interval * order.length * view.hand.length + stitchDuration() * .65);
  }
  clearInterval(stitchClock);
  updateStitchClock();
  if (view.startAt || view.deadline || view.restartAt) stitchClock = setInterval(updateStitchClock, 250);
}

for (const [id, [name, symbol]] of Object.entries(stitchColors)) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'stitch-card stitch-color-option';
  button.dataset.color = id;
  const icon = document.createElement('strong');
  icon.textContent = symbol;
  icon.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = name;
  const patch = document.createElement('span');
  patch.className = 'stitch-patch';
  patch.setAttribute('aria-hidden', 'true');
  button.append(icon, patch, label);
  button.onclick = () => {
    if (stitchWildCard === undefined || !stitchTurn?.canPlay) return;
    send('stitch-play', { card: stitchWildCard, color: id, turn: stitchTurn.turn });
    stitchWildCard = undefined;
    $('stitch-colors').hidden = true;
  };
  $('stitch-color-cards').append(button);
}
$('stitch-start').onclick = () => send('stitch-start');

$('stitch-draw').onclick = () => send('stitch-draw', { turn: stitchTurn.turn });
$('stitch-pass').onclick = () => send('stitch-pass', { turn: stitchTurn.turn });
$('stitch-cancel-color').onclick = () => {
  const card = $('stitch-hand').querySelector('[aria-expanded="true"]');
  stitchWildCard = undefined;
  $('stitch-colors').hidden = true;
  card?.setAttribute('aria-expanded', 'false');
  card?.focus();
};

const stitchTools = $('stitch-room-tools');
const stitchSidebar = $('stitch-sidebar');
const compactStitchRoom = matchMedia('(max-width: 800px)');

function setStitchSidebar(open) {
  stitchTools.setAttribute('aria-expanded', String(open));
  stitchTools.textContent = open ? 'Volver a la mesa' : 'Sala y chat';
  $('stitch').querySelector('.stitch-table').inert = open;
  if (open) stitchSidebar.focus({ preventScroll: true });
}

stitchTools.onclick = () => setStitchSidebar(stitchTools.getAttribute('aria-expanded') !== 'true');
compactStitchRoom.addEventListener('change', () => setStitchSidebar(false));
$('stitch').addEventListener('keydown', event => {
  if (event.key === 'Escape' && stitchTools.getAttribute('aria-expanded') === 'true') {
    setStitchSidebar(false);
    stitchTools.focus();
  }
});

