import * as THREE from 'three';
import type { GameClient } from '../app/GameClient';
import type { Vec } from '../core/vec';
import type { Entity } from '../sim/entities';
import type { ArmyView } from './ArmyView';
import { TILE } from './terrain/Heightfield';
import type { Heightfield } from './terrain/Heightfield';

/** Finds what is under the cursor or inside a drag box. */
export class Picker {
  private caster = new THREE.Raycaster();
  field!: Heightfield;

  constructor(private camera: THREE.PerspectiveCamera, private size: { width: number; height: number }, private army: ArmyView, private client: GameClient) {}

  private ray(x: number, y: number): THREE.Ray {
    this.caster.setFromCamera(new THREE.Vector2((x / this.size.width) * 2 - 1, 1 - (y / this.size.height) * 2), this.camera);
    return this.caster.ray;
  }

  /** Point on the ground, in tile coordinates. */
  ground(x: number, y: number): Vec | null {
    const { origin, direction } = this.ray(x, y);
    const hit = this.field.raycast(origin, direction);
    const { size } = this.field.map;
    return hit && hit.x >= 0 && hit.y >= 0 && hit.x < size && hit.y < size ? hit : null;
  }

  pick(x: number, y: number): number {
    const ray = this.ray(x, y);
    const centre = new THREE.Vector3();
    let best = 0;
    let bestScore = Infinity;
    for (const e of this.client.world.entities.values()) {
      if (!this.client.knows(e)) continue;
      const height = this.army.designs[e.kind].height;
      this.army.position(e, 1, centre);
      let score: number;
      if (e.type === 'building') {
        const box = new THREE.Box3(
          new THREE.Vector3(centre.x - (e.def.w / 2) * TILE, centre.y - 2, centre.z - (e.def.h / 2) * TILE),
          new THREE.Vector3(centre.x + (e.def.w / 2) * TILE, centre.y + height * 0.7, centre.z + (e.def.h / 2) * TILE),
        );
        const hit = ray.intersectBox(box, new THREE.Vector3());
        if (!hit) continue;
        score = 1e5 + hit.distanceTo(ray.origin);
      } else {
        centre.y += height * 0.45;
        const s = this.project(centre);
        const reach = Math.max(12, this.scale(centre) * Math.max(e.def.radius * TILE, height * 0.5));
        score = Math.hypot(s.x - x, s.y - y);
        if (s.z > 1 || score > reach) continue;
      }
      // Vehicles win over the building behind them.
      if (score < bestScore) {
        bestScore = score;
        best = e.id;
      }
    }
    return best;
  }

  /** Units of one side whose middle is inside the box. */
  pickBox(x0: number, y0: number, x1: number, y1: number): Entity[] {
    const p = new THREE.Vector3();
    return [...this.client.world.entities.values()].filter((e) => {
      if (e.type !== 'unit') return false;
      const s = this.project(this.army.position(e, 1, p));
      return s.z < 1 && s.x > Math.min(x0, x1) && s.x < Math.max(x0, x1) && s.y > Math.min(y0, y1) && s.y < Math.max(y0, y1);
    });
  }

  project(p: THREE.Vector3): { x: number; y: number; z: number } {
    const v = p.clone().project(this.camera);
    return { x: ((v.x + 1) / 2) * this.size.width, y: ((1 - v.y) / 2) * this.size.height, z: v.z };
  }

  /** CSS pixels per metre at a point. */
  private scale(p: THREE.Vector3): number {
    return this.size.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * p.distanceTo(this.camera.position));
  }

  /** The four corners of the view on the ground, for the map. */
  footprint(): Vec[] {
    const { width: w, height: h } = this.size;
    return [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => {
      const { origin: o, direction: d } = this.ray(x, y);
      // Rays that miss the ground reach towards the horizon instead.
      const t = d.y < -0.05 ? -o.y / d.y : 1500;
      return { x: this.field.toTile(o.x + d.x * Math.min(t, 1500)), y: this.field.toTile(o.z + d.z * Math.min(t, 1500)) };
    });
  }
}
