import { angleDelta, clamp, turnTowards } from '../core/math';
import { isActive } from './entities';
import type { ShipEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { BODIES, JUMP, SHIPS, THEATRES, TRANSIT } from './system';
import type { ShipOrder } from './entities';
import type { Vec3 } from './system';
import { distance } from './vector';

const CRUISE_SPEED = 5;
/** Side-lit by the star, so both hulls and planet show relief. */
const START_ANGLE = 1.6;
/** Ships keep this multiple of a planet's radius away from its centre. */
export const PLANET_CLEARANCE = 1.22;

export function updateNavigation(sim: FleetSim, dt: number): void {
  for (const s of sim.ships) {
    if (s.order.type === 'cruise') cruise(sim, s);
    else if (s.order.type === 'warp') warp(sim, s, s.order);
    else steer(sim, s, dt);
  }
  if (dt > 0) separate(sim, dt);
}

/** The patrol: a wide, slow orbit around the fleet's world in formation. */
function cruise(sim: FleetSim, s: ShipEntity): void {
  const { body, orbit } = THEATRES[s.station];
  const angle = START_ANGLE + (sim.time * CRUISE_SPEED) / orbit;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  s.position.x = body.position.x + cos * orbit - sin * s.slot.z + cos * s.slot.x;
  s.position.y = body.position.y + 90 + s.slot.y + Math.sin(sim.time * 0.18 + s.slot.x) * 0.012 * s.radius;
  s.position.z = body.position.z + sin * orbit + cos * s.slot.z + sin * s.slot.x;
  s.heading = Math.atan2(-sin, cos);
  s.speed = CRUISE_SPEED;
}

/** Middle of the patrol formation at a world. */
export function patrolPoint(sim: FleetSim, station: number): Vec3 {
  const { body, orbit } = THEATRES[station];
  const angle = START_ANGLE + (sim.time * CRUISE_SPEED) / orbit;
  return { x: body.position.x + Math.cos(angle) * orbit, y: body.position.y + 90, z: body.position.z + Math.sin(angle) * orbit };
}

function warp(sim: FleetSim, s: ShipEntity, order: Extract<ShipOrder, { type: 'warp' }>): void {
  const t = clamp((sim.time - order.from) / (order.until - order.from), 0, 1);
  const behind = order.run * Math.pow(1 - t, 4);
  s.position.x = order.to.x - Math.sin(s.heading) * behind;
  s.position.y = order.to.y;
  s.position.z = order.to.z - Math.cos(s.heading) * behind;
  if (t < 1) return;
  s.speed = SHIPS[s.shipClass].speed;
  s.order = order.then;
  sim.events.emit('warp', { ship: s });
}

/** Length of the approach streak: long, but never through a planet. */
export function approachRun(to: Vec3, heading: number): number {
  let run = 9000;
  for (const b of BODIES) {
    const dx = b.position.x - to.x;
    const dz = b.position.z - to.z;
    const back = -(dx * Math.sin(heading) + dz * Math.cos(heading));
    const miss = Math.hypot(dx + Math.sin(heading) * back, b.position.y - to.y, dz + Math.cos(heading) * back);
    if (back > 0 && miss < b.radius * 1.15) run = Math.min(run, Math.max(200, back - b.radius * 1.2));
  }
  return run;
}

/** Lines up on the destination, then leaves normal space. */
function chargeJump(sim: FleetSim, s: ShipEntity, order: Extract<ShipOrder, { type: 'jump' }>, dt: number): void {
  const def = SHIPS[s.shipClass];
  const bearing = Math.atan2(order.to.x - s.position.x, order.to.z - s.position.z);
  s.heading = turnTowards(s.heading, bearing, def.turn * 3 * dt);
  const change = def.acceleration * dt;
  s.speed += clamp(def.speed * 0.5 - s.speed, -change, change);
  s.position.x += Math.sin(s.heading) * s.speed * dt;
  s.position.z += Math.cos(s.heading) * s.speed * dt;
  if (sim.time < order.departs || Math.abs(angleDelta(s.heading, bearing)) > 0.03) return;
  const from = sim.time + 1 + distance(s.position, order.to) / JUMP.speed;
  const run = approachRun(order.to, s.heading);
  sim.events.emit('jump', { ship: s, from: { ...s.position } });
  s.order = { type: 'warp', to: order.to, from, until: from + JUMP.arrival, run, then: order.then };
  s.targetId = 0;
  warp(sim, s, s.order);
  Object.assign(s.previous, s.position);
}

export function jump(sim: FleetSim, s: ShipEntity, to: Vec3, then: ShipOrder): void {
  // A slight stagger, so a fleet leaves ship by ship.
  s.order = { type: 'jump', to, departs: sim.time + JUMP.charge + (s.id % 8) * 0.15, then };
}

/** Attacks a ship, jumping to within gun reach first if it is at another world. */
export function engage(sim: FleetSim, s: ShipEntity, target: ShipEntity): void {
  const order: ShipOrder = { type: 'attack', targetId: target.id };
  const p = target.position;
  const d = distance(p, s.position);
  if (d < JUMP.minimum) {
    s.order = order;
    return;
  }
  // Spread arrivals across a line so ships do not come out on top of each other.
  const back = { x: (s.position.x - p.x) / d, z: (s.position.z - p.z) / d };
  const side = ((s.id % 9) - 4) * 130;
  const depth = 950 + (s.id % 4) * 110;
  const to = { x: p.x + back.x * depth - back.z * side, y: p.y + ((s.id % 5) - 2) * 22, z: p.z + back.z * depth + back.x * side };
  jump(sim, s, clearOfPlanets(to, s.radius), order);
}

/** Moves a point out of any planet's exclusion zone. */
export function clearOfPlanets(p: Vec3, margin: number): Vec3 {
  for (const b of BODIES) {
    const dx = p.x - b.position.x;
    const dz = p.z - b.position.z;
    const d = Math.hypot(dx, dz) || 1;
    const safe = b.radius * PLANET_CLEARANCE + margin + 20;
    if (d < safe) return { x: b.position.x + (dx / d) * safe, y: p.y, z: b.position.z + (dz / d) * safe };
  }
  return p;
}

function steer(sim: FleetSim, s: ShipEntity, dt: number): void {
  if (s.order.type === 'jump' && !s.dyingUntil) return chargeJump(sim, s, s.order, dt);
  const def = SHIPS[s.shipClass];
  const { goal, throttle } = s.dyingUntil ? { goal: null, throttle: 0 } : objective(sim, s);
  let wanted = 0;
  if (goal) {
    const via = aroundPlanets(s, goal);
    const dx = via.x - s.position.x;
    const dz = via.z - s.position.z;
    const flat = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const off = Math.abs(angleDelta(s.heading, bearing));
    if (flat > 1) s.heading = turnTowards(s.heading, bearing, def.turn * dt);
    // Slow down to turn, and brake in time to stop on the goal.
    const braking = via === goal && s.order.type === 'move' ? Math.sqrt(2 * def.acceleration * 0.7 * flat) : Infinity;
    const boost = inTransit(sim, s, goal) ? TRANSIT.boost : 1;
    wanted = Math.min(def.speed * boost * throttle * Math.max(0.18, Math.cos(Math.min(off, 1.5))), braking);
    const climb = clamp((goal.y - s.position.y) * 0.4, -def.speed * 0.35, def.speed * 0.35);
    s.position.y += climb * dt;
    if (s.order.type === 'move' && (flat < 7 || (flat < 45 && off > 1.1)) && Math.abs(goal.y - s.position.y) < 12) s.order = { type: 'hold' };
  }
  // Shedding transit speed is quicker than building it.
  const change = def.acceleration * (s.speed > def.speed ? 3 : 1.5) * dt;
  s.speed += clamp(wanted - s.speed, -change, change);
  s.position.x += Math.sin(s.heading) * s.speed * dt;
  s.position.z += Math.cos(s.heading) * s.speed * dt;
}

function inTransit(sim: FleetSim, s: ShipEntity, goal: Vec3): boolean {
  return distance(goal, s.position) > TRANSIT.minimumTrip && !sim.nearestShip(s.position, s.owner === 'union' ? 'ascendancy' : 'union', TRANSIT.hostileRange);
}

function objective(sim: FleetSim, s: ShipEntity): { goal: Vec3 | null; throttle: number } {
  if (s.order.type === 'move') return { goal: s.order.to, throttle: 1 };
  if (s.order.type !== 'attack') return { goal: null, throttle: 0 };
  const target = sim.entities.get(s.order.targetId);
  if (!isActive(target)) return { goal: null, throttle: 0 };
  const def = SHIPS[s.shipClass];
  const p = target.position;
  const d = distance(p, s.position);
  if (def.circles && d < def.standoff * 1.5) {
    // Aim a little further round the circle; odd and even ships go opposite ways.
    const a = Math.atan2(s.position.x - p.x, s.position.z - p.z) + (s.id % 2 ? 0.7 : -0.7);
    return { goal: { x: p.x + Math.sin(a) * def.standoff, y: p.y + ((s.id % 5) - 2) * 14, z: p.z + Math.cos(a) * def.standoff }, throttle: 0.9 };
  }
  return { goal: p, throttle: d > def.standoff ? 1 : 0.06 };
}

/** If a planet blocks the straight line to the goal, returns a point that skirts it. */
function aroundPlanets(s: ShipEntity, goal: Vec3): Vec3 {
  const p = s.position;
  const dx = goal.x - p.x;
  const dz = goal.z - p.z;
  const length = Math.hypot(dx, dz);
  if (length < 1) return goal;
  for (const b of BODIES) {
    const safe = b.radius * PLANET_CLEARANCE + s.radius;
    const cx = b.position.x - p.x;
    const cz = b.position.z - p.z;
    const inside = Math.hypot(cx, cz) < safe;
    if (inside) return { x: b.position.x - cx * 3, y: goal.y, z: b.position.z - cz * 3 };
    const along = (cx * dx + cz * dz) / length;
    if (along <= 0 || along - safe > length) continue;
    // Offset of the line's closest point from the planet's centre.
    let ox = (dx / length) * along - cx;
    let oz = (dz / length) * along - cz;
    let miss = Math.hypot(ox, oz);
    if (miss >= safe) continue;
    if (miss < 1) {
      ox = -dz / length;
      oz = dx / length;
      miss = 1;
    }
    const k = (safe * 1.12) / miss;
    return { x: b.position.x + ox * k, y: goal.y, z: b.position.z + oz * k };
  }
  return goal;
}

/** Gently pushes hulls apart, vertically as well, so formations never interpenetrate. */
function separate(sim: FleetSim, dt: number): void {
  const free = sim.ships.filter((s) => s.order.type !== 'cruise' && s.order.type !== 'warp');
  for (let i = 0; i < free.length; i++) {
    for (let j = i + 1; j < free.length; j++) {
      const a = free[i];
      const b = free[j];
      if (Math.abs(a.position.x - b.position.x) > 200 || Math.abs(a.position.z - b.position.z) > 200) continue;
      const d = distance(a.position, b.position);
      const min = (a.radius + b.radius) * 0.85 + 12;
      if (d >= min) continue;
      const push = Math.min(14, (min - d) * 0.6) * dt;
      const k = d > 0.01 ? 1 / d : 0;
      const n = { x: (b.position.x - a.position.x) * k, y: d > 0.01 ? (b.position.y - a.position.y) * k : 1, z: (b.position.z - a.position.z) * k };
      // Heavier ships give less way.
      const share = b.radius / (a.radius + b.radius);
      a.position.x -= n.x * push * share;
      a.position.y -= n.y * push * share;
      a.position.z -= n.z * push * share;
      b.position.x += n.x * push * (1 - share);
      b.position.y += n.y * push * (1 - share);
      b.position.z += n.z * push * (1 - share);
    }
  }
}
