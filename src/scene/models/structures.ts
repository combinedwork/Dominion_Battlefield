import * as THREE from 'three';
import { BUILDINGS } from '../../config/definitions';
import type { BuildingKind } from '../../config/definitions';
import { TILE } from '../terrain/Heightfield';
import { ModelBuilder } from './ModelBuilder';
import { ASCENDANCY, UNION } from './vehicles';
import type { Design } from './vehicles';

type Livery = typeof UNION;
const CONCRETE = 0x6d7173;

/** Block with sloped shoulders; the loft gives machinery a surface to sit on. */
function block(b: ModelBuilder, x: number, z: number, w: number, d: number, y0: number, y1: number, colour: number, dark: number, greebles = 14, deck = 0.88): void {
  const e = d / 2;
  const r = b.loft([
    { z: z - e, w: w * 0.46, top: y1 * 0.9 + y0 * 0.1, bottom: y0, deck, keel: 1, waist: 0.4 },
    { z: z - e * 0.86, w: w / 2, top: y1, bottom: y0, deck, keel: 1, waist: 0.4 },
    { z: z + e * 0.86, w: w / 2, top: y1, bottom: y0, deck, keel: 1, waist: 0.4 },
    { z: z + e, w: w * 0.46, top: y1 * 0.9 + y0 * 0.1, bottom: y0, deck, keel: 1, waist: 0.4 },
  ], colour, x);
  b.greeble(r, greebles, 0.9, [dark, colour], (_, n) => n.y > 0.5);
}

/** Foundation that reaches below the ground, so slopes never show a gap. */
function base(kind: BuildingKind, c: Livery): { b: ModelBuilder; w: number; d: number } {
  const def = BUILDINGS[kind];
  const w = def.w * TILE - 1.5;
  const d = def.h * TILE - 1.5;
  const b = new ModelBuilder(kind.length * 31 + def.hp, 22);
  b.box(0, -3, 0, w, 7.4, d, CONCRETE, 0.97);
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    b.box(x * (w / 2 - 1), 1.2, z * (d / 2 - 1), 1.2, 1.6, 1.2, c.dark, 0.8);
    b.strip(x * (w / 2 - 1), 2.1, z * (d / 2 - 1), 0.5, 0.25, 0.5, c.glow, 3);
  }
  return { b, w, d };
}

const windows = (b: ModelBuilder, x0: number, x1: number, y: number, z: number, count: number, colour = 0xffc887): void => {
  for (let i = 0; i < count; i++) b.strip(x0 + ((x1 - x0) * (i + 0.5)) / count, y, z, ((x1 - x0) / count) * 0.6, 0.55, 0.15, colour, 1.5);
};

const still = (b: ModelBuilder, height: number): Design => ({ parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }], muzzle: new THREE.Vector3(), height });

function hq(): Design {
  const c = UNION;
  const { b, w, d } = base('hq', c);
  block(b, 0, -2, w * 0.82, d * 0.62, 0.7, 8, c.hull, c.dark, 40);
  block(b, -5, -4, 12, 12, 7, 14.5, c.light, c.dark, 24);
  block(b, -5, -4, 7, 7, 14, 21, c.hull, c.dark, 12);
  b.box(-5, 18.4, -4, 8.2, 1.7, 8.2, 0x10161d);
  for (let i = 0; i < 5; i++) for (const [px, pz, wx, wz] of [[-8.2 + i * 1.6, 0.14, 1.1, 0.1], [-0.86, -7.2 + i * 1.6, 0.1, 1.1]]) b.strip(px, 18.4, pz, wx, 0.9, wz, c.glow, 1.7);
  b.box(-5, 11, 2.1, 12.2, 0.9, 0.3, c.mark);
  // Landing pad.
  b.tube(8, 4.6, 7.4, 6.2, 5.6, 8, c.dark, true, 8);
  b.tube(8, 8.75, 7.4, 5.4, 5.4, 0.3, 0x50565b, true, 24);
  b.add(new THREE.TorusGeometry(4.2, 0.18, 4, 32), new THREE.Matrix4().makeTranslation(8, 8.95, 7.4).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), c.mark);
  for (let i = 0; i < 8; i++) b.strip(8 + Math.cos(i * 0.785) * 5.1, 9, 7.4 + Math.sin(i * 0.785) * 5.1, 0.35, 0.3, 0.35, c.glow, 3);
  windows(b, -12, 2, 4.6, 7.3, 8);
  b.antenna(-2.5, 21, -6.5, 11, c.dark);
  b.antenna(-7.5, 21, -2, 7, c.dark);
  b.add(new THREE.SphereGeometry(2.3, 16, 10, 0, 6.3, 0, 1.6), new THREE.Matrix4().makeTranslation(6, 8, -7).multiply(new THREE.Matrix4().makeRotationX(0.6)), c.light);
  return still(b, 24);
}

