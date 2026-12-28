import * as THREE from 'three';
import type { UnitKind } from '../../config/definitions';
import * as craft from './craft';
import { createShips } from './ships';
import { ModelBuilder } from './ModelBuilder';
import type { Model, Section } from './ModelBuilder';

/** How a part moves relative to the vehicle it belongs to. */
export type Motion = 'body' | 'turret' | 'strideA' | 'strideB' | 'legA' | 'legB';

export interface Part {
  model: Model;
  motion: Motion;
  /** Point it turns about, in metres; +z is forward. */
  pivot: THREE.Vector3;
  /** A turret at the stern, which faces backwards while at rest or when the bridge is in its way. */
  aft?: boolean;
}

export interface Design {
  parts: Part[];
  /** Where shots leave, relative to the turret pivot (or the ground when there is no turret). */
  muzzle: THREE.Vector3;
  height: number;
}

/** Armour, darker mechanical parts and marking colour of each side. */
export const UNION = { hull: 0x8f9a9e, light: 0xc3c8c6, dark: 0x343a40, mark: 0xe0601c, glow: 0x6cd0ff };
export const ASCENDANCY = { hull: 0x7a4030, light: 0x9a5a42, dark: 0x2b2221, mark: 0xc9a062, glow: 0xff5a30 };
type Livery = typeof UNION;

const PANEL = 9;
const builder = (seed: number): ModelBuilder => new ModelBuilder(seed, PANEL);
const part = (b: ModelBuilder, motion: Motion = 'body', x = 0, y = 0, z = 0): Part => ({ model: b.build(), motion, pivot: new THREE.Vector3(x, y, z) });
const barrel = (b: ModelBuilder, x: number, y: number, z0: number, z1: number, r: number, c: number): void => b.tube(x, y, (z0 + z1) / 2, r * 1.15, r, z1 - z0, c);

function tracks(b: ModelBuilder, x: number, width: number, height: number, length: number, c: Livery, cover = true): void {
  for (const s of [-1, 1]) {
    const e = length / 2;
    const run: Section[] = [
      { z: -e, w: width / 2, top: height * 0.75, bottom: height * 0.35, deck: 1, keel: 1 },
      { z: -e * 0.78, w: width / 2, top: height, bottom: 0, deck: 1, keel: 1 },
      { z: e * 0.74, w: width / 2, top: height, bottom: 0, deck: 1, keel: 1 },
      { z: e, w: width / 2, top: height * 0.85, bottom: height * 0.45, deck: 1, keel: 1 },
    ];
    b.loft(run, c.dark, s * x);
    const count = Math.round(length / 1.15);
    for (let i = 0; i < count; i++) b.wheel(s * (x + width * 0.42), height * 0.4, -e * 0.72 + (i / (count - 1)) * e * 1.42, height * 0.34, width * 0.3, 0x55585a, 10);
    for (let i = 0; i < length * 2.2; i++) b.box(s * x, height * 1.02, -e * 0.76 + (i / (length * 2.2)) * e * 1.5, width * 1.04, 0.07, 0.16, 0x1d1f21);
    if (cover) b.box(s * x, height * 1.16, -0.1, width * 1.22, 0.16, length * 0.86, c.hull);
  }
}

