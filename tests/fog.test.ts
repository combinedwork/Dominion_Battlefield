import { beforeEach, describe, expect, it } from 'vitest';
import { ENEMY, PLAYER, UNITS } from '../src/config/definitions';
import { commands } from '../src/sim/commands';
import { World } from '../src/sim/World';
import { FIELD, run } from './helpers';

let world: World;
beforeEach(() => {
  world = new World(FIELD, 64);
});
const alone = (): void => world.units().forEach((u) => world.remove(u));
const look = (): void => {
  run(world, 0.3);
};

describe('fog of war', () => {
  it('shows the ground round the base and hides the enemy', () => {
    const { vision, places } = world;
    expect(vision[PLAYER].at(places.home.x, places.home.y)).toBe(true);
    expect(vision[PLAYER].at(places.enemy.x, places.enemy.y)).toBe(false);
    expect(vision[PLAYER].knows(world.buildings(ENEMY)[0])).toBe(false);
    expect(vision[ENEMY].knows(world.buildings(PLAYER)[0])).toBe(false);
  });

  it('sees as far as a unit\'s sight and no further', () => {
    alone();
    const u = world.addUnit('scout', PLAYER, 32.5, 32.5);
    look();
    expect(world.vision[PLAYER].at(u.x + UNITS.scout.sight - 1, u.y)).toBe(true);
    expect(world.vision[PLAYER].at(u.x + UNITS.scout.sight + 1, u.y)).toBe(false);
  });

  it('remembers ground and structures after leaving, but not units', () => {
    alone();
    const base = world.buildings(ENEMY)[0];
    const scout = world.addUnit('scout', PLAYER, base.x - 8, base.y);
    const guard = world.addUnit('mortar', ENEMY, base.x - 3, base.y + 3);
    guard.cooldown = 99;
    look();
    expect(world.vision[PLAYER].sees(base) && world.vision[PLAYER].sees(guard)).toBe(true);
    world.remove(scout);
    look();
    const mine = world.vision[PLAYER];
    expect(mine.sees(base)).toBe(false);
    expect(mine.knows(base)).toBe(true);
    expect(mine.knows(guard)).toBe(false);
    expect(mine.explored[world.map.index(Math.floor(base.x), Math.floor(base.y))]).toBe(1);
  });

  it('refuses attack orders on things never seen', () => {
    const [tank] = world.units(PLAYER);
    commands.attack(world, [tank.id], world.buildings(ENEMY)[0].id);
    expect(tank.order.type).toBe('idle');
  });

  it('lets artillery fire beyond its own sight only with a spotter', () => {
    alone();
    world.addUnit('artillery', PLAYER, 26.5, 32.5);
    const target = world.addUnit('harvester', ENEMY, 26.5 + 12.5, 32.5);
    run(world, 8);
    expect(target.hp).toBe(target.maxHp);
    world.addUnit('rifles', PLAYER, 26.5 + 5, 32.5);
    run(world, 12);
    expect(target.hp).toBeLessThan(target.maxHp);
  });

  it('goes to look when a target slips out of sight', () => {
    alone();
    const tank = world.addUnit('tank', PLAYER, 26.5, 32.5);
    const raider = world.addUnit('raider', ENEMY, 34, 32.5);
    look();
    commands.attack(world, [tank.id], raider.id);
    raider.x = raider.prevX = 50;
    run(world, 0.5);
    expect(tank.order.type).toBe('attackMove');
  });

  it('points out the last few enemies', () => {
    alone();
    world.addUnit('tank', PLAYER, 20, 40);
    expect(world.runner.goal()).toMatchObject({ x: world.buildings(ENEMY)[0].x });
    for (let i = 0; i < 8; i++) world.addUnit('zealots', ENEMY, 40 + i, 20);
    expect(world.runner.goal()).toBeNull();
  });
});
