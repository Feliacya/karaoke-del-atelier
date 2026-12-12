import { appendStroke, changeDrawingHistory, drawingHistory, strokeId, validatedStroke, visibleStrokes } from './game-rooms.js';

export const roundTimes = [30, 60, 90, 120, 180];
const phase = round => round === 0 ? 'prompt' : round % 2 ? 'draw' : 'guess';
const draftKey = (round, id) => 'telephone:' + round + ':' + id;

function bookIndex(game, id) {
  const index = game.players.findIndex(player => player.id === id);
  return (index - game.round % game.players.length + game.players.length) % game.players.length;
}

export function advanceTelephone(room, now, kv) {
  const game = room.drawing?.telephone;
  if (!game?.deadline) return false;
  const everyoneDone = game.players.every(({ id }) => !room.members.has(id) || game.done.includes(id));
  if (now < game.deadline && !everyoneDone) return false;
  if (phase(game.round) === 'draw') {
    for (const { id } of game.players) {
      if (!game.done.includes(id)) saveTurn(game, id, 'draw', null, kv);
    }
  }
  game.round++;
  game.done = [];
  game.deadline = game.round < game.rounds ? now + room.drawing.seconds * 1000 : null;
  return true;
}

export function telephoneView(room, id, kv) {
  const { telephone: game, seconds } = room.drawing;
  if (!game) return { phase: 'waiting', seconds };
  if (!game.deadline) {
    const count = game.players.length * game.rounds;
    const finished = game.reveal >= count;
    const displayed = Math.min(game.reveal, count - 1);
    const book = Math.floor(displayed / game.rounds);
    const index = displayed % game.rounds;
    const entries = Array.from({ length: index + 1 }, (_, step) => {
      const entry = game.books[book][step];
      return {
        author: game.players[(book + step) % game.players.length].name,
        kind: phase(step), text: entry?.text, strokes: entry?.key ? visibleStrokes(kv.get(entry.key)) : undefined
      };
    });
    return {
      phase: finished ? 'finished' : 'reveal', index: game.reveal, book: book + 1, books: game.players.length,
      step: index + 1, steps: game.rounds, owner: game.players[book].name, entries
    };
  }

  const mode = phase(game.round);
  const book = game.books[bookIndex(game, id)];
  const previous = book[game.round - 1];
  return {
    phase: mode, round: game.round, rounds: game.rounds, deadline: game.deadline,
    done: game.done.includes(id), ready: game.done.length, players: game.players.length,
    prompt: mode === 'draw' ? previous?.text : undefined,
    reference: mode === 'guess' && previous?.key ? visibleStrokes(kv.get(previous.key)) : undefined,
    draft: mode === 'draw' ? visibleStrokes(kv.get(draftKey(game.round, id))) : undefined,
    history: mode === 'draw' ? drawingHistory(kv.get(draftKey(game.round, id)) ?? [], id) : undefined,
    version: mode === 'draw' ? game.versions[draftKey(game.round, id)] ?? 0 : undefined
  };
}

export function telephoneInput(room, member, msg, kv, now, fail, reply) {
  const drawing = room.drawing;
  const game = drawing.telephone;
  if (msg.type === 'telephone-start' && !game && room.host === member.id) {
    const players = [...room.members.values()].filter(player => !player.disconnectedUntil)
      .map(({ id, name }) => ({ id, name }));
    if (players.length < 2) return fail('Se necesitan al menos dos personas para empezar.');
    // Anyone offline at the start may reconnect to other rooms, but has no turn in this game.
    for (const id of room.members.keys()) {
      if (!players.some(player => player.id === id)) room.members.delete(id);
    }
    drawing.telephone = {
      players, books: players.map(() => []), round: 0, rounds: Math.max(3, players.length),
      done: [], versions: {}, deadline: now + drawing.seconds * 1000, reveal: 0
    };
    return true;
  }
  if (!game) return;
  if (!game.deadline) {
    if (msg.type !== 'telephone-next' || room.host !== member.id || msg.index !== game.reveal ||
        game.reveal >= game.players.length * game.rounds) return;
    game.reveal++;
    return true;
  }
  if (advanceTelephone(room, now, kv)) return true;
  if (msg.round !== game.round || game.done.includes(member.id)) return;
  const mode = phase(game.round);
  const key = draftKey(game.round, member.id);
  if (mode === 'draw' && msg.type === 'draw-clear') {
    const version = (game.versions[key] ?? 0) + 1;
    game.versions[key] = version;
    kv.delete(key);
    reply({ type: 'draw-reset', version });
    return true;
  }
  if (mode === 'draw' && ['draw-stroke', 'draw-undo', 'draw-redo'].includes(msg.type)) {
    if (msg.version !== (game.versions[key] ?? 0)) return;
    const strokes = kv.get(key) ?? [];
    if (msg.type !== 'draw-stroke') {
      if (!changeDrawingHistory(strokes, member.id, msg.type)) return;
      kv.put(key, strokes);
      reply({ type: 'draw-history', version: msg.version, strokes: visibleStrokes(strokes),
        ...drawingHistory(strokes, member.id) });
      return;
    }
    if (strokes.length >= 2100 && !strokes.some(stroke => stroke.undone)) {
      return fail('El dibujo alcanzó el límite. Puedes entregarlo o limpiar el lienzo.');
    }
    const stroke = validatedStroke(msg);
    if (!stroke) return;
    appendStroke(strokes, member.id, msg, stroke);
    kv.put(key, strokes);
    reply({ type: 'draw-stroke', version: msg.version, stroke, strokeId: strokeId(msg.strokeId),
      ...drawingHistory(strokes, member.id) });
    return;
  }
  if (msg.type !== 'telephone-submit') return;
  if (!saveTurn(game, member.id, mode, msg.text, kv)) {
    return fail(mode === 'draw' ? 'Dibuja algo antes de entregar.' : 'Escribe una frase de hasta 160 caracteres.');
  }
  advanceTelephone(room, now, kv);
  return true;
}

function saveTurn(game, id, mode, text, kv) {
  const book = game.books[bookIndex(game, id)];
  if (mode === 'draw') {
    const key = draftKey(game.round, id);
    if (!visibleStrokes(kv.get(key)).length) return false;
    book[game.round] = { key };
  } else {
    const value = typeof text === 'string' ? text.trim() : '';
    if (!value || value.length > 160) return false;
    book[game.round] = { text: value };
  }
  game.done.push(id);
  return true;
}