function refinery(): Design {
  const c = UNION;
  const { b, w } = base('refinery', c);
  block(b, -8, 0, 12, 18, 0.7, 8.5, c.hull, c.dark, 30);
  for (const z of [-5.4, 5.4]) {
    b.tube(6.5, 6.4, z, 4.4, 4.4, 11.6, c.light, true, 22);
    b.add(new THREE.SphereGeometry(4.4, 22, 8, 0, 6.3, 0, 1.57).scale(1, 0.42, 1), new THREE.Matrix4().makeTranslation(6.5, 12.2, z), c.light);
    b.tube(6.5, 9.2, z, 4.55, 4.55, 0.8, c.mark, true, 22);
    for (let i = 0; i < 6; i++) b.strip(6.5 + Math.cos(i * 1.05) * 4.42, 5, z + Math.sin(i * 1.05) * 4.42, 0.4, 4.4, 0.4, 0x3fe0bb, 1.7);
  }
  for (const y of [3, 7]) b.wheel(-0.5, y, 0, 0.5, 9, c.dark, 8);
  // Unloading bay.
  b.box(w / 2 - 2.2, 1.0, 0, 5, 1.0, 5.4, c.dark);
  b.strip(w / 2 - 2.2, 1.6, 2.4, 4, 0.1, 0.25, 0xffb040, 2.5);
  b.strip(w / 2 - 2.2, 1.6, -2.4, 4, 0.1, 0.25, 0xffb040, 2.5);
  for (const z of [-5, 0]) {
    b.tube(-11, 13, z, 1.0, 0.75, 10, c.dark, true, 12);
    b.strip(-11, 17.8, z, 0.5, 0.3, 0.5, 0xff3a20, 3);
  }
  windows(b, -13, -3, 5, 9.1, 6);
  return still(b, 18);
}

function barracks(): Design {
  const c = UNION;
  const { b } = base('barracks', c);
  for (const x of [-6, 5]) {
    b.add(new THREE.CylinderGeometry(4.7, 4.7, 11.5, 18, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 0.7, 0), c.light);
    for (const z of [-4, 0, 4]) b.add(new THREE.TorusGeometry(4.8, 0.3, 5, 18, Math.PI), new THREE.Matrix4().makeTranslation(x, 0.7, z), z ? c.dark : c.mark);
    b.box(x, 2.4, 5.8, 3.4, 3.6, 0.5, c.dark);
    b.strip(x, 4.6, 6.1, 3.2, 0.25, 0.1, c.glow, 2.6);
  }
  b.box(-0.5, 3, -1, 3, 5, 7, c.light);
  b.antenna(-0.5, 5.5, -3, 7, c.dark);
  return still(b, 8);
}

