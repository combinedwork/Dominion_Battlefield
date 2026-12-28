import { angleDelta, turnTowards } from '../../core/math';
import { PLAYER, RULES, VERSUS } from '../../config/definitions';
import type { WeaponDef, WeaponStyle } from '../../config/definitions';
import { distanceTo } from '../entities';
import type { Entity, Projectile, Unit } from '../entities';
import type { World } from '../World';

const TURRET_TURN = 5;
/** How far beyond their weapon's range units break off to chase. */
const EAGER = 5;

const chaseRange = (u: Unit, weapon: WeaponDef): number => Math.min(u.def.sight, weapon.range + EAGER);

const airborne = (e: Entity): boolean => e.type === 'unit' && !!e.def.air && !e.landed;

const submerged = (e: Entity): boolean => e.type === 'unit' && !!e.def.hover;

/** Submarines are only hurt by torpedoes and depth charges, and depth charges hurt nothing else. */
const reaches = (style: WeaponStyle, e: Entity): boolean => (submerged(e) ? style === 'torpedo' || style === 'depth' : style !== 'depth');

/** Whether a weapon can be aimed at something where it is now. Aircraft on their pads count as ground targets. */
const canHit = (weapon: WeaponDef, e: Entity): boolean => reaches(weapon.style, e) && (weapon.aims === 'both' || (weapon.aims === 'air') === airborne(e));

/** The weapon something would use on a target, or null if it has none that can hit it. */
export function weaponFor(e: Entity, target: Entity): WeaponDef | null {
  const { weapon, second } = e.def;
  return weapon && canHit(weapon, target) ? weapon : second && canHit(second, target) ? second : null;
}

/** Within `range`, which is meant for the main weapon and shrinks when only a shorter one can hit the target. */
function inReach(e: Entity, target: Entity, range: number): boolean {
  const weapon = e.def.weapon ? weaponFor(e, target) : undefined;
  if (weapon === null) return false;
  return distanceTo(e.x, e.y, target) <= range + (weapon ? weapon.range - e.def.weapon!.range : 0);
}

export function updateCombat(world: World, dt: number): void {
  for (const e of [...world.entities.values()]) {
    const weapon = e.def.weapon;
    if (!weapon) {
      if (e.type === 'unit') e.aim = e.heading;
      continue;
    }
    if (e.type === 'unit' && e.def.heals) heal(world, e, dt);
    if (e.type === 'unit' ? e.def.air : e.progress < 1) continue;
    e.cooldown = Math.max(0, e.cooldown - dt);
    const target = e.type === 'unit' ? unitTarget(world, e, weapon, dt) : autoTarget(world, e, weapon.range);
    aimAndFire(world, e, target, dt);
  }
  updateProjectiles(world, dt);
}

/** The best target in range that this side can see. */
export function nearestHostile(world: World, e: Entity, range: number): Entity | null {
  const vision = world.vision[e.owner];
  let best: Entity | null = null;
  let bestScore = Infinity;
  for (const o of world.entities.values()) {
    if (o.owner === e.owner || !inReach(e, o, range)) continue;
    const d = distanceTo(e.x, e.y, o);
    // Shoot things that shoot back before harmless structures.
    const score = d + (o.def.weapon ? 0 : 4);
    if (score < bestScore && vision.sees(o)) {
      bestScore = score;
      best = o;
    }
  }
  return best;
}

/** Keeps the current target while it stays in range, otherwise finds a new one. */
export function autoTarget(world: World, e: Entity, range: number): Entity | null {
  const current = world.entities.get(e.targetId);
  const valid = current && inReach(e, current, range) && world.vision[e.owner].sees(current) ? current : null;
  // Structures are only a fallback target: keep looking for armed hostiles meanwhile.
  if (valid?.def.weapon) return valid;
  // Looking around costs the most in a big battle, so units take turns at it.
  return (world.tick + e.id) % 5 ? valid : nearestHostile(world, e, range);
}

function unitTarget(world: World, u: Unit, weapon: WeaponDef, dt: number): Entity | null {
  const order = u.order;
  if (order.type === 'attack') {
    const target = world.entities.get(order.targetId);
    if (!target) {
      u.order = { type: 'idle' };
      u.path = [];
      return null;
    }
    if (!world.vision[u.owner].knows(target)) {
      // Lost in the fog: go and look where it was.
      u.order = { type: 'attackMove', x: target.x, y: target.y };
      world.setPath(u, target);
      return null;
    }
    // It took off or landed, and this weapon can no longer be aimed at it.
    if (!weaponFor(u, target)) {
      u.order = { type: 'idle' };
      u.path = [];
      return null;
    }
    pursue(world, u, target, dt);
    return target;
  }
  if (order.type === 'attackMove') {
    const target = autoTarget(world, u, chaseRange(u, weapon));
    if (target) {
      pursue(world, u, target, dt);
      return target;
    }
    if (u.targetId) {
      // The fight is over; resume the advance.
      u.targetId = 0;
      world.setPath(u, order);
    } else if (!u.path.length) {
      u.order = { type: 'idle' };
    }
    return null;
  }
  if (order.type === 'guard') {
    const away = Math.hypot(u.x - order.x, u.y - order.y);
    if (away < 3) order.back = false;
    else if (away > RULES.leash && !order.back) {
      order.back = true;
      world.setPath(u, order);
    }
    if (order.back) {
      if (!u.path.length) world.setPath(u, order);
      return autoTarget(world, u, weapon.range);
    }
    const target = autoTarget(world, u, chaseRange(u, weapon));
    if (target) pursue(world, u, target, dt);
    else if (away >= 3 && !u.path.length) world.setPath(u, order);
    return target;
  }
  if (order.type === 'move' && !u.path.length) u.order = { type: 'idle' };
  return autoTarget(world, u, weapon.range);
}

