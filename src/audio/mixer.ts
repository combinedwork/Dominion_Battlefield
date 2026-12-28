import { Music } from './Music';
import { SoundStage } from './SoundStage';
import { RECIPES, renderReverb, renderSound } from './synth';
import type { SoundName } from './synth';

const RATE = 44100;

export type Buffers = Record<SoundName, AudioBuffer>;

const toBuffer = (channels: Float32Array<ArrayBuffer>[], sampleRate: number): AudioBuffer => {
  const b = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate });
  channels.forEach((c, i) => b.copyToChannel(c, i));
  return b;
};

/** Renders every effect. Takes a moment, so it belongs on the loading screen. */
export function createBuffers(): Buffers {
  const sounds = Object.keys(RECIPES).map((name) => [name, toBuffer([renderSound(name as SoundName, RATE)], RATE)]);
  return Object.fromEntries(sounds) as Buffers;
}

export interface Mixer {
  master: GainNode;
  music: GainNode;
  effects: GainNode;
  score: Music;
  stage: SoundStage;
  hum: GainNode;
}

/** Wires the desk: music and effects, each with its own fader, into a shared hall and a limiter. */
export function createMixer(ctx: BaseAudioContext, buffers: Buffers): Mixer {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -12;
  limiter.knee.value = 10;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  const master = ctx.createGain();
  limiter.connect(master).connect(ctx.destination);

  // Unlike other sounds, a reverb must have exactly the rate of the device: 48000 on most Macs, 44100 elsewhere.
  const echo = toBuffer(renderReverb(ctx.sampleRate, 3.4), ctx.sampleRate);
  const channel = (): { fader: GainNode; hall: ConvolverNode } => {
    const fader = ctx.createGain();
    const hall = ctx.createConvolver();
    hall.buffer = echo;
    hall.connect(fader);
    fader.connect(limiter);
    return { fader, hall };
  };
  const music = channel();
  const effects = channel();

  const hum = ctx.createGain();
  hum.gain.value = 0;
  const engine = ctx.createBufferSource();
  engine.buffer = buffers.hum;
  engine.loop = true;
  engine.connect(hum).connect(effects.fader);
  engine.start();

  return {
    master, music: music.fader, effects: effects.fader, hum,
    score: new Music(ctx, music.fader, music.hall, buffers),
    stage: new SoundStage(ctx, effects.fader, effects.hall, buffers),
  };
}
