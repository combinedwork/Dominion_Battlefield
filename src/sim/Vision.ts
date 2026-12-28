import type { Owner } from '../config/definitions';
import type { Entity } from './entities';
import type { World } from './World';

/** Unfinished structures only look around their own site. */
const SITE_SIGHT = 4;

/** What one side can see now, and what it has ever seen. Everything it owns lights up the tiles around it. */
export class Vision {
  /** 1 for tiles in sight. */
  readonly visible: Uint8Array;
  /** 1 for tiles that have been in sight at least once. */
  readonly explored: Uint8Array;
  /** Goes up with every update, so views know when to redraw. */
  version = 0;
  /** Hostile structures found so far. They do not move, so they are remembered. */
  private found = new Set<number>();

  constructor(private world: World, readonly owner: Owner) {
    const { size } = world.map;
    this.visible = new Uint8Array(size * size);
    this.explored = new Uint8Array(size * size);
  }

  update(): void {
    const { world, visible, explored } = this;
    visible.fill(0);
    for (const e of world.entities.values()) if (e.owner === this.owner) this.light(e);
    for (let i = 0; i < visible.length; i++) if (visible[i]) explored[i] = 1;
    for (const e of world.entities.values()) if (e.type === 'building' && e.owner !== this.owner && !this.found.has(e.id) && this.sees(e)) this.found.add(e.id);
    this.version++;
  }

  /** True if a point is in sight. */
  at(x: number, y: number): boolean {
    const tx = Math.floor(x);
    const ty = Math.floor(y);
    return this.world.map.inBounds(tx, ty) && this.visible[this.world.map.index(tx, ty)] === 1;
  }

  /** True if any part of something is in sight. */
  sees(e: Entity): boolean {
    if (e.owner === this.owner) return true;
    if (e.type === 'unit') return this.at(e.x, e.y);
    for (let y = e.ty; y < e.ty + e.def.h; y++) for (let x = e.tx; x < e.tx + e.def.w; x++) if (this.at(x, y)) return true;
    return false;
  }

  /** True if something is in sight, or is a structure found earlier. */
  knows(e: Entity): boolean {
    return this.found.has(e.id) || this.sees(e);
  }

  private light(e: Entity): void {
    const { size } = this.world.map;
    const r = e.type === 'building' && e.progress < 1 ? SITE_SIGHT : e.def.sight;
    for (let y = Math.max(0, Math.ceil(e.y - r - 0.5)); y < size && y + 0.5 <= e.y + r; y++) {
      const half = Math.sqrt(r * r - (y + 0.5 - e.y) ** 2);
      const from = Math.max(0, Math.ceil(e.x - half - 0.5));
      const to = Math.min(size, Math.floor(e.x + half - 0.5) + 1);
      if (to > from) this.visible.fill(1, y * size + from, y * size + to);
    }
  }
}
