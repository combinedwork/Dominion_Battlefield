import { PLAYER, RULES } from '../../config/definitions';
import { distanceTo } from '../entities';
import type { Building, Unit } from '../entities';
import type { World } from '../World';

/** Drives the harvester loop: seek a deposit, gather, return to a drop-off, unload, repeat. */
export function updateHarvest(world: World, dt: number): void {
  for (const u of world.units()) {
    if (u.order.type === 'harvest') tick(world, u, u.order, dt);
    else if (u.def.capacity && u.order.type === 'move' && !u.path.length) u.order = { type: 'idle' };
  }
}

type HarvestOrder = Extract<Unit['order'], { type: 'harvest' }>;

function tick(world: World, u: Unit, order: HarvestOrder, dt: number): void {
  const { map } = world;
  const capacity = u.def.capacity ?? 0;
  switch (order.phase) {
    case 'seek': {
      order.wait -= dt;
      if (order.wait > 0) return;
      if (u.cargo >= capacity) return void (order.phase = 'toDrop');
      const tile = map.crystals[order.tile] > 0 ? order.tile : findCrystal(world, u, order.shun);
      if (tile < 0) {
        // Everything has been tried; a way may have opened since.
        order.shun = undefined;
        if (u.cargo > 0) order.phase = 'toDrop';
        else order.wait = 2;
        return;
      }
      order.tile = tile;
      const spot = { x: (tile % map.size) + 0.5, y: Math.floor(tile / map.size) + 0.5 };
      world.setPath(u, spot);
      const end = u.path[u.path.length - 1];
      // The way stops short of it, so do not even set off.
      if (!end || Math.hypot(end.x - spot.x, end.y - spot.y) > 0.6) return giveUp(world, u, order);
      order.phase = 'toField';
      return;
    }
    case 'toField': {
      const cx = (order.tile % map.size) + 0.5;
      const cy = Math.floor(order.tile / map.size) + 0.5;
      if (map.crystals[order.tile] <= 0) order.phase = 'seek';
      else if (Math.hypot(u.x - cx, u.y - cy) < 0.6) {
        order.phase = 'gather';
        order.shun = undefined;
      }
      else if (!u.path.length) {
        giveUp(world, u, order);
      }
      return;
    }
    case 'gather': {
      const amount = Math.min(RULES.gatherRate * dt, map.crystals[order.tile], capacity - u.cargo);
      map.crystals[order.tile] -= amount;
      u.cargo += amount;
      if (u.cargo >= capacity - 0.01) {
        u.cargo = capacity;
        order.phase = 'toDrop';
        u.path = [];
      } else if (map.crystals[order.tile] <= 0.01) {
        map.crystals[order.tile] = 0;
        order.phase = 'seek';
      }
      return;
    }
    case 'toDrop': {
      const drop = nearestDropoff(world, u);
      if (!drop) {
        u.path = [];
        return;
      }
      if (distanceTo(u.x, u.y, drop) < 1.05) {
        u.path = [];
        order.phase = 'unload';
        // Remembers the load, to report it once it is all in.
        order.wait = u.cargo;
        return;
      }
      order.wait -= dt;
      if (!u.path.length && order.wait <= 0) {
        world.setPath(u, drop);
        order.wait = 0.5;
      }
      return;
    }
    case 'unload': {
      const amount = Math.min(RULES.unloadRate * dt, u.cargo);
      u.cargo -= amount;
      if (u.owner === PLAYER) world.money += amount;
      if (u.cargo <= 0.001) {
        if (u.owner === PLAYER) world.supply.earn(u, Math.round(order.wait), 0, 'harvest');
        u.cargo = 0;
        order.phase = 'seek';
        order.wait = 0;
      }
    }
  }
}

/** Crosses a deposit that cannot be reached off the list, with those right beside it, and looks again after a short pause. */
function giveUp(world: World, u: Unit, order: HarvestOrder): void {
  const { map } = world;
  const x = order.tile % map.size;
  const y = Math.floor(order.tile / map.size);
  order.shun ??= [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (map.inBounds(x + dx, y + dy)) order.shun.push(map.index(x + dx, y + dy));
  u.path = [];
  order.tile = -1;
  order.phase = 'seek';
  order.wait = 0.5;
}

/** Nearest deposit tile that no other harvester has claimed and that is not shunned. */
function findCrystal(world: World, u: Unit, shun: number[] = []): number {
  const { map } = world;
  const claimed = new Set<number>(shun);
  for (const o of world.units(u.owner)) if (o !== u && o.order.type === 'harvest') claimed.add(o.order.tile);
  let best = -1;
  let bestD = Infinity;
  for (let i = 0; i < map.crystals.length; i++) {
    if (map.crystals[i] <= 0 || claimed.has(i)) continue;
    const d = Math.hypot((i % map.size) + 0.5 - u.x, Math.floor(i / map.size) + 0.5 - u.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function nearestDropoff(world: World, u: Unit): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of world.buildings(u.owner)) {
    if (!b.def.dropoff || b.progress < 1) continue;
    const d = distanceTo(u.x, u.y, b);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}
