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
        gate.process([[input]], [[output]], { sensitivity: [sensitivity], holdMs: [180] });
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

test('filtra un pico aislado, conserva notas suaves y respeta el cierre configurable', () => {
  let Gate;
  runInNewContext(readFileSync(new URL('../public/mic-gate.js', import.meta.url), 'utf8'), {
    sampleRate: 48000, AudioWorkletProcessor: class {}, registerProcessor(name, processor) { Gate = processor; }
  });
  function sequence(holdMs) {
    const gate = new Gate();
    const input = new Float32Array(128);
    const output = new Float32Array(128);
    function render(blocks) {
      for (let i = 0; i < blocks; i++) {
        gate.process([[input]], [[output]], { sensitivity: [40], holdMs: [holdMs] });
      }
      return output[127];
    }
    input[0] = 1;
    render(1);
    assert.equal(Math.max(...output), 0);
    input.fill(.03);
    assert.ok(render(20) > .029);
    input.fill(.006);
    assert.ok(render(400) > .0059);
    input.fill(.001);
    return render(100);
  }
  assert.ok(sequence(0) < .00001);
  assert.ok(sequence(500) > .00099);
});
