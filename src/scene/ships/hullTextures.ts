import * as THREE from 'three';
import { hash2 } from '../../core/noise';

/** World units covered by one repeat of the panel texture. */
export const PANEL_TILE = 26;

export interface HullTextures {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  emissiveMap: THREE.Texture;
}

/** Tileable armour plating: nested panels with seams, wear, and lit windows. */
export function createHullTextures(size = 1024): HullTextures {
  const n = size * size;
  const height = new Float32Array(n).fill(0);
  const tone = new Float32Array(n).fill(1);
  const rough = new Float32Array(n).fill(0.5);
  const windows = new Uint8Array(n * 4);
  let id = 0;

  const panel = (x: number, y: number, w: number, h: number, depth: number): void => {
    const seed = id++;
    const r = (k: number): number => hash2(seed, k, 77);
    const split = w > size / 5 || h > size / 5 || (Math.min(w, h) > size / 34 && r(0) < 0.74 - depth * 0.055);
    if (split) {
      const t = 0.3 + r(1) * 0.4;
      if (w > h * (0.7 + r(2) * 0.6)) {
        const a = Math.round(w * t);
        panel(x, y, a, h, depth + 1);
        panel(x + a, y, w - a, h, depth + 1);
      } else {
        const a = Math.round(h * t);
        panel(x, y, w, a, depth + 1);
        panel(x, y + a, w, h - a, depth + 1);
      }
      return;
    }
    const lift = r(3) * 0.8 + 0.2;
    const shade = 0.86 + r(4) * 0.16 - (r(5) < 0.05 ? 0.2 : 0);
    const gloss = 0.5 + r(6) * 0.3;
    const seam = depth < 5 ? 2 : 1;
    const vents = r(7) < 0.09 && w > 14 && h > 14;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const i = (y + py) * size + x + px;
        const edge = Math.min(px, py, w - 1 - px, h - 1 - py);
        const groove = edge < seam;
        const slot = vents && edge > 3 && py % 6 < 3;
        const grime = hash2(x + px, y + py, 5) * 0.05 + 0.1 * Math.max(0, 1 - edge / 9);
        height[i] = groove ? 0 : slot ? 0.15 : lift;
        tone[i] = groove ? 0.36 : slot ? 0.4 : shade - grime;
        rough[i] = groove ? 0.9 : gloss + grime;
      }
    }
    // Rows of lit windows on some of the wider panels.
    if (r(8) < 0.2 && w > 26 && h > 10) {
      const rows = Math.min(3, Math.floor(h / 9));
      for (let row = 0; row < rows; row++) {
        for (let wx = 5; wx < w - 7; wx += 6) {
          const k = hash2(seed * 31 + row, wx, 9);
          if (k < 0.4) continue;
          const c = k > 0.93 ? [150, 205, 255] : [255, 196, 122];
          for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) {
            const i = ((y + 5 + row * 8 + b) * size + x + wx + a) * 4;
            for (let j = 0; j < 3; j++) windows[i + j] = c[j] * (0.35 + k * 0.65);
          }
        }
      }
    }
  };
  panel(0, 0, size, size, 0);

  const colour = new Uint8Array(n * 4);
  const normal = new Uint8Array(n * 4);
  const orm = new Uint8Array(n * 4);
  const at = (x: number, y: number): number => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const v = Math.max(0, Math.min(255, tone[i] * 232));
      colour.set([v, v, v, 255], i * 4);
      const dx = (at(x - 1, y) - at(x + 1, y)) * 0.7;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 0.7;
      const l = Math.hypot(dx, dy, 1);
      normal.set([(dx / l) * 127 + 128, (dy / l) * 127 + 128, (1 / l) * 127 + 128, 255], i * 4);
      // Three.js reads roughness from green and metalness from blue.
      orm.set([255, Math.min(255, rough[i] * 255), 255, 255], i * 4);
      windows[i * 4 + 3] = 255;
    }
  }
  const texture = (data: Uint8Array<ArrayBuffer>, srgb: boolean): THREE.DataTexture => {
    const t = new THREE.DataTexture(data, size, size);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: texture(colour, true), normalMap: texture(normal, false), roughnessMap: texture(orm, false), emissiveMap: texture(windows, true) };
}
