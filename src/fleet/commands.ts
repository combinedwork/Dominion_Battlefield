/** Every player order enters the simulation here, so input, tests and later networking share one validated path. */
import { isActive } from './entities';
import type { ShipEntity, WingEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { PLANET_CLEARANCE } from './navigation';
import { BODIES } from './system';
import type { Vec3 } from './system';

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

/** Moves a point out of any planet's exclusion zone. */
function clearOfPlanets(p: Vec3, margin: number): Vec3 {
  for (const b of BODIES) {
    const dx = p.x - b.position.x;
    const dz = p.z - b.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const safe = b.radius * PLANET_CLEARANCE + margin + 20;
    if (d < safe) return { x: b.position.x + (dx / d) * safe, y: p.y, z: b.position.z + (dz / d) * safe };
  }
  return p;
}

export const commands = {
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
      const k = Math.min(1, 260 / Math.max(1, spread));
      for (const s of ships) {
        const goal = { x: to.x + (s.position.x - c.x) * k, y: to.y + (s.position.y - c.y) * k, z: to.z + (s.position.z - c.z) * k };
        s.order = { type: 'move', to: clearOfPlanets(goal, s.radius) };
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
    if (ship) for (const s of ships) s.order = { type: 'attack', targetId };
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
