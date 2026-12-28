import { clamp } from '../../core/math';
import { fbm, hash2 } from '../../core/noise';
import type { Vec } from '../../core/vec';
import { Terrain } from '../../sim/GameMap';
import type { GameMap } from '../../sim/GameMap';

/** Metres per tile. */
export const TILE = 8;
/** Height samples per tile side. */
export const DETAIL = 3;
export const WATER_LEVEL = -5;

const smooth = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Turns the flat tile map into hills, cliffs and basins. Only looks: the rules never see height. */
export class Heightfield {
  /** Samples per side. */
  readonly n: number;
  /** What things stand or float on. */
  readonly heights: Float32Array;
  /** The ground itself, which at sea lies below the surface everywhere but on islands. */
  readonly bed: Float32Array;
  /** How far into rock (positive) or water a sample lies, in tiles. */
  readonly rock: Float32Array;
  readonly water: Float32Array;

  /** `map` is swapped when the same land is fought over again. */
  constructor(public map: GameMap, private seed: number, sea = false) {
    const n = (this.n = map.size * DETAIL + 1);
    this.heights = new Float32Array(n * n);
    this.bed = sea ? new Float32Array(n * n) : this.heights;
    this.rock = new Float32Array(n * n);
    this.water = new Float32Array(n * n);
    const rock = depth(map, (t) => t === Terrain.Rock);
    const water = depth(map, (t) => t === Terrain.Water);
    const open = sea ? depth(map, (t) => t !== Terrain.Rock) : water;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = i / DETAIL;
        const y = j / DETAIL;
        // Ragged edges, so cliffs do not follow the tile grid.
        const wx = x + (hash2(i, j, 3) - 0.5) * 0.3;
        const wy = y + (hash2(i, j, 4) - 0.5) * 0.3;
        const r = sample(rock, map.size, wx, wy);
        const w = sample(water, map.size, wx, wy);
        const k = j * n + i;
        this.rock[k] = r;
        this.water[k] = w;
        if (sea) {
          this.bed[k] = this.island(x, y, r, sample(open, map.size, wx, wy));
          this.heights[k] = Math.max(this.bed[k], WATER_LEVEL);
        } else this.heights[k] = this.shape(x, y, r, w);
      }
    }
  }

  /** Sandy shallows, a beach, then hills. The shore lies just inside the rock, so ships never sail over land. */
  private island(x: number, y: number, rock: number, open: number): number {
    if (rock <= 0.35) return WATER_LEVEL - 0.6 - 2.4 * Math.max(0, open - rock);
    const { seed } = this;
    const crag = fbm(x * 0.42, y * 0.42, seed + 9, 4);
    const hill = fbm(x * 0.09, y * 0.09, seed + 10, 2);
    return WATER_LEVEL - 0.6 + smooth(0.35, 1.3, rock) * 3.4 + smooth(1.1, 2.6, rock) * (3 + 15 * hill) * (0.5 + crag) + Math.max(0, Math.min(rock, 9) - 1.2) * (0.5 + 2.6 * crag);
  }

  private shape(x: number, y: number, rock: number, water: number): number {
    const { seed } = this;
    let h = (fbm(x * 0.035, y * 0.035, seed + 7, 3) - 0.5) * 13 + (fbm(x * 0.3, y * 0.3, seed + 8, 3) - 0.5) * 1.6;
    h = Math.max(h, WATER_LEVEL + 2.2);
    if (water > 0) h += (WATER_LEVEL - 6 - h) * smooth(0, 1.6, water);
    if (rock > 0) {
      const crag = fbm(x * 0.42, y * 0.42, seed + 9, 4);
      const rise = 7 + 13 * fbm(x * 0.09, y * 0.09, seed + 10, 2);
      h += smooth(0, 1.3, rock) * rise * (0.55 + 0.9 * crag) + Math.min(rock, 9) * (0.8 + 2.4 * crag);
    }
    return h;
  }

  /** Ground height in metres at a point in tile coordinates. */
  at(x: number, y: number): number {
    const { n, heights } = this;
    const fx = clamp(x * DETAIL, 0, n - 1.001);
    const fy = clamp(y * DETAIL, 0, n - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const k = j * n + i;
    return (heights[k] * (1 - u) + heights[k + 1] * u) * (1 - v) + (heights[k + n] * (1 - u) + heights[k + n + 1] * u) * v;
  }

  /** Tile coordinates to scene metres; the map's centre is the origin. */
  toWorld(tile: number): number {
    return (tile - this.map.size / 2) * TILE;
  }

  toTile(world: number): number {
    return world / TILE + this.map.size / 2;
  }

  /** Where a ray first meets the ground, in tile coordinates. */
  raycast(o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }): Vec | null {
    const height = (t: number): number => o.y + d.y * t - this.at(this.toTile(o.x + d.x * t), this.toTile(o.z + d.z * t));
    let t = 0;
    let last = 0;
    while (t < 4000) {
      const above = height(t);
      if (above <= 0) {
        for (let i = 0; i < 12; i++) {
          const mid = (last + t) / 2;
          if (height(mid) > 0) last = mid;
          else t = mid;
        }
        return { x: this.toTile(o.x + d.x * t), y: this.toTile(o.z + d.z * t) };
      }
      last = t;
      t += Math.max(1, above * 0.5);
    }
    return null;
  }
}

/** Distance in tiles from each tile of a kind to the nearest tile of another; 0 outside it. */
function depth(map: GameMap, inside: (type: number) => boolean): Float32Array {
  const { size } = map;
  const d = new Float32Array(size * size);
  for (let i = 0; i < d.length; i++) d[i] = inside(map.terrain[i]) ? 99 : 0;
  const relax = (x: number, y: number, dx: number, dy: number): void => {
    const nx = x + dx;
    const ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;
    const i = y * size + x;
    d[i] = Math.min(d[i], d[ny * size + nx] + Math.hypot(dx, dy));
  };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (const [dx, dy] of [[-1, 0], [0, -1], [-1, -1], [1, -1]]) relax(x, y, dx, dy);
  for (let y = size - 1; y >= 0; y--) for (let x = size - 1; x >= 0; x--) for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) relax(x, y, dx, dy);
  return d;
}

/** Bilinear, with values at tile centres. */
function sample(grid: Float32Array, size: number, x: number, y: number): number {
  const fx = clamp(x - 0.5, 0, size - 1.001);
  const fy = clamp(y - 0.5, 0, size - 1.001);
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const u = fx - i;
  const v = fy - j;
  const k = j * size + i;
  return (grid[k] * (1 - u) + grid[k + 1] * u) * (1 - v) + (grid[k + size] * (1 - u) + grid[k + size + 1] * u) * v;
}
