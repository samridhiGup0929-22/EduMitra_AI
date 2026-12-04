class VoiceCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.chunkSize = options.processorOptions?.chunkSize || 4096;
    this.samples = new Float32Array(this.chunkSize);
    this.offset = 0;
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (!channel) return true;

    let inputOffset = 0;
    while (inputOffset < channel.length) {
      const count = Math.min(this.chunkSize - this.offset, channel.length - inputOffset);
      this.samples.set(channel.subarray(inputOffset, inputOffset + count), this.offset);
      inputOffset += count;
      this.offset += count;
      if (this.offset === this.chunkSize) {
        const pcm = new Int16Array(this.chunkSize);
        for (let index = 0; index < this.chunkSize; index += 1) {
          const sample = Math.max(-1, Math.min(1, this.samples[index]));
          pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
        }
        this.port.postMessage(pcm.buffer, [pcm.buffer]);
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor("voice-capture-processor", VoiceCaptureProcessor);
