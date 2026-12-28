import * as THREE from 'three';
import { ModelBuilder } from './ModelBuilder';
import type { Section } from './ModelBuilder';
import { ASCENDANCY, UNION } from './vehicles';
import type { Design } from './vehicles';

const GLASS = 0x10161d;

const whole = (b: ModelBuilder, muzzle: [number, number, number], height: number): Design => ({
  parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }], muzzle: new THREE.Vector3(...muzzle), height,
});

/** Glowing disc facing backwards: the hot end of an engine. */
function exhaust(b: ModelBuilder, x: number, y: number, z: number, r: number, colour: number): void {
  b.tube(x, y, z + 0.5, r * 1.2, r * 1.35, 1.2, 0x2a2d30, false, 12);
  b.addGlow(new THREE.CircleGeometry(r, 12).rotateY(Math.PI), new THREE.Matrix4().makeTranslation(x, y, z - 0.12), colour, 5);
}

/** Twin-tailed delta with missiles under the wings. */
export function jet(): Design {
  const c = UNION;
  const b = new ModelBuilder(61, 9);
  const hull = b.loft([
    { z: -4.4, w: 0.95, top: 1.75, bottom: 0.95, deck: 0.8 }, { z: -1.5, w: 1.15, top: 2.0, bottom: 0.8, deck: 0.6 },
    { z: 1.6, w: 0.8, top: 2.0, bottom: 0.9 }, { z: 3.8, w: 0.45, top: 1.7, bottom: 1.05 }, { z: 6.0, w: 0.07, top: 1.35, bottom: 1.22 },
  ], (i) => (i > 1 ? c.light : c.hull));
  b.greeble(hull, 12, 0.2, [c.hull, c.dark], (p, n) => n.y > 0.4 && p.z < 1);
  b.loft([{ z: 0.9, w: 0.35, top: 2.15, bottom: 1.8 }, { z: 2.0, w: 0.42, top: 2.5, bottom: 1.8 }, { z: 3.5, w: 0.2, top: 1.85, bottom: 1.6 }], GLASS);
  for (const s of [-1, 1]) {
    b.plate(s, 0.8, -1.2, 5.2, 4.6, -3.0, 1.5, 1.4, 1.3, 0.24, c.hull);
    b.plate(s, 3.6, -2.55, 2.3, 4.65, -3.0, 1.6, 1.47, 1.43, 0.24, c.mark);
    b.plate(s, 0.5, 2.9, 1.3, 1.5, 2.3, 0.5, 1.5, 1.55, 0.12, c.light);
    b.plate(s, 0.85, -3.5, 2.0, 1.55, -4.5, 1.0, 1.7, 3.5, 0.16, c.light);
    b.plate(s, 0.98, -3.5, 2.0, 1.68, -4.5, 1.0, 1.7, 3.5, 0.16, c.mark);
    for (const x of [1.9, 2.9]) {
      b.tube(s * x, 1.02, -1.5 - x * 0.35, 0.13, 0.11, 2.3, c.light, false, 8);
      b.tube(s * x, 1.02, -0.2 - x * 0.35, 0.11, 0.02, 0.4, c.mark, false, 8);
    }
    exhaust(b, s * 0.5, 1.35, -4.5, 0.36, 0x7fc4ff);
    b.strip(s * 4.62, 1.34, -2.6, 0.12, 0.12, 0.4, s > 0 ? 0x40ff80 : 0xff4030, 4);
  }
  return whole(b, [0, 1, 3], 3.6);
}

