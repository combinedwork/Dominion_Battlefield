/**
 * Every player action enters the simulation through these functions. Keeping one entry point
 * means input, UI, tests and (later) replays or networking all share the same validated path.
 */
import { BUILDINGS, menuFor, PLAYER, RULES, UNITS } from '../config/definitions';
import type { BuildingKind, UnitKind } from '../config/definitions';
import type { Vec } from '../core/vec';
import { distanceTo, roomFor } from './entities';
import type { Building, Unit } from './entities';
import type { World } from './World';
import { weaponFor } from './systems/combat';
import { PADS } from './systems/flight';

const ownUnits = (world: World, ids: Iterable<number>): Unit[] => {
  const out: Unit[] = [];
  for (const id of ids) {
    const e = world.entities.get(id);
    if (e?.type === 'unit' && e.owner === PLAYER) out.push(e);
  }
  return out;
};

const ownBuilding = (world: World, id: number): Building | null => {
  const e = world.entities.get(id);
  return e?.type === 'building' && e.owner === PLAYER ? e : null;
};

function sendGroup(world: World, all: Unit[], target: Vec, type: 'move' | 'attackMove'): void {
  for (const u of all) if (u.def.air) u.order = { type, x: target.x, y: target.y };
  const units = all.filter((u) => !u.def.air);
  if (!units.length) return;
  const { map } = world;
  const moving = new Set(units);
  const exact = units.length === 1 && map.passable(Math.floor(target.x), Math.floor(target.y));
  const slots = exact ? [target] : world.openGround(target, units.length, moving, roomFor(units));
  const waiting = [...units];
  for (const slot of slots) {
    let best = 0;
    waiting.forEach((u, i) => {
      if (Math.hypot(u.x - slot.x, u.y - slot.y) < Math.hypot(waiting[best].x - slot.x, waiting[best].y - slot.y)) best = i;
    });
    const [u] = waiting.splice(best, 1);
    if (!u) break;
    u.order = { type: type === 'attackMove' && !u.def.weapon ? 'move' : type, x: slot.x, y: slot.y };
    u.targetId = 0;
    u.repaths = 0;
    if (units.length > 4) world.setGroupPath(u, slots[0], slot);
    else world.setPath(u, slot);
  }
}

/** How far a structure slides, in tiles, to find a spot that fits. */
const SNAP = 4;

const OVER = 'The battle is over';

const inBuildRange = (world: World, kind: BuildingKind, tx: number, ty: number): boolean => {
  const { w, h } = BUILDINGS[kind];
  return world.buildings(PLAYER).some((b) => distanceTo(tx + w / 2, ty + h / 2, b) <= RULES.buildRadius);
};

