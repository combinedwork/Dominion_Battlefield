import { describe, expect, it } from 'vitest';
import { DEEP_SKIRMISH, SEA_SKIRMISH, SKIRMISH } from '../src/story/campaign';
import { play } from './helpers';

describe('open battles can be won', () => {
  it.each([SKIRMISH, SEA_SKIRMISH, DEEP_SKIRMISH].map((m) => [m.title, m] as const))('%s', (_, m) => {
    const world = play(m);
    expect(world.runner.failure).toBe('');
    expect(world.status).toBe('victory');
    expect(world.time).toBeGreaterThan(90);
  }, 60_000);
});