/** Broad flying wing with four engines. */
export function bomber(): Design {
  const c = UNION;
  const b = new ModelBuilder(62, 12);
  const hull = b.loft([
    { z: -4.8, w: 1.0, top: 2.2, bottom: 1.2 }, { z: -2.5, w: 1.7, top: 2.9, bottom: 0.9 }, { z: 2.4, w: 1.6, top: 2.8, bottom: 0.9 },
    { z: 5.0, w: 1.0, top: 2.2, bottom: 1.2 }, { z: 6.3, w: 0.4, top: 1.8, bottom: 1.4 },
  ], (i) => (i === 1 ? c.hull : c.light));
  b.greeble(hull, 26, 0.32, [c.hull, c.dark], (_, n) => n.y > 0.4);
  b.box(0, 2.35, 4.5, 1.2, 0.4, 0.9, GLASS, 0.8);
  for (const s of [-1, 1]) {
    b.plate(s, 1.2, 0, 6.2, 8.2, -3.6, 2.0, 1.95, 2.2, 0.75, c.hull);
    b.plate(s, 6.7, -2.8, 3.0, 8.25, -3.6, 2.1, 2.2, 2.25, 0.55, c.mark);
    b.plate(s, 1.4, -1.9, 0.5, 6.2, -4.1, 0.4, 2.4, 2.4, 0.3, c.dark);
    b.plate(s, 7.9, -3.8, 1.7, 8.5, -4.4, 1.0, 2.2, 3.8, 0.2, c.light);
    for (const x of [2.5, 4.4]) {
      b.tube(s * x, 2.45, -0.7 - x * 0.45, 0.55, 0.5, 3.4, c.dark, false, 10);
      exhaust(b, s * x, 2.45, -2.9 - x * 0.45, 0.4, 0x7fc4ff);
    }
  }
  b.box(0, 0.88, 0, 1.3, 0.12, 4.2, c.dark);
  return whole(b, [0, 0.7, 0], 4);
}

/** Forward-swept and patched together, with one great engine. */
export function wasp(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(63, 9);
  const hull = b.loft([
    { z: -4.0, w: 0.8, top: 1.9, bottom: 0.8 }, { z: -1.2, w: 1.0, top: 2.2, bottom: 0.7 }, { z: 2.4, w: 0.6, top: 1.8, bottom: 0.9 }, { z: 5.2, w: 0.12, top: 1.3, bottom: 1.1 },
  ], (i) => (i === 1 ? c.light : c.hull));
  b.greeble(hull, 16, 0.26, [c.dark, c.mark], (_, n) => n.y > 0);
  b.strip(0, 1.85, 2.1, 0.45, 0.16, 0.9, c.glow, 3);
  for (const s of [-1, 1]) {
    b.plate(s, 0.7, -2.2, 3.0, 4.4, 0.8, 1.0, 1.5, 1.0, 0.26, c.hull);
    b.plate(s, 3.5, 0.2, 1.7, 4.5, 0.9, 1.1, 1.18, 1.0, 0.26, c.mark);
    b.plate(s, 0.4, -3.3, 1.8, 1.9, -4.7, 0.8, 1.8, 3.1, 0.2, c.dark);
    b.tube(s * 2.2, 0.95, -0.4, 0.2, 0.17, 2.2, c.dark, false, 7);
  }
  exhaust(b, 0, 1.4, -4.2, 0.62, c.glow);
  return whole(b, [0, 1, 3], 3.2);
}

const spin = (b: ModelBuilder, y: number, z: number, r: number, blades: number, colour: number): void => {
  b.tube(0, y, z, r * 0.22, r * 0.26, r * 0.7, colour, false, 8);
  for (let i = 0; i < blades; i++) {
    const m = new THREE.Matrix4().makeTranslation(0, y, z).multiply(new THREE.Matrix4().makeRotationZ((i / blades) * Math.PI * 2)).multiply(new THREE.Matrix4().makeTranslation(0, r * 0.55, 0)).multiply(new THREE.Matrix4().makeRotationY(0.6));
    b.add(new THREE.BoxGeometry(r * 0.34, r * 0.95, r * 0.08), m, colour);
  }
};

/** Teardrop hull of revolution, a little flattened. */
function pressureHull(b: ModelBuilder, length: number, w: number, y: number, colour: (i: number) => number): ReturnType<ModelBuilder['loft']> {
  const shape: [number, number][] = [[-0.5, 0.14], [-0.38, 0.5], [-0.2, 0.86], [0, 1], [0.24, 0.98], [0.38, 0.8], [0.46, 0.52], [0.5, 0.2]];
  const sections = shape.map(([z, k]): Section => ({ z: z * length, w: w * k, top: y + w * k * 0.92, bottom: y - w * k * 0.92, deck: 0.42, keel: 0.42 }));
  return b.loft(sections, colour);
}

