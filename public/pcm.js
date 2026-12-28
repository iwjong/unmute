// At 16 kHz each 100 ms block is 3200 bytes.
class MonoPCM extends AudioWorkletProcessor {
  samples = new Int16Array(1600);
  position = 0;
  process(inputs) {
    for (const value of inputs[0]?.[0] ?? []) {
      this.samples[this.position++] = Math.round(Math.max(-1, Math.min(1, value)) * 32767);
      if (this.position === this.samples.length) {
        this.port.postMessage(this.samples.buffer, [this.samples.buffer]);
        this.samples = new Int16Array(1600);
        this.position = 0;
      }
    }
    return true;
  }
}
registerProcessor('mono-pcm', MonoPCM);
