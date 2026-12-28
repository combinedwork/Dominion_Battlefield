import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fbm, hash2 } from '../../core/noise';
import { Terrain } from '../../sim/GameMap';
import type { Biome } from '../../sim/GameMap';
import type { Shroud } from '../Shroud';
import { TILE, WATER_LEVEL } from './Heightfield';
import type { Heightfield } from './Heightfield';

const CELL = 32;

/** Paints every vertex and roughens the shape a little, so a handful of primitives looks grown rather than modelled. */
function part(g: THREE.BufferGeometry, colour: number, rough = 0, seed = 0): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g;
  const p = out.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = [p.getX(i), p.getY(i), p.getZ(i)];
    // Shared corners must move together, so the offset depends only on where they are.
    const at = (s: number): number => (hash2(Math.round(k[0] * 50) + Math.round(k[1] * 50) * 331, Math.round(k[2] * 50), seed + s) - 0.5) * rough;
    p.setXYZ(i, k[0] + at(1), k[1] + at(2), k[2] + at(3));
  }
  out.computeVertexNormals();
  out.deleteAttribute('uv');
  const c = new THREE.Color(colour);
  const colours = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 3) {
    const shade = 0.82 + hash2(i, seed, 9) * 0.36;
    for (let k = 0; k < 3; k++) colours.set([c.r * shade, c.g * shade, c.b * shade], (i + k) * 3);
  }
  out.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return out;
}

const merge = (...g: THREE.BufferGeometry[]): THREE.BufferGeometry => mergeGeometries(g)!;

