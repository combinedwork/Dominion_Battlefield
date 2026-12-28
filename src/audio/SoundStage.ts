import type { SoundName } from './synth';

/** Loudness, closest repeat in seconds, voices at once, and the distance at which it is clearly heard. */
const MIX: Record<SoundName, { gain: number; gap: number; voices: number; reach: number }> = {
  laser: { gain: 0.32, gap: 0.05, voices: 5, reach: 420 },
  lance: { gain: 0.7, gap: 0.15, voices: 4, reach: 800 },
  plasma: { gain: 0.3, gap: 0.05, voices: 7, reach: 360 },
  flak: { gain: 0.2, gap: 0.05, voices: 5, reach: 240 },
  pulse: { gain: 0.14, gap: 0.06, voices: 5, reach: 200 },
  shield: { gain: 0.3, gap: 0.08, voices: 5, reach: 380 },
  hull: { gain: 0.36, gap: 0.08, voices: 5, reach: 380 },
  pop: { gain: 0.36, gap: 0.07, voices: 4, reach: 340 },
  blast: { gain: 0.8, gap: 0.1, voices: 4, reach: 900 },
  boom: { gain: 1.1, gap: 0.2, voices: 3, reach: 1700 },
  groan: { gain: 0.5, gap: 0.3, voices: 2, reach: 420 },
  jump: { gain: 0.5, gap: 0.14, voices: 5, reach: 700 },
  arrive: { gain: 0.55, gap: 0.14, voices: 5, reach: 900 },
  click: { gain: 0.4, gap: 0.03, voices: 2, reach: 0 },
  select: { gain: 0.35, gap: 0.05, voices: 2, reach: 0 },
  move: { gain: 0.45, gap: 0.05, voices: 2, reach: 0 },
  attack: { gain: 0.5, gap: 0.05, voices: 2, reach: 0 },
  radio: { gain: 0.35, gap: 0.2, voices: 1, reach: 0 },
  stage: { gain: 0.5, gap: 0.3, voices: 1, reach: 0 },
  hum: { gain: 1, gap: 0, voices: 1, reach: 0 },
  drum: { gain: 1, gap: 0, voices: 1, reach: 0 },
  tick: { gain: 1, gap: 0, voices: 1, reach: 0 },
};

/** Lifts effects over the music. */
const TRIM = 2;

interface Vector { x: number; y: number; z: number }
export interface Listener {
  position: Vector;
  /** Unit vector to the right of the view. */
  right: Vector;
  /** Distance from the camera to what it is looking at. */
  zoom: number;
}

/** How loud, how far to one side and how muffled a sound is from where the camera sits. */
export function hear(at: Vector, listener: Listener, reach: number): { gain: number; pan: number; cutoff: number } {
  const { position: p, right: r, zoom } = listener;
  const x = at.x - p.x;
  const y = at.y - p.y;
  const z = at.z - p.z;
  const d = Math.hypot(x, y, z);
  // Pulling back to command a battle should quieten it, not silence it.
  const near = reach + Math.min(zoom, 2500) * 0.35;
  return {
    gain: (near / (near + d)) ** 1.6,
    pan: d > 1 ? ((x * r.x + y * r.y + z * r.z) / d) * 0.8 : 0,
    cutoff: 700 + 17000 * Math.exp(-d / 1800),
  };
}

/** Plays effects, placed in space, and keeps a big battle from becoming a wall of noise. */
export class SoundStage {
  listener: Listener = { position: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, zoom: 500 };
  private last = new Map<SoundName, number>();
  private playing = new Map<SoundName, number>();

  constructor(private ctx: BaseAudioContext, private out: AudioNode, private reverb: AudioNode, private buffers: Record<SoundName, AudioBuffer>) {}

  play(name: SoundName, o: { at?: Vector; gain?: number; rate?: number } = {}): void {
    const { ctx } = this;
    const m = MIX[name];
    const now = ctx.currentTime;
    const active = this.playing.get(name) ?? 0;
    if (active >= m.voices || now - (this.last.get(name) ?? -1) < m.gap) return;
    const heard = o.at ? hear(o.at, this.listener, m.reach) : null;
    const level = TRIM * m.gain * (o.gain ?? 1) * (heard?.gain ?? 1);
    if (level < 0.004) return;
    this.last.set(name, now);
    this.playing.set(name, active + 1);

    const source = ctx.createBufferSource();
    source.buffer = this.buffers[name];
    // Slight detuning keeps repeated shots from sounding like one sample.
    source.playbackRate.value = (o.rate ?? 1) * (heard ? 0.93 + Math.random() * 0.14 : 1);
    source.onended = () => this.playing.set(name, this.playing.get(name)! - 1);
    const amp = ctx.createGain();
    amp.gain.value = level;
    if (heard) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = heard.cutoff;
      const pan = ctx.createStereoPanner();
      pan.pan.value = heard.pan;
      const send = ctx.createGain();
      send.gain.value = 0.25;
      source.connect(filter).connect(amp).connect(pan);
      pan.connect(this.out);
      pan.connect(send).connect(this.reverb);
    } else source.connect(amp).connect(this.out);
    source.start();
  }
}
