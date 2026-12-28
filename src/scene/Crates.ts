import * as THREE from 'three';
import type { Crate } from '../sim/systems/supply';
import { ModelBuilder } from './models/ModelBuilder';
import type { Shroud } from './Shroud';
import type { Heightfield } from './terrain/Heightfield';

const MOST = 40;

/** Supply crates on the field: green lamps for ammunition, gold for credits. */
export class Crates {
  readonly group = new THREE.Group();
  private kinds: { solid: THREE.InstancedMesh; glow: THREE.InstancedMesh }[];

  constructor(shroud: Shroud) {
    const solid = shroud.cover(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    const lamp = shroud.cover(new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.kinds = [0x54d86a, 0xffc040].map((colour, i) => {
      const b = new ModelBuilder(90 + i, 9);
      const body = i ? 0xa8803a : 0x5b6b45;
      b.box(0, 1.1, 0, 3.4, 2.2, 2.3, body, 0.97);
      for (const x of [-1.2, 1.2]) b.box(x, 1.12, 0, 0.36, 2.32, 2.42, 0x2f3533);
      b.box(1.9, 0.75, 1.7, 1.5, 1.5, 1.5, body, 0.96);
      b.strip(0, 2.3, 0, 1.4, 0.14, 0.5, colour, 3.4);
      for (const z of [-1.18, 1.18]) b.strip(0, 1.2, z, 0.9, 0.5, 0.06, colour, 2.2);
      const { solid: g, glow } = b.build();
      const mesh = (geometry: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh => {
        const out = new THREE.InstancedMesh(geometry, m, MOST);
        out.frustumCulled = false;
        out.castShadow = m === solid;
        this.group.add(out);
        return out;
      };
      return { solid: mesh(g, solid), glow: mesh(glow, lamp) };
    });
  }

  update(crates: Crate[], field: Heightfield, time: number, afloat: boolean): void {
    const m = new THREE.Matrix4();
    const count = [0, 0];
    for (const c of crates) {
      const k = c.money ? 1 : 0;
      const i = count[k]++;
      m.makeRotationY(c.id * 1.7).setPosition(field.toWorld(c.x), field.at(c.x, c.y) + (afloat ? -0.7 + Math.sin(time * 1.4 + c.id) * 0.25 : 0), field.toWorld(c.y));
      this.kinds[k].solid.setMatrixAt(i, m);
      this.kinds[k].glow.setMatrixAt(i, m);
    }
    this.kinds.forEach(({ solid, glow }, k) => {
      solid.count = glow.count = count[k];
      solid.instanceMatrix.needsUpdate = glow.instanceMatrix.needsUpdate = true;
    });
  }
}