/** Trees, spires and boulders, about one metre across at scale 1 unless noted. */
const SHAPES: Record<Exclude<Biome, 'sea'>, { tall: THREE.BufferGeometry[]; stone: number; tuft?: THREE.BufferGeometry }> = {
  green: {
    tall: [
      merge(
        part(new THREE.CylinderGeometry(0.16, 0.26, 2, 5).translate(0, 1, 0), 0x4a3626),
        ...[0, 1, 2, 3, 4].map((i) => part(new THREE.ConeGeometry(1.65 - i * 0.29, 2 - i * 0.14, 8, 1, true).translate(0, 2.1 + i * 1.12, 0), [0x25351d, 0x293b20, 0x2e4224, 0x334828, 0x3a502d][i], 0.42, i + 1)),
      ),
      merge(
        part(new THREE.CylinderGeometry(0.18, 0.32, 3, 5).translate(0, 1.5, 0), 0x54402f),
        part(new THREE.IcosahedronGeometry(1.7, 1).translate(0, 4.3, 0), 0x3d4d28, 0.62, 4),
        part(new THREE.IcosahedronGeometry(1.2, 1).translate(1.1, 3.5, 0.4), 0x334423, 0.5, 5),
        part(new THREE.IcosahedronGeometry(1.15, 1).translate(-0.9, 3.7, -0.7), 0x47582d, 0.5, 6),
      ),
    ],
    stone: 0x86796a,
    tuft: part(tuft(), 0x5a6430),
  },
  ash: {
    tall: [
      merge(...[[0, 0, 1, 6], [1, 0.3, 0.8, 4.2], [-0.7, 0.9, 0.85, 4.8], [0.1, -1.1, 0.75, 3.4]].map(([x, z, r, h], i) => part(new THREE.CylinderGeometry(r * 0.72, r, h, 6).translate(x, h / 2 - 0.4, z), 0x3f3634, 0.25, i))),
      merge(
        part(new THREE.CylinderGeometry(0.1, 0.3, 4.6, 5).translate(0, 2.3, 0), 0x1f1a19, 0.2, 7),
        part(new THREE.CylinderGeometry(0.04, 0.13, 2, 4).rotateZ(0.9).translate(-0.8, 3.4, 0), 0x1f1a19, 0.1, 8),
        part(new THREE.CylinderGeometry(0.04, 0.12, 1.7, 4).rotateZ(-0.8).rotateY(0.8).translate(0.5, 2.8, -0.4), 0x1f1a19, 0.1, 9),
      ),
    ],
    stone: 0x4d403c,
  },
  ice: {
    tall: [
      merge(...[[0, 0, 0.9, 6.5, 0.1], [0.9, 0.4, 0.6, 4.2, -0.35], [-0.8, 0.3, 0.55, 3.8, 0.4], [0.2, -0.8, 0.5, 3.1, 0.15]].map(([x, z, r, h, lean], i) => part(new THREE.ConeGeometry(r, h, 5).rotateZ(lean).translate(x, h / 2 - 0.5, z), 0x9fc8e0, 0.2, i))),
      merge(part(new THREE.DodecahedronGeometry(1.7, 0).scale(1, 1.5, 0.9).translate(0, 1.6, 0), 0x7e93a5, 0.5, 5), part(new THREE.DodecahedronGeometry(1.5, 0).scale(1.05, 0.5, 1).translate(0.1, 3.6, 0), 0xdfe9f0, 0.4, 6)),
    ],
    stone: 0x8b9cab,
  },
  deep: {
    tall: [
      // Kelp: long ribbons that lean with the current.
      merge(...[0, 1, 2, 3, 4, 5].map((i) => {
        const g = new THREE.BoxGeometry(0.42, 7 + (i % 3) * 2, 0.06, 1, 7, 1);
        const p = g.getAttribute('position');
        const h = 7 + (i % 3) * 2;
        for (let k = 0; k < p.count; k++) {
          const t = p.getY(k) / h + 0.5;
          p.setXYZ(k, p.getX(k) * (1 - t * 0.75) + Math.sin(t * 5 + i) * 0.5, p.getY(k) + h / 2 - 0.4, p.getZ(k) + Math.sin(t * 4 + i * 2) * 0.45 + t * t * 1.2);
        }
        return part(g.rotateY(i * 1.05).translate(Math.cos(i * 1.05) * 0.7, 0, Math.sin(i * 1.05) * 0.7), [0x2f5a35, 0x3d6b38, 0x55752f][i % 3], 0.08, i);
      })),
      // Coral: a knot of antlers.
      merge(...[0, 1, 2, 3, 4, 5, 6].map((i) => part(new THREE.CylinderGeometry(0.1, 0.3, 2.6 + (i % 3) * 0.7, 5).translate(0, 1.2, 0).rotateZ(0.25 + (i % 3) * 0.28).rotateY(i * 0.9), [0xb0483e, 0xc97a3a, 0x9a3f6e][i % 3], 0.16, i))),
    ],
    stone: 0x5c6d6a,
    tuft: part(tuft().scale(1, 1.5, 1), 0x3f6b4a),
  },
};

/** Palms on the beach and broadleaf woods behind. */
const ISLAND = {
  tall: [
    merge(
      ...[0, 1, 2, 3].map((i) => part(new THREE.CylinderGeometry(0.17 - i * 0.02, 0.21 - i * 0.02, 1.7, 5).rotateZ(-0.1 - i * 0.07).translate(0.08 + i * i * 0.11, 0.8 + i * 1.55, 0), 0x6b5840, 0.05, i)),
      ...[0, 1, 2, 3, 4, 5, 6].map((i) => {
        const g = new THREE.PlaneGeometry(2.9, 0.85, 4, 1).rotateX(-Math.PI / 2).translate(1.45, 0, 0);
        const p = g.getAttribute('position');
        for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k), 0.35 * Math.sin(p.getX(k) * 1.1) - p.getX(k) ** 2 * 0.16, p.getZ(k) * (1.1 - p.getX(k) * 0.33));
        return part(g.rotateY(i * 0.9).translate(1.1, 6.2, 0), [0x3f5a26, 0x4c682c, 0x587432][i % 3], 0.06, i);
      }),
    ),
    SHAPES.green.tall[1],
  ],
  stone: 0x94866f,
  tuft: undefined,
};

