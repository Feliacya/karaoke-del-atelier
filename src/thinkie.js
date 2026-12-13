import bank from './thinkie-bank.json';

export const thinkieCapacity = 20;
export const thinkieHostGrace = 60_000;
const roundSize = 5;
const rounds = 5;
const prepMs = 1700;
const revealMs = 1800;
const boardMs = 3200;
const scoresMs = 5900;

function shuffle(items) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const difficultyPools = Array.from({ length: rounds }, (_, level) =>
  bank.filter(question => question.difficulty === level + 1));

function questionSet() {
  return difficultyPools.flatMap(pool => shuffle(pool).slice(0, roundSize).map(question => {
    const permutations = shuffle([0, 1, 2, 3]);
    return { ...question, answers: permutations.map(index => question.answers[index]),
      correct: permutations.indexOf(question.correct) };
  }));
}

function standings(game) {
  return Object.values(game.players).sort((a, b) => b.eliminated - a.eliminated ||
    b.score - a.score || b.correct - a.correct || a.time - b.time || a.seat - b.seat);
}

function activePlayers(game) {
  return Object.values(game.players).filter(player => player.eliminated === rounds);
}

function phase(game, name, now, duration) {
  game.phase = name;
  game.deadline = duration ? now + duration : null;
}

function prepare(game, now) {
  game.answers = {};
  for (const player of activePlayers(game)) delete player.hiddenOptions;
  game.questionToken = crypto.randomUUID();
  phase(game, 'category', now, prepMs);
}

function finishQuestion(game, now) {
  const question = game.questions[game.index];
  game.counts = [0, 0, 0, 0];
  let firstCorrect = true;
  // Entries are inserted by the room in the order answers reach the server.
  for (const [id, answer] of Object.entries(game.answers)) {
    const player = game.players[id];
    game.counts[answer.choice]++;
    player.time += answer.elapsed;
    player.roundTime += answer.elapsed;
    if (answer.choice !== question.correct) continue;
    const timeBonus = Math.round(4 * Math.min(1, (question.seconds * 1000 - answer.elapsed) /
      Math.max(1, (question.seconds - 1) * 1000)));
    answer.points = 5 + timeBonus + Number(firstCorrect);
    firstCorrect = false;
    player.score += answer.points;
    player.roundScore += answer.points;
    player.correct++;
  }
  for (const player of activePlayers(game)) {
    if (!game.answers[player.id]) {
      player.time += question.seconds * 1000;
      player.roundTime += question.seconds * 1000;
    }
  }
  phase(game, 'reveal', now, revealMs);
}

function finishRound(game, now) {
  const round = 1 + Math.floor(game.index / roundSize);
  const ranked = activePlayers(game);
  const top = [...ranked].sort((a, b) => b.roundScore - a.roundScore || a.roundTime - b.roundTime || a.seat - b.seat)
    .slice(0, 3).map(player => ({ id: player.id, name: player.name, avatar: player.avatar, points: player.roundScore }));
  const winner = top[0]?.points ? top[0] : null;
  if (winner) game.players[winner.id].score += 5;
  const eliminated = [];
  if (round < rounds && game.canEliminate && ranked.length > 2) {
    const last = standings(game).filter(player => player.eliminated === rounds).at(-1);
    last.eliminated = round;
    eliminated.push(last.name);
  }
  for (const player of ranked) {
    player.roundScore = 0;
    player.roundTime = 0;
  }
  game.summary = { winner, top, eliminated };
  phase(game, 'round-summary', now, scoresMs);
}

export function advanceThinkie(room, now) {
  const game = room.thinkie;
  if (!game?.deadline) return;
  if (game.phase === 'question') {
    const online = activePlayers(game).filter(player => room.members.has(player.id) && !room.members.get(player.id).disconnectedUntil);
    if (now >= game.deadline || (online.length && online.every(player => game.answers[player.id]))) finishQuestion(game, now);
    return;
  }
  if (now < game.deadline) return;
  switch (game.phase) {
    case 'countdown': phase(game, 'on-air', now, 1000); break;
    case 'on-air': prepare(game, now); break;
    case 'category':
      game.startsAt = now;
      phase(game, 'question', now, game.questions[game.index].seconds * 1000);
      break;
    case 'reveal': phase(game, 'positions', now, boardMs); break;
    case 'positions':
      if ((game.index + 1) % roundSize === 0) finishRound(game, now);
      else { game.index++; prepare(game, now); }
      break;
    case 'round-summary':
      game.index++;
      if (game.index < game.questions.length) prepare(game, now);
      else {
        game.result = standings(game);
        game.winner = game.result[0]?.id;
        phase(game, 'finished', now);
      }
      break;
  }
}

