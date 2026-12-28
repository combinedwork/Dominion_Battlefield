/** Every player order enters the simulation here, so input, tests and later networking share one validated path. */
import { isActive } from './entities';
import type { PlanetEntity, ShipEntity, WingEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { clearOfPlanets, engage, jump } from './navigation';
import { JUMP, THEATRES, nearestTheatre } from './system';
import type { Vec3 } from './system';
import { distance } from './vector';

function owned(sim: FleetSim, ids: Iterable<number>): { ships: ShipEntity[]; wings: WingEntity[] } {
  const ships: ShipEntity[] = [];
  const wings: WingEntity[] = [];
  for (const id of ids) {
    const e = sim.entities.get(id);
    if (isActive(e) && e.owner === 'union') ships.push(e);
    else if (e?.kind === 'wing' && e.owner === 'union') wings.push(e);
  }
  return { ships, wings };
}

export const commands = {
  /** Sends a group to a planet: to its patrol distance, on the side they are coming from. */
  visit(sim: FleetSim, ids: Iterable<number>, planet: PlanetEntity): Vec3 | null {
    const { ships, wings } = owned(sim, ids);
    const lead = ships[0] ?? wings[0];
    if (!lead) return null;
    const p = planet.position;
    const reach = THEATRES.find((t) => t.body === planet.body)?.orbit ?? planet.radius * 1.9;
    const d = Math.hypot(lead.position.x - p.x, lead.position.z - p.z) || 1;
    const to = { x: p.x + ((lead.position.x - p.x) / d) * reach, y: p.y + 90, z: p.z + ((lead.position.z - p.z) / d) * reach };
    this.move(sim, ids, to);
    return to;
  },

  /** Sends a group to a point, keeping its shape but closing up stragglers. Returns how many units obeyed. */
  move(sim: FleetSim, ids: Iterable<number>, to: Vec3): number {
    const { ships, wings } = owned(sim, ids);
    if (ships.length) {
      const c = { x: 0, y: 0, z: 0 };
      for (const s of ships) {
        c.x += s.position.x / ships.length;
        c.y += s.position.y / ships.length;
        c.z += s.position.z / ships.length;
      }
      const spread = Math.max(...ships.map((s) => Math.hypot(s.position.x - c.x, s.position.z - c.z)));
      const k = Math.min(1, (170 + ships.length * 22) / Math.max(1, spread));
      for (const s of ships) {
        const goal = { x: to.x + (s.position.x - c.x) * k, y: to.y + (s.position.y - c.y) * k, z: to.z + (s.position.z - c.z) * k };
        if (distance(goal, s.position) < JUMP.minimum) s.order = { type: 'move', to: clearOfPlanets(goal, s.radius) };
        else {
          // Arrive level with the world being jumped to rather than the one left behind.
          const height = nearestTheatre(to).body.position.y + 90 + (s.position.y - c.y) * k;
          jump(sim, s, clearOfPlanets({ ...goal, y: height }, s.radius), { type: 'hold' });
        }
      }
    }
    for (const w of wings) {
      w.post = clearOfPlanets({ ...to }, 200);
      w.targetId = 0;
      w.ordered = false;
    }
    return ships.length + wings.length;
  },

  attack(sim: FleetSim, ids: Iterable<number>, targetId: number): number {
    const target = sim.entities.get(targetId);
    const ship = isActive(target);
    if (!target || (!ship && target.kind !== 'wing') || (target as ShipEntity | WingEntity).owner === 'union') return 0;
    const { ships, wings } = owned(sim, ids);
    // Ships engage fighters on their own with flak; only wings can be sent after them.
    if (ship) for (const s of ships) engage(sim, s, target);
    for (const w of wings) {
      w.targetId = targetId;
      w.ordered = true;
      w.post = null;
    }
    return (ship ? ships.length : 0) + wings.length;
  },

  /** Ships stop and hold; wings return to their carrier. */
  hold(sim: FleetSim, ids: Iterable<number>): void {
    const { ships, wings } = owned(sim, ids);
    for (const s of ships) s.order = { type: 'hold' };
    for (const w of wings) {
      w.post = null;
      w.targetId = 0;
      w.ordered = false;
    }
  },
};
