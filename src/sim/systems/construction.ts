import { menuFor, UNITS } from '../../config/definitions';
import type { World } from '../World';

/** Raises unfinished buildings and runs factory production queues. */
export function updateConstruction(world: World, dt: number): void {
  for (const b of world.buildings()) {
    if (b.progress < 1) {
      const delta = Math.min(dt / b.def.buildTime, 1 - b.progress);
      b.progress += delta;
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * delta);
      if (b.progress > 0.9999) {
        b.progress = 1;
        world.events.emit('constructionComplete', { building: b });
        if (b.def.bonus) world.startHarvesting(world.spawnFrom(b, menuFor(world.mission.biome).worker));
      }
      continue;
    }
    const job = b.queue[0];
    if (!job) continue;
    job.progress += dt / UNITS[job.kind].buildTime;
    if (job.progress < 1) continue;
    b.queue.shift();
    const unit = world.spawnFrom(b, job.kind);
    if (unit.def.capacity) world.startHarvesting(unit);
    else if (b.rally && world.setPath(unit, b.rally)) unit.order = { type: 'move', ...b.rally };
    world.events.emit('unitReady', { unit });
  }
}
