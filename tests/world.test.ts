import { beforeEach, describe, expect, it } from 'vitest';
import { BUILDINGS, ENEMY, PLAYER, UNITS } from '../src/config/definitions';
import { commands } from '../src/sim/commands';
import type { BuildingKind } from '../src/config/definitions';
import type { Building } from '../src/sim/entities';
import { World } from '../src/sim/World';
import { FIELD, placeAnywhere as place, run } from './helpers';

let world: World;
beforeEach(() => {
  world = new World(FIELD, 64);
});

const own = (kind: string) => world.units(PLAYER).filter((u) => u.kind === kind);

function placeAnywhere(kind: BuildingKind): Building {
  const b = place(world, kind);
  if (!b) throw new Error(`no room for ${kind}`);
  return b;
}

describe('movement', () => {
  it('moves one unit to the exact point clicked', () => {
    const [tank] = own('tank');
    const goal = { x: tank.x + 4.3, y: tank.y - 3.2 };
    commands.move(world, [tank.id], goal);
    run(world, 15, () => tank.order.type === 'idle');
    expect(Math.hypot(tank.x - goal.x, tank.y - goal.y)).toBeLessThan(0.2);
  });

  it('moves a group without stacking and without entering blocked tiles', () => {
    const squad = [...own('tank'), ...own('scout')];
    const goal = { x: world.map.size / 2 - 8, y: world.map.size / 2 + 8 };
    commands.move(world, squad.map((u) => u.id), goal);
    run(world, 60, () => {
      for (const u of squad) expect(world.map.passable(Math.floor(u.x), Math.floor(u.y))).toBe(true);
      return squad.every((u) => u.order.type === 'idle');
    });
    for (const u of squad) {
      expect(u.order.type).toBe('idle');
      expect(Math.hypot(u.x - goal.x, u.y - goal.y)).toBeLessThan(3.5);
      for (const o of squad) if (o !== u) expect(Math.hypot(u.x - o.x, u.y - o.y)).toBeGreaterThan(0.6);
    }
  });

  it('ignores orders for enemy units', () => {
    const enemy = world.addUnit('ravager', ENEMY, 40, 24);
    commands.move(world, [enemy.id], { x: 1, y: 1 });
    expect(enemy.order.type).toBe('idle');
  });
});

describe('economy', () => {
  it('harvests without any player input', () => {
    run(world, 60);
    expect(world.money).toBeGreaterThanOrEqual(FIELD.money + UNITS.harvester.capacity!);
  });

  it('keeps several harvesters working at once', () => {
    for (let i = 0; i < 4; i++) world.startHarvesting(world.addUnit('harvester', PLAYER, world.places.home.x + 3 + i, world.places.home.y + 5));
    run(world, 120);
    expect(world.money).toBeGreaterThan(FIELD.money + 5 * 400 * 2);
  });

  it('never loses or invents money', () => {
    const total = () => world.money + world.map.crystals.reduce((a, b) => a + b, 0) + own('harvester').reduce((a, u) => a + u.cargo, 0);
    const before = total();
    run(world, 90);
    expect(total()).toBeCloseTo(before, 0);
  });
});

describe('construction and production', () => {
  it('builds a refinery that brings a working harvester', () => {
    const b = placeAnywhere('refinery');
    expect(world.money).toBeCloseTo(FIELD.money - BUILDINGS.refinery.cost);
    run(world, BUILDINGS.refinery.buildTime + 0.5);
    expect(b.progress).toBe(1);
    expect(b.hp).toBeCloseTo(b.maxHp);
    expect(own('harvester')).toHaveLength(2);
  });

  it('rejects blocked, distant and unaffordable placement', () => {
    const { x, y } = world.places.home;
    expect(commands.placeBuilding(world, 'factory', x, y)).toBeNull();
    expect(commands.checkPlacement(world, 'factory', world.places.enemy.x, world.places.enemy.y + 4).inRange).toBe(false);
    world.money = 10;
    expect(commands.buildBlocker(world, 'factory')).toBe('Not enough credits');
  });

  it('slides a building to the nearest free spot, but never far from the base', () => {
    const { x, y } = world.places.home;
    // Dropped beside the headquarters, on a rock.
    const near = commands.siteNear(world, 'refinery', { x: x + 4, y });
    expect(near.ok).toBe(true);
    expect(commands.placeBuilding(world, 'refinery', near.x, near.y)).not.toBeNull();
    expect(commands.siteNear(world, 'refinery', world.places.enemy)).toMatchObject({ ok: false, inRange: false });
  });

  it('gates units and turrets behind the buildings they need, then produces to the rally point', () => {
    world.money = 5000;
    expect(commands.queueUnit(world, 'tank')).toBe(false);
    expect(commands.buildBlocker(world, 'turret')).toMatch(/Needs/);
    const factory = placeAnywhere('factory');
    run(world, BUILDINGS.factory.buildTime + 0.5);
    placeAnywhere('barracks');
    run(world, BUILDINGS.barracks.buildTime + 0.5);
    expect(commands.buildBlocker(world, 'turret')).toBeNull();
    const rally = { x: world.places.home.x + 5.5, y: world.places.home.y - 5.5 };
    commands.setRally(world, factory.id, rally);
    expect(commands.queueUnit(world, 'tank')).toBe(true);
    run(world, UNITS.tank.buildTime + 15);
    expect(own('tank')).toHaveLength(3);
    const tank = own('tank')[2];
    expect(Math.hypot(tank.x - rally.x, tank.y - rally.y)).toBeLessThan(1.4);
  });

  it('refunds cancelled units', () => {
    world.money = 5000;
    placeAnywhere('factory');
    run(world, BUILDINGS.factory.buildTime + 0.5);
    own('harvester').forEach((h) => commands.stop(world, [h.id]));
    const before = world.money;
    commands.queueUnit(world, 'tank');
    commands.cancelUnit(world, 'tank');
    expect(world.money).toBe(before);
  });
});

describe('combat', () => {
  it('chases and destroys an ordered target', () => {
    const tanks = own('tank');
    const raider = world.addUnit('raider', ENEMY, tanks[0].x + 9, tanks[0].y);
    commands.attack(world, tanks.map((t) => t.id), raider.id);
    run(world, 40, () => !world.entities.has(raider.id));
    expect(world.entities.has(raider.id)).toBe(false);
  });

  it('wins when the last enemy structure falls and then freezes', () => {
    let victory: boolean | null = null;
    world.events.on('gameOver', (e) => (victory = e.victory));
    for (let i = 0; i < 16; i++) world.addUnit('tank', PLAYER, world.places.home.x + 3 + (i % 4), world.places.home.y - 3 - Math.floor(i / 4));
    commands.attackMove(world, world.units(PLAYER).map((u) => u.id), world.places.enemy);
    run(world, 240, () => world.status !== 'playing');
    // Attack-move ends once nothing is in sight; finish off any leftover towers.
    for (const b of world.buildings(ENEMY)) {
      commands.attack(world, world.units(PLAYER).map((u) => u.id), b.id);
      run(world, 60, () => !world.entities.has(b.id));
    }
    expect(world.status).toBe('victory');
    expect(victory).toBe(true);
    const t = world.time;
    run(world, 1);
    expect(world.time).toBe(t);
  });
});
