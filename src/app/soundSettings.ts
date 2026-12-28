const KEY = 'dominion.sound';

export interface SoundSettings {
  /** Slider positions, 0 to 1. */
  music: number;
  effects: number;
  muted: boolean;
}

export function loadSound(): SoundSettings {
  const settings: SoundSettings = { music: 0.7, effects: 0.8, muted: false };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<SoundSettings>;
    const level = (v: unknown, otherwise: number): number => (typeof v === 'number' && v >= 0 && v <= 1 ? v : otherwise);
    return { music: level(saved.music, settings.music), effects: level(saved.effects, settings.effects), muted: saved.muted === true };
  } catch {
    return settings;
  }
}

export function saveSound(settings: SoundSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Settings last for this visit only.
  }
}