function tank(): Design {
  const c = UNION;
  const b = builder(1);
  tracks(b, 1.75, 0.95, 1.35, 7.6, c);
  const hull = b.loft([
    { z: -3.7, w: 1.55, top: 1.75, bottom: 0.75 }, { z: -2.9, w: 1.7, top: 2.0, bottom: 0.5, deck: 0.85 },
    { z: 1.4, w: 1.7, top: 1.95, bottom: 0.5, deck: 0.85 }, { z: 3.9, w: 1.35, top: 1.25, bottom: 0.85, deck: 0.8 },
  ], (i) => (i === 2 ? c.light : c.hull));
  b.greeble(hull, 26, 0.3, [c.hull, c.dark], (p, n) => n.y > 0.4 && p.z < -0.5);
  b.box(0, 1.76, 2.35, 1.7, 0.08, 0.34, c.mark);
  for (const s of [-1, 1]) {
    b.box(s * 2.3, 1.05, 0.1, 0.1, 0.75, 5.4, c.light);
    b.box(s * 2.36, 1.05, 1.6, 0.06, 0.6, 0.9, c.mark);
    b.strip(s * 0.95, 1.5, -3.78, 0.6, 0.16, 0.1, c.glow, 2.4);
    b.strip(s * 1.05, 1.3, 3.72, 0.34, 0.12, 0.1, 0xfff0d0, 3);
  }
  const t = builder(2);
  t.tube(0, 0.1, 0, 1.3, 1.3, 0.3, c.dark, true, 18);
  const house = t.loft([
    { z: -2.1, w: 0.95, top: 1.0, bottom: 0.25 }, { z: -1.2, w: 1.45, top: 1.2, bottom: 0.15, deck: 0.7 },
    { z: 0.7, w: 1.4, top: 1.15, bottom: 0.15, deck: 0.65 }, { z: 1.7, w: 0.6, top: 0.85, bottom: 0.35 },
  ], (i) => (i === 0 ? c.mark : c.light));
  t.greeble(house, 16, 0.22, [c.hull, c.dark], (_, n) => n.y > 0.5);
  t.tube(-0.55, 1.35, -0.4, 0.36, 0.3, 0.32, c.hull, true, 10);
  // Twin accelerator rails either side of the barrel.
  barrel(t, 0, 0.62, 1.4, 6.0, 0.13, c.dark);
  for (const s of [-1, 1]) {
    t.box(s * 0.2, 0.62, 3.5, 0.13, 0.32, 3.6, c.hull);
    t.strip(s * 0.115, 0.62, 3.5, 0.03, 0.12, 3.2, c.glow, 2.6);
  }
  t.box(0, 0.62, 5.6, 0.62, 0.42, 0.55, c.dark);
  t.antenna(0.85, 1.1, -1.4, 2.4, c.dark);
  return { parts: [part(b), part(t, 'turret', 0, 1.95, -0.3)], muzzle: new THREE.Vector3(0, 0.62, 6.1), height: 3.6 };
}

function scout(): Design {
  const c = UNION;
  const b = builder(3);
  for (const s of [-1, 1]) for (const z of [-1.75, 1.75]) {
    b.wheel(s * 1.4, 0.72, z, 0.72, 0.55, c.dark, 14);
    b.wheel(s * 1.7, 0.72, z, 0.34, 0.08, 0x8c9094, 8);
    b.box(s * 1.35, 1.5, z, 0.75, 0.1, 1.6, c.hull);
  }
  const hull = b.loft([
    { z: -2.7, w: 0.8, top: 1.7, bottom: 0.75 }, { z: -1.4, w: 1.05, top: 1.95, bottom: 0.55, deck: 0.8 },
    { z: 0.6, w: 1.0, top: 1.9, bottom: 0.55, deck: 0.7 }, { z: 2.7, w: 0.62, top: 1.15, bottom: 0.7 },
  ], (i) => (i === 2 ? c.light : c.hull));
  b.greeble(hull, 12, 0.22, [c.dark, c.hull], (p, n) => n.y > 0.3 && p.z < -0.6);
  b.box(0, 1.72, 1.15, 1.1, 0.35, 0.5, 0x14191f);
  b.box(0, 1.53, 1.95, 1.0, 0.07, 0.3, c.mark);
  for (const s of [-1, 1]) {
    b.strip(s * 0.5, 0.98, 2.72, 0.3, 0.13, 0.08, 0xfff0d0, 3.4);
    b.strip(s * 0.5, 1.35, -2.74, 0.35, 0.1, 0.08, 0xff3a20, 2);
  }
  b.antenna(-0.7, 1.8, -1.9, 2.6, c.dark);
  const t = builder(4);
  t.tube(0, 0.15, 0, 0.5, 0.45, 0.3, c.dark, true, 12);
  t.box(0, 0.5, -0.15, 1.0, 0.5, 1.1, c.light, 0.8);
  for (const s of [-1, 1]) barrel(t, s * 0.42, 0.5, 0.2, 2.0, 0.09, c.dark);
  t.strip(0, 0.5, 0.42, 0.4, 0.1, 0.08, c.glow, 2.6);
  return { parts: [part(b), part(t, 'turret', 0, 1.95, -0.7)], muzzle: new THREE.Vector3(0, 0.5, 2), height: 3 };
}