function factory(): Design {
  const c = UNION;
  const { b, w, d } = base('factory', c);
  block(b, -1.5, 0, w * 0.8, d * 0.88, 0.7, 11, c.hull, c.dark, 34);
  // Sawtooth roof lights.
  for (let i = 0; i < 4; i++) {
    b.box(-1.5, 12.2, -9 + i * 6, w * 0.6, 2.4, 2.2, c.light, 0.86);
    b.strip(-1.5, 12.2, -7.75 + i * 6, w * 0.54, 1.2, 0.12, 0xffc887, 1.3);
  }
  // Doors on the side vehicles come out of.
  b.box(w * 0.4 - 1.2, 4.5, 0, 1.2, 7.8, 12.6, c.dark);
  for (let i = 0; i < 5; i++) b.box(w * 0.4 - 0.5, 1.6 + i * 1.5, 0, 0.3, 1.2, 11, 0x565c61);
  b.box(w * 0.4 - 0.3, 9.4, 0, 0.6, 1, 13, c.mark);
  for (const z of [-6.4, 6.4]) b.strip(w * 0.4 - 0.2, 5, z, 0.3, 6.6, 0.3, 0xffb040, 2.6);
  b.box(w * 0.44, 0.9, 0, 4, 0.5, 11, 0x3d4246);
  for (const z of [-9, 9]) b.tube(-11.5, 13, z, 1.2, 0.9, 7, c.dark, true, 12);
  return still(b, 16);
}

function tower(kind: 'turret' | 'sentinel', c: Livery): Design {
  const { b } = base(kind, c);
  const union = kind === 'turret';
  b.tube(0, 3, 0, 4.6, 3.2, 5.6, c.hull, true, union ? 8 : 5);
  b.tube(0, 6.1, 0, 3.4, 3.4, 0.8, c.dark, true, 16);
  for (let i = 0; i < 4; i++) b.box(Math.cos(i * 1.57 + 0.78) * 4.2, 1.8, Math.sin(i * 1.57 + 0.78) * 4.2, 1.5, 2.6, 1.5, c.light, 0.6);
  const t = new ModelBuilder(union ? 41 : 42, 14);
  const house = t.loft([{ z: -2.8, w: 1.5, top: 2.4, bottom: 0.3 }, { z: -1, w: 2.3, top: 2.9, bottom: 0.1 }, { z: 1.6, w: 2.0, top: 2.6, bottom: 0.2 }, { z: 2.9, w: 1.0, top: 1.9, bottom: 0.7 }], (i) => (i === 0 ? c.mark : c.light));
  t.greeble(house, 14, 0.4, [c.dark, c.hull], (_, n) => n.y > 0.3);
  for (const s of [-1, 1]) {
    t.tube(s * 0.75, 1.35, 5, 0.34, 0.26, 5.4, c.dark);
    t.tube(s * 0.75, 1.35, 7.5, 0.44, 0.44, 0.8, c.hull);
    t.strip(s * 2.2, 1.5, -0.4, 0.15, 0.3, 1.6, c.glow, 2.8);
  }
  return {
    parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }, { model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, 6.4, 0) }],
    muzzle: new THREE.Vector3(0, 1.35, 8), height: 10,
  };
}

/** Runway pads in a row, a hangar behind them and a control tower at the end. */
function airfield(kind: 'airfield' | 'aerie', c: Livery): Design {
  const { b, w, d } = base(kind, c);
  b.box(0, 0.95, d * 0.16, w * 0.97, 0.25, d * 0.62, 0x3b4146);
  for (let i = 0; i < 4; i++) {
    // Matches where the simulation parks them.
    const x = (0.85 + i * 1.1 - 2.5) * TILE;
    b.add(new THREE.RingGeometry(3.2, 3.6, 28).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 1.12, d * 0.16), c.mark);
    b.strip(x, 1.1, d * 0.16 + 6.6, 0.3, 0.08, 4, c.glow, 2.4);
    for (const s of [-1, 1]) b.strip(x + s * 4, 1.15, d * 0.16 + 8.4, 0.35, 0.25, 0.35, c.glow, 3);
  }
  const z = -d * 0.32;
  if (kind === 'airfield') {
    b.add(new THREE.CylinderGeometry(5, 5, w * 0.62, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(-5, 0.7, z), c.light);
    for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(5.1, 0.3, 5, 18, Math.PI).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(-16 + i * 5.5, 0.7, z), i % 2 ? c.mark : c.dark);
    b.tube(14.5, 6.5, z, 2.4, 1.9, 12, c.hull, true, 10);
    b.tube(14.5, 13.6, z, 2.6, 3.5, 2.6, 0x10161d, true, 10);
    b.addGlow(new THREE.CylinderGeometry(3.42, 2.9, 1.2, 10, 1, true), new THREE.Matrix4().makeTranslation(14.5, 13.8, z), c.glow, 1.3);
    b.tube(14.5, 15.3, z, 3.7, 3.3, 0.8, c.light, true, 10);
    b.antenna(14.5, 15.6, z, 5, c.dark);
  } else {
    block(b, -3, z, w * 0.72, 9, 0.7, 8, c.hull, c.dark, 34, 0.6);
    for (let i = 0; i < 5; i++) b.box(-15 + i * 6, 9.5, z, 1.2, 5, 6, c.mark, 0.4);
    b.tube(15, 8.5, z, 3, 1.2, 16, c.light, true, 5);
    b.addGlow(new THREE.CylinderGeometry(1.6, 2, 2, 5), new THREE.Matrix4().makeTranslation(15, 13, z), c.glow, 3);
  }
  return still(b, 17);
}

