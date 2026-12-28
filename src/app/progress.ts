import { isDifficulty } from '../config/difficulty';
import type { Difficulty } from '../config/difficulty';

const KEY = 'dominion.campaign';
const LEVEL_KEY = 'dominion.difficulty';

function read(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    // Storage can be blocked or damaged; the game then simply starts fresh.
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // It lasts for this visit only.
  }
}

/** Completed missions and the hardest level each was won on, kept in this browser. */
export function parseProgress(saved: unknown): Map<string, Difficulty> {
  // Before there were levels this was a plain list of missions.
  if (Array.isArray(saved)) return new Map(saved.filter((id): id is string => typeof id === 'string').map((id) => [id, 'normal']));
  if (!saved || typeof saved !== 'object') return new Map();
  return new Map(Object.entries(saved).filter((e): e is [string, Difficulty] => isDifficulty(e[1])));
}

export const loadProgress = (): Map<string, Difficulty> => parseProgress(read(KEY));
export const saveProgress = (done: Map<string, Difficulty>): void => write(KEY, Object.fromEntries(done));

export function loadDifficulty(): Difficulty {
  const saved = read(LEVEL_KEY);
  return isDifficulty(saved) ? saved : 'normal';
}
export const saveDifficulty = (level: Difficulty): void => write(LEVEL_KEY, level);
