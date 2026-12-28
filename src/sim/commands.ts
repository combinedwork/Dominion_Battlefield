/**
 * Every player action enters the simulation through these functions. Keeping one entry point
 * means input, UI, tests and (later) replays or networking all share the same validated path.
 */
import { BUILDINGS, PLAYER, RULES, UNITS } from '../config/definitions';
import type { BuildingKind, UnitKind } from '../config/definitions';
import type { Vec } from '../core/iso';
import { distanceTo } from './entities';
import type { Building, Unit } from './entities';
import type { World } from './World';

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

/** Spreads a group over free tiles around the target so units do not fight for one spot. */
export function formation(world: World, count: number, target: Vec): Vec[] {
  const { map } = world;
  const start = map.nearestPassable(target.x, target.y);
  if (!start) return [];
  if (count === 1) {
    const exact = map.passable(Math.floor(target.x), Math.floor(target.y));
    return [exact ? { x: target.x, y: target.y } : { x: start.x + 0.5, y: start.y + 0.5 }];
  }
  const seen = new Set([map.index(start.x, start.y)]);
  const open = [start];
  const out: Vec[] = [];
  // Flood outwards so every slot is on the same side of any wall as the target.
  while (open.length && out.length < count) {
    const t = open.shift()!;
    out.push({ x: t.x + 0.5, y: t.y + 0.5 });
    for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
      const i = map.index(t.x + dx, t.y + dy);
      if (!map.passable(t.x + dx, t.y + dy) || seen.has(i)) continue;
      seen.add(i);
      open.push({ x: t.x + dx, y: t.y + dy });
    }
  }
  return out;
}

function sendGroup(world: World, units: Unit[], target: Vec, type: 'move' | 'attackMove'): void {
  const slots = formation(world, units.length, target);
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
    world.setPath(u, slot);
  }
}

export const commands = {
  move(world: World, ids: Iterable<number>, target: Vec): void {
    sendGroup(world, ownUnits(world, ids), target, 'move');
  },

  attackMove(world: World, ids: Iterable<number>, target: Vec): void {
    sendGroup(world, ownUnits(world, ids), target, 'attackMove');
  },

  attack(world: World, ids: Iterable<number>, targetId: number): void {
    const target = world.entities.get(targetId);
    if (!target || target.owner === PLAYER) return;
    for (const u of ownUnits(world, ids)) {
      if (!u.def.weapon) continue;
      u.order = { type: 'attack', targetId };
      u.chaseTimer = 0;
      u.repaths = 0;
    }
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
    const def = BUILDINGS[kind];
    if (def.requires && !world.hasBuilding(PLAYER, def.requires)) return `Needs ${BUILDINGS[def.requires].name}`;
    if (world.energy < def.cost) return 'Not enough energy';
    return null;
  },

  /** Per-tile validity for the placement preview, plus the overall result. */
  checkPlacement(world: World, kind: BuildingKind, tx: number, ty: number): { ok: boolean; tiles: boolean[]; inRange: boolean } {
    const def = BUILDINGS[kind];
    const units = world.units();
    const tiles: boolean[] = [];
    for (let y = ty; y < ty + def.h; y++) {
      for (let x = tx; x < tx + def.w; x++) {
        const clear = !units.some((u) => Math.abs(u.x - x - 0.5) < 0.75 && Math.abs(u.y - y - 0.5) < 0.75);
        tiles.push(world.map.buildable(x, y) && clear);
      }
    }
    const cx = tx + def.w / 2;
    const cy = ty + def.h / 2;
    const inRange = world.buildings(PLAYER).some((b) => distanceTo(cx, cy, b) <= RULES.buildRadius);
    return { ok: inRange && tiles.every(Boolean), tiles, inRange };
  },

  placeBuilding(world: World, kind: BuildingKind, tx: number, ty: number): Building | null {
    if (commands.buildBlocker(world, kind) || !commands.checkPlacement(world, kind, tx, ty).ok) return null;
    world.energy -= BUILDINGS[kind].cost;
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
    const factory = commands.factoryFor(world, kind);
    if (!factory) return `Needs ${BUILDINGS.factory.name}`;
    if (factory.queue.length >= RULES.maxQueue) return 'Queue full';
    const queued = world.buildings(PLAYER).reduce((n, b) => n + b.queue.length, 0);
    if (world.units(PLAYER).length + queued >= RULES.unitCap) return 'Unit limit reached';
    if (world.energy < UNITS[kind].cost) return 'Not enough energy';
    return null;
  },

  queueUnit(world: World, kind: UnitKind): boolean {
    if (commands.unitBlocker(world, kind)) return false;
    world.energy -= UNITS[kind].cost;
    commands.factoryFor(world, kind)!.queue.push({ kind, progress: 0 });
    return true;
  },

  /** Cancels the most recently queued unit of a kind for a full refund. */
  cancelUnit(world: World, kind: UnitKind): boolean {
    for (const b of world.buildings(PLAYER)) {
      const i = b.queue.map((q) => q.kind).lastIndexOf(kind);
      if (i < 0) continue;
      b.queue.splice(i, 1);
      world.energy += UNITS[kind].cost;
      return true;
    }
    return false;
  },

  setRally(world: World, id: number, target: Vec): void {
    const b = ownBuilding(world, id);
    if (b?.def.produces) b.rally = { x: target.x, y: target.y };
  },

  /** Sells a structure. Unfinished structures and queued units are refunded in full. */
  sell(world: World, id: number): void {
    const b = ownBuilding(world, id);
    if (!b || b.kind === 'hq') return;
    world.energy += Math.round(b.def.cost * (b.progress < 1 ? 1 : RULES.sellRefund));
    for (const job of b.queue) world.energy += UNITS[job.kind].cost;
    world.remove(b);
  },
};