/** Anti-aircraft gun: four thin barrels pointing at the sky. */
function skyTower(kind: 'flak' | 'spire', c: Livery): Design {
  const { b } = base(kind, c);
  const tall = kind === 'spire';
  b.tube(0, tall ? 6 : 2.6, 0, 4.4, tall ? 1.6 : 3.4, tall ? 11.4 : 4.6, c.hull, true, tall ? 5 : 8);
  for (let i = 0; i < 4; i++) b.box(Math.cos(i * 1.57 + 0.78) * 4.4, 1.6, Math.sin(i * 1.57 + 0.78) * 4.4, 1.6, 2.4, 1.6, c.light, 0.6);
  const t = new ModelBuilder(tall ? 44 : 43, 12);
  t.box(0, 1.1, -0.4, 3.6, 1.7, 3.2, c.light, 0.8);
  t.strip(0, 1.2, 1.15, 1.2, 0.5, 0.2, c.glow, 3);
  for (const s of [-1, 1]) {
    t.wheel(s * 2.2, 1.6, 0, 1.3, 0.7, c.hull, 14);
    for (const k of [-0.28, 0.28]) {
      const m = new THREE.Matrix4().makeTranslation(s * 2.2 + k, 1.6, 0).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - 0.75));
      t.add(new THREE.CylinderGeometry(0.14, 0.2, 6.4, 8).translate(0, 3.4, 0), m, c.dark);
      t.add(new THREE.CylinderGeometry(0.24, 0.24, 0.7, 8).translate(0, 6.3, 0), m, c.mark);
    }
  }
  return {
    parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }, { model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, tall ? 11.7 : 4.9, 0) }],
    muzzle: new THREE.Vector3(0, 6, 4.8), height: tall ? 18 : 11,
  };
}

/** Torpedo tubes on a turntable. */
function tubeTower(kind: 'battery' | 'urchin', c: Livery): Design {
  const { b } = base(kind, c);
  b.add(new THREE.SphereGeometry(4.6, 18, 8, 0, 6.3, 0, 1.57).scale(1, 0.8, 1), new THREE.Matrix4().makeTranslation(0, 0.7, 0), c.hull);
  if (kind === 'urchin') for (let i = 0; i < 9; i++) {
    const m = new THREE.Matrix4().makeTranslation(0, 1.5, 0).multiply(new THREE.Matrix4().makeRotationY(i * 0.698)).multiply(new THREE.Matrix4().makeRotationZ(-0.95)).multiply(new THREE.Matrix4().makeTranslation(0, 5.6, 0));
    b.add(new THREE.ConeGeometry(0.45, 5, 6), m, c.mark);
  } else for (let i = 0; i < 6; i++) b.strip(Math.cos(i * 1.047) * 4.4, 2, Math.sin(i * 1.047) * 4.4, 0.5, 0.9, 0.5, c.glow, 2.4);
  const t = new ModelBuilder(kind.length + 40, 12);
  t.box(0, 0.9, -0.3, 3.2, 1.7, 4, c.light, 0.85);
  for (const s of [-1, 1]) for (const y of [0.55, 1.5]) {
    t.tube(s * 0.95, y, 1.6, 0.44, 0.44, 5, c.dark, false, 12);
    t.strip(s * 0.95, y, 4.12, 0.42, 0.42, 0.06, c.glow, 1.6);
  }
  return {
    parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }, { model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, 4.2, 0) }],
    muzzle: new THREE.Vector3(0, 1, 4.5), height: 8,
  };
}

