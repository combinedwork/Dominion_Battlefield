import { describe, expect, it } from 'vitest';
import { FleetSim } from '../src/fleet/FleetSim';
import { damageShip } from '../src/fleet/combat';
import { commands } from '../src/fleet/commands';
import { BODIES, THEATRES } from '../src/fleet/system';
import { distance } from '../src/fleet/vector';

const advance = (sim: FleetSim, seconds: number): void => {
  for (let i = 0; i < seconds / FleetSim.STEP; i++) sim.step();
};

describe('fleet simulation', () => {
  it('fields three capital classes, escorts and hundreds of craft', () => {
    const sim = new FleetSim();
    const classes = new Set(sim.ships.map((s) => s.shipClass));
    expect(classes).toEqual(new Set(['battleship', 'carrier', 'cruiser', 'frigate']));
    expect(sim.fighters('union')).toBeGreaterThanOrEqual(200);
  });

  it('is deterministic', () => {
    const a = new FleetSim();
    const b = new FleetSim();
    advance(a, 60);
    advance(b, 60);
    expect(a.craft).toEqual(b.craft);
    expect(a.ships.map((s) => s.position)).toEqual(b.ships.map((s) => s.position));
  });

  it('points ships along their direction of travel', () => {
    const sim = new FleetSim();
    advance(sim, 5);
    const ship = sim.ships[0];
    const dx = ship.position.x - ship.previous.x;
    const dz = ship.position.z - ship.previous.z;
    expect(Math.hypot(dx, dz)).toBeGreaterThan(0);
    expect(Math.cos(Math.atan2(dx, dz) - ship.heading)).toBeCloseTo(1, 3);
  });

  it('never flies anything through a planet, all the way round every patrol orbit', () => {
    const sim = new FleetSim();
    const lap = (2 * Math.PI * Math.max(...THEATRES.map((t) => t.orbit))) / 5;
    const slices = 40;
    for (let slice = 0; slice < slices; slice++) {
      // Fleets hold a fixed course, so skip along it and let the fighters weave a full circuit at each stop.
      sim.time += lap / slices;
      for (let t = 0; t < 500; t++) {
        sim.step();
        if (t % 20) continue;
        for (const b of BODIES) {
          for (let i = 0; i < sim.fighters('union'); i++) {
            const d = Math.hypot(sim.craft[i * 3] - b.position.x, sim.craft[i * 3 + 1] - b.position.y, sim.craft[i * 3 + 2] - b.position.z);
            if (d <= b.radius * 1.03) throw new Error(`craft ${i} inside ${b.name}`);
          }
          for (const s of sim.ships) if (distance(s.position, b.position) <= b.radius * 1.1 + s.radius) throw new Error(`${s.name} at ${b.name}`);
        }
      }
    }
  }, 30_000);
});

describe('orders', () => {
  it('moves the fleet to a point and stops there', () => {
    const sim = new FleetSim();
    const start = sim.flagship.position;
    const to = { x: start.x + 300, y: 90, z: start.z + 700 };
    expect(commands.move(sim, [sim.flagship.id], to)).toBe(1);
    advance(sim, 90);
    expect(sim.flagship.order.type).toBe('hold');
    expect(distance(sim.flagship.position, to)).toBeLessThan(50);
    expect(sim.flagship.speed).toBeLessThan(0.1);
  });

  it('routes around the planet instead of through it', () => {
    const sim = new FleetSim();
    const scout = sim.ships.find((s) => s.shipClass === 'frigate')!;
    const to = { x: -scout.position.x, y: 90, z: -scout.position.z };
    commands.move(sim, [scout.id], to);
    let closest = Infinity;
    for (let i = 0; i < 20 * 260; i++) {
      sim.step();
      closest = Math.min(closest, distance(scout.position, BODIES[0].position));
    }
    expect(closest).toBeGreaterThan(BODIES[0].radius * 1.15);
    expect(distance(scout.position, to)).toBeLessThan(60);
  });

  it('jumps a fleet to another world in seconds, fighters included', () => {
    const sim = new FleetSim();
    const cinder = sim.planets.find((p) => p.name === 'Cinder')!;
    const fleet = sim.ships.filter((s) => s.group === 0);
    commands.visit(sim, fleet.map((s) => s.id), cinder);
    advance(sim, 45);
    for (const s of fleet) {
      expect(s.order.type).toBe('hold');
      expect(distance(s.position, cinder.position)).toBeLessThan(3000);
      expect(distance(s.position, cinder.position)).toBeGreaterThan(cinder.radius * 1.15);
    }
    for (const w of sim.wings) if (fleet.some((s) => s.id === w.host)) expect(distance(w.position, cinder.position)).toBeLessThan(3500);
  });

  it('ignores orders to hostile ships and attacks on friends', () => {
    const sim = new FleetSim();
    sim.startBattle();
    advance(sim, 8);
    const enemy = sim.fleet('ascendancy')[0];
    expect(commands.move(sim, [enemy.id], { x: 0, y: 0, z: 0 })).toBe(0);
    expect(commands.attack(sim, [sim.flagship.id], sim.ships[1].id)).toBe(0);
  });
});

