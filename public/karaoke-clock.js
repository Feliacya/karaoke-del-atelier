'use strict';

// Prefer a low round-trip sample so delayed messages do not move everyone's timeline.
const roomClock = {
  sample(previous, sent, server, now) {
    const delay = now - sent;
    if (!Number.isFinite(delay) || !Number.isFinite(server) || delay < 0 || delay >= 5000) return previous;
    return [...previous.slice(-4), { delay, offset: server - (sent + now) / 2 }];
  },
  offset(samples) {
    return samples.reduce((best, sample) => sample.delay < best.delay ? sample : best).offset;
  },
  position(playback, now) {
    return playback.position + (playback.playing ? Math.max(0, (now - playback.at) / 1000) : 0);
  },
  shouldSeek(drift, playing, elapsed) {
    return playing ? drift > 2 || (drift > .35 && elapsed > 2500) : drift > .18;
  }
};