/** Pressure domes round an open bay that submarines leave through. */
function dock(): Design {
  const c = UNION;
  const { b, w } = base('dock', c);
  const dome = (x: number, z: number, r: number, colour: number): void => {
    b.add(new THREE.SphereGeometry(r, 22, 10, 0, 6.3, 0, 1.57), new THREE.Matrix4().makeTranslation(x, 0.7, z), colour);
    b.add(new THREE.TorusGeometry(r * 1.01, 0.35, 5, 28).rotateX(Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 1.2, z), c.mark);
    for (let i = 0; i < 7; i++) b.strip(x + Math.cos(i * 0.9) * r * 0.93, 0.7 + r * 0.36, z + Math.sin(i * 0.9) * r * 0.93, 0.6, 0.6, 0.6, 0xffd9a0, 2.4);
  };
  dome(-8.4, -8.2, 6.4, c.light);
  dome(-9.4, 6.4, 5, c.hull);
  b.wheel(-8.8, 3, -0.6, 1.4, 1.4, c.dark);
  b.tube(-9, 3, -0.8, 1.5, 1.5, 6, c.dark);
  for (const z of [-7.6, 7.6]) {
    b.box(5.4, 5.2, z, 17, 9, 1.8, c.hull, 0.94);
    b.strip(5.4, 7.4, z - Math.sign(z), 15, 0.4, 0.15, c.glow, 2.6);
    b.strip(w / 2 - 1.6, 5, z, 0.3, 6, 0.6, 0xffb040, 2.6);
  }
  for (let i = 0; i < 4; i++) b.box(-1.5 + i * 4.6, 10, 0, 1.1, 1, 16.6, i === 1 ? c.mark : c.light);
  b.antenna(-8.4, 7, -8.2, 6, c.dark);
  return still(b, 12);
}

/** A covered building berth with a crane over it. Hulls leave through the open end. */
function yard(kind: 'shipyard' | 'slipway', c: Livery): Design {
  const { b, w, d } = base(kind, c);
  const union = kind === 'shipyard';
  for (const s of [-1, 1]) {
    b.box(2, 4.8, s * d * 0.36, w * 0.82, 8.2, 3.2, c.hull, 0.95);
    b.box(2, 9.2, s * d * 0.36, w * 0.82, 0.8, 3.8, union ? c.light : c.mark);
    b.strip(2, 6.6, s * (d * 0.36 - 1.7), w * 0.74, 0.35, 0.12, c.glow, 2.4);
    for (let i = 0; i < 7; i++) b.strip(-w * 0.32 + i * 5, 4.4, s * (d * 0.36 + 1.7), 2.4, 0.7, 0.1, 0xffc887, 1.4);
    b.strip(w / 2 - 0.6, 2.4, s * d * 0.3, 0.5, 2.4, 0.5, 0xffb040, 3);
  }
  // The hull on the stocks.
  b.box(3, 1, 0, w * 0.8, 0.5, d * 0.5, 0x33393d);
  const keel = new THREE.Matrix4().makeTranslation(3, 3, 0).multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
  b.add(new THREE.CylinderGeometry(0.4, 2.9, 24, 8).scale(1, 1, 1.15), keel, union ? 0x9aa4a8 : 0x5b3a2d);
  for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(3.5, 0.22, 4, 14, Math.PI).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(-6 + i * 4, 1.2, 0), c.mark);
  block(b, -w * 0.37, 0, 8, d * 0.72, 0.7, union ? 12 : 10, c.light, c.dark, 24);
  // Gantry crane.
  for (const s of [-1, 1]) for (const x of [6.4, 9.6]) b.box(x, 12.4, s * d * 0.36, 0.7, 6, 0.7, c.mark);
  b.box(8, 15.6, 0, 3.4, 1.4, d * 0.86, c.mark);
  b.box(8, 14.2, 2, 2.4, 1.6, 2.4, c.dark);
  b.tube(8, 10.8, 2, 0.1, 0.1, 5.4, c.dark, true, 5);
  if (union) b.antenna(-w * 0.37, 12, -4, 8, c.dark);
  else for (const z of [-6, 6]) {
    b.tube(-w * 0.4, 13, z, 1.5, 1, 8, c.dark, true, 7);
    b.strip(-w * 0.4, 17.2, z, 1, 0.4, 1, c.glow, 4);
  }
  return still(b, 17);
}

