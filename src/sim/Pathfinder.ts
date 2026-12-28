import type { Vec } from '../core/vec';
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
  private fields = new Map<number, { version: number; next: Int32Array }>();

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

  /**
   * Like `find`, for many units heading the same way: one search outwards from the goal is shared by all of them.
   * `slot` is the unit's own place at the end.
   */
  follow(from: Vec, goal: Vec, slot: Vec): Vec[] {
    const { map } = this;
    const end = map.nearestPassable(goal.x, goal.y);
    const start = map.index(Math.floor(from.x), Math.floor(from.y));
    if (!end) return [];
    const target = map.index(end.x, end.y);
    const next = this.field(target);
    if (next[start] < 0) return this.find(from, slot);
    const tiles: Vec[] = [];
    for (let n = start; n !== target; ) {
      n = next[n];
      tiles.push({ x: (n % map.size) + 0.5, y: ((n / map.size) | 0) + 0.5 });
      // Peel off towards the slot once it is in plain sight.
      if (Math.hypot(tiles[tiles.length - 1].x - slot.x, tiles[tiles.length - 1].y - slot.y) < 8 && this.clearLine(tiles[tiles.length - 1], slot)) break;
    }
    const last = tiles[tiles.length - 1] ?? from;
    if (this.clearLine(last, slot)) return this.smooth(from, [...tiles, slot]);
    return [...this.smooth(from, tiles), ...this.find(last, slot)];
  }

  /** For every tile, the neighbour to step to on the way to `target`; -1 where there is no way. */
  private field(target: number): Int32Array {
    const { map } = this;
    const known = this.fields.get(target);
    if (known?.version === map.version) return known.next;
    const next = new Int32Array(map.size * map.size).fill(-1);
    const run = ++this.run;
    this.heap.length = 0;
    this.f[target] = 0;
    this.stamp[target] = run;
    next[target] = target;
    this.push(target);
    while (this.heap.length) {
      const cur = this.pop();
      if (this.closed[cur] === run) continue;
      this.closed[cur] = run;
      const cx = cur % map.size;
      const cy = (cur / map.size) | 0;
      for (const [dx, dy, cost] of DIRS) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (!map.passable(nx, ny)) continue;
        if (dx && dy && (!map.passable(nx, cy) || !map.passable(cx, ny))) continue;
        const n = map.index(nx, ny);
        const d = this.f[cur] + cost;
        if (this.stamp[n] === run && d >= this.f[n]) continue;
        this.stamp[n] = run;
        this.f[n] = d;
        next[n] = cur;
        this.push(n);
      }
    }
    if (this.fields.size > 12) this.fields.delete(this.fields.keys().next().value!);
    this.fields.delete(target);
    this.fields.set(target, { version: map.version, next });
    return next;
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
      // Checking very long lines costs more than the corner it saves.
      if (i === pts.length - 1 || Math.hypot(pts[i + 1].x - anchor.x, pts[i + 1].y - anchor.y) > 14 || !this.clearLine(anchor, pts[i + 1])) {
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
