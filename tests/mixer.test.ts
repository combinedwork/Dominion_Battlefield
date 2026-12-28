import { afterEach, expect, it, vi } from 'vitest';
import { createBuffers, createMixer } from '../src/audio/mixer';

afterEach(() => vi.unstubAllGlobals());

// Browsers refuse a reverb made for another rate, which would leave the whole game silent.
it.each([44100, 48000, 96000])('sets up on a device running at %i Hz', (sampleRate) => {
  class FakeBuffer {
    sampleRate: number;
    constructor(o: { sampleRate: number }) { this.sampleRate = o.sampleRate; }
    copyToChannel(): void {}
  }
  vi.stubGlobal('AudioBuffer', FakeBuffer);
  let halls = 0;
  const node = (): object => {
    const self: object = new Proxy({}, { get: (_, key) => (key === 'connect' ? (to: object) => to : key === 'start' ? () => {} : { value: 0 }), set: () => true });
    return self;
  };
  const convolver = (): object => ({
    connect: (to: object) => to,
    set buffer(b: FakeBuffer) {
      if (b.sampleRate !== sampleRate) throw new Error(`reverb at ${b.sampleRate}`);
      halls++;
    },
  });
  const ctx = { sampleRate, destination: {}, createGain: node, createDynamicsCompressor: node, createBufferSource: node, createConvolver: convolver };
  createMixer(ctx as unknown as BaseAudioContext, createBuffers());
  expect(halls).toBe(2);
});
