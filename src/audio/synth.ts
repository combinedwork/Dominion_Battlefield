/** Sound effects, computed sample by sample at startup. Pure functions of the sample rate, with no Web Audio needed. */
import { hash2 } from '../core/noise';

export type SoundName =
  | 'rifle' | 'bolt' | 'cannon' | 'mortar' | 'lance' | 'missile' | 'bomb' | 'torpedo' | 'jet' | 'hit' | 'pop' | 'blast' | 'boom' | 'groan'
  | 'built' | 'ready' | 'click' | 'select' | 'move' | 'attack' | 'radio' | 'stage' | 'hum' | 'drum' | 'tick';

const TAU = Math.PI * 2;
const decay = (t: number, seconds: number): number => Math.exp((-t * 5) / seconds);
const attack = (t: number, seconds: number): number => Math.min(1, t / seconds);
const mix = (a: number, b: number, k: number): number => a + (b - a) * Math.min(1, Math.max(0, k));

/** Building blocks that carry state from one sample to the next. */
class Voice {
  private seed: number;
  constructor(readonly rate: number, seed: number) {
    this.seed = Math.floor(hash2(seed, 7, 31) * 2 ** 31) || 1;
  }

  noise(): number {
    this.seed = (Math.imul(this.seed, 1103515245) + 12345) & 0x7fffffff;
    return this.seed / 0x3fffffff - 1;
  }

  /** Oscillator whose pitch may change every sample. */
  osc(shape: 'sine' | 'saw' = 'sine'): (hz: number) => number {
    let phase = 0;
    return (hz) => {
      phase = (phase + hz / this.rate) % 1;
      return shape === 'sine' ? Math.sin(phase * TAU) : phase * 2 - 1;
    };
  }

  /** Two-pole resonant low-pass; `q` near 1 is flat, higher rings. */
  low(q = 1): (x: number, hz: number) => number {
    let a = 0;
    let b = 0;
    return (x, hz) => {
      const f = 2 * Math.sin((Math.PI * Math.min(hz, this.rate / 7)) / this.rate);
      a += f * (x - b - a / q);
      b += f * a;
      return b;
    };
  }

  band(q: number): (x: number, hz: number) => number {
    const low = this.low(q);
    let last = 0;
    return (x, hz) => {
      const y = low(x, hz);
      const d = y - last;
      last = y;
      return (d * this.rate) / (TAU * hz);
    };
  }
}

type Program = (v: Voice) => (t: number) => number;
interface Recipe {
  seconds: number;
  /** Peak level after normalising. */
  level: number;
  loop?: boolean;
  program: Program;
}

const bell = (partials: [number, number, number][]): Program => (v) => {
  const tones = partials.map(([hz, gain, life]) => ({ o: v.osc(), hz, gain, life }));
  return (t) => attack(t, 0.002) * tones.reduce((n, p) => n + p.o(p.hz) * p.gain * decay(t, p.life), 0);
};

/** Explosion: a falling sub thump under a noise roar that darkens as it dies, with crackle on top. */
const explosion = (seconds: number, sub: number, bright: number): Program => (v) => {
  const thump = v.osc();
  const roar = v.low(0.8);
  const rumble = v.low(0.9);
  const crackle = v.band(3);
  return (t) => {
    const body = thump(sub * (0.35 + 0.65 * decay(t, 0.5))) * decay(t, seconds * 0.55) * 1.1;
    const fire = roar(v.noise(), 90 + bright * decay(t, seconds * 0.4)) * decay(t, seconds * 0.8) * 1.7;
    const deep = rumble(v.noise(), 75) * decay(t, seconds) * 4;
    const sparks = crackle(v.noise() > 0.995 ? 1 : 0, 2400) * decay(t, seconds * 0.7) * 0.7;
    return attack(t, 0.004) * Math.tanh((body + fire + deep + sparks) * 1.5);
  };
};

const two = (a: number, b: number, gap: number, life: number): Program => (v) => {
  const x = v.osc();
  const y = v.osc();
  return (t) => attack(t, 0.004) * x(a) * decay(t, life) + (t > gap ? attack(t - gap, 0.004) * y(b) * decay(t - gap, life) : 0);
};