export const commands = {
  move(world: World, ids: Iterable<number>, target: Vec): void {
    sendGroup(world, ownUnits(world, ids), target, 'move');
  },

  attackMove(world: World, ids: Iterable<number>, target: Vec): void {
    sendGroup(world, ownUnits(world, ids), target, 'attackMove');
  },

  /** Returns how many units have a weapon that can hit the target, and so obey. */
  attack(world: World, ids: Iterable<number>, targetId: number): number {
    const target = world.entities.get(targetId);
    if (!target || target.owner === PLAYER || !world.vision[PLAYER].knows(target)) return 0;
    let able = 0;
    for (const u of ownUnits(world, ids)) {
      if (!u.def.weapon || !weaponFor(u, target)) continue;
      u.order = { type: 'attack', targetId };
      u.chaseTimer = 0;
      u.repaths = 0;
      able++;
    }
    return able;
  },

  harvest(world: World, ids: Iterable<number>, target: Vec): void {
    const tile = world.map.index(Math.floor(target.x), Math.floor(target.y));
    ownUnits(world, ids).filter((u) => u.def.capacity).forEach((u, i) => world.startHarvesting(u, i === 0 ? tile : -1));
  },

  /** Sends loaded harvesters to the nearest drop-off. */
  returnCargo(world: World, ids: Iterable<number>): void {
    for (const u of ownUnits(world, ids)) {
      if (!u.def.capacity) continue;
      u.order = { type: 'harvest', phase: u.cargo > 0 ? 'toDrop' : 'seek', tile: -1, wait: 0 };
      u.path = [];
    }
  },

  stop(world: World, ids: Iterable<number>): void {
    for (const u of ownUnits(world, ids)) {
      u.order = { type: 'idle' };
      u.path = [];
      u.targetId = 0;
    }
  },

  /** Why a structure cannot be ordered right now, or null if it can. */
  buildBlocker(world: World, kind: BuildingKind): string | null {
    if (world.status !== 'playing') return OVER;
    const def = BUILDINGS[kind];
    const menu = menuFor(world.mission.biome);
    const needs = def.requires && (menu.buildings.includes(def.requires) ? def.requires : menu.yard);
    if (needs && !world.hasBuilding(PLAYER, needs)) return `Needs ${BUILDINGS[needs].name.split(' ').pop()}`;
    if (world.money < def.cost) return 'Not enough credits';
    return null;
  },

  /** Per-tile validity for the placement preview, plus the overall result. */
  checkPlacement(world: World, kind: BuildingKind, tx: number, ty: number): { ok: boolean; tiles: boolean[]; inRange: boolean } {
    const def = BUILDINGS[kind];
    const units = world.units().filter((u) => !u.def.air);
    const tiles: boolean[] = [];
    for (let y = ty; y < ty + def.h; y++) {
      for (let x = tx; x < tx + def.w; x++) {
        const clear = !units.some((u) => Math.abs(u.x - x - 0.5) < 0.75 && Math.abs(u.y - y - 0.5) < 0.75);
        tiles.push(world.map.buildable(x, y) && clear);
      }
    }
    const inRange = inBuildRange(world, kind, tx, ty);
    return { ok: inRange && tiles.every(Boolean), tiles, inRange };
  },

  /** Where a structure would go if dropped at a point: there, or the closest spot that fits a few tiles away. Without one, `ok` is false. */
  siteNear(world: World, kind: BuildingKind, at: Vec): { x: number; y: number; ok: boolean; inRange: boolean } {
    const { w, h } = BUILDINGS[kind];
    const x = Math.round(at.x - w / 2);
    const y = Math.round(at.y - h / 2);
    const offsets: [number, number][] = [];
    for (let dy = -SNAP; dy <= SNAP; dy++) for (let dx = -SNAP; dx <= SNAP; dx++) offsets.push([dx, dy]);
    offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    let inRange = false;
    for (const [dx, dy] of offsets) {
      if (!inBuildRange(world, kind, x + dx, y + dy)) continue;
      inRange = true;
      if (commands.checkPlacement(world, kind, x + dx, y + dy).ok) return { x: x + dx, y: y + dy, ok: true, inRange };
    }
    return { x, y, ok: false, inRange };
  },

  placeBuilding(world: World, kind: BuildingKind, tx: number, ty: number): Building | null {
    if (commands.buildBlocker(world, kind) || !commands.checkPlacement(world, kind, tx, ty).ok) return null;
    world.money -= BUILDINGS[kind].cost;
    const building = world.addBuilding(kind, PLAYER, tx, ty, 0);
    // Anything already driving through the new footprint must find another way.
    for (const u of world.units()) if (u.path.length) world.setPath(u, u.path[u.path.length - 1]);
    world.events.emit('constructionStarted', { building });
    return building;
  },

  /** The finished factory with the shortest queue. */
  factoryFor(world: World, kind: UnitKind): Building | null {
    return world.buildings(PLAYER)
      .filter((b) => b.progress >= 1 && b.def.produces?.includes(kind))
      .sort((a, b) => a.queue.length - b.queue.length)[0] ?? null;
  },

  unitBlocker(world: World, kind: UnitKind): string | null {
    if (world.status !== 'playing') return OVER;
    const factory = commands.factoryFor(world, kind);
    if (!factory) {
      const maker = menuFor(world.mission.biome).buildings.find((b) => BUILDINGS[b].produces?.includes(kind));
      return `Needs ${maker ? BUILDINGS[maker].name.split(' ').pop() : 'a base'}`;
    }
    if (UNITS[kind].air) {
      const wing = world.units(PLAYER).filter((u) => u.def.air).length + world.buildings(PLAYER).reduce((n, b) => n + b.queue.filter((q) => UNITS[q.kind].air).length, 0);
      if (wing >= PADS * world.buildings(PLAYER).filter((b) => b.def.pads && b.progress >= 1).length) return 'Needs a pad';
    }
    if (factory.queue.length >= RULES.maxQueue) return 'Queue full';
    const queued = world.buildings(PLAYER).reduce((n, b) => n + b.queue.length, 0);
    if (world.units(PLAYER).length + queued >= RULES.unitCap) return 'Unit limit reached';
    if (world.money < UNITS[kind].cost) return 'Not enough credits';
    return null;
  },

  queueUnit(world: World, kind: UnitKind): boolean {
    if (commands.unitBlocker(world, kind)) return false;
    world.money -= UNITS[kind].cost;
    commands.factoryFor(world, kind)!.queue.push({ kind, progress: 0 });
    return true;
  },

  /** Cancels the most recently queued unit of a kind for a full refund. */
  cancelUnit(world: World, kind: UnitKind): boolean {
    if (world.status !== 'playing') return false;
    for (const b of world.buildings(PLAYER)) {
      const i = b.queue.map((q) => q.kind).lastIndexOf(kind);
      if (i < 0) continue;
      b.queue.splice(i, 1);
      world.money += UNITS[kind].cost;
      return true;
    }
    return false;
  },

  /** Buys a pack of ammunition. */
  buyAmmo(world: World): boolean {
    if (world.status !== 'playing' || world.money < RULES.ammoPrice) return false;
    world.money -= RULES.ammoPrice;
    world.supply.ammo += RULES.ammoPack;
    return true;
  },

  setRally(world: World, id: number, target: Vec): void {
    const b = ownBuilding(world, id);
    if (b?.def.produces) b.rally = { x: target.x, y: target.y };
  },

  /** Sells a structure. Unfinished structures and queued units are refunded in full. */
  sell(world: World, id: number): void {
    const b = ownBuilding(world, id);
    if (!b || b.kind === 'hq' || world.status !== 'playing') return;
    world.money += Math.round(b.def.cost * (b.progress < 1 ? 1 : RULES.sellRefund));
    for (const job of b.queue) world.money += UNITS[job.kind].cost;
    world.remove(b);
  },
};