function artillery(c: Livery, seed: number): Design {
  const b = builder(seed);
  tracks(b, 1.6, 0.85, 1.2, 7.4, c, false);
  const hull = b.loft([
    { z: -3.6, w: 1.4, top: 1.5, bottom: 0.7 }, { z: 1.2, w: 1.5, top: 1.55, bottom: 0.5, deck: 0.9 }, { z: 3.7, w: 1.2, top: 1.35, bottom: 0.8, deck: 0.8 },
  ], c.hull);
  b.greeble(hull, 20, 0.26, [c.dark, c.hull], (_, n) => n.y > 0.5);
  b.box(0.75, 1.95, 2.3, 1.1, 0.95, 1.5, c.light, 0.85);
  b.box(0.75, 2.1, 3.02, 0.8, 0.36, 0.1, 0x14191f);
  b.box(-0.7, 1.75, 2.4, 0.9, 0.5, 1.4, c.mark);
  for (const s of [-1, 1]) b.box(s * 1.5, 0.6, -3.9, 0.5, 1.0, 0.7, c.dark);
  const t = builder(seed + 1);
  t.box(0, 0.35, -0.3, 1.9, 0.7, 2.0, c.light, 0.85);
  // The gun is carved into the turret at a fixed high angle.
  const tilt = new THREE.Matrix4().makeTranslation(0, 1.0, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.62));
  t.add(new THREE.CylinderGeometry(0.2, 0.3, 6.4, 12).translate(0, 2.6, 0), tilt, c.dark);
  t.add(new THREE.CylinderGeometry(0.42, 0.42, 1.6, 12).translate(0, 0.2, 0), tilt, c.hull);
  t.add(new THREE.CylinderGeometry(0.32, 0.32, 0.7, 12).translate(0, 5.7, 0), tilt, c.hull);
  for (const s of [-1, 1]) t.box(s * 0.75, 0.95, 0.1, 0.28, 0.9, 1.4, c.hull);
  t.strip(0, 0.5, -1.34, 1.1, 0.12, 0.06, c.glow, 2.2);
  return { parts: [part(b), part(t, 'turret', 0, 1.5, -1.2)], muzzle: new THREE.Vector3(0, 4.4, 4.9), height: 5 };
}

function harvester(): Design {
  const c = UNION;
  const b = builder(9);
  tracks(b, 2.0, 1.1, 1.6, 8.4, c, false);
  const hull = b.loft([
    { z: -4.0, w: 1.9, top: 3.0, bottom: 0.9, deck: 0.8 }, { z: -3.4, w: 2.2, top: 3.4, bottom: 0.7, deck: 0.8 },
    { z: 0.9, w: 2.2, top: 3.3, bottom: 0.7, deck: 0.8 }, { z: 1.5, w: 1.9, top: 2.4, bottom: 0.7, deck: 0.8 }, { z: 3.7, w: 1.7, top: 1.9, bottom: 0.8, deck: 0.8 },
  ], (i) => (i === 1 ? 0xb9802f : c.hull));
  b.greeble(hull, 30, 0.32, [c.dark, c.hull], (p) => p.z < 1);
  b.strip(0, 3.36, -1.3, 1.9, 0.1, 3.0, 0x3fe0bb, 1.3);
  b.box(0.7, 2.7, 2.2, 1.3, 1.0, 1.4, c.light, 0.85);
  b.box(0.7, 2.85, 2.9, 1.05, 0.45, 0.1, 0x14191f);
  // Rotary cutter on two arms.
  for (const s of [-1, 1]) b.box(s * 1.6, 1.2, 4.3, 0.28, 0.4, 2.2, c.mark);
  b.wheel(0, 1.0, 5.3, 0.75, 3.6, c.dark, 10);
  for (let i = 0; i < 7; i++) b.wheel(-1.6 + i * 0.53, 1.0, 5.3, 0.95, 0.12, 0x9aa0a4, 7);
  for (const s of [-1, 1]) b.strip(s * 1.9, 1.75, 3.6, 0.3, 0.18, 0.1, 0xfff0d0, 3);
  return { parts: [part(b)], muzzle: new THREE.Vector3(0, 2, 0), height: 4 };
}