function grotto(): Design {
  const c = ASCENDANCY;
  const { b, w } = base('grotto', c);
  for (let i = 0; i < 5; i++) {
    const x = -w / 2 + 4 + i * 5.4;
    b.add(new THREE.TorusGeometry(9 - Math.abs(i - 1.5) * 0.8, 1.1, 6, 18, Math.PI).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(x, 0.7, 0), i % 2 ? c.light : c.hull);
  }
  b.add(new THREE.CylinderGeometry(8, 8, w * 0.55, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(-5, 0.7, 0), c.dark);
  b.addGlow(new THREE.CircleGeometry(6.4, 18, 0, Math.PI).rotateY(Math.PI / 2), new THREE.Matrix4().makeTranslation(4.2, 0.8, 0), c.glow, 1.4);
  for (const z of [-11, 11]) {
    b.tube(-9, 8, z, 1.8, 1.1, 15, c.hull, true, 7);
    b.strip(-9, 15.8, z, 1, 0.5, 1, c.glow, 4);
  }
  return still(b, 14);
}

function relay(): Design {
  const c = UNION;
  const { b } = base('relay', c);
  block(b, 0, -5, 15, 8, 0.7, 6, c.hull, c.dark, 18);
  windows(b, -6, 6, 3.4, -0.9, 6);
  for (const [x, z] of [[-2.6, 3], [2.6, 3], [0, 7.4]]) b.tube(x, 13, z, 0.55, 0.3, 25, c.light, true, 8);
  for (let y = 4; y < 25; y += 4) b.add(new THREE.TorusGeometry(2.7, 0.16, 4, 3), new THREE.Matrix4().makeTranslation(0, y, 4.5).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), c.dark);
  b.add(new THREE.SphereGeometry(5.6, 22, 8, 0, 6.3, 0, 0.9).rotateX(Math.PI), new THREE.Matrix4().makeTranslation(0, 32, 4.5).multiply(new THREE.Matrix4().makeRotationX(-0.7)), c.light);
  b.tube(0, 26, 4.5, 0.9, 0.9, 1.6, c.mark, true, 8);
  b.strip(0, 27.2, 4.5, 0.6, 0.6, 0.6, 0xff3a20, 4);
  return still(b, 32);
}

function hospital(): Design {
  const c = UNION;
  const { b } = base('hospital', c);
  block(b, 0, -2, 26, 12, 0.7, 7.5, 0xd5d9d8, c.dark, 24);
  block(b, -6, -2, 10, 9, 7, 12, 0xd5d9d8, c.dark, 10);
  windows(b, -12, 12, 4.4, 4.1, 12, 0xfff0d8);
  // Lantern, the sign of a place that turns nobody away.
  for (const y of [13.4, 16.4]) b.tube(-6, y, -2, 1.7, 1.7, 0.4, c.mark, true, 8);
  b.addGlow(new THREE.CylinderGeometry(1.1, 1.1, 2.6, 10), new THREE.Matrix4().makeTranslation(-6, 14.9, -2), 0xffd08a, 3.2);
  for (const x of [-3, 9]) b.box(x, 2.2, 7.6, 7, 3.4, 5, 0xa9b1ae, 0.7);
  return still(b, 16);
}

