const colors = ['berry', 'leaf', 'gold', 'plum'];
const turnMs = 45000;
const drawPenalty = { draw2: 2, draw4: 4 };

function shuffle(cards) {
  for (let index = cards.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [cards[index], cards[other]] = [cards[other], cards[index]];
  }
  return cards;
}

function makeDeck() {
  const numbers = Array.from({ length: 8 }, (_, index) => index + 1);
  const cards = colors.flatMap(color =>
    [...numbers, ...numbers, 'draw2', 'reverse', 'skip'].map(face => ({ face, color })));
  for (let index = 0; index < 4; index++) cards.push({ face: 'wild', color: null }, { face: 'draw4', color: null });
  return cards.map((card, id) => ({ ...card, id }));
}

const online = (room, id) => room.members.has(id) && !room.members.get(id).disconnectedUntil;

function neighbor(game, ids, from) {
  const index = game.order.indexOf(from);
  for (let shift = 1; shift <= game.order.length; shift++) {
    const next = game.order[(index + shift * game.direction + game.order.length) % game.order.length];
    if (ids.includes(next)) return next;
  }
}

function drawCards(game, id, count) {
  const before = game.hands[id].length;
  for (let index = 0; index < count; index++) {
    if (!game.deck.length && game.pile.length > 1) {
      game.deck = shuffle(game.pile.splice(0, game.pile.length - 1));
    }
    if (!game.deck.length) break;
    game.hands[id].push(game.deck.pop());
  }
  return game.hands[id].length - before;
}

const choosesColor = card => card.face === 'wild' || card.face === 'draw4';

function respondsToPenalty(card, penalty) {
  return card.face === 'draw4' || (penalty.face === 'draw2' && card.face === 'draw2');
}

function fits(game, card) {
  if (game.penalty) return respondsToPenalty(card, game.penalty);
  const previous = game.pile.at(-1);
  return choosesColor(card) || card.color === game.color || card.face === previous.face;
}

function changeTurn(game, id, now) {
  game.active = id;
  delete game.drawn;
  game.deadline = now + turnMs;
  game.turn++;
}

function takePenalty(game, player) {
  const total = game.penalty.total;
  delete game.penalty;
  return { penaltyTotal: total, count: drawCards(game, player, total) };
}

function finish(room, winner, now, playedOut = false) {
  const game = room.stitch;
  game.phase = 'finished';
  game.restartAt = now + 5000;
  game.winner = winner;
  game.deadline = null;
  game.active = null;
  delete game.penalty;
  game.playedOut = playedOut;
  game.result = winner ? game.order.flatMap(id => {
    const member = room.members.get(id);
    if (!member || !game.hands[id]) return [];
    const cards = game.hands[id].length;
    return [{ id, name: member.name, avatar: member.avatar, discordId: member.discordId,
      cards, score: id === winner ? 100 : 99 - cards }];
  }).sort((a, b) => b.score - a.score) : [];
}

export function advanceStitch(room, now) {
  const game = room.stitch;
  if (game?.phase === 'finished') {
    if (game.restartAt && now < game.restartAt) return false;
    if (!deal(room, now, true)) room.stitch = {phase:'waiting', turn:game.turn, autoStart:true};
    return true;
  }
  if (game?.autoStart && !room.channel) return deal(room, now, true);
  if (game?.phase !== 'playing') return false;
  const remaining = game.order.filter(id => room.members.has(id));
  for (const id of game.order) {
    if (!room.members.has(id) && game.hands[id]) {
      game.deck.push(...game.hands[id]);
      delete game.hands[id];
      shuffle(game.deck);
    }
  }
  if (remaining.length < 2) {
    finish(room, remaining[0], now);
    return true;
  }
  const present = remaining.filter(id => online(room, id));
  if (present.length < 2) {
    if (!game.deadline) return false;
    game.deadline = null;
    game.turn++;
    return true;
  }
  if (!present.includes(game.active)) {
    const player = game.active;
    const next = neighbor(game, present, player);
    if (game.penalty && game.hands[player]) {
      game.last = { player, face: 'penalty', ...takePenalty(game, player), at: now, turn: game.turn };
    }
    changeTurn(game, next, now);
    return true;
  }
  if (game.penalty && !game.hands[game.active].some(card => respondsToPenalty(card, game.penalty))) {
    const player = game.active;
    game.last = { player, face: 'penalty', ...takePenalty(game, player), at: now, turn: game.turn };
    changeTurn(game, neighbor(game, present, player), now);
    return true;
  }
  if (!game.deadline) {
    const drawn = game.drawn;
    changeTurn(game, game.active, now);
    if (drawn !== undefined) game.drawn = drawn;
    return true;
  }
  if (now < game.deadline) return false;
  const draw = game.penalty ? takePenalty(game, game.active) :
    { count: game.drawn === undefined ? drawCards(game, game.active, 1) : 0 };
  game.last = { player: game.active, face: 'timeout', ...draw, at: now, turn: game.turn };
  changeTurn(game, neighbor(game, present, game.active), now);
  return true;
}

