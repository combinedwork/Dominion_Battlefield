import type { Vec3 } from './system';

export const distance = (a: Vec3, b: Vec3): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** Ship-local to world offset for a heading about +y (heading 0 faces +z). */
export function toWorld(p: Vec3, heading: number): Vec3 {
  const s = Math.sin(heading);
  const c = Math.cos(heading);
  return { x: p.x * c + p.z * s, y: p.y, z: p.z * c - p.x * s };
}

export const toLocal = (p: Vec3, heading: number): Vec3 => toWorld(p, -heading);