function stronghold(): Design {
  const c = ASCENDANCY;
  const { b, w } = base('stronghold', c);
  b.tube(0, 6, 0, 13, 9, 11.5, c.hull, true, 6);
  b.tube(0, 14, 0, 8.6, 5.6, 5.5, c.light, true, 6);
  b.tube(0, 20, 0, 4.4, 2.2, 8, c.hull, true, 6);
  b.addGlow(new THREE.CylinderGeometry(2.0, 3.6, 2.2, 6), new THREE.Matrix4().makeTranslation(0, 17.4, 0), c.glow, 1.8);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + 0.52;
    const m = new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(11, 9, 0)).multiply(new THREE.Matrix4().makeRotationZ(0.28));
    b.add(new THREE.BoxGeometry(1.8, 19, 1.6), m, c.dark);
    b.addGlow(new THREE.BoxGeometry(0.3, 9, 0.5), m.clone().multiply(new THREE.Matrix4().makeTranslation(1, -1, 0)), c.glow, 2);
    b.box(Math.cos(a) * (w / 2 - 3.4), 2.4, Math.sin(a) * (w / 2 - 3.4), 3.6, 4, 3.6, c.mark, 0.55);
  }
  b.antenna(0, 23.5, 0, 9, c.dark);
  return still(b, 26);
}

function foundry(): Design {
  const c = ASCENDANCY;
  const { b, w } = base('foundry', c);
  block(b, -3, 0, w * 0.68, 17, 0.7, 9, c.hull, c.dark, 34, 0.7);
  b.tube(-6, 12.5, -2, 3.8, 2.6, 9, c.light, true, 10);
  b.addGlow(new THREE.CircleGeometry(2.4, 16).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(-6, 17.1, -2), c.glow, 5);
  b.tube(2.5, 12, 4, 1.6, 1.2, 9, c.dark, true, 9);
  b.box(w * 0.31, 4, 0, 1.4, 6.6, 9, c.dark);
  b.strip(w * 0.31 + 0.75, 3, 0, 0.1, 4, 7, c.glow, 1.2);
  for (const z of [-5.4, 5.4]) b.box(w * 0.33, 4.4, z, 2.2, 8.4, 1.6, c.mark, 0.7);
  // Slag channel.
  b.strip(w * 0.4, 0.85, 0, 5, 0.12, 2, c.glow, 2.4);
  return still(b, 17);
}

function depot(): Design {
  const c = ASCENDANCY;
  const { b } = base('depot', c);
  for (const [x, z] of [[-5.4, -5.4], [5.4, -5.4], [-5.4, 5.4], [5.4, 5.4]]) {
    b.add(new THREE.SphereGeometry(4.4, 20, 14), new THREE.Matrix4().makeTranslation(x, 5.6, z), c.light);
    b.add(new THREE.TorusGeometry(4.45, 0.35, 5, 24), new THREE.Matrix4().makeTranslation(x, 5.6, z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), c.mark);
    for (let i = 0; i < 4; i++) b.box(x + Math.cos(i * 1.57 + 0.78) * 3.4, 2.4, z + Math.sin(i * 1.57 + 0.78) * 3.4, 0.6, 4, 0.6, c.dark);
  }
  b.tube(0, 8, 0, 1.6, 1.2, 15, c.hull, true, 8);
  b.strip(0, 15.7, 0, 1.2, 0.4, 1.2, c.glow, 4);
  for (const z of [-5.4, 5.4]) b.wheel(0, 5.6, z, 0.5, 5, c.dark, 8);
  return still(b, 16);
}

export const createStructures = (): Record<BuildingKind, Design> => ({
  hq: hq(), refinery: refinery(), barracks: barracks(), factory: factory(), turret: tower('turret', UNION), relay: relay(), hospital: hospital(),
  stronghold: stronghold(), foundry: foundry(), sentinel: tower('sentinel', ASCENDANCY), depot: depot(),
  airfield: airfield('airfield', UNION), aerie: airfield('aerie', ASCENDANCY), flak: skyTower('flak', UNION), spire: skyTower('spire', ASCENDANCY),
  battery: tubeTower('battery', UNION), urchin: tubeTower('urchin', ASCENDANCY), dock: dock(), grotto: grotto(),
  shipyard: yard('shipyard', UNION), slipway: yard('slipway', ASCENDANCY),
});
