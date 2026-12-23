// One programme, independent of the browser that started it. Times are in seconds.
export function programme() {
  return { queue: [], playing: false, at: 0, position: 0, revision: 0 };
}

export function sync(state, now) {
  if (!state.playing) return;
  state.position += Math.max(0, now - state.at) / 1000;
  state.at = now;
  while (state.queue.length && state.position >= state.queue[0].duration) {
    state.position -= state.queue.shift().duration;
    state.revision++;
  }
  if (!state.queue.length) {
    state.playing = false;
    state.position = 0;
  }
}

export function control(state, action, now) {
  sync(state, now);
  if (!action || action.revision !== state.revision) return false;
  const { type, id, position } = action;
  const index = state.queue.findIndex(item => item.id === id);
  const current = state.queue[0];
  if (!current) return false;
  switch (type) {
    case 'play': state.playing = true; break;
    case 'pause': state.playing = false; break;
    case 'seek':
      if (!Number.isFinite(position) || position < 0 || position >= current.duration) return false;
      state.position = position;
      break;
    case 'next':
      state.queue.shift();
      state.position = 0;
      if (!state.queue.length) state.playing = false;
      break;
    case 'select':
      if (index < 0) return false;
      state.queue.unshift(...state.queue.splice(index, 1));
      state.position = 0;
      state.playing = true;
      break;
    case 'up':
    case 'down': {
      const to = index + (type === 'up' ? -1 : 1);
      if (index < 1 || to < 1 || to >= state.queue.length) return false;
      state.queue.splice(to, 0, ...state.queue.splice(index, 1));
      break;
    }
    case 'remove':
      if (index < 0) return false;
      state.queue.splice(index, 1);
      if (!index) { state.position = 0; state.playing = false; }
      break;
    case 'end':
      state.queue = [];
      state.position = 0;
      state.playing = false;
      break;
    default: return false;
  }
  state.at = now;
  state.revision++;
  return true;
}
