import * as THREE from 'three';
import { hash2 } from '../../core/noise';
import { PANEL_TILE } from './hullTextures';

export interface Engine {
  x: number;
  y: number;
  z: number;
  radius: number;
}
export interface NavLight {
  x: number;
  y: number;
  z: number;
  colour: number;
  size: number;
}
/** Everything needed to draw one class of vessel: two meshes plus light and engine positions. */
export interface ShipModel {
  hull: THREE.BufferGeometry;
  glow: THREE.BufferGeometry;
  engines: Engine[];
  lights: NavLight[];
}

/** Cross-section of a hull at station z: half-width at the waist, plus narrower top and bottom decks. */
export interface Section {
  z: number;
  w: number;
  top: number;
  bottom: number;
  /** Deck width as a fraction of the waist. */
  deck?: number;
  keel?: number;
  /** Height of the waist between bottom (0) and top (1). */
  waist?: number;
}

type Range = [start: number, end: number];

/**
 * Assembles ships from lofted hulls and mechanical detail. Forward is +z, up is +y.
 * Geometry is flat-shaded, box-projected for the shared panel texture and merged into two buffers.
 */
export class HullBuilder {
  private position: number[] = [];
  private normal: number[] = [];
  private uv: number[] = [];
  private colour: number[] = [];
  private glowPosition: number[] = [];
  private glowColour: number[] = [];
  readonly engines: Engine[] = [];
  readonly lights: NavLight[] = [];
  private serial = 0;

  constructor(private seed: number) {}

  private rnd(): number {
    return hash2(this.seed, this.serial++, 101);
  }

  private triangle(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, col: THREE.Color): void {
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    if (n.lengthSq() < 1e-10) return;
    n.normalize();
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (const p of [a, b, c]) {
      this.position.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.colour.push(col.r, col.g, col.b);
      const [u, v] = ay >= ax && ay >= az ? [p.z, p.x] : ax >= az ? [p.z, p.y] : [p.x, p.y];
      this.uv.push(u / PANEL_TILE, v / PANEL_TILE);
    }
  }

  /** Hull through a series of octagonal sections, offset to (x, y). Returns its triangles for detailing. */
  loft(sections: Section[], colour: number | ((segment: number) => number), x = 0, y = 0): Range {
    const start = this.position.length / 9;
    const rings = sections.map((s) => {
      const deck = s.w * (s.deck ?? 0.55);
      const keel = s.w * (s.keel ?? 0.55);
      const mid = s.bottom + (s.top - s.bottom) * (s.waist ?? 0.5);
      const bevel = (s.top - s.bottom) * 0.13;
      const pts: [number, number][] = [
        [deck, s.top], [s.w, mid + bevel], [s.w, mid - bevel], [keel, s.bottom],
        [-keel, s.bottom], [-s.w, mid - bevel], [-s.w, mid + bevel], [-deck, s.top],
      ];
      return pts.map(([px, py]) => new THREE.Vector3(px + x, py + y, s.z));
    });
    const col = new THREE.Color();
    for (let i = 0; i < rings.length - 1; i++) {
      col.set(typeof colour === 'number' ? colour : colour(i));
      for (let k = 0; k < 8; k++) {
        const j = (k + 1) % 8;
        this.triangle(rings[i][k], rings[i + 1][k], rings[i + 1][j], col);
        this.triangle(rings[i][k], rings[i + 1][j], rings[i][j], col);
      }
    }
    const last = rings.length - 1;
    for (let k = 1; k < 7; k++) {
      col.set(typeof colour === 'number' ? colour : colour(0));
      this.triangle(rings[0][0], rings[0][k], rings[0][k + 1], col);
      col.set(typeof colour === 'number' ? colour : colour(last - 1));
      this.triangle(rings[last][0], rings[last][k + 1], rings[last][k], col);
    }
    return [start, this.position.length / 9];
  }

