export function scoring(members) {
  return { players: Object.fromEntries(members.map(({ id, discordId, name, avatar }) => [id, { discordId, name, avatar }])), votes: {} };
}

export function vote(score, voter, entry, author, value) {
  if (!score || score.result || voter === author || !Object.hasOwn(score.players, voter) ||
      !Object.hasOwn(score.players, author) || typeof entry !== 'string' || !entry ||
      Object.hasOwn(Object.prototype, entry) ||
      !(typeof value === 'boolean' || (entry === author && Number.isInteger(value) && value >= 1 && value <= 10))) return false;
  (score.votes[entry] ??= {})[voter] = value;
  return true;
}

export function finishScore(score, entrants, votesFor) {
  if (!score || score.result) return;
  score.result = [...new Set(entrants)].filter(id => score.players[id]).map(id => ({
    id, ...score.players[id], score: votesFor(id).reduce((sum, value) => sum + value, 0)
  })).sort((a, b) => b.score - a.score);
}

export function publicResult(score) {
  if (!score?.result) return;
  return score.result.map(({ id, name, avatar, score: points }) => ({ id, name, avatar, score: points }));
}

export function countLikes(score, entries, author) {
  return entries.filter(entry => entry.author === author)
    .flatMap(entry => Object.values(score.votes[entry.key] ?? {}))
    .filter(value => value === true).map(() => 1);
}

export function createKaraokeContest() {
  return { phase: 'songs', songs: {}, performances: [], scores: null };
}

const preparationMs = 15000;
const selectionMs = 3200;

export function karaokeMicAllowed(game, id) {
  return !game || game.phase === 'songs' ||
    (['preparing', 'singing'].includes(game.phase) && game.singer === id);
}

function stopKaraokeMics(room) {
  for (const member of room.members.values()) member.mic = false;
}

function startSinging(room, now) {
  room.contest.phase = 'singing';
  room.contest.deadline = null;
  room.contest.remaining = null;
  room.playback = { position: 0, at: now, playing: true };
}

function nextSong(room, now) {
  const game = room.contest;
  stopKaraokeMics(room);
  game.ratingKey = null;
  game.remaining = null;
  const performance = game.performances.find(entry => entry.done === undefined && room.members.has(entry.id));
  if (!performance) {
    room.current = room.playback = null;
    game.singer = null;
    finishKaraoke(room);
    return;
  }
  room.current = { key: crypto.randomUUID(), video: performance.video, addedBy: game.scores.players[performance.id].name };
  room.playback = { position: 0, at: now, playing: false };
  game.singer = performance.id;
  game.phase = 'preparing';
  game.deadline = now + preparationMs;
}

function finishKaraoke(room) {
  const game = room.contest;
  game.phase = 'finished';
  game.deadline = null;
  finishScore(game.scores, game.performances.filter(entry => entry.done).map(entry => entry.id),
    id => Object.values(game.scores.votes[id] ?? {}));
}

export function expireKaraoke(room, now) {
  const game = room.contest;
  if (!game) return;
  if (['preparing', 'singing'].includes(game.phase) && !room.members.has(game.singer)) {
    nextSong(room, now);
  } else if (game.phase === 'rating' && allRatingsReceived(room)) {
    if (game.ratingKey) nextSong(room, now);
    else finishKaraoke(room);
  } else if (game.deadline && now >= game.deadline) {
    if (game.phase === 'selecting') nextSong(room, now);
    else if (game.phase === 'preparing') startSinging(room, now);
    else if (game.phase === 'rating' && !game.ratingKey) finishKaraoke(room);
    else return;
  } else return;
  return true;
}

function ratingTargets(game) {
  return game.ratingKey ? [game.singer] : game.performances.filter(entry => entry.done).map(entry => entry.id);
}

function ratingVoters(room, target) {
  const game = room.contest;
  return Object.keys(game.scores.players).filter(id =>
    id !== target && room.members.has(id) && !room.members.get(id).disconnectedUntil &&
    (game.ratingKey || game.performances.some(entry => entry.id === id && entry.done)));
}

function allRatingsReceived(room) {
  return ratingTargets(room.contest).every(target =>
    ratingVoters(room, target).every(voter => room.contest.scores.votes[target]?.[voter] !== undefined));
}