export const RECIPES: Record<SoundName, Recipe> = {
  lance: {
    seconds: 1.9, level: 0.95,
    program: (v) => {
      const saws = [55, 55.6, 82.6, 110.3].map((hz) => ({ hz, o: v.osc('saw') }));
      const f = v.low(2.4);
      const sizzle = v.band(1.6);
      const thump = v.osc();
      const flutter = v.osc();
      return (t) => {
        const hold = t < 0.75 ? 1 : decay(t - 0.75, 1);
        const beam = f(saws.reduce((n, s) => n + s.o(s.hz), 0) / 3, 500 + 2600 * hold * (0.8 + 0.2 * flutter(23)));
        const burn = sizzle(v.noise(), 3100) * 0.35 * hold;
        return attack(t, 0.012) * Math.tanh((beam + burn) * hold * 1.2 + thump(38 + 90 * decay(t, 0.2)) * decay(t, 0.8));
      };
    },
  },
  cannon: {
    seconds: 1.1, level: 0.85,
    program: (v) => {
      const o = v.osc();
      const f = v.low(1);
      const rail = v.band(3);
      return (t) => attack(t, 0.001) * Math.tanh(1.5 * (o(46 + 190 * decay(t, 0.09)) * decay(t, 0.6) + f(v.noise(), 240 + 5200 * decay(t, 0.09)) * decay(t, 0.55) + rail(v.noise(), 900 + 3200 * decay(t, 0.3)) * decay(t, 0.3) * 0.3));
    },
  },
  mortar: {
    seconds: 1.6, level: 0.85,
    program: (v) => {
      const o = v.osc();
      const f = v.low(1.4);
      return (t) => attack(t, 0.002) * Math.tanh(1.4 * (o(36 + 95 * decay(t, 0.18)) * decay(t, 1.1) + f(v.noise(), 130 + 1500 * decay(t, 0.12)) * decay(t, 1.2)));
    },
  },
  rifle: {
    seconds: 0.2, level: 0.6,
    program: (v) => {
      const o = v.osc();
      const f = v.low(1);
      return (t) => attack(t, 0.001) * (f(v.noise(), 500 + 4200 * decay(t, 0.05)) * decay(t, 0.14) + o(80 + 170 * decay(t, 0.05)) * decay(t, 0.2) * 0.7);
    },
  },
  bolt: {
    seconds: 0.16, level: 0.5,
    program: (v) => {
      const o = v.osc('saw');
      const f = v.low(2);
      return (t) => attack(t, 0.002) * decay(t, 0.16) * f(o(520 + 1500 * decay(t, 0.08)), 3600);
    },
  },
  missile: {
    // Ignition crack, then a rush that falls away.
    seconds: 1.1, level: 0.7,
    program: (v) => {
      const f = v.band(1.3);
      const deep = v.low(1);
      return (t) => attack(t, 0.004) * Math.tanh(1.6 * (f(v.noise(), 700 + 2600 * decay(t, 0.9)) * decay(t, 1) + deep(v.noise(), 220) * decay(t, 0.5) * 2));
    },
  },
  bomb: {
    seconds: 0.9, level: 0.35,
    program: (v) => {
      const o = v.osc();
      const f = v.band(4);
      return (t) => attack(t, 0.12) * mix(1, 0, (t - 0.75) / 0.15) * (o(1150 - 620 * t) * 0.4 + f(v.noise(), 1500 - 800 * t) * 0.5);
    },
  },
  torpedo: {
    // Tube flood, a dull knock and bubbles.
    seconds: 1.2, level: 0.7,
    program: (v) => {
      const o = v.osc();
      const b = v.osc();
      const f = v.low(1.6);
      return (t) => attack(t, 0.006) * (o(58 + 70 * decay(t, 0.12)) * decay(t, 0.5) + f(v.noise(), 260 + 900 * decay(t, 0.3)) * decay(t, 0.9) * 1.5
        + b(380 + 260 * Math.sin(t * 41) + 160 * Math.sin(t * 97)) * decay(Math.max(0, t - 0.1), 0.8) * 0.16);
    },
  },
  jet: {
    seconds: 2.6, level: 0.75,
    program: (v) => {
      const f = v.band(1.1);
      const low = v.low(1);
      const whine = v.osc('saw');
      return (t) => {
        const swell = Math.sin(Math.min(1, t / 2.6) * Math.PI) ** 2;
        const fall = 1 - 0.35 * mix(0, 1, (t - 0.9) / 0.9);
        return swell * Math.tanh(1.4 * (f(v.noise(), 1500 * fall) + low(v.noise(), 240 * fall) * 2.6 + whine(410 * fall) * 0.06));
      };
    },
  },
  hit: {
    seconds: 0.6, level: 0.75,
    program: (v) => {
      const clank = bell([[147, 0.5, 0.4], [391, 0.35, 0.25], [688, 0.22, 0.15], [1130, 0.14, 0.1]])(v);
      const f = v.low(1.2);
      return (t) => Math.tanh(clank(t) + f(v.noise(), 150 + 3000 * decay(t, 0.12)) * decay(t, 0.5) * 2);
    },
  },
  pop: { seconds: 0.8, level: 0.7, program: explosion(0.8, 120, 3200) },
  blast: { seconds: 2.4, level: 0.9, program: explosion(2.4, 82, 3000) },
  boom: { seconds: 6, level: 1, program: explosion(6, 58, 2600) },
  groan: {
    // A falling Colossus: bending metal over a rising rumble.
    seconds: 3.6, level: 0.75,
    program: (v) => {
      const a = v.osc('saw');
      const b = v.osc('saw');
      const f = v.band(6);
      const rumble = v.low(1);
      const wobble = v.osc();
      return (t) => {
        const bend = 1 + 0.22 * wobble(0.7) + 0.05 * Math.sin(t * 13);
        const metal = f(a(61 * bend) + b(93 * bend), 340 + 160 * Math.sin(t * 2.3));
        return attack(t, 0.5) * mix(1, 0, (t - 3.2) / 0.4) * (metal * 0.5 + rumble(v.noise(), 80 + t * 45) * 1.6);
      };
    },
  },
  built: { seconds: 1.1, level: 0.5, program: bell([[196, 0.5, 0.5], [392, 0.5, 0.9], [587.3, 0.35, 1.0], [1180, 0.12, 0.3]]) },
  ready: { seconds: 0.36, level: 0.4, program: two(587, 784, 0.1, 0.24) },
  click: { seconds: 0.07, level: 0.35, program: bell([[1250, 0.6, 0.05], [2480, 0.3, 0.03]]) },
  select: { seconds: 0.12, level: 0.35, program: bell([[880, 0.6, 0.1], [1320, 0.3, 0.07]]) },
  move: { seconds: 0.3, level: 0.4, program: two(587, 880, 0.07, 0.18) },
  attack: { seconds: 0.34, level: 0.45, program: two(466, 311, 0.08, 0.22) },
  radio: {
    seconds: 0.3, level: 0.4,
    program: (v) => {
      const f = v.band(1.5);
      const o = v.osc();
      return (t) => f(v.noise(), 1900) * (t < 0.09 ? 1 : 0.35 * decay(t - 0.09, 0.2)) * 0.7 + (t > 0.09 && t < 0.17 ? o(1180) * 0.4 : 0);
    },
  },
  stage: { seconds: 1.8, level: 0.55, program: bell([[587.3, 0.6, 1.8], [880, 0.5, 1.6], [1174.7, 0.3, 1.2], [1760, 0.12, 0.6]]) },
  hum: {
    // Whole numbers of cycles over the loop, so the tones join up; the noise is cross-faded below.
    seconds: 4, level: 0.6, loop: true,
    program: (v) => {
      const tones = [[44, 1], [44.5, 0.8], [66, 0.5], [88.25, 0.3], [132, 0.12]].map(([hz, g]) => ({ hz, g, o: v.osc() }));
      const f = v.low(1);
      return (t) => tones.reduce((n, p) => n + p.o(p.hz) * p.g, 0) * 0.4 * (1 + 0.1 * Math.sin(t * TAU * 0.5)) + f(v.noise(), 160) * 0.9;
    },
  },
  drum: {
    seconds: 1.3, level: 1,
    program: (v) => {
      const o = v.osc();
      const f = v.low(1.1);
      return (t) => attack(t, 0.002) * Math.tanh((o(47 + 75 * decay(t, 0.13)) * decay(t, 1.1) + f(v.noise(), 180 + 1700 * decay(t, 0.06)) * decay(t, 0.25) * 0.9) * 1.6);
    },
  },
  tick: {
    seconds: 0.09, level: 0.5,
    program: (v) => {
      const f = v.band(1.2);
      return (t) => attack(t, 0.001) * decay(t, 0.09) * f(v.noise(), 5200);
    },
  },
};

