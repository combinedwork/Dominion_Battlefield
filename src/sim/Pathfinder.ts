import type { Vec } from '../core/iso';
import type { GameMap } from './GameMap';

const DIRS = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2],
] as const;

/** Grid A* with string-pulling. Buffers are reused between searches to avoid garbage. */
export class Pathfinder {
  private g: Float32Array;
  private f: Float32Array;
  private parent: Int32Array;
  private stamp: Int32Array;
  private closed: Int32Array;
  private run = 0;
  private heap: number[] = [];

  constructor(private map: GameMap) {
    const n = map.size * map.size;
    this.g = new Float32Array(n);
    this.f = new Float32Array(n);
    this.parent = new Int32Array(n);
    this.stamp = new Int32Array(n);
    this.closed = new Int32Array(n);
  }

  /**
   * Waypoints from `from` to `to`, excluding the start. If the goal is blocked the nearest
   * free tile is used; if it is unreachable the path ends at the closest point that can be reached.
   */
  find(from: Vec, to: Vec): Vec[] {
    const { map } = this;
    const goal = map.nearestPassable(to.x, to.y, from);
    if (!goal) return [];
    const exact = goal.x === Math.floor(to.x) && goal.y === Math.floor(to.y);
    const end: Vec = exact ? { x: to.x, y: to.y } : { x: goal.x + 0.5, y: goal.y + 0.5 };
    const sx = Math.floor(from.x);
    const sy = Math.floor(from.y);
    if (!map.inBounds(sx, sy)) return [];
    if (sx === goal.x && sy === goal.y) return [end];

    const start = map.index(sx, sy);
    const target = map.index(goal.x, goal.y);
    const h = (x: number, y: number): number => {
      const dx = Math.abs(x - goal.x);
      const dy = Math.abs(y - goal.y);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    };
    const run = ++this.run;
    this.heap.length = 0;
    this.g[start] = 0;
    this.f[start] = h(sx, sy);
    this.parent[start] = -1;
    this.stamp[start] = run;
    this.push(start);
    let closest = start;
    let closestH = h(sx, sy);

    while (this.heap.length) {
      const cur = this.pop();
      if (this.closed[cur] === run) continue;
      this.closed[cur] = run;
      const cx = cur % map.size;
      const cy = (cur / map.size) | 0;
      const ch = h(cx, cy);
      if (ch < closestH) {
        closestH = ch;
        closest = cur;
      }
      if (cur === target) break;
      for (const [dx, dy, cost] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!map.passable(nx, ny)) continue;
        // No squeezing diagonally past a blocked corner.
        if (dx && dy && (!map.passable(cx + dx, cy) || !map.passable(cx, cy + dy))) continue;
        const n = map.index(nx, ny);
        const g = this.g[cur] + cost;
        if (this.stamp[n] === run && g >= this.g[n]) continue;
        this.stamp[n] = run;
        this.g[n] = g;
        this.f[n] = g + h(nx, ny);
        this.parent[n] = cur;
        this.push(n);
      }
    }

    const tiles: Vec[] = [];
    for (let n = closest; n !== start && n !== -1; n = this.parent[n]) {
      tiles.push({ x: (n % map.size) + 0.5, y: ((n / map.size) | 0) + 0.5 });
    }
    tiles.reverse();
    if (closest === target && tiles.length) tiles[tiles.length - 1] = end;
    return this.smooth(from, tiles);
  }

  /** True if a vehicle-width corridor between two points is free. */
  clearLine(a: Vec, b: Vec): boolean {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) return true;
    const ox = (-dy / len) * 0.34;
    const oy = (dx / len) * 0.34;
    const steps = Math.ceil(len * 5);
    for (let i = 0; i <= steps; i++) {
      const x = a.x + (dx * i) / steps;
      const y = a.y + (dy * i) / steps;
      for (const side of [-1, 0, 1]) {
        if (!this.map.passable(Math.floor(x + ox * side), Math.floor(y + oy * side))) return false;
      }
    }
    return true;
  }

  private smooth(from: Vec, pts: Vec[]): Vec[] {
    const out: Vec[] = [];
    let anchor = from;
    for (let i = 0; i < pts.length; i++) {
      if (i === pts.length - 1 || !this.clearLine(anchor, pts[i + 1])) {
        out.push(pts[i]);
        anchor = pts[i];
      }
    }
    return out;
  }

  private push(n: number): void {
    const { heap, f } = this;
    let i = heap.push(n) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (f[heap[p]] <= f[n]) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = n;
  }

  private pop(): number {
    const { heap, f } = this;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && f[heap[c + 1]] < f[heap[c]]) c++;
        if (f[heap[c]] >= f[last]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  }
}
