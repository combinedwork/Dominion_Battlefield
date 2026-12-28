import * as THREE from 'three';
import type { FleetEntity } from '../fleet/FleetSim';

/** Position of an entity between the last two simulation steps. */
export function renderPosition(e: FleetEntity, alpha: number, out: THREE.Vector3): THREE.Vector3 {
  const a = e.previous;
  const b = e.position;
  return out.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
}
