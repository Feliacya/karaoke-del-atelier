const FREE = 12;
const defaultPattern = [0, 1, 2, 3, 4];
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
function shuffle(values, rng = random) {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function createBingo(pattern = defaultPattern, options = {}) {
  return { mode: options.mode ?? 'pattern', totalRounds: options.totalRounds ?? 1, roundIndex: options.roundIndex ?? 1, prize: options.prize ?? 1000, prizeItem: options.prizeItem ?? null, matchCode: crypto.randomUUID().replaceAll('-', '').slice(0,12), phase: 'waiting', round: crypto.randomUUID(), pattern: [...pattern], cards: {}, deck: [], called: [], last: null, pending: null, deadline: null, winner: null, nearby: [] };
}
export function bingoCard(rng = random) {
  const columns = Array.from({ length: 5 }, (_, c) => shuffle(Array.from({ length: 15 }, (_, n) => c * 15 + n + 1), rng).slice(0, 5));
  return Array.from({ length: 25 }, (_, i) => i === FREE ? 0 : columns[i % 5][Math.floor(i / 5)]);
}
function uniqueTicket(member, used, rng) {
  for (let tries=0;tries<100;tries++) {
    const card=bingoCard(rng);
    if (!used.has(card.join(','))) return {card,marks:[FREE],discordId:member.discordId,name:member.name,avatar:member.avatar};
  }
  return null;
}
// Called only after the room's normal identity, password, exclusion and capacity checks.
export function joinBingo(room, member, rng=random) {
  const game=room.bingo;
  if (game?.phase!=='playing') return true;
  game.cards ??= {};
  if (game.cards[member.id]) return true;
  // An expired connection reservation must not let the same account reroll its ticket.
  const previous=member.discordId && Object.entries(game.cards).find(([,ticket])=>ticket.discordId===member.discordId);
  if (previous) {
    game.cards[member.id]=previous[1];
    delete game.cards[previous[0]];
    return true;
  }
  const used=new Set(Object.values(game.cards).map(ticket=>ticket.card.join(',')));
  const ticket=uniqueTicket(member,used,rng);
  if (!ticket) return false;
  game.cards[member.id]={...ticket,joinedMidRound:true};
  return true;
}
export function validPattern(value) {
  return Array.isArray(value) && value.length <= 25 && value.some(i => i !== FREE) &&
    value.every(i => Number.isInteger(i) && i >= 0 && i < 25) && new Set(value).size === value.length;
}
export function advanceBingo(room, now) {
  const game = room.bingo;
  if (game?.phase === 'playing' && game.deadline && now >= game.deadline) {
    game.last = game.pending;
    game.called.push(game.pending);
    game.pending = game.deadline = null;
  }
}
export const classicLines = [
  ...Array.from({length:5},(_,row)=>Array.from({length:5},(_,col)=>row*5+col)),
  ...Array.from({length:5},(_,col)=>Array.from({length:5},(_,row)=>row*5+col)),
  [0,6,12,18,24], [4,8,12,16,20]
];
export function winningPatterns(game) {
  return game.mode === 'classic' ? classicLines : [game.pattern];
}
export function completedPattern(game, ticket) {
  return ticket && winningPatterns(game).find(pattern => pattern.every(cell => cell === FREE ||
    ticket.marks.includes(cell) && game.called.includes(ticket.card[cell])));
}
export function nearestPattern(game, ticket) {
  return [...winningPatterns(game)].sort((a,b) =>
    a.filter(cell=>cell!==FREE && !game.called.includes(ticket.card[cell])).length -
    b.filter(cell=>cell!==FREE && !game.called.includes(ticket.card[cell])).length)[0];
}
export function canBingo(game, id) {
  return game.phase === 'playing' && Boolean(completedPattern(game,game.cards[id]));
}
export function closestCards(room, winnerId) {
  const game = room.bingo;
  const candidates = Object.entries(game.cards).filter(([id]) => id !== winnerId).map(([id, ticket]) => {
    const person = room.members.get(id) ?? ticket;
    const pattern = nearestPattern(game,ticket);
    const required = pattern.filter(cell=>cell!==FREE);
    const missing = required.filter(cell => !game.called.includes(ticket.card[cell])).length;
    return {id, name: person.name || 'Participante', avatar: person.avatar,
      card: [...ticket.card], pattern: [...pattern], missing, matched: required.length - missing};
  }).sort((a, b) => a.missing - b.missing);
  return candidates.slice(0, 2).map(person => ({...person,
    tied: candidates.some(other => other.id !== person.id && other.missing === person.missing)}));
}
function roundResult(game) {
  return { round: game.roundIndex ?? 1, name: game.winner.name,
    item: game.prizeItem?.name ?? game.customPrize ?? null, buttons: game.prize ?? 0 };
}

// Compare only this player's state on the existing clock heartbeat.
export function bingoSync(game, id) {
  return JSON.stringify([game.round,game.phase,game.called.length,game.deadline,game.cards[id]?.marks]);
}

export function bingoView(room, id, now = Date.now()) {
  const game = room.bingo;
  const own = game.cards[id];
  return { type: 'bingo-state', mode: game.mode ?? 'pattern', targetPattern: own ? [...nearestPattern(game,own)] : [], phase: game.phase, round: game.round, pattern: game.pattern, host: room.host === id,
    totalRounds: game.totalRounds ?? 1, roundIndex: game.roundIndex ?? 1, prize: game.prize ?? 0, matchCode: game.matchCode,
    closesAt: game.closesAt ?? null, sync: bingoSync(game,id), previous: game.previousWinners?.at(-1) ?? null,
    prizeItem: game.prizeItem ?? null, customPrize: game.customPrize ?? null,
    winners: game.phase === 'finished' && game.winner && (game.roundIndex ?? 1) >= (game.totalRounds ?? 1)
      ? [...(game.previousWinners ?? []), roundResult(game)] : [],
    ...(room.host === id && game.phase === 'waiting' && game.roundIndex === 1 ? {items: room.bingoItems ?? [], prizes: game.prizes} : {}),
    called: [...game.called], last: game.last, drawing: Boolean(game.deadline), deadline: game.deadline, now,
    joinedMidRound: Boolean(own?.joinedMidRound), card: own?.card ?? null, marks: own?.marks ?? [], canClaim: Boolean(canBingo(game, id)), winner: game.winner, nearby: game.phase === 'finished' ? game.nearby ?? [] : [],
    players: Object.keys(game.cards).length, remaining: 75 - game.called.length };
}
export function bingoInput(room, member, msg, now, fail, rng = random) {
  const game = room.bingo;
  if (!game || msg.round !== game.round) return;
  const host = member.id === room.host;
  advanceBingo(room, now);
  if (msg.type === 'bingo-settings') {
    if (!host || game.phase !== 'waiting' || (game.roundIndex ?? 1) !== 1) return;
    const count = msg.totalRounds;
    if (!Number.isInteger(count) || count < 1 || count > 20) return fail('Elige entre 1 y 20 rondas.');
    // Older clients supply one prize for all rounds.
    const rows = msg.prizes === undefined ? Array(count).fill(msg) : msg.prizes;
    if (!Array.isArray(rows) || rows.length !== count) return fail('Configura un premio por ronda.');
    const prizes = [];
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.prize) || row.prize < 0 || row.prize > 1000000)
        return fail('Elige entre 0 y 1.000.000 Botones por ronda.');
      const item = row.itemId == null ? null : room.bingoItems?.find(entry => entry.id === row.itemId);
      if (item === undefined || (item && row.prize !== 0)) return fail('Elige un objeto disponible o un premio en Botones.');
      const customPrize = typeof row.customPrize === 'string' ? row.customPrize.trim() : null;
      if (row.customPrize != null && (!customPrize || customPrize.length > 100 || item || row.prize !== 0))
        return fail('Escribe un premio personalizado de 1 a 100 caracteres, sin otro premio en esa ronda.');
      prizes.push({prize: row.prize, prizeItem: item, customPrize});
    }
    Object.assign(game, {totalRounds: count, prizes}, prizes[0]);
    return true;
  }
  if (msg.type === 'bingo-mode') {
    if (!host || game.phase !== 'waiting') return;
    if (!['pattern','classic'].includes(msg.mode)) return fail('Elige Bingo clásico o figura personalizada.');
    game.mode = msg.mode;
    return true;
  }
  if (msg.type === 'bingo-pattern') {
    if (!host || game.phase !== 'waiting' || game.mode === 'classic') return;
    if (!validPattern(msg.pattern)) return fail('Selecciona al menos una casilla, además del centro libre, para la figura.');
    game.pattern = [...msg.pattern].sort((a, b) => a - b);
    return true;
  }
  if (msg.type === 'bingo-start') {
    if (!host || game.phase !== 'waiting') return;
    const players = [...room.members.values()].filter(p => !p.disconnectedUntil);
    if (players.length < 2) return fail('Se necesitan al menos dos participantes para repartir los cartones.');
    if (game.mode !== 'classic' && !validPattern(game.pattern)) return fail('Primero elige una figura válida.');
    const used = new Set(), cards = {};
    for (const player of players) {
      const ticket=uniqueTicket(player,used,rng);
      if (!ticket) return fail('No se pudieron repartir los cartones. Vuelve a intentarlo.');
      used.add(ticket.card.join(','));
      cards[player.id]=ticket;
    }
    game.cards = cards;
    game.deck = shuffle(Array.from({ length: 75 }, (_, i) => i + 1), rng);
    game.phase = 'playing';
    return true;
  }
  if (msg.type === 'bingo-draw') {
    if (!host || game.phase !== 'playing' || game.deadline || !game.deck.length) return;
    game.pending = game.deck.shift();
    game.deadline = now + 1800;
    return true;
  }
  if (msg.type === 'bingo-mark') {
    const own = game.cards[member.id], cell = msg.cell;
    if (game.phase !== 'playing' || !own || !Number.isInteger(cell) || cell < 0 || cell > 24 || cell === FREE) return;
    if (!game.called.includes(own.card[cell])) return fail('Ese número todavía no ha salido.');
    own.marks = own.marks.includes(cell) ? own.marks.filter(i => i !== cell) : [...own.marks, cell];
    return true;
  }
  if (msg.type === 'bingo-claim') {
    if (!canBingo(game, member.id)) return fail(game.mode === 'classic' ? 'Completa y marca una fila, columna o diagonal con números que ya hayan salido.' : 'Completa y marca la figura con números que ya hayan salido antes de cantar bingo.');
    game.winner = { id: member.id, name: member.name, avatar: member.avatar,
      pattern: [...completedPattern(game,game.cards[member.id])], card: [...game.cards[member.id].card], marks: [...game.cards[member.id].marks] };
    game.nearby = closestCards(room, member.id);
    let roster=Object.entries(game.cards);
    // The payment bridge accepts up to 20 accounts. Keep the winner and current
    // participants if turnover has produced more historical tickets in this round.
    if (roster.length>20) roster=[roster.find(([id])=>id===member.id),
      ...roster.filter(([id])=>id!==member.id).sort((a,b)=>Number(room.members.has(b[0]))-Number(room.members.has(a[0])))].slice(0,20);
    game.result = roster.map(([id, ticket]) => ({ id,
      discordId: ticket.discordId, score: Number(id === member.id) }));
    game.phase = 'finished';
    if ((game.roundIndex ?? 1) >= (game.totalRounds ?? 1)) game.closesAt = now + 180_000;
    game.pending = game.deadline = null;
    return true;
  }
  if (['bingo-next','bingo-reset'].includes(msg.type) && host && game.phase === 'finished') {
    if ((game.roundIndex ?? 1) >= (game.totalRounds ?? 1)) return fail('La partida de Bingo ha terminado.');
    room.bingo = createBingo(game.pattern, {mode: game.mode, totalRounds: game.totalRounds, prize: game.prize, prizeItem: game.prizeItem, roundIndex: (game.roundIndex ?? 1) + 1});
    if (game.prizes) {
      room.bingo.prizes = game.prizes;
      Object.assign(room.bingo, game.prizes[room.bingo.roundIndex - 1]);
    }
    room.bingo.previousWinners = [...(game.previousWinners ?? []), ...(game.winner ? [roundResult(game)] : [])];
    return true;
  }
}