function tuft(): THREE.BufferGeometry {
  const blades = [0, 1, 2, 3, 4].map((i) => {
    const a = i * 1.26;
    const g = new THREE.BufferGeometry();
    const [x, z] = [Math.cos(a), Math.sin(a)];
    g.setAttribute('position', new THREE.Float32BufferAttribute([x * 0.1 - z * 0.12, 0, z * 0.1 + x * 0.12, x * 0.1 + z * 0.12, 0, z * 0.1 - x * 0.12, x * 0.6, 1.1, z * 0.6], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2));
    return g;
  });
  return mergeGeometries(blades)!;
}

/** Everything that stands on the ground but plays no part in the battle. */
export class Props {
  readonly group = new THREE.Group();
  private near: THREE.Object3D[] = [];
  private material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });

  constructor(field: Heightfield, biome: Biome, seed: number, shroud: Shroud) {
    shroud.cover(this.material);
    const { map } = field;
    const shapes = biome === 'sea' ? ISLAND : SHAPES[biome];
    const stone = part(new THREE.DodecahedronGeometry(1, 0).scale(1.1, 0.75, 0.9), shapes.stone, 0.45, 3);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    for (let cy = 0; cy < map.size; cy += CELL) {
      for (let cx = 0; cx < map.size; cx += CELL) {
        const tall: THREE.Matrix4[][] = shapes.tall.map(() => []);
        const stones: THREE.Matrix4[] = [];
        const tufts: THREE.Matrix4[] = [];
        const put = (list: THREE.Matrix4[], x: number, y: number, s: number, turn: number, lean: number, sink = 0): void => {
          q.setFromEuler(e.set(lean, turn * 6.28, lean * 0.7));
          list.push(m.compose(new THREE.Vector3(field.toWorld(x), field.at(x, y) - sink, field.toWorld(y)), q, new THREE.Vector3(s, s * (0.85 + turn * 0.35), s)).clone());
        };
        for (let ty = cy; ty < cy + CELL; ty++) {
          for (let tx = cx; tx < cx + CELL; tx++) {
            const r = (k: number): number => hash2(tx * 7 + k, ty * 13 + k * 3, seed);
            const type = map.terrain[map.index(tx, ty)];
            if (biome === 'sea') {
              for (let i = 0; i < (type === Terrain.Rock ? 4 : 0); i++) {
                const [x, y] = [tx + r(10 + i), ty + r(80 + i)];
                const above = field.at(x, y) - WATER_LEVEL;
                if (above < 1.4 || fbm(tx * 0.13, ty * 0.13, seed + 60, 3) + r(24 + i) * 0.25 < 0.5) continue;
                put(tall[above < 4 + r(20 + i) * 3 ? 0 : 1], x, y, 0.9 + r(30 + i) * 0.7, r(16 + i), (r(40 + i) - 0.5) * 0.2, 0.2);
              }
              if (type === Terrain.Rock && r(2) < 0.2) put(stones, tx + r(3), ty + r(4), 0.6 + r(6) ** 3 * 3, r(7), 0.3, 0.3);
            } else if (type === Terrain.Rock) {
              const grove = fbm(tx * 0.11, ty * 0.11, seed + 60, 3);
              const many = biome === 'deep' ? (grove > 0.45 ? 2 : r(1) < 0.2 ? 1 : 0) : biome === 'green' ? (grove > 0.43 ? 4 : 0) : r(1) < 0.13 ? 1 : 0;
              for (let i = 0; i < many; i++) {
                const kind = biome === 'green' ? Number(fbm(tx * 0.07, ty * 0.07, seed + 61, 2) + r(20 + i) * 0.3 > 0.66) : Number(r(5) > 0.5);
                const size = biome === 'green' ? 1.0 + r(30 + i) * 0.85 : biome === 'deep' ? 1 + r(30 + i) * 1.1 : 1.2 + r(8) * 1.9;
                put(tall[kind], tx + r(10 + i), ty + r(80 + i), size, r(16 + i), (r(40 + i) - 0.5) * 0.12, 0.3);
              }
              if (r(2) < 0.22) put(stones, tx + r(3), ty + r(4), 0.8 + r(6) ** 3 * 3.6, r(7), 0.3, 0.3);
            } else if (type === Terrain.Ground) {
              // Pebbles only: anything bigger would look like an obstacle.
              if (r(2) < 0.12) put(stones, tx + r(3), ty + r(4), 0.18 + r(6) ** 2 * 0.5, r(7), 0.3);
              if (shapes.tuft && fbm(tx * 0.16, ty * 0.16, seed + 62, 2) > 0.45) for (let i = 0; i < 3; i++) put(tufts, tx + r(50 + i), ty + r(63 + i), 0.4 + r(56 + i) * 0.45, r(69 + i), 0);
            }
          }
        }
        const centre = new THREE.Vector3(field.toWorld(cx + CELL / 2), 0, field.toWorld(cy + CELL / 2));
        tall.forEach((list, i) => this.add(shapes.tall[i], list, true, centre));
        this.add(stone, stones, true, centre);
        if (shapes.tuft) this.add(shapes.tuft, tufts, false, centre, true);
      }
    }
  }

  /** Grass is too small to see from high up, so it is not drawn there. */
  update(target: THREE.Vector3, distance: number): void {
    for (const o of this.near) o.visible = distance < 230 && Math.hypot(target.x - o.userData.centre.x, target.z - o.userData.centre.z) < CELL * TILE * 0.75 + distance * 1.2;
  }

  dispose(): void {
    this.material.dispose();
    for (const o of this.group.children as THREE.InstancedMesh[]) {
      o.geometry.dispose();
      o.dispose();
    }
  }

  private add(g: THREE.BufferGeometry, list: THREE.Matrix4[], shadow: boolean, centre: THREE.Vector3, detail = false): void {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(g, this.material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.userData.centre = centre;
    mesh.computeBoundingSphere();
    if (detail) this.near.push(mesh);
    this.group.add(mesh);
  }
}