function pursue(world: World, u: Unit, target: Entity, dt: number): void {
  const range = weaponFor(u, target)?.range ?? 0;
  u.chaseTimer -= dt;
  if (distanceTo(u.x, u.y, target) <= range * 0.95 && world.vision[u.owner].sees(target)) {
    u.path = [];
    u.chaseTimer = 0;
  } else if (u.chaseTimer <= 0) {
    u.chaseTimer = 0.6;
    world.setPath(u, target);
  }
}

function aimAndFire(world: World, e: Entity, target: Entity | null, dt: number): void {
  e.targetId = target?.id ?? 0;
  if (!target) {
    if (e.type === 'unit') e.aim = turnTowards(e.aim, e.heading, TURRET_TURN * dt);
    return;
  }
  const want = Math.atan2(target.y - e.y, target.x - e.x);
  e.aim = turnTowards(e.aim, want, TURRET_TURN * dt);
  if (e.cooldown > 0 || Math.abs(angleDelta(e.aim, want)) > 0.12) return;
  const weapon = weaponFor(e, target);
  if (!weapon || distanceTo(e.x, e.y, target) > weapon.range || !world.vision[e.owner].sees(target)) return;
  fire(world, e, weapon, target);
}

export function fire(world: World, e: Entity, weapon: WeaponDef, target: Entity): void {
  const want = Math.atan2(target.y - e.y, target.x - e.x);
  // Without supplies the player's troops eke out what they carry.
  const supplied = e.owner !== PLAYER || world.supply.spend(weapon);
  e.cooldown = weapon.cooldown * (supplied ? 1 : RULES.dryRate);
  const x = e.x + Math.cos(want) * 0.55;
  const y = e.y + Math.sin(want) * 0.55;
  const projectile = world.addProjectile({
    x, y, fromX: x, fromY: y, prevX: x, prevY: y, tx: target.x, ty: target.y, targetId: target.id, sourceId: e.id,
    owner: e.owner, damage: weapon.damage * (e.owner === PLAYER ? 1 : world.level.damage), speed: weapon.projectileSpeed, style: weapon.style, splash: weapon.splash ?? 0,
    high: airborne(target),
  });
  world.events.emit('shot', { projectile, source: e });
}

/** Medics treat whoever nearby is hurt the most, one squad at a time. */
function heal(world: World, medic: Unit, dt: number): void {
  const { rate, range } = medic.def.heals!;
  const near = (e?: Entity): e is Unit => e?.type === 'unit' && e.owner === medic.owner && e.def.armour === 'soft' && e.hp < e.maxHp && distanceTo(medic.x, medic.y, e) <= range;
  let patient = world.entities.get(medic.patient);
  if (!near(patient) || (world.tick + medic.id) % 15 === 0) {
    patient = undefined;
    for (const e of world.entities.values()) if (near(e) && (!patient || e.hp / e.maxHp < patient.hp / patient.maxHp)) patient = e;
  }
  medic.patient = patient?.id ?? 0;
  if (patient) patient.hp = Math.min(patient.maxHp, patient.hp + rate * dt);
}

/** Lands where it was aimed, whatever the target does. */
const lobbed = (p: Projectile): boolean => p.style === 'arc' || p.style === 'bomb' || p.style === 'depth';

function updateProjectiles(world: World, dt: number): void {
  world.projectiles = world.projectiles.filter((p) => {
    const target = world.entities.get(p.targetId);
    if (target && !lobbed(p)) {
      p.tx = target.x;
      p.ty = target.y;
    }
    p.prevX = p.x;
    p.prevY = p.y;
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * dt;
    // Shots burst on a structure's outer wall rather than at its centre.
    const hitWall = !lobbed(p) && target?.type === 'building' && distanceTo(p.x, p.y, target) <= step;
    if (dist > step && !hitWall) {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
      return true;
    }
    if (!hitWall) {
      p.x = p.tx;
      p.y = p.ty;
    }
    world.events.emit('impact', { targetId: p.targetId, x: p.x, y: p.y, style: p.style, splash: p.splash, owner: p.owner });
    if (p.splash) burst(world, p);
    else if (target) applyDamage(world, target, p.damage * VERSUS[p.style][target.def.armour], p.sourceId);
    return false;
  });
}

/** Hurts every hostile in the burst, less towards its rim. */
function burst(world: World, p: Projectile): void {
  for (const e of [...world.entities.values()]) {
    if (e.owner === p.owner || airborne(e) !== p.high || !reaches(p.style, e)) continue;
    const d = distanceTo(p.x, p.y, e);
    if (d < p.splash) applyDamage(world, e, p.damage * VERSUS[p.style][e.def.armour] * (1 - 0.6 * (d / p.splash)), p.sourceId);
  }
}

export function applyDamage(world: World, target: Entity, damage: number, attackerId: number): void {
  if (!world.entities.has(target.id)) return;
  target.hp -= damage;
  world.events.emit('damaged', { entity: target, attackerId, damage });
  if (target.hp <= 0) {
    target.hp = 0;
    world.remove(target);
    world.events.emit('destroyed', { entity: target });
    return;
  }
  // Idle combat units answer fire from beyond their own range.
  if (target.type === 'unit' && target.def.weapon && !target.def.air && (target.order.type === 'idle' || target.order.type === 'guard') && !target.targetId) {
    const attacker = world.entities.get(attackerId);
    if (attacker && weaponFor(target, attacker)) target.order = { type: 'attack', targetId: attacker.id };
  }
}
