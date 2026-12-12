export function scoring(members) {
  return { players: Object.fromEntries(members.map(({ id, discordId, name, avatar }) => [id, { discordId, name, avatar }])), votes: {} };
}

export function vote(score, voter, entry, author, value) {
  if (!score || score.result || voter === author || !score.players[voter]) return false;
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

function nextSong(room, now) {
  const game = room.contest;
  for (const member of room.members.values()) member.mic = false;
  const performance = game.performances.find(entry => entry.done === undefined && room.members.has(entry.id));
  if (!performance) {
    room.current = room.playback = null;
    game.phase = 'rating';
    game.deadline = now + 120000;
    return;
  }
  room.current = { key: crypto.randomUUID(), video: performance.video, addedBy: game.scores.players[performance.id].name };
  room.playback = { position: 0, at: now, playing: true };
  game.singer = performance.id;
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
  if (game?.phase === 'singing' && !room.members.has(game.singer)) {
    nextSong(room, now);
  } else if (game?.deadline && now >= game.deadline) finishKaraoke(room);
}

function allRatingsReceived(room) {
  const game = room.contest;
  const eligible = game.performances.filter(entry => entry.done).map(entry => entry.id);
  return eligible.filter(id => room.members.get(id) && !room.members.get(id).disconnectedUntil)
    .every(voter => eligible.every(target => target === voter || game.scores.votes[target]?.[voter] !== undefined));
}

export function karaokeInput(room, member, msg, now, fail) {
  const game = room.contest;
  const host = member.id === room.host;
  if (game.phase === 'songs') {
    if (msg.type === 'contest-song') {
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
    game.phase = 'singing';
    nextSong(room, now);
    return true;
  }
  if (game.phase === 'singing') {
    if (msg.type === 'playback' && host && msg.key === room.current?.key && Number.isFinite(msg.position) && typeof msg.playing === 'boolean') {
      room.playback = { position: Math.max(0, Math.min(43200, msg.position)), at: now, playing: msg.playing };
      return true;
    }
    if (!['skip', 'ended', 'contest-finish-song'].includes(msg.type) ||
        !(host || (msg.type === 'contest-finish-song' && member.id === game.singer)) ||
        msg.key !== room.current?.key) return;
    const performance = game.performances.find(entry => entry.id === game.singer);
    performance.done = msg.type !== 'skip' && room.members.has(game.singer);
    nextSong(room, now);
    return true;
  }
  if (game.phase !== 'rating') return;
  if (expireKaraoke(room, now) || game.phase === 'finished') return true;
  const eligible = game.performances.filter(entry => entry.done).map(entry => entry.id);
  if (msg.type === 'contest-rate' && eligible.includes(msg.target) && eligible.includes(member.id) &&
      Number.isInteger(msg.value) && msg.value >= 1 && msg.value <= 10) {
    return vote(game.scores, member.id, msg.target, msg.target, msg.value);
  }
  if (msg.type === 'contest-close' && host) {
    if (!allRatingsReceived(room)) return fail('Espera a que todos puntúen o a que se cierre la votación.');
    finishKaraoke(room);
    return true;
  }
}

export function karaokeView(room, id) {
  const game = room.contest;
  return {
    phase: game.phase, singer: game.scores?.players[game.singer]?.name, singerId: game.singer,
    deadline: game.deadline,
    canClose: game.phase === 'rating' && allRatingsReceived(room),
    ready: Boolean(game.songs[id]), readyCount: Object.keys(game.songs).filter(key => room.members.has(key)).length,
    targets: game.phase === 'rating' ? game.performances.filter(entry => entry.done && entry.id !== id && game.performances.some(player => player.id === id && player.done))
      .map(entry => ({ id: entry.id, name: game.scores.players[entry.id].name, value: game.scores.votes[entry.id]?.[id] })) : [],
    result: publicResult(game.scores)
  };
}
