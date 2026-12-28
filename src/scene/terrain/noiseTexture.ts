import * as THREE from 'three';
import { hash2 } from '../../core/noise';

const SIZE = 512;

/** Value noise that repeats every `period` cells, so the texture tiles without a seam. */
function tiled(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number): number => hash2(a % period, b % period, seed);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}

function octaves(x: number, y: number, period: number, count: number, seed: number, ridge = false): number {
  let sum = 0;
  let norm = 0;
  let amp = 1;
  for (let i = 0; i < count; i++) {
    const n = tiled(x * period, y * period, period, seed + i);
    sum += amp * (ridge ? (1 - Math.abs(n * 2 - 1)) ** 2 : n);
    norm += amp;
    amp *= 0.55;
    period *= 2;
  }
  return sum / norm;
}

export interface GroundTextures {
  /** Broad patches, grain, cracks and wisps in the four channels. */
  noise: THREE.DataTexture;
  /** Bumps for ground seen up close and for ripples on water. */
  normal: THREE.DataTexture;
}

export function createGroundTextures(): GroundTextures {
  const noise = new Uint8Array(SIZE * SIZE * 4);
  const bump = new Float32Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const u = x / SIZE;
      const v = y / SIZE;
      const i = y * SIZE + x;
      const broad = octaves(u, v, 4, 6, 11);
      const grain = octaves(u, v, 32, 4, 31);
      const cracks = octaves(u, v, 6, 5, 51, true);
      noise.set([broad * 255, grain * 255, cracks * 255, octaves(u, v, 3, 7, 71) * 255], i * 4);
      bump[i] = broad * 5 + grain * 2.4 + cracks * 1.2;
    }
  }
  const normal = new Uint8Array(SIZE * SIZE * 4);
  const at = (x: number, y: number): number => bump[((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 1.6;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 1.6;
      const l = Math.hypot(dx, dy, 1);
      normal.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, 127 / l + 128, 255], (y * SIZE + x) * 4);
    }
  }
  const texture = (data: Uint8Array<ArrayBuffer>): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, SIZE, SIZE);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { noise: texture(noise), normal: texture(normal) };
}
