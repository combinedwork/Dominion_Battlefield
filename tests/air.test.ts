import { beforeEach, describe, expect, it } from 'vitest';
import { BUILDINGS, ENEMY, PLAYER } from '../src/config/definitions';
import type { Building, Unit } from '../src/sim/entities';
import { commands } from '../src/sim/commands';
import { World } from '../src/sim/World';
import { park, PADS } from '../src/sim/systems/flight';
import { FIELD, run } from './helpers';

let world: World;
let field: Building;
beforeEach(() => {
  world = new World(FIELD, 64);
  world.units().forEach((u) => world.remove(u));
  const spot = world.freeSite('airfield', world.places.home.x + 4, world.places.home.y - 9);
  field = world.addBuilding('airfield', PLAYER, spot.x, spot.y);
});
const jet = (kind: 'jet' | 'bomber' = 'jet'): Unit => {
  const u = world.addUnit(kind, PLAYER, field.x, field.y);
  park(world, u);
  return u;
};

describe('aircraft', () => {
  it('flies out over anything, attacks, comes home to rearm and goes back until the job is done', () => {
    const u = jet();
    const target = world.addUnit('ravager', ENEMY, field.x + 14, field.y - 10);
    target.hp = target.maxHp = 1200;
    run(world, 0.3);
    commands.attackMove(world, [u.id], target);
    let landings = 0;
    let was = u.landed;
    run(world, 120, () => {
      if (u.landed && !was) landings++;
      was = u.landed;
      expect(Number.isFinite(u.x + u.y + u.heading)).toBe(true);
      if (u.landed && u.order.type === 'idle' && u.ammo >= 6) commands.attackMove(world, [u.id], target);
      return !world.entities.has(target.id);
    });
    expect(world.entities.has(target.id)).toBe(false);
    expect(landings).toBeGreaterThan(1);
    run(world, 25, () => u.landed);
    expect(u.landed).toBe(true);
    expect(Math.hypot(u.x - field.x, u.y - field.y)).toBeLessThan(4);
  });

  it('bombs buildings', () => {
    const u = jet('bomber');
    const target = world.addBuilding('foundry', ENEMY, ...(Object.values(world.freeSite('foundry', field.tx + 12, field.ty - 8)) as [number, number]));
    world.vision[PLAYER].visible.fill(1);
    commands.attack(world, [u.id], target.id);
    world.addUnit('scout', PLAYER, target.x - 6, target.y);
    run(world, 40, () => target.hp < target.maxHp * 0.5);
    expect(target.hp).toBeLessThan(target.maxHp * 0.5);
  });

  it('can only be hit in the air by weapons made for it', () => {
    const u = jet();
    commands.move(world, [u.id], { x: field.x + 12, y: field.y });
    run(world, 3);
    const tank = world.addUnit('ravager', ENEMY, field.x + 12, field.y + 2);
    u.ammo = 0;
    run(world, 1);
    expect(tank.targetId).not.toBe(u.id);
    u.x = tank.x;
    u.y = tank.y - 3;
    const troops = world.addUnit('slingers', ENEMY, tank.x + 1, tank.y);
    run(world, 0.4);
    expect(troops.targetId).toBe(u.id);
  });

  it('is limited by pads', () => {
    world.energy = 1e5;
    for (let i = 0; i < PADS + 3; i++) commands.queueUnit(world, 'jet');
    expect(field.queue).toHaveLength(PADS);
    expect(commands.unitBlocker(world, 'jet')).toBe('Needs a pad');
    run(world, 60);
    const pads = new Set(world.units(PLAYER).map((u) => u.slot));
    expect(pads.size).toBe(PADS);
  });

  it('lands in the open when its airfield is gone', () => {
    const u = jet();
    world.remove(field);
    commands.move(world, [u.id], { x: field.x, y: field.y });
    run(world, 2);
    commands.stop(world, [u.id]);
    run(world, 12);
    expect(u.landed).toBe(true);
  });
});

describe('soldiers', () => {
  it('medics heal soldiers but not vehicles', () => {
    world.addUnit('medics', PLAYER, 30, 40);
    const squad = world.addUnit('rifles', PLAYER, 32, 40);
    const tank = world.addUnit('tank', PLAYER, 30, 42);
    squad.hp = tank.hp = 50;
    run(world, 5);
    expect(squad.hp).toBeGreaterThan(100);
    expect(tank.hp).toBe(50);
  });
});

describe('submarines', () => {
  it('are what gets built on the sea floor', () => {
    const sea = new World({ ...FIELD, biome: 'deep', buildings: [...FIELD.buildings, { owner: PLAYER, kind: 'dock', at: 'home', dx: 8 }] }, 64);
    sea.energy = 5000;
    expect(commands.queueUnit(sea, 'barracuda')).toBe(true);
    expect(commands.unitBlocker(sea, 'tank')).toMatch(/Needs/);
    expect(BUILDINGS.dock.produces).toContain('seawolf');
    run(sea, 12);
    expect(sea.units(PLAYER).some((u) => u.kind === 'barracuda')).toBe(true);
  });
});
