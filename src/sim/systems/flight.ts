import { angleDelta, turnTowards } from '../../core/math';
import type { Owner } from '../../config/definitions';
import type { Vec } from '../../core/vec';
import type { Building, Entity, Unit } from '../entities';
import type { World } from '../World';
import { autoTarget, canHit, fire, nearestHostile } from './combat';

/** Aircraft each airfield has room for. */
export const PADS = 4;
/** Rounds loaded and share of health repaired per second on the pad. */
const REARM = 0.9;
const REPAIR = 0.05;
/** Seconds flown straight on after passing over a target, to come round for another run. */
const OVERSHOOT = 1.2;

export const padAt = (b: Building, slot: number): Vec => ({ x: b.tx + 0.85 + slot * 1.1, y: b.ty + b.def.h * 0.66 });

/** A finished airfield with a free pad, or null. */
export function freePad(world: World, owner: Owner): { base: Building; slot: number } | null {
  const wing = world.units(owner).filter((u) => u.def.air);
  for (const base of world.buildings(owner)) {
    if (!base.def.pads || base.progress < 1) continue;
    for (let slot = 0; slot < PADS; slot++) if (!wing.some((u) => u.home === base.id && u.slot === slot)) return { base, slot };
  }
  return null;
}

/** Gives an aircraft a pad of its own if one is free. */
export function assignPad(world: World, u: Unit): Building | null {
  const known = world.entities.get(u.home);
  if (known?.type === 'building') return known;
  const pad = freePad(world, u.owner);
  u.home = pad?.base.id ?? 0;
  u.slot = pad?.slot ?? 0;
  return pad?.base ?? null;
}

/** Sets an aircraft down on its pad, ready to go. */
export function park(world: World, u: Unit): void {
  const base = assignPad(world, u);
  if (base) Object.assign(u, padAt(base, u.slot));
  u.prevX = u.x;
  u.prevY = u.y;
  u.landed = true;
  u.alt = u.prevAlt = 0;
}

/**
 * Flies every aircraft. They never stop in the air: they pass over what they attack, come round again until
 * the magazine is empty, rearm at their airfield and then carry on with the order they were given.
 */
export function updateFlight(world: World, dt: number): void {
  for (const u of world.units()) {
    if (!u.def.air) continue;
    u.cooldown = Math.max(0, u.cooldown - dt);
    if (u.landed) wait(world, u, dt);
    else fly(world, u, dt);
    u.aim = u.heading;
  }
}

function wait(world: World, u: Unit, dt: number): void {
  const full = u.def.ammo ?? 0;
  const base = assignPad(world, u);
  u.alt = Math.max(0, u.alt - dt * 1.4);
  u.targetId = 0;
  if (base) {
    const pad = padAt(base, u.slot);
    // Left standing in the open, or given a new pad since.
    if (Math.hypot(u.x - pad.x, u.y - pad.y) > 0.5) return launch(world, u);
    u.heading = turnTowards(u.heading, -Math.PI / 2, dt * 2);
    u.ammo = Math.min(full, u.ammo + REARM * dt);
    u.hp = Math.min(u.maxHp, u.hp + u.maxHp * REPAIR * dt);
  }
  if (u.ammo < (base ? full : 1)) return;
  if (u.order.type === 'idle' && (world.tick + u.id) % 15 === 0) {
    const threat = nearestHostile(world, u, u.def.sight);
    if (threat) u.order = { type: 'attackMove', x: threat.x, y: threat.y };
  }
  if (u.order.type !== 'idle') launch(world, u);
}

function launch(world: World, u: Unit): void {
  u.landed = false;
  u.chaseTimer = 0;
  world.events.emit('launched', { unit: u });
}

function fly(world: World, u: Unit, dt: number): void {
  const target = u.ammo >= 1 ? findTarget(world, u) : null;
  u.targetId = target?.id ?? 0;
  if (target) return attackRun(world, u, target, dt);
  const { order } = u;
  if (u.ammo >= 1 && 'x' in order) return steer(world, u, order, dt);

  const base = assignPad(world, u);
  const open = base ? null : world.map.nearestPassable(u.x, u.y);
  const pad = base ? padAt(base, u.slot) : open && { x: open.x + 0.5, y: open.y + 0.5 };
  if (!pad) return steer(world, u, world.places.centre, dt);
  const d = Math.hypot(pad.x - u.x, pad.y - u.y);
  if (d < 0.45) {
    Object.assign(u, pad);
    u.landed = true;
    // Without an airfield there is nothing to fly another sortie with.
    if (!base && u.ammo < 1) u.order = { type: 'idle' };
    return;
  }
  steer(world, u, pad, dt, Math.max(0.3, Math.min(1, d / 6)));
}

function findTarget(world: World, u: Unit): Entity | null {
  const { order } = u;
  if (order.type === 'attack') {
    const t = world.entities.get(order.targetId);
    if (t && world.vision[u.owner].knows(t)) return canHit(u.def.weapon!, t) ? t : null;
    u.order = t ? { type: 'attackMove', x: t.x, y: t.y } : { type: 'idle' };
    return null;
  }
  if (order.type === 'idle' || !('x' in order)) return null;
  const left = Math.hypot(order.x - u.x, order.y - u.y);
  // Told only to go somewhere, they do not let themselves be distracted on the way.
  if (order.type === 'move' && left > u.def.sight) return null;
  const t = autoTarget(world, u, u.def.sight);
  if (!t && order.type === 'attackMove' && left < 2) u.order = { type: 'idle' };
  return t;
}

function attackRun(world: World, u: Unit, target: Entity, dt: number): void {
  const weapon = u.def.weapon!;
  if (u.chaseTimer > 0) {
    u.chaseTimer -= dt;
    return advance(world, u, dt, 1);
  }
  steer(world, u, target, dt);
  const d = Math.hypot(target.x - u.x, target.y - u.y);
  const off = Math.abs(angleDelta(u.heading, Math.atan2(target.y - u.y, target.x - u.x)));
  if (d <= weapon.range && off < 0.35 && u.cooldown <= 0 && u.alt > 0.7 && world.vision[u.owner].sees(target)) {
    fire(world, u, weapon, target);
    u.ammo--;
  }
  if (d < 1.1) u.chaseTimer = OVERSHOOT;
}

function steer(world: World, u: Unit, to: Vec, dt: number, throttle = 1): void {
  const want = Math.atan2(to.y - u.y, to.x - u.x);
  // Slower aircraft turn tighter, which lets them line up with the pad.
  u.heading = turnTowards(u.heading, want, (u.def.turnRate * dt) / throttle);
  advance(world, u, dt, throttle);
}

function advance(world: World, u: Unit, dt: number, throttle: number): void {
  const edge = world.map.size - 1;
  const climb = throttle < 1 ? throttle : 1;
  u.alt += Math.max(-dt * 1.2, Math.min(dt * 0.9, climb - u.alt));
  const step = u.def.speed * throttle * dt;
  u.x = Math.max(1, Math.min(edge, u.x + Math.cos(u.heading) * step));
  u.y = Math.max(1, Math.min(edge, u.y + Math.sin(u.heading) * step));
}
