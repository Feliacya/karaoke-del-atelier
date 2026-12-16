import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

for (const sampleRate of [44100, 48000]) {
  test('sensibilidad, pausas y sonido sin filtro a ' + sampleRate + ' Hz', () => {
    let Gate;
    runInNewContext(readFileSync(new URL('../public/mic-gate.js', import.meta.url), 'utf8'), {
      sampleRate, AudioWorkletProcessor: class {}, registerProcessor(name, processor) { Gate = processor; }
    });
    const gate = new Gate();
    function pass(level, sensitivity, seconds) {
      const input = new Float32Array(128).fill(level);
      const output = new Float32Array(128);
      for (let frame = 0; frame < seconds * sampleRate; frame += 128) {
        gate.process([[input]], [[output]], { sensitivity: [sensitivity] });
      }
      return output[127];
    }
    assert.equal(pass(.002, 40, .1), 0);
    assert.ok(pass(.002, 80, .05) > .0019);
    assert.ok(pass(.2, 40, .05) > .199);
    assert.ok(pass(.002, 40, .1) > .0019);
    assert.ok(pass(.002, 40, .6) < .000001);
    assert.equal(pass(.00001, 100, .01), Math.fround(.00001));
  });
}