export function renderSound(name: SoundName, rate: number): Float32Array<ArrayBuffer> {
  const { seconds, level, loop, program } = RECIPES[name];
  const length = Math.round(seconds * rate);
  const overlap = loop ? Math.round(0.4 * rate) : 0;
  const sample = program(new Voice(rate, name.length * 131 + name.charCodeAt(0)));
  const raw = new Float32Array(length + overlap);
  for (let i = 0; i < raw.length; i++) raw[i] = sample(i / rate);
  // A loop's end runs on into its start.
  for (let i = 0; i < overlap; i++) {
    const k = i / overlap;
    raw[i] = raw[i] * Math.sqrt(k) + raw[length + i] * Math.sqrt(1 - k);
  }
  const out = raw.slice(0, length);
  let mean = 0;
  for (const x of out) mean += x / length;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    // Remove any offset and fade the last few milliseconds, so nothing ends in a click.
    out[i] = (out[i] - mean) * (loop ? 1 : Math.min(1, (length - 1 - i) / (0.008 * rate), i / (0.0008 * rate)));
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < length; i++) out[i] *= level / peak;
  return out;
}

/** Stereo tail of a vast hall, for the shared reverb. */
export function renderReverb(rate: number, seconds: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const side = (seed: number): Float32Array<ArrayBuffer> => {
    const v = new Voice(rate, seed);
    const f = v.low(0.8);
    const out = new Float32Array(Math.round(seconds * rate));
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      out[i] = f(v.noise(), 500 + 5500 * decay(t, seconds * 0.6)) * decay(t, seconds) * attack(t, 0.02);
    }
    return out;
  };
  return [side(501), side(733)];
}
