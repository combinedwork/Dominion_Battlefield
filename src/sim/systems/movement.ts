import { angleDelta, turnTowards } from '../../core/math';
import type { Unit } from '../entities';
import type { World } from '../World';

const STUCK_TIME = 0.7;

export function updateMovement(world: World, dt: number): void {
  const units = world.units().filter((u) => !u.def.air);
  for (const u of units) followPath(world, u, dt);
  separate(world, units);
}

function followPath(world: World, u: Unit, dt: number): void {
  if (!u.path.length) return;
  const wp = u.path[0];
  const dx = wp.x - u.x;
  const dy = wp.y - u.y;
  const dist = Math.hypot(dx, dy);
  const last = u.path.length === 1;
  if (dist < (last ? 0.06 : 0.25)) {
    nextWaypoint(u);
    return;
  }

  // Vehicles must roughly face their travel direction before moving off.
  const want = Math.atan2(dy, dx);
  u.heading = turnTowards(u.heading, want, u.def.turnRate * dt);
  const off = Math.abs(angleDelta(u.heading, want));
  if (off < 0.8) {
    const step = Math.min(dist, u.def.speed * Math.cos(off) * dt);
    tryMove(world, u, (dx / dist) * step, (dy / dist) * step);
  }

  if (dist < u.bestDist - 0.04) {
    u.bestDist = dist;
    u.stuck = 0;
  } else if (off < 0.8) {
    u.stuck += dt;
  }
  if (u.stuck < STUCK_TIME) return;
  // Something is in the way: settle if close enough, otherwise route again a few times.
  if ((last && dist < 1.3) || u.repaths >= 4) {
    u.path = [];
    u.repaths = 0;
  } else {
    u.repaths++;
    world.setPath(u, u.path[u.path.length - 1]);
  }
}

function nextWaypoint(u: Unit): void {
  u.path.shift();
  u.bestDist = Infinity;
  u.stuck = 0;
  if (!u.path.length) u.repaths = 0;
}

/** Moves while sliding along blocked tiles. Units already inside a blocked tile may always leave it. */
function tryMove(world: World, u: Unit, dx: number, dy: number): void {
  const free = (x: number, y: number): boolean => world.map.passable(Math.floor(x), Math.floor(y));
  if (free(u.x + dx, u.y + dy) || !free(u.x, u.y)) {
    u.x += dx;
    u.y += dy;
  } else if (free(u.x + dx, u.y)) {
    u.x += dx;
  } else if (free(u.x, u.y + dy)) {
    u.y += dy;
  }
}

/** Pushes overlapping units apart. Unit counts are small, so a pairwise pass is cheap. */
function separate(world: World, units: Unit[]): void {
  for (let i = 0; i < units.length; i++) {
    const a = units[i];
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j];
      const min = a.def.radius + b.def.radius + 0.06;
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      if (Math.abs(dx) >= min || Math.abs(dy) >= min) continue;
      let d = Math.hypot(dx, dy);
      if (d >= min) continue;
      if (d < 0.001) {
        dx = Math.cos(a.id);
        dy = Math.sin(a.id);
        d = 1;
      }
      const push = Math.min(0.05, (min - d) * 0.35);
      // The tangential part lets head-on units slip past each other.
      const nx = dx / d - (dy / d) * 0.35;
      const ny = dy / d + (dx / d) * 0.35;
      tryMove(world, a, -nx * push, -ny * push);
      tryMove(world, b, nx * push, ny * push);
    }
  }
}