export function karaokeInput(room, member, msg, now, fail) {
  const game = room.contest;
  const host = member.id === room.host;
  if (game.phase === 'songs') {
    if (msg.type === 'contest-song' && !game.songs[member.id]) {
      if (typeof msg.video !== 'string' || !/^[\w-]{11}$/.test(msg.video)) return fail('Enlace de YouTube inválido.');
      game.songs[member.id] = msg.video;
      return true;
    }
    if (msg.type !== 'contest-start' || !host) return;
    const players = [...room.members.values()].filter(player => !player.disconnectedUntil);
    if (players.length < 2 || players.some(player => !game.songs[player.id])) {
      return fail('Se necesitan al menos dos personas y un enlace de cada jugador.');
    }
    // A random cycle gives everyone a different player's song.
    for (let index = players.length - 1; index > 0; index--) {
      const other = Math.floor(Math.random() * (index + 1));
      [players[index], players[other]] = [players[other], players[index]];
    }
    game.scores = scoring(players);
    game.performances = players.map((player, index) => ({
      id: player.id, video: game.songs[players[(index + 1) % players.length].id]
    }));
    stopKaraokeMics(room);
    game.phase = 'selecting';
    game.deadline = now + selectionMs;
    return true;
  }
  if (expireKaraoke(room, now)) return true;
  if (game.phase === 'preparing' && host) {
    if (msg.type === 'contest-begin') startSinging(room, now);
    else if (msg.type === 'contest-pause' && game.deadline) {
      game.remaining = game.deadline - now;
      game.deadline = null;
    } else if (msg.type === 'contest-resume' && game.remaining !== null) {
      game.deadline = now + game.remaining;
      game.remaining = null;
    } else return;
    return true;
  }
  if (game.phase === 'singing') {
    if (msg.type === 'playback' && host && msg.key === room.current?.key && Number.isFinite(msg.position) && typeof msg.playing === 'boolean') {
      room.playback = { position: Math.max(0, Math.min(43200, msg.position)), at: now, playing: msg.playing };
      return true;
    }
    if (msg.key !== room.current?.key) return;
    if (msg.type === 'skip' && (host || room.sharedVideoControls === true)) {
      const performance = game.performances.find(entry => entry.id === game.singer);
      performance.done = false;
      nextSong(room, now);
      return true;
    }
    if (msg.type !== 'ended' || (!host && member.id !== game.singer)) return;
    const performance = game.performances.find(entry => entry.id === game.singer);
    performance.done = true;
    game.ratingKey = room.current.key;
    game.phase = 'rating';
    game.deadline = null;
    stopKaraokeMics(room);
    room.current = room.playback = null;
    if (allRatingsReceived(room)) nextSong(room, now);
    return true;
  }
  if (game.phase !== 'rating' || msg.type !== 'contest-rate') return;
  const target = msg.target;
  if ((game.ratingKey && game.ratingKey !== msg.key) || !ratingTargets(game).includes(target) ||
      !ratingVoters(room, target).includes(member.id) || game.scores.votes[target]?.[member.id] !== undefined ||
      !Number.isInteger(msg.value) || msg.value < 1 || msg.value > 10) return;
  vote(game.scores, member.id, target, target, msg.value);
  if (allRatingsReceived(room)) {
    if (game.ratingKey) nextSong(room, now);
    else finishKaraoke(room);
  }
  return true;
}

export function karaokeView(room, id) {
  const game = room.contest;
  const online = [...room.members.values()].filter(player => !player.disconnectedUntil);
  const targets = game.phase === 'rating' ? ratingTargets(game) : [];
  const currentVoters = game.ratingKey ? ratingVoters(room, game.singer) : [];
  return {
    phase: game.phase, singer: game.scores?.players[game.singer]?.name, singerId: game.singer,
    deadline: game.deadline, remaining: game.remaining,
    candidates: game.phase === 'selecting' ? Object.values(game.scores.players).map(player => player.name).sort() : undefined,
    canStart: game.phase === 'songs' && online.length >= 2 && online.every(player => game.songs[player.id]),
    ratingKey: game.ratingKey,
    votesNeeded: currentVoters.length,
    votesReceived: currentVoters.filter(voter => game.scores.votes[game.singer]?.[voter] !== undefined).length,
    ready: Boolean(game.songs[id]), readyCount: online.filter(player => game.songs[player.id]).length, onlineCount: online.length,
    targets: targets.filter(target => ratingVoters(room, target).includes(id))
      .map(target => ({ id: target, name: game.scores.players[target].name, value: game.scores.votes[target]?.[id] })),
    result: publicResult(game.scores)
  };
}
