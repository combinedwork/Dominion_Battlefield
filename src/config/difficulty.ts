export type Difficulty = 'easy' | 'normal' | 'hard' | 'brutal';

export interface Level {
  name: string;
  /** What the player reads when choosing. */
  text: string;
  /** Size of the enemy forces already on the field and of each raid. */
  forces: number;
  raids: number;
  /** Time between repeated raids. */
  pause: number;
  /** Damage dealt by the enemy. */
  damage: number;
  /** Credits and ammunition at the start. */
  supplies: number;
}

/** Factors on top of what a mission says, which is written for Normal. Enemies never get extra health, so shots always count the same. */
export const DIFFICULTY: Record<Difficulty, Level> = {
  easy: { name: 'Easy', text: 'Fewer enemies, smaller and rarer raids, and more to spend.', forces: 0.75, raids: 0.65, pause: 1.35, damage: 0.7, supplies: 1.5 },
  normal: { name: 'Normal', text: 'A fair fight. You will lose units, but there is time to rebuild.', forces: 1, raids: 1, pause: 1, damage: 1, supplies: 1 },
  hard: { name: 'Hard', text: 'More enemies who hit harder, and bigger raids that come more often.', forces: 1.1, raids: 1.15, pause: 0.95, damage: 1.1, supplies: 0.9 },
  brutal: { name: 'Brutal', text: 'You are outnumbered and short of everything. Expect to lose battles.', forces: 1.25, raids: 1.4, pause: 0.8, damage: 1.2, supplies: 0.75 },
};

/** The level for one battle. Without a base nothing lost can be replaced, so a harder level then goes only half as far. */
export function levelFor(difficulty: Difficulty, hasBase: boolean): Level {
  const l = DIFFICULTY[difficulty];
  if (hasBase || !harder(difficulty, 'normal')) return l;
  const half = (v: number): number => (1 + v) / 2;
  return { ...l, forces: half(l.forces), raids: half(l.raids), pause: half(l.pause), damage: half(l.damage), supplies: half(l.supplies) };
}

export const LEVELS = Object.keys(DIFFICULTY) as Difficulty[];

export const isDifficulty = (v: unknown): v is Difficulty => typeof v === 'string' && LEVELS.includes(v as Difficulty);

/** True if `a` is a harder level than `b`. */
export const harder = (a: Difficulty, b: Difficulty): boolean => LEVELS.indexOf(a) > LEVELS.indexOf(b);