function deal(room, now, rematch) {
  const game = room.stitch;
  const order = [...room.members.keys()].filter(id => online(room, id));
  if (order.length < 2) return false;
  const deck = shuffle(makeDeck());
  const numbered = deck.findIndex(card => typeof card.face === 'number');
  const first = deck.splice(numbered, 1)[0];
  const nextGame = {
    phase: 'playing', order, deck, pile: [first], color: first.color, direction: 1, turn: game.turn ?? 0,
    hands: Object.fromEntries(order.map(id => [id, []]))
  };
  if (rematch) {
    nextGame.matchCode = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
      .replaceAll('+', '-').replaceAll('/', '_');
  }
  for (const id of order) drawCards(nextGame, id, 6);
  changeTurn(nextGame, order[Math.floor(Math.random() * order.length)], now);
  room.stitch = nextGame;
  return true;
}

export function stitchInput(room, member, message, now) {
  const game = room.stitch;
  if (game.phase === 'waiting' && message.type === 'stitch-start') {
    if (room.host !== member.id || !online(room, member.id)) return false;
    return deal(room, now, Boolean(game.autoStart));
  }
  if (advanceStitch(room, now)) return true;
  if (game.phase !== 'playing' || !game.deadline || game.active !== member.id || message.turn !== game.turn) return false;
  const present = game.order.filter(id => online(room, id));
  if (message.type === 'stitch-pass') {
    if (game.drawn === undefined) return false;
    game.last = { player: member.id, face: 'pass', at: now, turn: game.turn };
    changeTurn(game, neighbor(game, present, member.id), now);
    return true;
  }
  if (message.type === 'stitch-draw') {
    if (game.drawn !== undefined) return false;
    if (game.penalty) {
      game.last = { player: member.id, face: 'penalty', ...takePenalty(game, member.id), at: now, turn: game.turn };
      changeTurn(game, neighbor(game, present, member.id), now);
      return true;
    }
    const count = drawCards(game, member.id, 1);
    const drawn = count && game.hands[member.id].at(-1);
    game.last = { player: member.id, face: 'draw', count, at: now, turn: game.turn };
    if (drawn && fits(game, drawn)) {
      changeTurn(game, member.id, now);
      game.drawn = drawn.id;
    } else changeTurn(game, neighbor(game, present, member.id), now);
    return true;
  }
  if (message.type !== 'stitch-play') return false;
  const hand = game.hands[member.id];
  const index = hand.findIndex(card => card.id === message.card);
  const card = hand[index];
  if (!card || (game.drawn !== undefined && card.id !== game.drawn) || !fits(game, card)
      || (choosesColor(card) && !colors.includes(message.color))) return false;
  hand.splice(index, 1);
  game.pile.push(card);
  game.color = choosesColor(card) ? message.color : card.color;
  game.last = { player: member.id, face: card.face, at: now, turn: game.turn };
  if (card.face === 'reverse') game.direction *= -1;
  let next = neighbor(game, present, member.id);
  if (Object.hasOwn(drawPenalty, card.face)) {
    game.penalty = { face: card.face, total: (game.penalty?.total ?? 0) + drawPenalty[card.face] };
    game.last.target = next;
    game.last.penaltyTotal = game.penalty.total;
    if (!hand.length || !game.hands[next].some(candidate => respondsToPenalty(candidate, game.penalty))) {
      Object.assign(game.last, takePenalty(game, next));
      next = neighbor(game, present, next);
    }
  }
  if (!hand.length) {
    finish(room, member.id, now, true);
    return true;
  }
  if (card.face === 'skip' || (card.face === 'reverse' && present.length === 2)) {
    game.last.target = next;
    next = neighbor(game, present, next);
  }
  changeTurn(game, next, now);
  return true;
}

export function stitchView(room, id) {
  const game = room.stitch;
  const { phase, active, color, direction, turn, deadline, winner, last } = game;
  const hand = game.hands?.[id] ?? [];
  const canPlay = phase === 'playing' && active === id && Boolean(deadline);
  return {
    phase, active, color, direction, turn, deadline, winner, last, canPlay,
    canDraw: canPlay && game.drawn === undefined,
    penalty: game.penalty,
    afterDraw: canPlay && game.drawn !== undefined,
    startAt: room.startAt, restartAt: game.restartAt,
    playedOut: game.playedOut,
    result: game.result?.map(({ discordId, ...player }) => player),
    top: game.pile?.at(-1), order: game.order ?? [],
    counts: Object.fromEntries(Object.entries(game.hands ?? {}).map(([player, cards]) => [player, cards.length])),
    hand: hand.map(card => ({ ...card, playable: canPlay && (game.drawn === undefined || card.id === game.drawn) && fits(game, card) }))
  };
}