export function thinkieInput(room, member, message, now) {
  const game = room.thinkie;
  if (message.type === 'thinkie-start' && game.phase === 'waiting' && room.host === member.id) {
    const online = [...room.members.values()].filter(player => !player.disconnectedUntil);
    const players = Object.fromEntries(online.map((player, seat) => [player.id, {
      id: player.id, name: player.name, avatar: player.avatar, discordId: player.discordId, seat,
      eliminated: rounds, score: 0, roundScore: 0, roundTime: 0, correct: 0, time: 0, help: {},
    }]));
    const matchCode = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(9))))
      .replaceAll('+', '-').replaceAll('/', '_');
    room.thinkie = { phase: 'countdown', matchCode, deadline: now + 2400, index: 0, questions: questionSet(),
      players, answers: {}, canEliminate: online.length >= 6 };
    return true;
  }
  if (message.type === 'thinkie-replay' && game.phase === 'finished') {
    room.thinkie = { phase: 'waiting' };
    return true;
  }
  const player = game.players?.[member.id];
  if (game.phase !== 'question' || game.deadline <= now || !player || player.eliminated !== rounds ||
      game.answers[member.id] || message.token !== game.questionToken) return false;
  const question = game.questions[game.index];
  if (message.type === 'thinkie-answer' && Number.isInteger(message.choice) && message.choice >= 0 &&
      message.choice < 4 && !player.hiddenOptions?.includes(message.choice)) {
    game.answers[member.id] = { choice: message.choice, elapsed: Math.max(0, now - game.startsAt), points: 0 };
    return true;
  }
  if (message.type !== 'thinkie-help' || !['half', 'call', 'audience'].includes(message.help) || player.help[message.help]) {
    return false;
  }
  player.help[message.help] = game.questionToken;
  if (message.help === 'half') {
    player.hiddenOptions = shuffle([0, 1, 2, 3].filter(index => index !== question.correct)).slice(0, 2);
  }
  return true;
}

export function thinkieView(room, id, now) {
  const game = room.thinkie;
  const base = { type: 'thinkie-state', phase: game.phase, deadline: game.deadline, now, self: id };
  if (!game.players) return base;
  const player = game.players[id];
  const ordered = standings(game);
  const players = ordered.map(({ help, hiddenOptions, roundScore, roundTime, discordId, ...entry }) => entry);
  if (game.phase === 'finished') return { ...base, players };
  if (['countdown', 'on-air'].includes(game.phase)) return { ...base, players };
  const question = game.questions[game.index];
  const { category, categoryCode, categoryDescription, text, answers, seconds, correct } = question;
  const shown = game.phase !== 'category';
  const revealed = ['reveal', 'positions'].includes(game.phase);
  const ownAnswer = game.answers[id];
  const help = player?.help ?? {};
  return { ...base, players, round: 1 + Math.floor(game.index / roundSize), position: 1 + game.index % roundSize,
    index: game.index, token: game.questionToken, category, categoryCode, categoryDescription,
    text: shown ? text : undefined, answers: shown ? answers : undefined, seconds,
    canAnswer: game.phase === 'question' && player?.eliminated === rounds && !ownAnswer,
    active: activePlayers(game).length, answered: Object.keys(game.answers).length,
    ownAnswer: ownAnswer && { choice: ownAnswer.choice, points: revealed ? ownAnswer.points : undefined },
    used: Object.keys(help), hiddenOptions: help.half === game.questionToken ? player.hiddenOptions : [],
    call: help.call === game.questionToken ? correct : undefined,
    audience: help.audience === game.questionToken ? [0, 1, 2, 3].map(index =>
      Object.values(game.answers).filter(answer => answer.choice === index).length) : undefined,
    correct: revealed ? correct : undefined, counts: revealed ? game.counts : undefined,
    summary: game.phase === 'round-summary' ? game.summary : undefined,
  };
}
