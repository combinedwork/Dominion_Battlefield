import { fbm, hash2 } from '../core/noise';
import type { Vec } from '../core/iso';

export const Terrain = { Ground: 0, Rock: 1, Water: 2, Plate: 3 } as const;
export type TerrainType = (typeof Terrain)[keyof typeof Terrain];

/** Terrain, crystal deposits and building occupancy for a square map. */
export class GameMap {
  readonly terrain: Uint8Array;
  /** Building id per tile, 0 when free. */
  readonly occupied: Int32Array;
  /** Remaining energy per tile. */
  readonly crystals: Float32Array;
  readonly crystalsMax: Float32Array;

  constructor(readonly size: number) {
    this.terrain = new Uint8Array(size * size);
    this.occupied = new Int32Array(size * size);
    this.crystals = new Float32Array(size * size);
    this.crystalsMax = new Float32Array(size * size);
  }

  index(tx: number, ty: number): number {
    return ty * this.size + tx;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.size && ty < this.size;
  }

  passable(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const i = this.index(tx, ty);
    const t = this.terrain[i];
    return t !== Terrain.Rock && t !== Terrain.Water && this.occupied[i] === 0;
  }

  /** Terrain check for structures; does not consider units. */
  buildable(tx: number, ty: number): boolean {
    return this.passable(tx, ty) && this.crystals[this.index(tx, ty)] <= 0;
  }

  setOccupied(tx: number, ty: number, w: number, h: number, id: number): void {
    for (let y = ty; y < ty + h; y++) for (let x = tx; x < tx + w; x++) this.occupied[this.index(x, y)] = id;
  }

  /** Nearest passable tile to (x, y) by ring search; ties go to the tile closest to `from`. */
  nearestPassable(x: number, y: number, from?: Vec): Vec | null {
    const cx = Math.floor(x);
    const cy = Math.floor(y);
    for (let r = 0; r < this.size; r++) {
      let best: Vec | null = null;
      let bestD = Infinity;
      for (let ty = cy - r; ty <= cy + r; ty++) {
        for (let tx = cx - r; tx <= cx + r; tx++) {
          if (Math.max(Math.abs(tx - cx), Math.abs(ty - cy)) !== r || !this.passable(tx, ty)) continue;
          const o = from ?? { x, y };
          const d = Math.hypot(tx + 0.5 - o.x, ty + 0.5 - o.y);
          if (d < bestD) {
            bestD = d;
            best = { x: tx, y: ty };
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
}

export interface MapLayout {
  map: GameMap;
  playerBase: Vec;
  enemyBase: Vec;
  centre: Vec;
}

/** Player base on the screen's left, enemy on the right, connected by three carved lanes. */
export function generateMap(size: number, seed: number): MapLayout {
  const map = new GameMap(size);
  const at = (fx: number, fy: number): Vec => ({ x: Math.round(fx * size), y: Math.round(fy * size) });
  const playerBase = at(0.21, 0.79);
  const enemyBase = at(0.79, 0.21);
  const centre = at(0.5, 0.5);
  const north = at(0.27, 0.27);
  const south = at(0.73, 0.73);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const rock = fbm(x * 0.13, y * 0.13, seed);
      const water = fbm(x * 0.09 + 50, y * 0.09, seed + 91);
      let t: TerrainType = Terrain.Ground;
      if (water > 0.62) t = Terrain.Water;
      if (rock > 0.59 || edge < 1 || (edge < 3 && rock > 0.47)) t = Terrain.Rock;
      map.terrain[map.index(x, y)] = t;
    }
  }

  const clearDisc = (c: Vec, r: number, to: TerrainType = Terrain.Ground): void => {
    for (let y = Math.floor(c.y - r); y <= c.y + r; y++) {
      for (let x = Math.floor(c.x - r); x <= c.x + r; x++) {
        const wobble = (hash2(x, y, seed + 5) - 0.5) * 1.6;
        if (x > 0 && y > 0 && x < size - 1 && y < size - 1 && Math.hypot(x - c.x, y - c.y) + wobble <= r) {
          map.terrain[map.index(x, y)] = to;
        }
      }
    }
  };
  const carve = (a: Vec, b: Vec, r: number): void => {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bend = Math.sin(t * Math.PI * 2) * 2.5;
      clearDisc({ x: a.x + (b.x - a.x) * t + bend, y: a.y + (b.y - a.y) * t + bend }, r);
    }
  };
  clearDisc(playerBase, 10);
  clearDisc(enemyBase, 9);
  for (const hub of [centre, north, south]) {
    clearDisc(hub, 5);
    carve(playerBase, hub, 2.6);
    carve(hub, enemyBase, 2.6);
  }
  clearDisc(playerBase, 3.6, Terrain.Plate);
  clearDisc(enemyBase, 3.6, Terrain.Plate);

  const field = (c: Vec, r: number, richness: number): void => {
    for (let y = Math.floor(c.y - r); y <= c.y + r; y++) {
      for (let x = Math.floor(c.x - r); x <= c.x + r; x++) {
        if (!map.inBounds(x, y)) continue;
        const d = Math.hypot(x - c.x, y - c.y) / r;
        const i = map.index(x, y);
        if (d > 1 || map.terrain[i] !== Terrain.Ground || hash2(x, y, seed + 33) < d * 0.75) continue;
        map.crystals[i] = map.crystalsMax[i] = Math.round((450 + 350 * (1 - d)) * richness);
      }
    }
  };
  field({ x: playerBase.x + 8, y: playerBase.y + 3 }, 3, 1);
  field({ x: playerBase.x - 5, y: playerBase.y - 9 }, 2.4, 1);
  field({ x: enemyBase.x - 7, y: enemyBase.y - 4 }, 3, 1);
  field(centre, 3.4, 1.6);
  field(north, 3, 1.2);
  field(south, 3, 1.2);

  return { map, playerBase, enemyBase, centre };
}
