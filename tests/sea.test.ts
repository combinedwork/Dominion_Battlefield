import { beforeEach, describe, expect, it } from 'vitest';
import { ENEMY, PLAYER } from '../src/config/definitions';
import { commands } from '../src/sim/commands';
import { World } from '../src/sim/World';
import { FIELD, run } from './helpers';

describe('at sea', () => {
  let world: World;
  const at = { x: 0, y: 0 };
  beforeEach(() => {
    world = new World({ ...FIELD, biome: 'sea', forces: [], buildings: [...FIELD.buildings, { owner: PLAYER, kind: 'shipyard', at: 'home', dx: -7 }] }, 64);
    Object.assign(at, world.places.centre);
  });

  it('builds ships and submarines but no tanks', () => {
    world.energy = 1e5;
    for (const kind of ['cutter', 'destroyer', 'cruiser', 'battleship', 'barracuda', 'barge'] as const) expect(commands.queueUnit(world, kind), kind).toBe(true);
    expect(commands.unitBlocker(world, 'tank')).toMatch(/Needs/);
    run(world, 80);
    expect(world.units(PLAYER)).toHaveLength(6);
  });

  it('asks for a shipyard where dry land would ask for a barracks', () => {
    world.energy = 1e5;
    expect(commands.buildBlocker(world, 'turret')).toBeNull();
    for (const b of world.buildings(PLAYER)) if (b.kind === 'shipyard') world.remove(b);
    expect(commands.buildBlocker(world, 'turret')).toBe('Needs Shipyard');
    expect(commands.buildBlocker(world, 'airfield')).toBe('Needs Shipyard');
  });

  it('guns cannot hurt submarines, even with a blast on top of them', () => {
    const sub = world.addUnit('lurker', ENEMY, at.x + 3, at.y);
    world.addUnit('skiff', ENEMY, at.x + 3, at.y + 0.8).hp = 5000;
    const ship = world.addUnit('battleship', PLAYER, at.x - 3, at.y);
    ship.hp = ship.maxHp = 1e5;
    // Orders only take on what somebody has seen.
    run(world, 0.3);
    commands.attack(world, [ship.id], sub.id);
    expect(ship.order.type).toBe('idle');
    run(world, 12);
    expect(sub.hp).toBe(sub.maxHp);
    expect(ship.hp).toBeLessThan(ship.maxHp);
  });

  it('destroyers sink submarines with depth charges, which leave ships alone', () => {
    const sub = world.addUnit('lurker', ENEMY, at.x + 7, at.y);
    const ship = world.addUnit('destroyer', PLAYER, at.x, at.y);
    ship.hp = ship.maxHp = 1e5;
    const friend = world.addUnit('skiff', ENEMY, at.x + 7, at.y + 1);
    friend.hp = friend.maxHp = 1e5;
    const styles = new Set<string>();
    world.events.on('shot', ({ projectile: p, source }) => source === ship && styles.add(p.style));
    run(world, 0.3);
    styles.clear();
    friend.hp = friend.maxHp;
    commands.attack(world, [ship.id], sub.id);
    run(world, 40, () => !world.entities.has(sub.id));
    expect(world.entities.has(sub.id)).toBe(false);
    expect([...styles]).toEqual(['depth']);
    expect(friend.hp).toBe(friend.maxHp);
  });

  it('a destroyer shoots at the ship in range rather than wait for a submarine out of reach', () => {
    const ship = world.addUnit('destroyer', PLAYER, at.x, at.y);
    const sub = world.addUnit('eel', ENEMY, at.x + 6.8, at.y);
    const target = world.addUnit('corsair', ENEMY, at.x, at.y + 8);
    sub.def = { ...sub.def, weapon: undefined, speed: 0 };
    target.def = { ...target.def, weapon: undefined, second: undefined };
    run(world, 6);
    expect(target.hp).toBeLessThan(target.maxHp);
    expect(ship.targetId).toBe(target.id);
  });

  it('large ships line up with room between them', () => {
    const fleet = Array.from({ length: 6 }, (_, i) => world.addUnit('battleship', PLAYER, at.x - 6 + i * 2, at.y + 4));
    commands.move(world, fleet.map((u) => u.id), at);
    run(world, 40, () => fleet.every((u) => u.order.type === 'idle'));
    for (const a of fleet) for (const b of fleet) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(2);
  });

  it('barges bring in energy', () => {
    world.startHarvesting(world.addUnit('barge', PLAYER, world.places.home.x + 5, world.places.home.y + 3));
    const before = world.energy;
    run(world, 60);
    expect(world.energy).toBeGreaterThan(before);
  });
});
