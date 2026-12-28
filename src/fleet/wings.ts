import { hash2 } from '../core/noise';
import { spawnProjectile } from './combat';
import { isActive } from './entities';
import type { FleetEntity, WingEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { FIGHTER, FIGHTERS_PER_WING, JUMP } from './system';
import type { Vec3 } from './system';
import { distance } from './vector';

export function updateWings(sim: FleetSim, dt: number): void {
  for (const w of [...sim.wings]) {
    chooseTarget(sim, w);
    fly(sim, w, dt);
    if (dt > 0) fire(sim, w, dt);
  }
}

const hostileTo = (w: WingEntity, e: FleetEntity | undefined): boolean =>
  (isActive(e) || e?.kind === 'wing') && (e as WingEntity).owner !== w.owner;

function home(sim: FleetSim, w: WingEntity): Vec3 {
  if (w.post) return w.post;
  const host = sim.entities.get(w.host);
  if (host) return host.position;
  // The host is gone: adopt the closest friendly ship.
  const next = sim.nearestShip(w.centre, w.owner);
  if (next) w.host = next.id;
  return next ? next.position : w.centre;
}

function chooseTarget(sim: FleetSim, w: WingEntity): void {
  const current = sim.entities.get(w.targetId);
  const base = home(sim, w);
  if (hostileTo(w, current)) {
    if (w.ordered || distance(current!.position, base) < 1100) return;
  }
  w.targetId = 0;
  w.ordered = false;
  if (sim.battle !== 'engaged') return;
  // Every other wing flies as interceptors; the rest go straight for the ships.
  if (w.first % (FIGHTERS_PER_WING * 2) === 0) {
    let best = 620;
    for (const o of sim.wings) {
      const d = distance(o.position, w.centre);
      if (o.owner === w.owner || d >= best) continue;
      best = d;
      w.targetId = o.id;
    }
    if (w.targetId) return;
  }
  const host = sim.entities.get(w.host);
  const shared = host?.kind === 'ship' ? sim.entities.get(host.targetId) : undefined;
  w.targetId = isActive(shared) ? shared.id : (sim.nearestShip(base, w.owner === 'union' ? 'ascendancy' : 'union', 900)?.id ?? 0);
}

/** Craft weave a figure-eight around a moving centre that chases the wing's target or home. */
function fly(sim: FleetSim, w: WingEntity, dt: number): void {
  const target = sim.entities.get(w.targetId);
  const goal = target ? target.position : home(sim, w);
  const d = distance(goal, w.centre);
  const reach = FIGHTER.speed * dt;
  const host = sim.entities.get(w.host);
  // Fighters ride through warp with their host, and jump back to it if left at another world.
  const carried = (host?.kind === 'ship' && host.order.type === 'warp' && !target) || (!target && d > JUMP.minimum);
  if (d <= reach || dt === 0 || carried) Object.assign(w.centre, goal);
  else {
    w.centre.x += ((goal.x - w.centre.x) / d) * reach;
    w.centre.y += ((goal.y - w.centre.y) / d) * reach;
    w.centre.z += ((goal.z - w.centre.z) / d) * reach;
  }
  const o = w.orbit;
  // Attack runs pull the pattern in tight around the target.
  const wanted = target ? (target.radius * 1.15 + 22 + (w.first % 5) * 7) / o.a : 1;
  w.scale += (wanted - w.scale) * Math.min(1, dt * 0.8);
  const rate = o.rate / Math.max(0.35, w.scale);
  w.theta += rate * dt;

  const a = o.a * w.scale;
  const b = o.b * w.scale;
  const ct = Math.cos(o.tilt);
  const st = Math.sin(o.tilt);
  const mean = { x: 0, y: 0, z: 0 };
  for (let i = 0; i < FIGHTERS_PER_WING; i++) {
    const k = w.first + i;
    if (!sim.craftAlive[k]) continue;
    // Each craft flies the leader's path slightly behind and to one side, forming a loose V.
    const row = Math.ceil(i / 2);
    const side = i % 2 ? 1 : -1;
    const theta = w.theta - row * 0.17 * rate;
    const spread = 1 + (row * side * 4.2) / a;
    const x = Math.cos(theta) * a * spread;
    const z = Math.sin(theta) * b * spread;
    const y = Math.sin(theta * 2 + o.phase) * o.h + Math.sin(sim.time * 0.9 + i * 2.1 + o.phase) * 0.7 + 6;
    sim.craft[k * 3] = w.centre.x + x * ct - y * st;
    sim.craft[k * 3 + 1] = w.centre.y + x * st + y * ct;
    sim.craft[k * 3 + 2] = w.centre.z + z;
    mean.x += sim.craft[k * 3];
    mean.y += sim.craft[k * 3 + 1];
    mean.z += sim.craft[k * 3 + 2];
  }
  w.position.x = mean.x / w.alive;
  w.position.y = mean.y / w.alive;
  w.position.z = mean.z / w.alive;
}

function fire(sim: FleetSim, w: WingEntity, dt: number): void {
  w.cooldown -= dt;
  const target = sim.entities.get(w.targetId);
  if (!target || w.cooldown > 0) return;
  const shooter = livingCraft(sim, w);
  const from = { x: sim.craft[shooter * 3], y: sim.craft[shooter * 3 + 1], z: sim.craft[shooter * 3 + 2] };
  if (distance(from, target.position) > FIGHTER.range) return;
  // A thinned wing shoots proportionally less often.
  w.cooldown = (FIGHTER.cooldown * FIGHTERS_PER_WING) / w.alive;
  if (target.kind === 'ship' || target.kind === 'wing') spawnProjectile(sim, 'pulse', w.owner, from, target, FIGHTER.damage);
}

/** A pseudo-random surviving craft of the wing. */
export function livingCraft(sim: FleetSim, w: WingEntity): number {
  const start = Math.floor(sim.random() * FIGHTERS_PER_WING);
  for (let i = 0; i < FIGHTERS_PER_WING; i++) {
    const k = w.first + ((start + i) % FIGHTERS_PER_WING);
    if (sim.craftAlive[k]) return k;
  }
  return w.first;
}

export function damageWing(sim: FleetSim, w: WingEntity, damage: number, craft: number): void {
  if (!sim.entities.has(w.id)) return;
  w.hull -= damage;
  while (w.alive > 0 && w.hull <= (w.alive - 1) * FIGHTER.hull) {
    const k = sim.craftAlive[craft] ? craft : livingCraft(sim, w);
    sim.craftAlive[k] = 0;
    w.alive--;
    sim.events.emit('craftLost', { index: k, owner: w.owner });
  }
  if (w.alive === 0) sim.removeWing(w);
}

/** Leaderless fighters are lost one by one once their fleet is gone. */
export function scatterWings(sim: FleetSim): void {
  for (const w of [...sim.wings]) {
    if (sim.ships.some((s) => s.owner === w.owner)) continue;
    if (hash2(Math.floor(sim.time * 20), w.id, 3) < 0.12) damageWing(sim, w, FIGHTER.hull, livingCraft(sim, w));
  }
}