  /** Adds any Three.js geometry under a transform. */
  add(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, colour: number): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.getAttribute('position');
    const col = new THREE.Color(colour);
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const flip = matrix.determinant() < 0;
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, i + k).applyMatrix4(matrix);
      this.triangle(v[0].clone(), v[flip ? 2 : 1].clone(), v[flip ? 1 : 2].clone(), col);
    }
  }

  /** Self-lit geometry. `intensity` above 1 blooms. */
  addGlow(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, colour: number, intensity: number): void {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const p = g.getAttribute('position');
    const col = new THREE.Color(colour).multiplyScalar(intensity);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(matrix);
      this.glowPosition.push(v.x, v.y, v.z);
      this.glowColour.push(col.r, col.g, col.b);
    }
  }

  /** Box centred at (x, y, z); `taper` narrows its top face. */
  box(x: number, y: number, z: number, w: number, h: number, l: number, colour: number, taper = 1): void {
    const g = new THREE.BoxGeometry(w, h, l);
    if (taper !== 1) {
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * taper, p.getY(i), p.getZ(i) * taper);
    }
    this.add(g, new THREE.Matrix4().makeTranslation(x, y, z), colour);
  }

  /**
   * Thin swept panel between an inner and an outer chord, mirrored by `side`. Each chord is given as
   * x, centre z and length; y0/y1 are the heights at either end and `t` the inner thickness.
   */
  plate(
    side: number, x0: number, z0: number, c0: number, x1: number, z1: number, c1: number, y0: number, y1: number, t: number, colour: number,
  ): void {
    const g = new THREE.BoxGeometry(1, 1, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const outer = p.getX(i) > 0;
      p.setXYZ(i, outer ? x1 : x0, (outer ? y1 : y0) + p.getY(i) * t * (outer ? 0.5 : 1), (outer ? z1 : z0) + p.getZ(i) * (outer ? c1 : c0));
    }
    this.add(g, new THREE.Matrix4().makeScale(side, 1, 1), colour);
  }

  strip(x: number, y: number, z: number, w: number, h: number, l: number, colour: number, intensity = 2.5): void {
    this.addGlow(new THREE.BoxGeometry(w, h, l), new THREE.Matrix4().makeTranslation(x, y, z), colour, intensity);
  }

  /** Cylinder along z (or y when `upright`). */
  tube(x: number, y: number, z: number, r0: number, r1: number, length: number, colour: number, upright = false, sides = 14): void {
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    if (!upright) m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    this.add(new THREE.CylinderGeometry(r1, r0, length, sides), m, colour);
  }

  /** Nozzle bell with an incandescent throat; also registers the engine for plumes and lighting. */
  engine(x: number, y: number, z: number, radius: number, colour: number, metal: number): void {
    const back = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    this.add(new THREE.CylinderGeometry(radius * 0.86, radius * 1.12, radius * 1.5, 20, 1, true), back, metal);
    // Inner wall, seen from behind.
    const inner = new THREE.CylinderGeometry(radius * 0.7, radius * 1.0, radius * 1.5, 20, 1, true).toNonIndexed();
    const p = inner.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, az] = [p.getX(i), p.getY(i), p.getZ(i)];
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
      p.setXYZ(i + 1, ax, ay, az);
    }
    this.addGlow(inner, back, colour, 0.5);
    this.add(new THREE.TorusGeometry(radius * 1.06, radius * 0.1, 6, 20), new THREE.Matrix4().makeTranslation(x, y, z - radius * 0.72), metal);
    const disc = new THREE.Matrix4().makeTranslation(x, y, z - radius * 0.15).multiply(new THREE.Matrix4().makeRotationY(Math.PI));
    this.addGlow(new THREE.CircleGeometry(radius * 0.8, 20), disc, colour, 5);
    this.addGlow(new THREE.CircleGeometry(radius * 0.45, 20), disc.clone().premultiply(new THREE.Matrix4().makeTranslation(0, 0, -0.06 * radius)), 0xffffff, 6);
    this.engines.push({ x, y, z: z - radius * 0.75, radius });
  }

  /** Twin-barrel turret; `up` = -1 hangs it under the hull. */
  turret(x: number, y: number, z: number, size: number, colour: number, dark: number, yaw = 0, up = 1): void {
    const m = new THREE.Matrix4().makeTranslation(x, y, z)
      .multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeScale(size, size * up, size));
    const put = (g: THREE.BufferGeometry, px: number, py: number, pz: number, c: number, along = false): void => {
      const t = m.clone().multiply(new THREE.Matrix4().makeTranslation(px, py, pz));
      if (along) t.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
      this.add(g, t, c);
    };
    put(new THREE.CylinderGeometry(1.15, 1.3, 0.4, 14), 0, 0.2, 0, dark);
    const house = new THREE.BoxGeometry(1.9, 0.85, 2.3);
    const p = house.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) * 0.72, p.getY(i), p.getZ(i) * 0.7 - 0.2);
    put(house, 0, 0.8, 0, colour);
    for (const s of [-0.42, 0.42]) {
      put(new THREE.CylinderGeometry(0.13, 0.17, 3, 8), s, 0.78, 2.3, dark, true);
      put(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8), s, 0.78, 3.6, dark, true);
    }
  }

  /** Scatters machinery over the outside of a loft, aligned to its surface. */
  greeble(range: Range, count: number, size: number, colours: number[], accept: (p: THREE.Vector3, n: THREE.Vector3) => boolean = () => true): void {
    const areas: number[] = [];
    let total = 0;
    const read = (t: number, k: number): THREE.Vector3 => new THREE.Vector3().fromArray(this.position, t * 9 + k * 3);
    for (let t = range[0]; t < range[1]; t++) {
      total += read(t, 1).sub(read(t, 0)).cross(read(t, 2).sub(read(t, 0))).length();
      areas.push(total);
    }
    for (let i = 0; i < count; i++) {
      const pick = this.rnd() * total;
      const t = range[0] + areas.findIndex((a) => a >= pick);
      let u = this.rnd();
      let v = this.rnd();
      if (u + v > 1) [u, v] = [1 - u, 1 - v];
      const a = read(t, 0);
      const p = a.clone().addScaledVector(read(t, 1).sub(a), u).addScaledVector(read(t, 2).sub(a), v);
      const n = new THREE.Vector3().fromArray(this.normal, t * 9);
      const s = [this.rnd(), this.rnd(), this.rnd(), this.rnd()];
      if (Math.abs(n.z) > 0.8 || !accept(p, n)) continue;
      const w = size * (0.35 + s[0] * 1.1);
      const l = size * (0.5 + s[1] * s[1] * 3);
      const h = size * (0.12 + s[2] * 0.4);
      // Basis with y along the surface normal and z along the ship.
      const right = new THREE.Vector3().crossVectors(n, new THREE.Vector3(0, 0, 1)).normalize();
      const fwd = new THREE.Vector3().crossVectors(right, n);
      const m = new THREE.Matrix4().makeBasis(right, n, fwd).setPosition(p.addScaledVector(n, h * 0.35));
      const g = s[3] < 0.14 ? new THREE.CylinderGeometry(w * 0.5, w * 0.6, h * 1.6, 9) : new THREE.BoxGeometry(w, h, l);
      this.add(g, m, colours[Math.floor(s[3] * 97) % colours.length]);
    }
  }

  light(x: number, y: number, z: number, colour: number, size = 2.4): void {
    this.lights.push({ x, y, z, colour, size });
  }

  antenna(x: number, y: number, z: number, h: number, colour: number): void {
    this.tube(x, y + h / 2, z, 0.16, 0.05, h, colour, true, 5);
    this.box(x, y + h * 0.62, z, 1.7, 0.12, 0.12, colour);
  }

  build(): ShipModel {
    const f = (a: number[]): THREE.Float32BufferAttribute => new THREE.Float32BufferAttribute(a, 3);
    const hull = new THREE.BufferGeometry();
    hull.setAttribute('position', f(this.position));
    hull.setAttribute('normal', f(this.normal));
    hull.setAttribute('color', f(this.colour));
    hull.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const glow = new THREE.BufferGeometry();
    glow.setAttribute('position', f(this.glowPosition));
    glow.setAttribute('color', f(this.glowColour));
    return { hull, glow, engines: this.engines, lights: this.lights };
  }
}
