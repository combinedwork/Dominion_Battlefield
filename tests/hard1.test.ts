import { describe, expect, it } from 'vitest';
import { CAMPAIGN } from '../src/story/campaign';
import { play } from './helpers';

describe('can be won on Hard', () => {
  it.each(CAMPAIGN.map((m) => [m.title, m] as const))('%s', (_, m) => {
    const world = play(m, 1200, 'hard');
    expect(world.runner.failure).toBe('');
    expect(world.status).toBe('victory');
  }, 60_000);
});
