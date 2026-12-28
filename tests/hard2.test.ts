import { describe, expect, it } from 'vitest';
import { DEEP_SKIRMISH, SEA_SKIRMISH, SKIRMISH } from '../src/story/campaign';
import { play } from './helpers';

describe('can be won on Hard', () => {
  it.each([SKIRMISH, SEA_SKIRMISH, DEEP_SKIRMISH].map((m) => [m.title, m] as const))('%s', (_, m) => {
    const world = play(m, 1200, 'hard');
    expect(world.runner.failure).toBe('');
    expect(world.status).toBe('victory');
  }, 60_000);
});
