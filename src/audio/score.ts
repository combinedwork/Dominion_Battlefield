/**
 * The score, as data. One eight-bar theme in D minor runs through everything: bare on bells for the title,
 * soft on patrol, full on horns in battle, and turned to major for victory.
 */
export type Mood = 'title' | 'patrol' | 'battle' | 'victory' | 'defeat';
export type Instrument = 'pad' | 'bass' | 'strings' | 'horn' | 'bell' | 'drum' | 'tick';

export interface Note {
  instrument: Instrument;
  midi: number;
  /** Start and length in beats from the start of the bar. */
  beat: number;
  beats: number;
  gain: number;
}

export const TEMPO: Record<Mood, number> = { title: 63, patrol: 63, battle: 126, victory: 96, defeat: 58 };
/** Moods that play once, with their length in bars, before giving way to `patrol`. */
export const ONCE: Partial<Record<Mood, number>> = { victory: 8, defeat: 8 };

const D = 50;
const MINOR = [[0, 3, 7], [-2, 2, 5], [3, 7, 10], [-4, 0, 3], [-4, 0, 3], [-7, -4, 0], [-5, 0, 2], [-5, -1, 2]];
const MAJOR = [[0, 4, 7], [-2, 2, 5], [-4, 0, 3], [0, 4, 7], [-4, 0, 3], [-2, 2, 5], [0, 4, 7], [0, 4, 7]];
/** [bar, beat, beats, semitones above D4] */
const THEME: [number, number, number, number][] = [
  [0, 0, 3, 0], [0, 3, 1, 7], [1, 0, 2, 5], [1, 2, 1, 3], [1, 3, 1, 2], [2, 0, 3, 3], [2, 3, 1, 10], [3, 0, 2, 8], [3, 2, 2, 7],
  [4, 0, 3, 12], [4, 3, 1, 10], [5, 0, 2, 8], [5, 2, 2, 5], [6, 0, 4, 7], [7, 0, 2, 7], [7, 2, 2, 11],
];
const MAJOR_THEME: [number, number, number, number][] = [
  [0, 0, 3, 0], [0, 3, 1, 7], [1, 0, 2, 5], [1, 2, 2, 10], [2, 0, 3, 8], [2, 3, 1, 12], [3, 0, 4, 7],
  [4, 0, 2, 12], [4, 2, 2, 15], [5, 0, 2, 14], [5, 2, 2, 17], [6, 0, 4, 19], [7, 0, 4, 12],
];

const theme = (instrument: Instrument, bar: number, gain: number, octave = 0, tune = THEME): Note[] =>
  tune.filter((n) => n[0] === bar).map(([, beat, beats, up]) => ({ instrument, midi: D + 12 + up + octave * 12, beat, beats, gain }));

const pad = (chord: number[], gain: number, beats = 4.3): Note[] =>
  chord.map((up) => ({ instrument: 'pad', midi: D + 12 + up, beat: 0, beats, gain }));

/** Writes one bar. `heat`, 0 to 1, brings in drums and then the theme as fighting grows. */
export function composeBar(mood: Mood, index: number, heat: number): Note[] {
  const bar = index % 8;
  const round = Math.floor(index / 8);
  const chord = (mood === 'victory' ? MAJOR : MINOR)[bar];
  const root = D - 12 + chord[0];
  const notes: Note[] = [];
  switch (mood) {
    case 'title':
    case 'patrol':
      notes.push(...pad(chord, 0.55), { instrument: 'bass', midi: root, beat: 0, beats: 4, gain: 0.5 });
      if (round % 2 === 0) notes.push(...theme('bell', bar, mood === 'title' ? 0.5 : 0.4, 1));
      // A slow pulse, so the quiet still moves forward.
      if (mood === 'patrol') for (const beat of [0, 1.5, 2.5]) notes.push({ instrument: 'strings', midi: root + 12, beat, beats: 0.4, gain: beat ? 0.16 : 0.24 });
      // Sparse falling bells between statements of the theme.
      else for (let i = 0; i < 3; i++) notes.push({ instrument: 'bell', midi: D + 24 + chord[(2 - i + round) % 3], beat: 0.5 + i * (bar % 2 ? 1 : 1.5), beats: 2, gain: 0.26 - i * 0.05 });
      if (mood === 'title' && round % 4 === 3) notes.push(...theme('horn', bar, 0.3));
      break;
    case 'battle': {
      const climb = [0, 1, 0, 2, 0, 1, 2, 1];
      for (let i = 0; i < 16; i++) {
        const up = chord[climb[i % 8]] + (i % 8 === 3 ? 12 : 0);
        notes.push({ instrument: 'strings', midi: D + up, beat: i / 4, beats: 0.22, gain: (i % 4 === 0 ? 0.6 : 0.36) * (0.95 + heat * 0.1) });
      }
      for (const beat of [0, 1.5, 3]) notes.push({ instrument: 'bass', midi: root, beat, beats: beat === 1.5 ? 1.4 : 1.2, gain: 0.7 });
      // The opening bars strike once each, so a battle announces itself before the drums settle in.
      if (heat <= 0.12) notes.push({ instrument: 'drum', midi: 38, beat: 0, beats: 2, gain: index === 0 ? 1 : 0.5 });
      else {
        const hits = bar === 7 ? [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.25, 3.5, 3.75] : [0, 1.5, 2.5, 3];
        for (const beat of hits) notes.push({ instrument: 'drum', midi: beat === 2.5 ? 43 : 38, beat, beats: 1, gain: (beat % 1 ? 0.5 : 0.8) * (0.7 + heat * 0.3) });
      }
      if (heat > 0.3) for (let i = 0; i < 8; i++) notes.push({ instrument: 'tick', midi: 60, beat: i / 2, beats: 0.1, gain: i % 2 ? 0.3 : 0.16 });
      if (heat > 0.25) notes.push(...pad(chord, 0.3 + heat * 0.2));
      // The theme every other time round, doubled an octave up when it is fiercest.
      if (heat > 0.2 && round % 2 === 1) notes.push(...theme('horn', bar, 0.75), ...(heat > 0.65 ? theme('horn', bar, 0.35, 1) : []));
      break;
    }
    case 'victory':
      notes.push(...pad(chord, 0.7), ...theme('horn', bar, 0.8, 0, MAJOR_THEME), { instrument: 'bass', midi: root, beat: 0, beats: 4, gain: 0.8 });
      if (bar < 7) for (const beat of [0, 3, 3.5]) notes.push({ instrument: 'drum', midi: 38, beat, beats: 1, gain: beat ? 0.45 : 0.8 });
      notes.push(...theme('bell', bar, 0.3, 1, MAJOR_THEME));
      break;
    case 'defeat':
      notes.push(...pad(chord.map((n) => n - 12), 0.6), { instrument: 'bass', midi: root, beat: 0, beats: 4, gain: 0.7 });
      if (bar < 4) notes.push(...theme('horn', bar, 0.4));
      if (bar % 4 === 0) notes.push({ instrument: 'drum', midi: 34, beat: 0, beats: 2, gain: 0.7 });
      break;
  }
  return notes;
}