function crawler(): Design {
  const c = UNION;
  const b = builder(11);
  for (const z of [-4.4, 4.4]) for (const s of [-1, 1]) {
    b.loft([{ z: z - 2.6, w: 0.8, top: 1.6, bottom: 0.7, deck: 1, keel: 1 }, { z: z - 1.9, w: 0.8, top: 2, bottom: 0, deck: 1, keel: 1 }, { z: z + 1.9, w: 0.8, top: 2, bottom: 0, deck: 1, keel: 1 }, { z: z + 2.6, w: 0.8, top: 1.6, bottom: 0.7, deck: 1, keel: 1 }], c.dark, s * 2.9);
    for (let i = 0; i < 4; i++) b.wheel(s * 3.55, 0.85, z - 1.8 + i * 1.2, 0.6, 0.4, 0x5b5f62, 10);
  }
  const hull = b.loft([
    { z: -7.4, w: 2.4, top: 5.2, bottom: 1.9, deck: 0.75 }, { z: -6.4, w: 3.0, top: 6.2, bottom: 1.4, deck: 0.7 },
    { z: 4.4, w: 3.0, top: 6.0, bottom: 1.4, deck: 0.7 }, { z: 6.0, w: 2.6, top: 4.6, bottom: 1.5, deck: 0.7 }, { z: 7.6, w: 2.0, top: 3.1, bottom: 1.7, deck: 0.8 },
  ], (i) => (i === 1 ? c.light : c.hull));
  b.greeble(hull, 60, 0.5, [c.hull, c.dark, c.light], (_, n) => n.y > 0.5);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 11; i++) for (const y of [3.0, 4.4]) b.strip(s * (y > 4 ? 2.86 : 3.02), y, -5.6 + i * 0.9, 0.1, 0.45, 0.5, 0xffc887, 1.6);
    b.box(s * 3.03, 3.7, -1, 0.08, 0.3, 10, c.mark);
    b.strip(s * 1.4, 2.7, 7.4, 0.5, 0.25, 0.2, 0xfff0d0, 3);
  }
  b.box(0, 4.1, 6.5, 2.7, 0.7, 0.3, 0x10151b);
  b.antenna(1.4, 6, -5, 4, c.dark);
  return { parts: [part(b)], muzzle: new THREE.Vector3(0, 3, 0), height: 7 };
}

function raider(): Design {
  const c = ASCENDANCY;
  const b = builder(13);
  for (const s of [-1, 1]) for (const [z, r] of [[-1.7, 0.95], [1.9, 0.7]]) b.wheel(s * 1.35, r, z, r, 0.6, c.dark, 12);
  b.loft([{ z: -2.7, w: 0.6, top: 2.0, bottom: 1.0 }, { z: -1.0, w: 0.95, top: 1.95, bottom: 0.7 }, { z: 0.9, w: 0.75, top: 1.6, bottom: 0.7 }, { z: 3.2, w: 0.2, top: 1.0, bottom: 0.75 }], (i) => (i === 1 ? c.light : c.hull));
  for (const s of [-1, 1]) {
    b.plate(s, 0.7, -1.4, 1.8, 1.7, -2.6, 0.7, 1.9, 2.7, 0.16, c.hull);
    b.plate(s, 0.5, 1.8, 1.2, 1.35, 2.9, 0.5, 1.2, 1.5, 0.14, c.mark);
    b.strip(s * 0.32, 1.5, -2.72, 0.32, 0.3, 0.12, c.glow, 3);
  }
  b.strip(0, 1.32, 2.0, 0.5, 0.09, 0.3, c.glow, 2.6);
  const t = builder(14);
  t.box(0, 0.35, 0, 0.8, 0.5, 1.1, c.dark, 0.8);
  for (const s of [-1, 1]) barrel(t, s * 0.28, 0.42, 0.4, 2.0, 0.1, c.mark);
  return { parts: [part(b), part(t, 'turret', 0, 1.9, -0.5)], muzzle: new THREE.Vector3(0, 0.42, 2), height: 3 };
}

