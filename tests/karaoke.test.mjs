import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { roomCapacity, roomSummary } from '../src/game-rooms.js';

const clock = runInNewContext(readFileSync(new URL('../public/karaoke-clock.js', import.meta.url), 'utf8') + '\nroomClock');

test('karaoke: 20 en ambos modos, plazas reservadas y otros juegos sin cambios', () => {
  for (const contest of [undefined, {phase:'songs'}]) {
    const members = new Map();
    const room = { members, contest };
    for (let id = 0; id < 20; id++) members.set(id, { id });
    assert.equal(roomCapacity(room), 20);
    assert.equal(roomSummary(room).available, false);
    members.get(19).disconnectedUntil = Date.now() + 5000;
    assert.equal(roomSummary(room).available, false);
    members.delete(19);
    assert.equal(roomSummary(room).available, true);
  }
  for (const mode of ['top', 'drawing', 'stitch']) assert.equal(roomCapacity({[mode]:{}}), 10);
  assert.equal(roomCapacity({thinkie:{}}), 20);
});

test('20 relojes con desfases, latencia variable, asimetría y muestras tardías', () => {
  const playback = { at: 100000, position: 12, playing: true };
  for (let i = 0; i < 20; i++) {
    const skew = (i - 10) * 6200;
    let samples = [];
    for (const [out, back] of [[400,1500],[15+i,18+2*i],[800,1100],[75,265],[150,5100]]) {
      samples = clock.sample(samples, 100000 + skew, 100000 + out, 100000 + skew + out + back);
    }
    assert.equal(samples.length, 4);
    const now = 120000 + skew + clock.offset(samples);
    assert.ok(Math.abs(clock.position(playback, now) - 32) < .012);
    assert.equal(clock.position({...playback, playing:false}, now), 12);
  }
});

test('corrige una pausa de red sin repetir saltos por pequeñas fluctuaciones', () => {
  assert.equal(clock.shouldSeek(3, true, 500), true);
  assert.equal(clock.shouldSeek(.5, true, 500), false);
  assert.equal(clock.shouldSeek(.5, true, 3000), true);
  assert.equal(clock.shouldSeek(.12, true, 8000), false);
  assert.equal(clock.shouldSeek(.23, false, 100), true);
});
