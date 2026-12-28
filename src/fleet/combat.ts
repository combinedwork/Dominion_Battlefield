import { angleDelta } from '../core/math';
import { isActive } from './entities';
import type { Projectile, ShipEntity, WingEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { engage } from './navigation';
import { SHIPS } from './system';
import type { Owner, Vec3, WeaponDef } from './system';
import { distance, toLocal, toWorld } from './vector';
import { damageWing, livingCraft, scatterWings } from './wings';

const PROJECTILE_SPEED = { plasma: 260, flak: 420, pulse: 340 };
/** Distance at which a waiting ship notices an enemy. */
const WATCH_RANGE = 3200;
const SHIELD_DELAY = 9;
const SHIELD_REGEN = 0.02;
const foe = (owner: Owner): Owner => (owner === 'union' ? 'ascendancy' : 'union');

export function updateCombat(sim: FleetSim, dt: number): void {
  for (const s of [...sim.ships]) {
    if (s.dyingUntil) {
      if (sim.time >= s.dyingUntil) {
        sim.removeShip(s);
        sim.events.emit('destroyed', { ship: s });
      }
      continue;
    }
    const def = SHIPS[s.shipClass];
    if (sim.time - s.lastHit > SHIELD_DELAY) s.shield = Math.min(def.shield, s.shield + def.shield * SHIELD_REGEN * dt);
    if (sim.battle !== 'engaged' || s.order.type === 'warp') continue;
    chooseTarget(sim, s);
    s.weapons.forEach((state, i) => {
      state.cooldown -= dt;
      if (state.cooldown <= 0) fireWeapon(sim, s, def.weapons[i], state);
    });
  }
  moveProjectiles(sim, dt);
  if (sim.battle === 'victory' || sim.battle === 'defeat') scatterWings(sim);
}

/** Obeys an attack order; otherwise trains guns on the nearest hostile in range. */
function chooseTarget(sim: FleetSim, s: ShipEntity): void {
  if (s.order.type === 'attack') {
    if (isActive(sim.entities.get(s.order.targetId))) {
      s.targetId = s.order.targetId;
      return;
    }
    // The player's ships pick up nearby hostiles after a kill but do not chase across the system.
    const next = sim.nearestShip(s.position, foe(s.owner), s.owner === 'union' ? 1000 : Infinity);
    if (next) engage(sim, s, next);
    else s.order = { type: 'hold' };
    s.targetId = next?.id ?? 0;
    return;
  }
  if (s.owner === 'ascendancy' && s.order.type !== 'jump') {
    if (s.waits) {
      if (sim.time - s.lastHit > 5 && !sim.nearestShip(s.position, 'union', WATCH_RANGE)) return;
      s.waits = false;
    }
    // Heavy ships hunt capital ships; escorts take whatever is closest.
    const heavy = !SHIPS[s.shipClass].circles;
    const target = (heavy ? sim.nearestShip(s.position, 'union', Infinity, 40) : null) ?? sim.nearestShip(s.position, 'union');
    if (target) engage(sim, s, target);
    return;
  }
  const range = Math.max(...SHIPS[s.shipClass].weapons.map((w) => w.range));
  const current = sim.entities.get(s.targetId);
  if (isActive(current) && distance(current.position, s.position) < range) return;
  s.targetId = sim.nearestShip(s.position, foe(s.owner), range)?.id ?? 0;
}

function fireWeapon(sim: FleetSim, s: ShipEntity, w: WeaponDef, state: { cooldown: number; mount: number }): void {
  const [x, y, z] = w.mounts[state.mount % w.mounts.length];
  const offset = toWorld({ x, y, z }, s.heading);
  const muzzle = { x: s.position.x + offset.x, y: s.position.y + offset.y, z: s.position.z + offset.z };
  const reload = (): void => {
    state.mount++;
    state.cooldown = w.cooldown * (0.85 + sim.random() * 0.3);
  };

  if (w.kind === 'flak') {
    let best: WingEntity | null = null;
    let bestD = w.range;
    for (const o of sim.wings) {
      const d = distance(o.position, s.position);
      if (o.owner === s.owner || d >= bestD) continue;
      best = o;
      bestD = d;
    }
    if (!best) return;
    reload();
    spawnProjectile(sim, 'flak', s.owner, muzzle, best, w.damage);
    return;
  }

  // An out-of-reach order target does not silence the guns.
  let target = sim.entities.get(s.targetId);
  if (!isActive(target) || !bears(s, target, w)) target = sim.nearestShip(s.position, foe(s.owner), w.range) ?? undefined;
  if (!isActive(target) || !bears(s, target, w)) return;
  reload();
  if (w.kind === 'plasma') {
    spawnProjectile(sim, 'plasma', s.owner, muzzle, target, w.damage);
    return;
  }
  const hit = surfacePoint(sim, target, muzzle);
  sim.events.emit('beam', { source: s, mount: { x, y, z }, target, hit, kind: w.kind });
  damageShip(sim, target, w.damage, hit);
}

function bears(s: ShipEntity, target: ShipEntity, w: WeaponDef): boolean {
  if (distance(s.position, target.position) - target.radius * 0.5 > w.range) return false;
  if (!w.arc) return true;
  const bearing = Math.atan2(target.position.x - s.position.x, target.position.z - s.position.z);
  return Math.abs(angleDelta(s.heading, bearing)) < w.arc;
}

/** Where a shot from `from` strikes the target, in its local axes: on the shield bubble, or the hull once that fails. */
function surfacePoint(sim: FleetSim, target: ShipEntity, from: Vec3): Vec3 {
  const { half } = SHIPS[target.shipClass];
  const p = target.position;
  // Aim along the length of the ship rather than always at its centre.
  const along = (sim.random() - 0.5) * half.z * 1.2;
  const d = toLocal({ x: from.x - p.x, y: from.y - p.y, z: from.z - p.z }, target.heading);
  d.z -= along;
  d.y += (sim.random() - 0.5) * half.y;
  const cover = target.shield > 0 ? 1.28 : 0.62;
  const hx = half.x * cover;
  const hy = half.y * cover;
  const hz = half.z * cover;
  // Solve for the ellipsoid surface along the ray from the aim point towards the shooter.
  const az = Math.max(-hz * 0.9, Math.min(hz * 0.9, along));
  const A = (d.x / hx) ** 2 + (d.y / hy) ** 2 + (d.z / hz) ** 2;
  const B = (2 * az * d.z) / hz ** 2;
  const C = (az / hz) ** 2 - 1;
  const t = A > 1e-9 ? (-B + Math.sqrt(Math.max(0, B * B - 4 * A * C))) / (2 * A) : 0;
  return { x: d.x * t, y: d.y * t, z: az + d.z * t };
}

export function spawnProjectile(
  sim: FleetSim, kind: Projectile['kind'], owner: Owner, from: Vec3, target: ShipEntity | WingEntity, damage: number,
): void {
  const projectile: Projectile = {
    id: sim.newId(), kind, owner, position: { ...from }, previous: { ...from }, velocity: { x: 0, y: 0, z: 0 },
    targetId: target.id, craft: target.kind === 'wing' ? livingCraft(sim, target) : -1,
    aim: target.kind === 'ship' ? surfacePoint(sim, target, from) : { x: 0, y: 0, z: 0 },
    damage, expires: sim.time + 5,
  };
  sim.projectiles.push(projectile);
  sim.events.emit('shot', { projectile });
}

function moveProjectiles(sim: FleetSim, dt: number): void {
  sim.projectiles = sim.projectiles.filter((p) => {
    const target = sim.entities.get(p.targetId);
    const goal = aimPoint(sim, p, target);
    const step = PROJECTILE_SPEED[p.kind] * dt;
    if (goal) {
      const d = distance(goal, p.position);
      if (d <= step) {
        if (target?.kind === 'wing') damageWing(sim, target, p.damage, p.craft);
        else if (isActive(target)) damageShip(sim, target, p.damage, p.aim);
        return false;
      }
      const k = PROJECTILE_SPEED[p.kind] / d;
      p.velocity.x = (goal.x - p.position.x) * k;
      p.velocity.y = (goal.y - p.position.y) * k;
      p.velocity.z = (goal.z - p.position.z) * k;
    }
    // With its target gone, a shot flies on until it burns out.
    p.position.x += p.velocity.x * dt;
    p.position.y += p.velocity.y * dt;
    p.position.z += p.velocity.z * dt;
    return sim.time < p.expires;
  });
}

function aimPoint(sim: FleetSim, p: Projectile, target: ReturnType<FleetSim['entities']['get']>): Vec3 | null {
  if (target?.kind === 'ship') {
    const o = toWorld(p.aim, target.heading);
    return { x: target.position.x + o.x, y: target.position.y + o.y, z: target.position.z + o.z };
  }
  if (target?.kind !== 'wing' || !sim.craftAlive[p.craft]) return null;
  return { x: sim.craft[p.craft * 3], y: sim.craft[p.craft * 3 + 1], z: sim.craft[p.craft * 3 + 2] };
}

export function damageShip(sim: FleetSim, target: ShipEntity, damage: number, local: Vec3): void {
  if (!isActive(target)) return;
  const absorbed = Math.min(target.shield, damage);
  target.shield -= absorbed;
  target.hull -= damage - absorbed;
  target.lastHit = sim.time;
  sim.events.emit('impact', { target, local, shielded: absorbed > 0, damage });
  if (target.hull > 0) return;
  target.hull = 0;
  target.targetId = 0;
  // Capital ships burn for a while before they break up.
  target.dyingUntil = sim.time + (target.radius > 40 ? 3.6 : 1.1);
  sim.events.emit('dying', { ship: target });
}