function ravager(): Design {
  const c = ASCENDANCY;
  const b = builder(15);
  tracks(b, 1.95, 1.1, 1.6, 7.6, c, false);
  const hull = b.loft([
    { z: -3.8, w: 1.5, top: 2.2, bottom: 0.8 }, { z: -2.4, w: 1.9, top: 2.4, bottom: 0.6, deck: 0.7 },
    { z: 1.6, w: 1.9, top: 2.1, bottom: 0.6, deck: 0.7 }, { z: 4.2, w: 1.1, top: 1.2, bottom: 0.7, deck: 0.6 },
  ], (i) => (i === 1 ? c.hull : c.light));
  b.greeble(hull, 24, 0.36, [c.dark, c.hull], (p) => p.z < 1.5);
  // Dozer teeth from its mining days.
  b.box(0, 0.85, 4.4, 4.4, 1.1, 0.25, c.dark);
  for (let i = 0; i < 6; i++) b.box(-1.9 + i * 0.76, 0.5, 4.7, 0.28, 0.4, 0.5, c.mark, 0.4);
  for (const s of [-1, 1]) {
    b.tube(s * 1.0, 2.9, -3.1, 0.24, 0.2, 1.4, c.dark, true, 8);
    b.strip(s * 1.0, 3.62, -3.1, 0.24, 0.05, 0.24, c.glow, 3);
    b.strip(s * 0.7, 1.75, 3.1, 0.4, 0.12, 0.2, c.glow, 3);
  }
  const t = builder(16);
  const house = t.loft([{ z: -1.7, w: 1.0, top: 1.15, bottom: 0.1 }, { z: 0.2, w: 1.35, top: 1.35, bottom: 0.1 }, { z: 1.6, w: 0.75, top: 0.95, bottom: 0.2 }], (i) => (i === 0 ? c.hull : c.light));
  t.greeble(house, 10, 0.24, [c.dark, c.mark], (_, n) => n.y > 0.4);
  for (const s of [-1, 1]) {
    barrel(t, s * 0.36, 0.62, 1.2, 4.9, 0.17, c.dark);
    t.tube(s * 0.36, 0.62, 4.9, 0.26, 0.26, 0.5, c.mark);
  }
  return { parts: [part(b), part(t, 'turret', 0, 2.25, -0.4)], muzzle: new THREE.Vector3(0, 0.62, 5.2), height: 4 };
}

/** A four-legged excavator, about eighteen metres tall. */
function colossus(): Design {
  const c = ASCENDANCY;
  const big = (seed: number): ModelBuilder => new ModelBuilder(seed, 16);
  const b = big(17);
  const hull = b.loft([
    { z: -6.4, w: 2.4, top: 15.2, bottom: 11.2 }, { z: -4.2, w: 3.9, top: 16.4, bottom: 10.0, deck: 0.6 },
    { z: 2.4, w: 3.7, top: 15.8, bottom: 10.2, deck: 0.6 }, { z: 5.4, w: 2.2, top: 13.9, bottom: 11.2 }, { z: 7.0, w: 1.0, top: 12.9, bottom: 11.7 },
  ], (i) => (i === 1 ? c.hull : c.light));
  b.greeble(hull, 110, 0.75, [c.dark, c.hull, c.mark]);
  for (const s of [-1, 1]) {
    b.plate(s, 2.6, -2.5, 5.0, 5.4, -3.6, 2.6, 15.6, 17.6, 0.5, c.hull);
    b.plate(s, 5.4, -3.6, 2.6, 5.9, -4.0, 1.4, 17.6, 14.2, 0.45, c.mark);
    b.strip(s * 0.9, 13.0, 6.2, 0.7, 0.3, 0.9, c.glow, 4);
    b.tube(s * 1.7, 17.8, -4.6, 0.55, 0.45, 4, c.dark, true, 10);
    b.strip(s * 1.7, 19.8, -4.6, 0.6, 0.1, 0.6, c.glow, 4);
    for (let i = 0; i < 5; i++) b.strip(s * 3.75, 12.6, -3.4 + i * 1.1, 0.25, 1.0, 0.35, c.glow, 1.8);
  }
  const legs = (seed: number, corners: [number, number][]): ModelBuilder => {
    const l = big(seed);
    for (const [x, z] of corners) {
      const limb = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r0: number, r1: number, colour: number): void => {
        const a = new THREE.Vector3(x0, y0, z0);
        const d = new THREE.Vector3(x1, y1, z1).sub(a);
        const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize())).setPosition(a.addScaledVector(d, 0.5));
        l.add(new THREE.CylinderGeometry(r1, r0, d.length(), 8), m, colour);
      };
      const [sx, sz] = [Math.sign(x), Math.sign(z)];
      l.add(new THREE.SphereGeometry(1.5, 10, 8), new THREE.Matrix4().makeTranslation(x * 0.62, 0, z * 0.62), c.dark);
      limb(x * 0.62, 0, z * 0.62, x + sx * 1.6, -2.6, z + sz * 1.6, 1.15, 0.95, c.hull);
      l.add(new THREE.SphereGeometry(1.25, 10, 8), new THREE.Matrix4().makeTranslation(x + sx * 1.6, -2.6, z + sz * 1.6), c.mark);
      limb(x + sx * 1.6, -2.6, z + sz * 1.6, x + sx * 0.9, -10.9, z + sz * 0.9, 1.05, 0.6, c.light);
      l.tube(x + sx * 0.9, -11.3, z + sz * 0.9, 1.7, 1.1, 1.3, c.dark, true, 8);
    }
    return l;
  };
  const t = big(20);
  t.add(new THREE.SphereGeometry(1.7, 14, 10), new THREE.Matrix4(), c.dark);
  t.tube(0, -0.2, 2.6, 1.1, 0.8, 4.6, c.hull);
  t.tube(0, -0.2, 6.2, 0.7, 0.5, 3.4, c.dark);
  t.tube(0, -0.2, 7.6, 0.95, 0.75, 0.9, c.mark);
  t.strip(0, -0.2, 8.1, 0.7, 0.7, 0.1, c.glow, 6);
  for (const s of [-1, 1]) t.strip(s * 0.95, -0.2, 2.8, 0.12, 0.3, 3.2, c.glow, 3);
  return {
    parts: [
      part(b), part(legs(18, [[3.6, 3.4], [-3.6, -3.4]]), 'legA', 0, 12, 0), part(legs(19, [[-3.6, 3.4], [3.6, -3.4]]), 'legB', 0, 12, 0),
      part(t, 'turret', 0, 10.4, 2.4),
    ],
    muzzle: new THREE.Vector3(0, -0.2, 8.2), height: 19,
  };
}