/** Energy crystal. Clusters shrink as they are harvested. */
export class Crystals {
  readonly mesh: THREE.InstancedMesh;
  private tiles: number[] = [];
  private shown: Float32Array;

  constructor(private field: Heightfield, shroud: Shroud) {
    const { map } = field;
    map.crystalsMax.forEach((c, i) => c > 0 && this.tiles.push(i));
    const shards = [[0, 0, 1.05, 5.4, 0.08], [1.7, 0.7, 0.75, 3.7, -0.4], [-1.4, 1.1, 0.7, 3.3, 0.42], [0.4, -1.8, 0.65, 2.9, 0.2], [-1.3, -1.1, 0.55, 2.4, 0.5]];
    const g = merge(...shards.map(([x, z, r, h, lean], i) => part(new THREE.CylinderGeometry(0.02, r, h, 5).rotateZ(lean).translate(x, h * 0.42, z), 0x2fb89c, 0, i)));
    this.mesh = new THREE.InstancedMesh(g, shroud.cover(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0.15, emissive: 0x0d8f78, emissiveIntensity: 0.55, flatShading: true })), Math.max(1, this.tiles.length));
    this.mesh.castShadow = true;
    this.shown = new Float32Array(this.tiles.length).fill(-1);
    this.update();
    this.mesh.computeBoundingSphere();
  }

  update(): void {
    const { map } = this.field;
    const m = new THREE.Matrix4();
    let changed = false;
    this.tiles.forEach((tile, i) => {
      const left = map.crystals[tile] / map.crystalsMax[tile];
      if (Math.abs(left - this.shown[i]) < 0.03 && (left > 0) === (this.shown[i] > 0)) return;
      this.shown[i] = left;
      changed = true;
      const x = (tile % map.size) + 0.5 + (hash2(tile, 1) - 0.5) * 0.4;
      const y = Math.floor(tile / map.size) + 0.5 + (hash2(tile, 2) - 0.5) * 0.4;
      const s = left > 0 ? (0.55 + 0.45 * left) * (0.6 + hash2(tile, 3) * 0.55) : 0;
      m.makeRotationY(hash2(tile, 4) * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(this.field.toWorld(x), this.field.at(x, y) - 0.4, this.field.toWorld(y));
      this.mesh.setMatrixAt(i, m);
    });
    if (changed) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}
