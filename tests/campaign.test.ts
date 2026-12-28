import { describe, expect, it } from 'vitest';
import { FleetSim } from '../src/fleet/FleetSim';
import { commands } from '../src/fleet/commands';
import type { Mission } from '../src/fleet/mission';
import { THEATRES } from '../src/fleet/system';
import { distance } from '../src/fleet/vector';
import { CAMPAIGN } from '../src/story/campaign';

/** Plays like a competent person: follows the objective and has each fleet gang up on one target at a time. */
function play(mission: Mission): FleetSim {
  const sim = new FleetSim();
  sim.reset(mission);
  sim.startBattle();
  for (let step = 0; sim.battle === 'engaged' && step < 20 * 600; step++) {
    if (step % 40 === 0) giveOrders(sim);
    sim.step();
  }
  return sim;
}

function giveOrders(sim: FleetSim): void {
  const stage = sim.mission.stages[sim.stage];
  const ready = sim.fleet('union').filter((s) => s.order.type !== 'jump');
  if (stage.type === 'reach') {
    const planet = sim.planets.find((p) => p.body === THEATRES[stage.world].body)!;
    commands.visit(sim, ready.map((s) => s.id), planet);
    return;
  }
  for (let group = 0; group < 7; group++) {
    const mine = ready.filter((s) => s.group === group);
    if (!mine.length) continue;
    const from = mine[0].position;
    const near = sim.nearestShip(from, 'ascendancy');
    if (!near) return;
    const reach = distance(near.position, from) + 350;
    const enemies = sim.fleet('ascendancy');
    const target = (stage.type === 'destroy' && enemies.find((s) => s.name === stage.ship))
      || enemies.filter((s) => distance(s.position, from) < reach).sort((a, b) => a.hull + a.shield - b.hull - b.shield)[0];
    commands.attack(sim, mine.map((s) => s.id), target.id);
  }
}

describe('campaign', () => {
  it.each(CAMPAIGN.map((m) => [m.title, m] as const))('%s: names only ships that appear', (_, m) => {
    const groups = [...m.fleets, ...m.arrivals.flatMap((a) => a.groups)];
    const names = groups.flatMap((g) => g.ships.map((s) => s[1]));
    expect(new Set(names).size).toBe(names.length);
    const wanted = [
      ...(m.protect ?? []),
      ...m.stages.flatMap((s) => ('ship' in s ? [s.ship] : [])),
      ...(m.radio ?? []).flatMap((r) => ('lost' in r.cue ? [r.cue.lost] : [])),
    ];
    for (const name of wanted) expect(names).toContain(name);
  });

  it.each(CAMPAIGN.map((m) => [m.title, m] as const))('%s: can be won', (_, m) => {
    const sim = play(m);
    expect(sim.failure).toBe('');
    expect(sim.battle).toBe('victory');
    expect(sim.time - sim.began).toBeGreaterThan(45);
  }, 30_000);

  it('fails when a protected ship is lost, says why, and can be retried', () => {
    const sim = new FleetSim();
    sim.reset(CAMPAIGN[1]);
    sim.startBattle();
    for (let i = 0; i < 20 * 600 && sim.battle === 'engaged'; i++) sim.step();
    expect(sim.battle).toBe('defeat');
    expect(sim.failure).toBe('UNS Long Meridian was lost.');
    sim.reset();
    expect(sim.battle).toBe('calm');
    expect(sim.lost.size + sim.stage + sim.arrived.size).toBe(0);
    expect(sim.ships.some((s) => s.name === 'UNS Long Meridian')).toBe(true);
  });
});