/** Five troopers in loose order, split in two halves that step alternately. */
function squad(c: Livery, seed: number, gear: 'rifle' | 'launcher' | 'medic' = 'rifle'): Design {
  const spots = [[0, 1.6], [-1.5, 0.5], [1.5, 0.3], [-0.8, -1.4], [0.9, -1.6]];
  const half = (pick: (i: number) => boolean, s: number): ModelBuilder => {
    const b = builder(s);
    spots.forEach(([x, z], i) => {
      if (!pick(i)) return;
      for (const k of [-1, 1]) {
        b.box(x + k * 0.17, 0.48, z + k * 0.16, 0.24, 0.96, 0.28, c.dark, 1.1);
        b.box(x + k * 0.42, 1.38, z + 0.14, 0.2, 0.66, 0.3, c.hull);
      }
      const medic = gear === 'medic';
      b.box(x, 1.38, z, 0.66, 0.86, 0.42, medic ? 0xf0f2f0 : c.light, 1.12);
      b.box(x, 1.42, z - 0.34, medic ? 0.72 : 0.5, medic ? 0.8 : 0.62, medic ? 0.36 : 0.26, medic ? 0xf0f2f0 : c.mark);
      if (medic) for (const [w, h] of [[0.5, 0.16], [0.16, 0.5]]) b.strip(x, 1.46, z - 0.54, w, h, 0.05, 0x3fe07a, 2.4);
      b.add(new THREE.SphereGeometry(0.25, 8, 6), new THREE.Matrix4().makeTranslation(x, 2.04, z), c.hull);
      b.strip(x, 2.05, z + 0.2, 0.3, 0.1, 0.12, c.glow, 2.4);
      if (gear === 'launcher') {
        b.tube(x + 0.4, 1.98, z + 0.2, 0.19, 0.19, 2.2, 0x2a2f33, false, 9);
        b.tube(x + 0.4, 1.98, z + 1.35, 0.16, 0.03, 0.4, c.mark, false, 9);
      } else b.box(x + 0.2, 1.42, z + 0.62, 0.13, 0.18, medic ? 0.7 : 1.25, 0x202327);
    });
    return b;
  };
  return { parts: [part(half((i) => i % 2 === 0, seed), 'strideA'), part(half((i) => i % 2 === 1, seed + 1), 'strideB')], muzzle: new THREE.Vector3(0.2, 1.45, 2.4), height: 2.6 };
}

export const createVehicles = (): Record<UnitKind, Design> => ({
  tank: tank(), scout: scout(), artillery: artillery(UNION, 5), harvester: harvester(), crawler: crawler(), rifles: squad(UNION, 21),
  raider: raider(), ravager: ravager(), mortar: artillery(ASCENDANCY, 7), colossus: colossus(), zealots: squad(ASCENDANCY, 23),
  rockets: squad(UNION, 25, 'launcher'), medics: squad(UNION, 27, 'medic'), slingers: squad(ASCENDANCY, 29, 'launcher'),
  ...createShips(),
  jet: craft.jet(), bomber: craft.bomber(), wasp: craft.wasp(),
  manta: craft.manta(), barracuda: craft.barracuda(), seawolf: craft.seawolf(), eel: craft.eel(), lurker: craft.lurker(), kraken: craft.kraken(),
});
