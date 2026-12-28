import { describe, expect, it } from 'vitest';
import { FleetSim } from '../src/fleet/FleetSim';
import { BODIES } from '../src/fleet/system';

const advance = (sim: FleetSim, seconds: number): void => {
  for (let i = 0; i < seconds / FleetSim.STEP; i++) sim.step();
};

describe('fleet simulation', () => {
  it('fields three capital classes, escorts and hundreds of craft', () => {
    const sim = new FleetSim();
    const classes = new Set(sim.ships.map((s) => s.shipClass));
    expect(classes).toEqual(new Set(['battleship', 'carrier', 'cruiser', 'frigate']));
    expect(sim.craftCount).toBeGreaterThanOrEqual(200);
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

  it('never flies anything through a planet, over a full fleet orbit', () => {
    const sim = new FleetSim();
    for (let t = 0; t < 3000; t++) {
      sim.step();
      if (t % 5) continue;
      sim.time += 5;
      for (const b of BODIES) {
        for (let i = 0; i < sim.craftCount; i++) {
          const d = Math.hypot(sim.craft[i * 3] - b.position.x, sim.craft[i * 3 + 1] - b.position.y, sim.craft[i * 3 + 2] - b.position.z);
          if (d <= b.radius * 1.03) throw new Error(`craft ${i} inside ${b.name}`);
        }
        for (const s of sim.ships) {
          const d = Math.hypot(s.position.x - b.position.x, s.position.y - b.position.y, s.position.z - b.position.z);
          expect(d).toBeGreaterThan(b.radius * 1.1 + s.radius);
        }
      }
    }
  });
});
