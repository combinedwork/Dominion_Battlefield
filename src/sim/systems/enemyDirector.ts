import { ENEMY, PLAYER, RULES } from '../../config/definitions';
import type { UnitKind } from '../../config/definitions';
import type { Vec } from '../../core/iso';
import type { Unit } from '../entities';
import type { World } from '../World';

/**
 * Scripted opponent: garrisons a stronghold, keeps a patrol on the central deposit and launches
 * growing attack waves. Its forces are spawned for free; it does not run an economy yet.
 */
export class EnemyDirector {
  wave = 0;
  nextWaveIn = RULES.firstWaveAt;
  private patrol: { unit: Unit; points: Vec[]; leg: number }[] = [];

  setup(world: World, centre: Vec): void {
    const b = world.enemyBase;
    world.addBuilding('stronghold', ENEMY, b.x - 1, b.y - 1);
    world.addBuilding('sentinel', ENEMY, b.x - 5, b.y + 2);
    world.addBuilding('sentinel', ENEMY, b.x - 2, b.y + 5);
    const garrison: [UnitKind, number, number][] = [
      ['ravager', -4, 4], ['ravager', -5.5, 5.5], ['raider', -7, 2], ['raider', -2, 7],
    ];
    for (const [kind, dx, dy] of garrison) world.addUnit(kind, ENEMY, b.x + dx + 0.5, b.y + dy + 0.5);

    const points = [{ x: centre.x - 4, y: centre.y + 4 }, { x: centre.x + 4, y: centre.y - 4 }];
    const spot = world.map.nearestPassable(points[0].x, points[0].y) ?? centre;
    this.patrol.push({ unit: world.addUnit('raider', ENEMY, spot.x + 0.5, spot.y + 0.5), points, leg: 0 });
  }

  update(world: World, dt: number): void {
    for (const p of this.patrol) {
      if (!world.entities.has(p.unit.id) || p.unit.order.type !== 'idle') continue;
      p.leg = (p.leg + 1) % p.points.length;
      this.advance(world, p.unit, p.points[p.leg]);
    }

    this.nextWaveIn -= dt;
    if (this.nextWaveIn > 0) return;
    this.nextWaveIn += RULES.waveInterval;
    const base = world.buildings(ENEMY).find((b) => b.kind === 'stronghold');
    const goal = world.buildings(PLAYER)[0];
    if (!base || !goal) return;
    this.wave++;
    const size = Math.min(RULES.maxWaveSize, 1 + this.wave);
    for (let i = 0; i < size; i++) {
      const unit = world.spawnFrom(base, this.wave > 1 && i % 3 === 0 ? 'ravager' : 'raider');
      this.advance(world, unit, goal);
    }
    world.events.emit('waveLaunched', { size });
  }

  private advance(world: World, unit: Unit, to: Vec): void {
    unit.order = { type: 'attackMove', x: to.x, y: to.y };
    world.setPath(unit, to);
  }
}