function tail(b: ModelBuilder, z: number, y: number, r: number, colour: number, tip: number): void {
  for (const s of [-1, 1]) {
    b.plate(s, 0.2, z, r * 0.9, r * 1.6, z - r * 0.4, r * 0.45, y, y, 0.16, colour);
    b.plate(s, r * 1.3, z - r * 0.3, r * 0.55, r * 1.62, z - r * 0.4, r * 0.45, y + 0.02, y + 0.02, 0.2, tip);
  }
  b.box(0, y + r * 0.8, z - r * 0.1, 0.16, r * 1.6, r * 0.8, colour, 0.6);
  b.box(0, y - r * 0.7, z - r * 0.1, 0.16, r * 1.3, r * 0.8, colour);
}

/** Small and winged like the animal it is named for. */
export function manta(): Design {
  const c = UNION;
  const b = new ModelBuilder(64, 9);
  pressureHull(b, 7, 1.05, 1.3, (i) => (i > 3 ? c.light : c.hull));
  b.add(new THREE.SphereGeometry(0.72, 14, 8), new THREE.Matrix4().makeTranslation(0, 1.75, 1.6), GLASS);
  for (const s of [-1, 1]) {
    b.plate(s, 0.6, 0, 4.2, 3.7, -1.5, 1.2, 1.3, 0.9, 0.36, c.light);
    b.plate(s, 2.9, -1.1, 2.0, 3.75, -1.5, 1.25, 1.06, 0.92, 0.3, c.mark);
    b.strip(s * 0.75, 1.1, 3.0, 0.3, 0.2, 0.2, 0xeaf6ff, 4);
    b.tube(s * 1.3, 0.85, 0.9, 0.2, 0.2, 2.2, c.dark, false, 8);
  }
  b.strip(0, 2.3, -1.2, 0.3, 0.1, 1.4, c.glow, 2.6);
  spin(b, 1.3, -3.7, 0.85, 5, c.dark);
  return whole(b, [0, 1, 3], 3);
}

export function barracuda(): Design {
  const c = UNION;
  const b = new ModelBuilder(65, 11);
  const hull = pressureHull(b, 14.5, 1.75, 1.9, (i) => (i === 5 ? c.mark : i > 2 ? c.light : c.hull));
  b.greeble(hull, 34, 0.34, [c.hull, c.dark], (p, n) => n.y > 0.35 && Math.abs(p.z) < 5);
  b.loft([{ z: -0.4, w: 0.2, top: 5.0, bottom: 3.2 }, { z: 0.7, w: 0.55, top: 5.2, bottom: 3.2 }, { z: 2.2, w: 0.5, top: 5.1, bottom: 3.2 }, { z: 2.9, w: 0.15, top: 4.7, bottom: 3.2 }], c.light);
  b.antenna(0, 5.1, 0.7, 1.7, c.dark);
  for (const s of [-1, 1]) {
    b.plate(s, 0.4, 1.5, 1.1, 2.1, 1.2, 0.7, 4.3, 4.3, 0.16, c.hull);
    for (let i = 0; i < 5; i++) b.strip(s * 1.68, 2.15, -2.6 + i * 1.1, 0.14, 0.26, 0.42, 0xffd9a0, 2);
    b.strip(s * 0.75, 2.2, 6.35, 0.4, 0.26, 0.4, 0xeaf6ff, 4.5);
    b.tube(s * 0.62, 1.4, 6.3, 0.27, 0.27, 1.0, c.dark, false, 10);
  }
  tail(b, -5.8, 1.9, 1.6, c.hull, c.mark);
  spin(b, 1.9, -7.7, 1.35, 6, c.dark);
  return whole(b, [0, 1.4, 7], 6);
}

