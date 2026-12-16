// The input is downmixed to mono before the user's send gain and pitch effects.
class MicGate extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'sensitivity', defaultValue: 100, minValue: 0, maxValue: 100, automationRate: 'k-rate' }];
  }

  constructor() {
    super();
    this.level = 0;
    this.hold = 0;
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
      this.hold = 0;
      return true;
    }

    // From -20 to nearly -70 dBFS. Hold between syllables to avoid chatter.
    const threshold = 10 ** ((-20 - sensitivity * .5) / 20);
    let peak = 0;
    for (let i = 0; i < input.length; i++) peak = Math.max(peak, Math.abs(input[i]));
    if (peak >= threshold) this.hold = .18 * sampleRate;
    const target = this.hold > 0 ? 1 : 0;
    this.hold = Math.max(0, this.hold - input.length);
    const speed = target ? this.attack : this.release;
    for (let i = 0; i < input.length; i++) {
      this.level += (target - this.level) * speed;
      output[i] = input[i] * this.level;
    }
    return true;
  }
}
registerProcessor('mic-gate', MicGate);
