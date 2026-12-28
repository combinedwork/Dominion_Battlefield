import { describe, expect, it } from 'vitest';
import { hear } from '../src/audio/SoundStage';
import { composeBar } from '../src/audio/score';
import type { Mood } from '../src/audio/score';
import { RECIPES, renderSound } from '../src/audio/synth';
import type { SoundName } from '../src/audio/synth';

describe('sound effects', () => {
  it.each(Object.keys(RECIPES) as SoundName[])('%s is clean: finite, audible, never clipping, no clicks at the ends', (name) => {
    const s = renderSound(name, 44100);
    const { level, loop } = RECIPES[name];
    let peak = 0;
    for (const x of s) peak = Math.max(peak, Math.abs(x));
    expect(s.every(Number.isFinite)).toBe(true);
    expect(peak).toBeCloseTo(level, 4);
    // One-shots start and end at rest; a loop's ends must meet instead.
    if (loop) expect(Math.abs(s[0] - s[s.length - 1])).toBeLessThan(0.08);
    else expect(Math.max(Math.abs(s[0]), Math.abs(s[s.length - 1]))).toBeLessThan(0.02);
  });

  it('gets quieter, duller and further to one side as it moves away', () => {
    const listener = { position: { x: 0, y: 0, z: 0 }, right: { x: 1, y: 0, z: 0 }, zoom: 400 };
    const near = hear({ x: 0, y: 0, z: -100 }, listener, 400);
    const far = hear({ x: 3000, y: 0, z: 0 }, listener, 400);
    expect(far.gain).toBeLessThan(near.gain * 0.2);
    expect(far.cutoff).toBeLessThan(near.cutoff);
    expect(near.pan).toBeCloseTo(0);
    expect(far.pan).toBeCloseTo(0.8);
  });
});

describe('score', () => {
  const moods: Mood[] = ['title', 'patrol', 'battle', 'victory', 'defeat'];
  it.each(moods)('%s stays in key and inside the bar', (mood) => {
    // D minor with the raised seventh, plus the major third and borrowed chords for victory.
    const scale = new Set([0, 2, 3, 4, 5, 7, 8, 10, 11]);
    for (let bar = 0; bar < 32; bar++) {
      const notes = composeBar(mood, bar, 1);
      expect(notes.length).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.beat).toBeGreaterThanOrEqual(0);
        expect(n.beat).toBeLessThan(4);
        if (n.instrument !== 'drum' && n.instrument !== 'tick') expect(scale).toContain((n.midi - 50 + 120) % 12);
      }
    }
  });

  it('builds as the fighting grows', () => {
    const count = (heat: number): number => composeBar('battle', 8, heat).length;
    expect(count(0.2)).toBeGreaterThan(count(0));
    expect(count(0.5)).toBeGreaterThan(count(0.2));
    expect(count(1)).toBeGreaterThan(count(0.5));
  });
});
