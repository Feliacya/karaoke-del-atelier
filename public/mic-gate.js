// The input is downmixed to mono before the user's send gain and pitch effects.
class MicGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'sensitivity', defaultValue: 100, minValue: 0, maxValue: 100, automationRate: 'k-rate' },
      { name: 'holdMs', defaultValue: 300, minValue: 0, maxValue: 1000, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.level = 0;
    this.activeFrames = 0;
    this.quietFrames = Infinity;
    this.attack = 1 - Math.exp(-1 / (.002 * sampleRate));
    this.release = 1 - Math.exp(-1 / (.045 * sampleRate));
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0][0];
    if (!input) return true;
    const output = outputs[0][0];
    const sensitivity = parameters.sensitivity[0];
    if (sensitivity === 100) {
      output.set(input);
      this.level = 1;
      this.activeFrames = 0;
      this.quietFrames = Infinity;
      return true;
    }

    // From -20 to nearly -70 dBFS. Hold between syllables to avoid chatter.
    const threshold = 10 ** ((-20 - sensitivity * .5) / 20);
    // Reject isolated spikes. A lower closing threshold preserves fading notes.
    let energy = 0;
    for (let i = 0; i < input.length; i++) energy += input[i] * input[i];
    const rms = Math.sqrt(energy / input.length);
    const sustained = rms >= threshold * (this.level > .5 ? .45 : 1);
    this.activeFrames = sustained ? this.activeFrames + input.length : 0;
    const detected = this.activeFrames >= .006 * sampleRate;
    this.quietFrames = detected ? 0 : this.quietFrames + input.length;
    const holdFrames = parameters.holdMs[0] * sampleRate / 1000;
    const target = detected || this.quietFrames < holdFrames ? 1 : 0;
    const speed = target ? this.attack : this.release;
    for (let i = 0; i < input.length; i++) {
      this.level += (target - this.level) * speed;
      output[i] = input[i] * this.level;
    }
    return true;
  }
}
registerProcessor('mic-gate', MicGate);