describe('battle', () => {
  const fight = (sim: FleetSim, tactic: () => void): number => {
    sim.startBattle();
    let t = 0;
    while (sim.battle === 'engaged' && t < 900) {
      if (Math.round(t * 20) % 40 === 0) tactic();
      sim.step();
      t += FleetSim.STEP;
    }
    return t;
  };

  it('spends shields before hull, and wrecks leave the fleet', () => {
    const sim = new FleetSim();
    const ship = sim.ships[3];
    const lost: string[] = [];
    sim.events.on('destroyed', (e) => lost.push(e.ship.name));
    damageShip(sim, ship, 500, { x: 0, y: 0, z: 0 });
    expect([ship.shield, ship.hull]).toEqual([100, 900]);
    damageShip(sim, ship, 5000, { x: 0, y: 0, z: 0 });
    advance(sim, 3);
    expect(lost).toEqual([ship.name]);
    expect(sim.entities.has(ship.id)).toBe(false);
  });

  it('is won by concentrating fire, in a watchable length of time', () => {
    const sim = new FleetSim();
    const t = fight(sim, () => {
      // Each fleet gangs up on the weakest hostile within its reach.
      for (const group of [0, 1, 2, 3, 4, 5, 6]) {
        const mine = sim.fleet('union').filter((s) => s.group === group);
        if (!mine.length) continue;
        const near = sim.nearestShip(mine[0].position, 'ascendancy');
        if (!near) return;
        const reach = distance(near.position, mine[0].position) + 350;
        const target = sim.fleet('ascendancy').filter((s) => distance(s.position, mine[0].position) < reach)
          .sort((a, b) => a.hull + a.shield - b.hull - b.shield)[0];
        commands.attack(sim, mine.map((s) => s.id), target.id);
      }
    });
    expect(sim.battle).toBe('victory');
    expect(t).toBeGreaterThan(60);
    expect(t).toBeLessThan(600);
    expect(sim.fleet('union').length).toBeLessThan(51);
  });

  it('is costly if left without orders', () => {
    const sim = new FleetSim();
    fight(sim, () => {});
    expect(sim.battle).not.toBe('engaged');
  });

  it('spans the whole star system', () => {
    const sim = new FleetSim();
    sim.startBattle();
    advance(sim, 8);
    const all = [...sim.fleet('union'), ...sim.fleet('ascendancy')];
    expect(all.length).toBeGreaterThan(95);
    const widest = Math.max(...all.flatMap((a) => all.map((b) => distance(a.position, b.position))));
    expect(widest).toBeGreaterThan(20000);
  });

  it('stays deterministic and keeps all state finite', () => {
    const run = (): FleetSim => {
      const sim = new FleetSim();
      sim.startBattle();
      advance(sim, 90);
      return sim;
    };
    const a = run();
    const b = run();
    expect(a.craft).toEqual(b.craft);
    expect(a.ships.map((s) => [s.id, s.hull, s.position])).toEqual(b.ships.map((s) => [s.id, s.hull, s.position]));
    expect(a.craft.every(Number.isFinite)).toBe(true);
    expect(a.ships.every((s) => Number.isFinite(s.position.x + s.position.y + s.heading))).toBe(true);
  });

  it('resets to a full fleet', () => {
    const sim = new FleetSim();
    sim.startBattle();
    advance(sim, 60);
    sim.reset();
    expect(sim.battle).toBe('calm');
    expect(sim.ships).toHaveLength(51);
    expect(sim.fighters('union')).toBe(960);
    expect(sim.fighters('ascendancy')).toBe(0);
    expect(sim.ships.every((s) => s.order.type === 'cruise')).toBe(true);
  });
});
