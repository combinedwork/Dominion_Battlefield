/**
 * Tiny solid-modelling kit. Models are convex solids in tile units: +x is forward, +y is right, +z is up.
 */
export type P3 = [number, number, number];
export type Colour = [number, number, number];

export interface Face {
  verts: P3[];
  colour: Colour;
  /** 0 = lit normally, 1 = fully self-illuminated and contributes to glow. */
  glow: number;
}

type P2 = [number, number];

export class Model {
  readonly faces: Face[] = [];

  /** Joins two rings of equal length into a closed convex solid. */
  loft(a: P3[], b: P3[], colour: Colour, glow = 0): this {
    const all = [...a, ...b];
    const c = [0, 1, 2].map((k) => all.reduce((s, v) => s + v[k], 0) / all.length) as P3;
    const add = (verts: P3[]): void => {
      const n = normal(verts);
      const m = [0, 1, 2].map((k) => verts.reduce((s, v) => s + v[k], 0) / verts.length - c[k]);
      const outward = n[0] * m[0] + n[1] * m[1] + n[2] * m[2] >= 0;
      this.faces.push({ verts: outward ? verts : verts.slice().reverse(), colour, glow });
    };
    add(a);
    add(b);
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length;
      add([a[i], a[j], b[j], b[i]]);
    }
    return this;
  }

  /** Vertical prism; `top` scales the upper ring about its centre and `shift` slides it. */
  prism(poly: P2[], z0: number, z1: number, colour: Colour, opts: { top?: number; shift?: P2; glow?: number } = {}): this {
    const { top = 1, shift = [0, 0], glow = 0 } = opts;
    const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
    const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
    return this.loft(
      poly.map(([x, y]) => [x, y, z0]),
      poly.map(([x, y]) => [cx + (x - cx) * top + shift[0], cy + (y - cy) * top + shift[1], z1]),
      colour, glow,
    );
  }

  /** Box centred on (x, y) with length l along x and width w along y. */
  box(x: number, y: number, l: number, w: number, z0: number, z1: number, colour: Colour, opts: { top?: number; shift?: P2; glow?: number } = {}): this {
    const a = l / 2;
    const b = w / 2;
    return this.prism([[x - a, y - b], [x + a, y - b], [x + a, y + b], [x - a, y + b]], z0, z1, colour, opts);
  }

  cylinder(x: number, y: number, r: number, z0: number, z1: number, colour: Colour, opts: { top?: number; glow?: number; sides?: number } = {}): this {
    const n = opts.sides ?? 14;
    const poly: P2[] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2;
      poly.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
    return this.prism(poly, z0, z1, colour, opts);
  }

  /** Side profile in the x-z plane extruded across y. Used for hulls, tracks and wheels. */
  profile(points: P2[], y0: number, y1: number, colour: Colour, glow = 0): this {
    return this.loft(points.map(([x, z]) => [x, y0, z]), points.map(([x, z]) => [x, y1, z]), colour, glow);
  }

  wheel(x: number, y: number, r: number, w: number, colour: Colour): this {
    const pts: P2[] = [];
    for (let i = 0; i < 12; i++) pts.push([x + Math.cos((i / 12) * Math.PI * 2) * r, r + Math.sin((i / 12) * Math.PI * 2) * r]);
    return this.profile(pts, y - w / 2, y + w / 2, colour);
  }

  /** Horizontal round barrel along x. */
  barrel(x0: number, x1: number, y: number, z: number, r: number, colour: Colour, glow = 0): this {
    const ring = (x: number): P3[] => Array.from({ length: 8 }, (_, i) => {
      const a = (i / 8) * Math.PI * 2;
      return [x, y + Math.cos(a) * r, z + Math.sin(a) * r] as P3;
    });
    return this.loft(ring(x0), ring(x1), colour, glow);
  }
}

export function normal(v: P3[]): P3 {
  // Newell's method, robust for any planar polygon.
  let x = 0, y = 0, z = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    x += (a[1] - b[1]) * (a[2] + b[2]);
    y += (a[2] - b[2]) * (a[0] + b[0]);
    z += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}
