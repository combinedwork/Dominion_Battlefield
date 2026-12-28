import { RULES } from '../src/config/definitions';
import type { World } from '../src/sim/World';

const STEP = 1 / RULES.tickRate;

/** Runs the simulation for up to `seconds`, stopping early once `until` is true. Returns elapsed time. */
export function run(world: World, seconds: number, until?: () => boolean): number {
  let t = 0;
  while (t < seconds && !until?.()) {
    world.step(STEP);
    t += STEP;
  }
  return t;
}
