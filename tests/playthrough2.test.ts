import { describe, expect, it } from 'vitest';
import { CAMPAIGN, SKIRMISH } from '../src/story/campaign';
import { play } from './helpers';

describe('campaign can be won', () => {
  it.each([...CAMPAIGN.slice(4), SKIRMISH].map((m) => [m.title, m] as const))('%s', (_, m) => {
    const world = play(m);
    expect(world.runner.failure).toBe('');
    expect(world.status).toBe('victory');
    expect(world.time).toBeGreaterThan(90);
  }, 60_000);
});
