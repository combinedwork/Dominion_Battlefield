import { fbm, hash2 } from '../core/noise';
import type { Vec } from '../core/vec';

export const Terrain = { Ground: 0, Rock: 1, Water: 2, Plate: 3 } as const;
export type TerrainType = (typeof Terrain)[keyof typeof Terrain];
/**
 * Green coast, volcanic ash, frozen moon, open sea and the sea floor. Decides the look and how much is under
 * water, lava or ice melt. At sea, open ground is the water ships sail on and rock is islands.
 */
export type Biome = 'green' | 'ash' | 'ice' | 'sea' | 'deep';

/** Terrain, crystal deposits and building occupancy for a square map. */
export class GameMap {
  readonly terrain: Uint8Array;
  /** Building id per tile, 0 when free. */
  readonly occupied: Int32Array;
  /** Credits' worth of crystal left per tile. */
  readonly crystals: Float32Array;
  readonly crystalsMax: Float32Array;
  /** Goes up whenever a building appears or disappears, so cached routes know they are stale. */
  version = 0;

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
    this.version++;
  }

  /** Nearest passable tile to (x, y) by ring search; ties go to the tile closest to `from`. `fits` can rule tiles out. */
  nearestPassable(x: number, y: number, from?: Vec, fits?: (tx: number, ty: number) => boolean): Vec | null {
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
          if (d < bestD && (!fits || fits(tx, ty))) {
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

/** Named places every map has, as fractions of its width and height. */
export const PLACES = {
  home: [0.15, 0.85],
  homeGate: [0.33, 0.67],
  west: [0.16, 0.5],
  south: [0.5, 0.84],
  centre: [0.5, 0.5],
  northWest: [0.22, 0.2],
  southEast: [0.8, 0.78],
  north: [0.5, 0.16],
  east: [0.84, 0.5],
  enemyGate: [0.67, 0.33],
  enemy: [0.85, 0.15],
} as const;
export type Place = keyof typeof PLACES;

/** Carved roads. Three separate routes join the two bases, with links between them. */
const ROADS: [Place, Place][] = [
  ['home', 'homeGate'], ['homeGate', 'centre'], ['centre', 'enemyGate'], ['enemyGate', 'enemy'],
  ['home', 'west'], ['west', 'northWest'], ['northWest', 'north'], ['north', 'enemy'],
  ['home', 'south'], ['south', 'southEast'], ['southEast', 'east'], ['east', 'enemy'],
  ['west', 'centre'], ['centre', 'east'], ['south', 'centre'], ['centre', 'north'],
];

export interface MapLayout {
  map: GameMap;
  places: Record<Place, Vec>;
}

export function generateMap(size: number, seed: number, biome: Biome = 'green'): MapLayout {
  const map = new GameMap(size);
  const places = Object.fromEntries(
    Object.entries(PLACES).map(([name, [fx, fy]]) => [name, { x: Math.round(fx * size), y: Math.round(fy * size) }]),
  ) as Record<Place, Vec>;
  // Feature size stays proportionate on smaller maps.
  const f = 160 / size;
  const wet = { green: 0.62, ash: 0.63, ice: 0.65, sea: 2, deep: 2 }[biome];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const rock = fbm(x * 0.062 * f, y * 0.062 * f, seed);
      const water = fbm(x * 0.045 * f + 50, y * 0.045 * f, seed + 91);
      let t: TerrainType = Terrain.Ground;
      if (water > wet) t = Terrain.Water;
      // The sea has no walls: ships just cannot leave the field.
      if (biome === 'sea') t = edge < 2 ? Terrain.Water : rock > 0.6 ? Terrain.Rock : t;
      else if (rock > 0.565 || edge < 2 || (edge < 5 && rock > 0.45)) t = Terrain.Rock;
      map.terrain[map.index(x, y)] = t;
    }
  }

  const clearDisc = (c: Vec, r: number, to: TerrainType = Terrain.Ground): void => {
    for (let y = Math.floor(c.y - r - 2); y <= c.y + r + 2; y++) {
      for (let x = Math.floor(c.x - r - 2); x <= c.x + r + 2; x++) {
        const wobble = (fbm(x * 0.3, y * 0.3, seed + 5, 2) - 0.5) * 5;
        if (x > 1 && y > 1 && x < size - 2 && y < size - 2 && Math.hypot(x - c.x, y - c.y) + wobble <= r) {
          map.terrain[map.index(x, y)] = to;
        }
      }
    }
  };
  const scale = size / 160;
  const wide = 2.2 + 2 * scale;
  ROADS.forEach(([from, to], k) => {
    const a = places[from];
    const b = places[to];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const bend = (hash2(k, seed, 8) - 0.5) * length * 0.28;
    const steps = Math.ceil(length);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const off = Math.sin(t * Math.PI) * bend;
      clearDisc({ x: a.x + (b.x - a.x) * t - ((b.y - a.y) / length) * off, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / length) * off }, wide);
    }
  });
  for (const [name, p] of Object.entries(places)) {
    clearDisc(p, (name === 'home' || name === 'enemy' ? 16 : name === 'centre' ? 13 : 10) * scale);
  }
  if (biome !== 'sea') for (const p of [places.home, places.enemy]) clearDisc(p, 7 * scale, Terrain.Plate);

  const field = (c: Vec, r: number, richness: number): void => {
    for (let y = Math.floor(c.y - r); y <= c.y + r; y++) {
      for (let x = Math.floor(c.x - r); x <= c.x + r; x++) {
        if (!map.inBounds(x, y)) continue;
        const d = Math.hypot(x - c.x, y - c.y) / r;
        const i = map.index(x, y);
        if (d > 1 || map.terrain[i] !== Terrain.Ground || hash2(x, y, seed + 33) < d * 0.7) continue;
        map.crystals[i] = map.crystalsMax[i] = Math.round((520 + 400 * (1 - d)) * richness);
      }
    }
  };
  const near = (p: Vec, dx: number, dy: number): Vec => ({ x: p.x + dx * scale, y: p.y + dy * scale });
  field(near(places.home, 11, 5), 3.4, 1.2);
  field(near(places.home, -4, -12), 3.2, 1.2);
  field(near(places.enemy, -11, -5), 3.4, 1);
  for (const p of ['west', 'south', 'northWest', 'southEast', 'north', 'east'] as const) field(near(places[p], 4, -4), 3.4, 1.4);
  field(near(places.centre, -5, 6), 3.6, 1.8);
  // Drop anything that fell into a pocket no harvester could reach.
  const reached = new Uint8Array(size * size);
  const open = [map.index(places.home.x, places.home.y)];
  reached[open[0]] = 1;
  for (let i = open.pop(); i !== undefined; i = open.pop()) {
    for (const n of [i - 1, i + 1, i - size, i + size]) {
      if (reached[n] || !map.passable(n % size, Math.floor(n / size))) continue;
      reached[n] = 1;
      open.push(n);
    }
  }
  map.crystals.forEach((_, i) => {
    if (!reached[i]) map.crystals[i] = map.crystalsMax[i] = 0;
  });
  return { map, places };
}
