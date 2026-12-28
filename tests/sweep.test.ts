import { describe, expect, it } from 'vitest';
import { ENEMY, PLAYER } from '../src/config/definitions';
import { commands } from '../src/sim/commands';
import type { Building } from '../src/sim/entities';
import { World } from '../src/sim/World';
import { FIELD, run } from './helpers';

const passable = (w: World, u: { x: number; y: number }): boolean => w.map.passable(Math.floor(u.x), Math.floor(u.y));

/** Closes a ring of walls `r` tiles out from a building, leaving a gap one tile wide around it. */
function wallIn(w: World, b: Building): void {
  for (let y = b.ty - 2; y <= b.ty + b.def.h + 1; y++) {
    for (let x = b.tx - 2; x <= b.tx + b.def.w + 1; x++) {
      const rim = x === b.tx - 2 || y === b.ty - 2 || x === b.tx + b.def.w + 1 || y === b.ty + b.def.h + 1;
      if (rim) w.map.setOccupied(x, y, 1, 1, 9999);
    }
  }
}

describe('a crowded base', () => {
  it('sets new units down outside a pocket between buildings', () => {
    const w = new World(FIELD, 64);
    const hq = w.buildings(PLAYER)[0];
    wallIn(w, hq);
    const tank = w.spawnFrom(hq, 'tank');
    expect(passable(w, tank)).toBe(true);
    const goal = { x: w.places.centre.x, y: w.places.centre.y };
    commands.move(w, [tank.id], goal);
    run(w, 60, () => tank.order.type === 'idle');
    expect(Math.hypot(tank.x - goal.x, tank.y - goal.y)).toBeLessThan(2);
  });

  it('lets harvesters give up on crystal they cannot reach', () => {
    const w = new World(FIELD, 64);
    const [digger] = w.units(PLAYER).filter((u) => u.def.capacity);
    const { map } = w;
    // The closest deposit of all sits behind walls.
    const spot = map.nearestPassable(digger.x + 3, digger.y, undefined, (x, y) => map.crystals[map.index(x, y)] <= 0)!;
    map.crystals[map.index(spot.x, spot.y)] = 500;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (x || y) map.setOccupied(spot.x + x, spot.y + y, 1, 1, 9999);
    w.startHarvesting(digger);
    run(w, 60);
    expect(w.money).toBeGreaterThan(FIELD.money);
  });
});

describe('orders that cannot be carried out', () => {
  it('says how many units can attack a target', () => {
    const w = new World(FIELD, 64);
    const tanks = w.units(PLAYER).filter((u) => u.kind === 'tank');
    const jet = w.addUnit('jet', ENEMY, tanks[0].x + 3, tanks[0].y);
    jet.landed = false;
    w.vision[PLAYER].update();
    expect(commands.attack(w, tanks.map((u) => u.id), jet.id)).toBe(0);
    jet.landed = true;
    expect(commands.attack(w, tanks.map((u) => u.id), jet.id)).toBe(tanks.length);
  });

  it('spends nothing once the battle is over', () => {
    const w = new World({ ...FIELD, buildings: [...FIELD.buildings, { owner: PLAYER, kind: 'barracks', at: 'home', dx: 6 }] }, 64);
    expect(commands.unitBlocker(w, 'rifles')).toBe(null);
    w.status = 'victory';
    const { money } = w;
    expect(commands.queueUnit(w, 'rifles')).toBe(false);
    expect(commands.buyAmmo(w)).toBe(false);
    commands.sell(w, w.buildings(PLAYER)[1].id);
    expect(commands.buildBlocker(w, 'refinery')).not.toBe(null);
    expect(w.money).toBe(money);
    expect(w.buildings(PLAYER)).toHaveLength(2);
  });
});

describe('side jobs', () => {
  it('drops a harvest job when nobody is left to do it', () => {
    const w = new World({ ...FIELD, extras: true }, 64);
    w.supply.job = { type: 'harvest', text: '', need: 1600, have: 0, money: 1, ammo: 1 };
    for (const u of w.units(PLAYER)) if (u.def.capacity) w.remove(u);
    run(w, 1);
    expect(w.supply.job?.type).not.toBe('harvest');
  });
});
