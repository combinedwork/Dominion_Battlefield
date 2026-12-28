import { describe, expect, it } from 'vitest';
import { CAMPAIGN, DEEP_SKIRMISH, SEA_SKIRMISH, SKIRMISH } from '../src/story/campaign';
import { ENEMY, PLAYER } from '../src/config/definitions';
import { World } from '../src/sim/World';
import { run } from './helpers';

describe('missions', () => {
  it.each([...CAMPAIGN, SKIRMISH, SEA_SKIRMISH, DEEP_SKIRMISH].map((m) => [m.title, m] as const))('%s: sets up in full and names only things that appear', (_, m) => {
    const world = new World(m);
    expect(world.buildings()).toHaveLength(m.buildings.length);
    expect(world.units()).toHaveLength(m.forces.flatMap((f) => f.units).reduce((n, [, c]) => n + c, 0));
    const names = new Set([...m.buildings, ...m.forces, ...m.raids].map((x) => x.name));
    const wanted = [
      ...(m.protect ?? []),
      ...m.stages.flatMap((s) => ('name' in s && s.name ? [s.name] : [])),
      ...(m.radio ?? []).flatMap((r) => ('lost' in r.cue ? [r.cue.lost] : [])),
    ];
    for (const name of wanted) expect(names).toContain(name);
    for (const b of world.buildings()) {
      const from = world.openGround({ x: world.places.home.x + 6, y: world.places.home.y }, 1)[0];
      const way = world.paths.find(from, b);
      const end = way[way.length - 1] ?? from;
      expect(Math.hypot(end.x - b.x, end.y - b.y), `${b.kind} can be reached`).toBeLessThan(5);
    }
  });

  it('is lost with whatever it asks to protect, and says why', () => {
    const world = new World(CAMPAIGN.find((m) => m.title === 'Two Fires')!);
    const hospital = world.buildings(PLAYER).find((b) => b.name)!;
    hospital.hp = 1;
    world.buildings(PLAYER).filter((b) => b.def.weapon).forEach((b) => world.remove(b));
    world.addUnit('ravager', ENEMY, hospital.x + 5, hospital.y);
    world.units(PLAYER).forEach((u) => world.remove(u));
    run(world, 30, () => world.status !== 'playing');
    expect(world.status).toBe('defeat');
    expect(world.runner.failure).toBe('The field hospital was lost.');
  });

  it('is lost by a player who does nothing', () => {
    const world = new World(CAMPAIGN[CAMPAIGN.length - 1]);
    run(world, 900, () => world.status !== 'playing');
    expect(world.status).toBe('defeat');
  }, 60_000);
});