/** Missile giant: two hulls side by side under one deck. */
export function seawolf(): Design {
  const c = UNION;
  const b = new ModelBuilder(66, 13);
  const hull = pressureHull(b, 22, 2.7, 2.8, (i) => (i > 3 ? c.light : c.hull));
  b.greeble(hull, 50, 0.42, [c.hull, c.dark], (p, n) => n.y > 0.4 && p.z < 4);
  b.loft([{ z: -7.5, w: 1.0, top: 5.4, bottom: 3.6 }, { z: -5.8, w: 1.9, top: 6.1, bottom: 3.6, deck: 0.8 }, { z: 1.6, w: 1.9, top: 6.1, bottom: 3.6, deck: 0.8 }, { z: 2.8, w: 1.1, top: 5.4, bottom: 3.6 }], c.hull);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.tube(s * 0.8, 6.15, -5 + i * 1.2, 0.46, 0.46, 0.16, i % 2 ? c.mark : c.dark, true, 12);
  b.loft([{ z: 2.6, w: 0.3, top: 8.0, bottom: 5 }, { z: 3.8, w: 0.8, top: 8.3, bottom: 5 }, { z: 5.6, w: 0.7, top: 8.1, bottom: 4.6 }, { z: 6.5, w: 0.2, top: 7.4, bottom: 4.4 }], c.light);
  b.strip(0, 7.6, 6.15, 0.7, 0.3, 0.3, c.glow, 3);
  b.antenna(0, 8.2, 4, 2.4, c.dark);
  for (const s of [-1, 1]) {
    b.plate(s, 2.2, 4.5, 2.2, 5.0, 3.6, 1.2, 2.8, 2.8, 0.3, c.hull);
    b.tube(s * 2.75, 2.0, 1.4, 0.75, 0.7, 11, c.dark, false, 12);
    b.tube(s * 2.75, 2.0, 7.2, 0.7, 0.35, 0.8, c.mark, false, 12);
    for (let i = 0; i < 8; i++) b.strip(s * 2.62, 3.2, -4.6 + i * 1.1, 0.14, 0.3, 0.45, 0xffd9a0, 2);
    b.strip(s * 1.1, 3.2, 9.9, 0.6, 0.35, 0.5, 0xeaf6ff, 4.5);
  }
  tail(b, -8.8, 2.8, 2.4, c.hull, c.mark);
  spin(b, 2.8, -11.6, 2.0, 7, c.dark);
  return whole(b, [0, 2, 10], 9);
}

export function eel(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(67, 9);
  b.loft([
    { z: -4.6, w: 0.15, top: 1.5, bottom: 1.1 }, { z: -2.8, w: 0.5, top: 1.9, bottom: 0.8 }, { z: 0, w: 0.75, top: 2.1, bottom: 0.6 },
    { z: 2.3, w: 0.95, top: 2.1, bottom: 0.5 }, { z: 3.6, w: 0.5, top: 1.6, bottom: 0.8 },
  ], (i) => [c.dark, c.hull, c.light, c.hull][i]);
  for (let i = 0; i < 4; i++) b.box(0, 2.25 - i * 0.07, 1.6 - i * 1.3, 0.12, 0.9 - i * 0.12, 0.9, c.mark, 0.45);
  for (const s of [-1, 1]) {
    b.strip(s * 0.55, 1.55, 3.15, 0.3, 0.24, 0.3, c.glow, 4.5);
    b.plate(s, 0.6, 1.2, 1.5, 2.2, 0.1, 0.6, 1.2, 0.8, 0.18, c.hull);
    b.box(s * 0.35, 0.7, 3.9, 0.18, 0.2, 1.1, c.mark, 0.4);
  }
  spin(b, 1.3, -4.9, 0.7, 4, c.dark);
  return whole(b, [0, 1, 3.8], 3);
}

