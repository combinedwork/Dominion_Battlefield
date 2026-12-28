import { beforeEach, describe, expect, it } from 'vitest';
import { ENEMY, PLAYER, RULES, UNITS } from '../src/config/definitions';
import type { UnitKind } from '../src/config/definitions';
import { commands } from '../src/sim/commands';
import { applyDamage } from '../src/sim/systems/combat';
import { bounty, roundsFor } from '../src/sim/systems/supply';
import { World } from '../src/sim/World';
import type { WorldEvents } from '../src/sim/World';
import { FIELD, run } from './helpers';

let world: World;
let earned: WorldEvents['earned'][];
beforeEach(() => {
  world = new World({ ...FIELD, extras: true });
  earned = [];
  world.events.on('earned', (e) => earned.push(e));
});
const kill = (x = 60, y = 60, kind: UnitKind = 'ravager') => {
  const enemy = world.addUnit(kind, ENEMY, x, y);
  applyDamage(world, enemy, 1e6, 0);
  return enemy;
};

describe('money', () => {
  it('pays for every load of crystal and reports it once', () => {
    run(world, 60);
    const loads = earned.filter((e) => e.why === 'harvest');
    expect(loads.length).toBeGreaterThan(0);
    expect(loads[0].money).toBe(UNITS.harvester.capacity);
    expect(world.supply.perMinute()).toBeGreaterThanOrEqual(loads.reduce((n, l) => n + l.money, 0) - 1);
    // Reporting a load must not pay for it a second time.
    const others = earned.filter((e) => e.why !== 'harvest').reduce((n, e) => n + e.money, 0);
    expect(world.money).toBeLessThanOrEqual(FIELD.money + others + (loads.length + 1) * UNITS.harvester.capacity!);
  });

  it('pays a bounty for destroying enemies, not for losses', () => {
    const before = world.money;
    const enemy = kill();
    expect(world.money).toBe(before + bounty(enemy));
    applyDamage(world, world.addUnit('tank', PLAYER, 40, 40), 1e6, 0);
    expect(world.money).toBe(before + bounty(enemy));
  });
});

describe('ammunition', () => {
  it('is used up by shooting and bought with credits', () => {
    const { ammo } = world.supply;
    world.supply.spend(UNITS.tank.weapon!);
    expect(world.supply.ammo).toBe(ammo - roundsFor(UNITS.tank.weapon!));
    const { money } = world;
    expect(commands.buyAmmo(world)).toBe(true);
    expect(world.money).toBe(money - RULES.ammoPrice);
    expect(world.supply.ammo).toBe(ammo - roundsFor(UNITS.tank.weapon!) + RULES.ammoPack);
    world.money = RULES.ammoPrice - 1;
    expect(commands.buyAmmo(world)).toBe(false);
    expect(world.money).toBe(RULES.ammoPrice - 1);
  });

  it('slows the player down when it runs out, without silencing anyone', () => {
    const shots = (ammo: number) => {
      const w = new World(FIELD);
      const tank = w.addUnit('tank', PLAYER, 60, 60);
      const target = w.addUnit('ravager', ENEMY, 63, 60);
      tank.hp = tank.maxHp = target.hp = target.maxHp = 1e6;
      w.supply.ammo = ammo;
      const count = { [PLAYER]: 0, [ENEMY]: 0 };
      w.events.on('shot', ({ source }) => { if (source === tank || source === target) count[source.owner]++; });
      run(w, 30);
      return count;
    };
    const full = shots(1e5);
    const dry = shots(0);
    expect(dry[PLAYER]).toBeGreaterThan(2);
    expect(dry[PLAYER]).toBeLessThan(full[PLAYER] / 2);
    expect(Math.abs(dry[ENEMY] - full[ENEMY])).toBeLessThanOrEqual(1);
  });
});

describe('crates and side jobs', () => {
  it('gives a crate to the first unit that reaches it', () => {
    const crate = world.supply.crates.find((c) => c.ammo)!;
    const { ammo } = world.supply;
    world.addUnit('tank', PLAYER, crate.x, crate.y);
    run(world, 0.5);
    expect(world.supply.ammo).toBe(ammo + crate.ammo);
    expect(world.supply.crates).not.toContain(crate);
  });

  it('leaves ammunition in the wrecks of vehicles', () => {
    const before = world.supply.crates.length;
    while (world.supply.crates.length === before) kill();
    expect(world.supply.crates.at(-1)!.ammo).toBeGreaterThan(0);
  });

  it('offers a job, pays when it is done, then offers another', () => {
    world.addUnit('ravager', ENEMY, 90, 90);
    run(world, 13);
    const job = world.supply.job!;
    expect(job.type).toBe('hunt');
    for (let i = 0; i < job.need; i++) kill();
    const paid = earned.find((e) => e.why === 'job')!;
    expect(paid).toMatchObject({ money: job.money, ammo: job.ammo });
    run(world, 8);
    expect(world.supply.job?.type).toBe('harvest');
  });
});
