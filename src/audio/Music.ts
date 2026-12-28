import { ONCE, TEMPO, composeBar } from './score';
import type { Mood, Note } from './score';

/** How far ahead notes are handed to the audio clock. Covers slow frames without delaying a change of mood. */
const LOOKAHEAD = 0.7;
const hertz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

/** Plays the score live, a bar at a time, cross-fading when the mood changes. */
export class Music {
  /** 0 to 1; how fierce the fighting is. */
  heat = 0;
  private mood: Mood | null = null;
  private bar = 0;
  private next = 0;
  private stem!: GainNode;

  constructor(
    private ctx: BaseAudioContext, private out: AudioNode, private reverb: AudioNode,
    private samples: { drum: AudioBuffer; tick: AudioBuffer },
  ) {}

  /** Asks for a mood. Asking again for the current one does nothing, even after a closing piece has given way to quiet. */
  play(mood: Mood): void {
    if (mood === this.asked) return;
    this.asked = mood;
    this.change(mood, this.ctx.currentTime);
  }
  private asked: Mood | null = null;

  private change(mood: Mood, at: number): void {
    const old = this.mood ? this.stem : null;
    if (old) {
      old.gain.setTargetAtTime(0, at, mood === 'battle' ? 0.35 : 0.7);
      setTimeout(() => old.disconnect(), 8000);
    }
    this.stem = this.ctx.createGain();
    // The quiet moods are thinly scored and need lifting to match.
    this.stem.gain.value = mood === 'title' || mood === 'patrol' ? 1.8 : 1;
    this.stem.connect(this.out);
    const send = this.ctx.createGain();
    send.gain.value = mood === 'battle' ? 0.22 : 0.5;
    this.stem.connect(send).connect(this.reverb);
    this.mood = mood;
    this.bar = 0;
    this.next = at + (old ? 0.35 : 0.1);
  }

  /** Call often; schedules whatever falls due. */
  update(): void {
    if (!this.mood) return;
    const { currentTime } = this.ctx;
    // After a stall, carry on from now instead of rushing through what was missed.
    if (this.next < currentTime) this.next = currentTime + 0.05;
    while (this.next < currentTime + LOOKAHEAD) {
      const beat = 60 / TEMPO[this.mood];
      for (const n of composeBar(this.mood, this.bar, this.heat)) this.note(n, this.next + n.beat * beat, n.beats * beat);
      this.next += beat * 4;
      this.bar++;
      const length = ONCE[this.mood];
      if (length && this.bar >= length) {
        // Let the last chord ring before the quiet returns.
        this.change('patrol', this.next + 1);
        return;
      }
    }
  }

  private note(n: Note, at: number, length: number): void {
    const hz = hertz(n.midi);
    switch (n.instrument) {
      case 'pad':
        return this.tone('sawtooth', [hz * 0.997, hz * 1.003, hz * 2.002], at, length, { attack: length * 0.3, release: length * 0.35, gain: n.gain * 0.05, from: 800, to: 2100, pan: ((n.midi % 5) - 2) * 0.25 });
      case 'bass':
        return this.tone('sawtooth', [hz, hz * 2.003], at, length, { attack: 0.03, release: 0.25, gain: n.gain * 0.085, from: 900, to: 420 });
      case 'strings':
        return this.tone('sawtooth', [hz * 0.996, hz * 1.005], at, length, { attack: 0.008, release: 0.09, gain: n.gain * 0.25, from: 5200, to: 1700, pan: -0.35 });
      case 'horn':
        return this.tone('sawtooth', [hz * 0.998, hz * 1.002, hz * 0.5], at, length * 0.94, { attack: 0.09, release: 0.22, gain: n.gain * 0.1, from: 1000, to: 3200, pan: 0.2 });
      case 'bell':
        return this.bell(hz, at, Math.max(1.8, length * 1.6), n.gain * 0.15, ((n.midi % 7) - 3) * 0.2);
      case 'drum':
        return this.sample(this.samples.drum, at, n.gain * 0.34, 2 ** ((n.midi - 38) / 12));
      case 'tick':
        return this.sample(this.samples.tick, at, n.gain * 0.5, 1);
    }
  }

  private tone(
    type: OscillatorType, pitches: number[], at: number, length: number,
    o: { attack: number; release: number; gain: number; from: number; to: number; pan?: number },
  ): void {
    const { ctx } = this;
    const amp = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    const end = at + length;
    filter.type = 'lowpass';
    filter.Q.value = 0.8;
    filter.frequency.setValueAtTime(o.from, at);
    filter.frequency.exponentialRampToValueAtTime(o.to, at + Math.max(0.05, length * 0.6));
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(o.gain, at + o.attack);
    amp.gain.setValueAtTime(o.gain, Math.max(at + o.attack, end - o.release * 0.5));
    amp.gain.linearRampToValueAtTime(0, end + o.release);
    filter.connect(amp).connect(this.panned(o.pan ?? 0));
    for (const hz of pitches) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = hz;
      osc.connect(filter);
      osc.start(at);
      osc.stop(end + o.release + 0.02);
    }
  }

  /** Two-operator FM: bright at the strike, pure as it fades. */
  private bell(hz: number, at: number, length: number, gain: number, pan: number): void {
    const { ctx } = this;
    const amp = ctx.createGain();
    const depth = ctx.createGain();
    const carrier = ctx.createOscillator();
    const modulator = ctx.createOscillator();
    carrier.frequency.value = hz;
    modulator.frequency.value = hz * 3.01;
    depth.gain.setValueAtTime(hz * 1.4, at);
    depth.gain.exponentialRampToValueAtTime(hz * 0.02, at + length * 0.5);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain, at + 0.006);
    amp.gain.exponentialRampToValueAtTime(gain * 0.001, at + length);
    modulator.connect(depth).connect(carrier.frequency);
    carrier.connect(amp).connect(this.panned(pan));
    for (const o of [carrier, modulator]) {
      o.start(at);
      o.stop(at + length + 0.02);
    }
  }

  private sample(buffer: AudioBuffer, at: number, gain: number, rate: number): void {
    const source = this.ctx.createBufferSource();
    const amp = this.ctx.createGain();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    amp.gain.value = gain;
    source.connect(amp).connect(this.stem);
    source.start(at);
  }

  private panned(pan: number): AudioNode {
    if (!pan) return this.stem;
    const p = this.ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(this.stem);
    return p;
  }
}