/** An ice drill with the bit left on. */
export function lurker(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(68, 10);
  const hull = b.loft([
    { z: -5.6, w: 0.7, top: 2.8, bottom: 1.2 }, { z: -3.8, w: 1.7, top: 3.7, bottom: 0.6 }, { z: 1.8, w: 1.9, top: 3.8, bottom: 0.4 }, { z: 3.8, w: 1.3, top: 3.2, bottom: 0.9 },
  ], (i) => (i === 1 ? c.hull : c.light));
  b.greeble(hull, 36, 0.4, [c.dark, c.mark, c.hull]);
  for (let i = 0; i < 4; i++) b.tube(0, 2.05, 4.3 + i * 0.75, 1.25 - i * 0.28, 1.05 - i * 0.28, 0.7, i % 2 ? c.dark : c.mark, false, 9);
  b.box(0, 4.5, -0.4, 1.1, 1.7, 2.6, c.hull, 0.65);
  b.strip(0, 4.7, 0.75, 0.75, 0.35, 0.3, c.glow, 3.6);
  for (const s of [-1, 1]) {
    b.tube(s * 2.1, 1.5, 0.6, 0.45, 0.45, 4.6, c.dark, false, 9);
    b.strip(s * 2.1, 1.5, 2.95, 0.4, 0.4, 0.1, c.glow, 3);
    for (let i = 0; i < 4; i++) b.strip(s * 1.86, 2.5, -2.6 + i * 1.1, 0.14, 0.4, 0.3, c.glow, 2);
  }
  tail(b, -4.6, 2.0, 1.5, c.hull, c.mark);
  spin(b, 2.0, -6.0, 1.3, 5, c.dark);
  return whole(b, [0, 1.6, 6], 6);
}

/** Forty metres of drowned factory, with claws. */
export function kraken(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(69, 16);
  const hull = b.loft([
    { z: -16, w: 1.6, top: 6.4, bottom: 3.0 }, { z: -11, w: 4.2, top: 9.6, bottom: 1.4 }, { z: 0, w: 5.4, top: 11.2, bottom: 0.4 },
    { z: 8, w: 5.0, top: 10.0, bottom: 0.8 }, { z: 12, w: 3.0, top: 7.6, bottom: 2.0 }, { z: 14, w: 1.6, top: 6.0, bottom: 3.0 },
  ], (i) => (i === 1 || i === 3 ? c.hull : c.light));
  b.greeble(hull, 170, 0.9, [c.dark, c.hull, c.mark]);
  for (let i = 0; i < 6; i++) b.box(0, 11.8 - Math.abs(i - 2) * 0.6, 5 - i * 3.2, 0.5, 4.2 - Math.abs(i - 2) * 0.6, 2.4, c.mark, 0.4);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.addGlow(new THREE.SphereGeometry(0.75 - i * 0.12, 10, 8), new THREE.Matrix4().makeTranslation(s * (2.9 + i * 0.75), 6.6 - i * 0.5, 11.2 - i * 1.9), c.glow, 4);
    for (let i = 0; i < 7; i++) b.strip(s * 5.2, 6.4, -8 + i * 2.2, 0.4, 1.4, 0.5, c.glow, 1.8);
    b.plate(s, 4.2, -4, 8, 11, -8, 3, 5, 3.4, 0.9, c.hull);
    b.plate(s, 9, -6.8, 4.6, 11.2, -8.1, 3.1, 3.9, 3.4, 0.7, c.mark);
    b.plate(s, 1, -14, 4, 7, -18, 1.8, 5, 5.6, 0.6, c.hull);
    // Digging arms folded forward.
    for (const y of [1.6, 5]) {
      const bend = new THREE.Vector3(s * (6.5 + y * 0.2), y - 0.5, 14);
      for (const [p, q, r] of [[new THREE.Vector3(s * 3.8, y, 8), bend, 0.7], [bend, new THREE.Vector3(s * 2.4, y - 0.8, 20.5), 0.5]] as const) {
        const d = q.clone().sub(p);
        const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).setPosition(p.clone().addScaledVector(d, 0.5));
        b.add(new THREE.CylinderGeometry(r * 0.7, r, d.length(), 8), m, c.dark);
      }
      b.add(new THREE.ConeGeometry(0.6, 3, 6).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(s * 2.1, y - 0.9, 21.6), c.mark);
    }
    exhaust(b, s * 2.2, 4.8, -16.2, 0.9, c.glow);
  }
  return whole(b, [0, 4, 15], 14);
}

