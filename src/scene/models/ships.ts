import * as THREE from 'three';
import { ModelBuilder } from './ModelBuilder';
import { ASCENDANCY, UNION } from './vehicles';
import type { Design, Part } from './vehicles';

type Livery = typeof UNION;
const GLASS = 0x10161d;
const DECK = 0x5a6064;
const RUST = 0x4a352c;

/** Ships float with their waterline at height zero, so hulls reach below it. */
interface Hull { length: number; beam: number; deck: number; sheer?: number }

/** Hull with a raked bow and a band of colour along the waterline. */
function hull(b: ModelBuilder, { length: l, beam, deck, sheer = 1.2 }: Hull, c: Livery): void {
  const w = beam / 2;
  const at = (z: number, k: number, rise = 0) => ({ z: z * l, w: w * k, top: deck + rise, bottom: -2.4, deck: 0.94, keel: 0.45, waist: 0.8 });
  b.loft([at(-0.5, 0.72), at(-0.42, 0.9), at(-0.15, 1), at(0.14, 1), at(0.32, 0.74, sheer * 0.35), at(0.42, 0.42, sheer * 0.75), { ...at(0.475, 0.16, sheer * 0.95), bottom: -0.6 }, { ...at(0.53, 0.02, sheer * 1.1), bottom: deck * 0.75 }], (i) => (i > 3 ? c.light : c.hull));
  // Boot stripe, a touch wider than the hull at the waterline.
  const line = (z: number, k: number) => ({ z: z * l, w: w * k * 0.93, top: 0.55, bottom: -0.5, deck: 1, keel: 0.95 });
  b.loft([line(-0.503, 0.74), line(-0.42, 0.92), line(-0.15, 1.02), line(0.14, 1.02), line(0.32, 0.75), line(0.425, 0.38), line(0.47, 0.05)], c.mark);
  b.box(0, deck + 0.05, -l * 0.17, beam * 0.86, 0.12, l * 0.6, DECK);
  for (const s of [-1, 1]) {
    b.strip(s * w * 0.9, deck + 0.5, l * 0.1, 0.2, 0.2, 0.3, s > 0 ? 0x40ff80 : 0xff4030, 4);
    for (let i = 0; i < l / 4; i++) b.strip(s * w * 0.985, deck * 0.62, -l * 0.3 + i * 2.1, 0.1, 0.24, 0.32, 0xffd9a0, 1.8);
  }
}

/** Stepped block of cabins with a bridge at the front and glass right round it. */
function tower(b: ModelBuilder, z: number, y: number, w: number, l: number, storeys: number, c: Livery): number {
  let top = y;
  for (let i = 0; i < storeys; i++) {
    const k = 1 - i * 0.17;
    const r = b.loft([{ z: z - (l / 2) * k, w: (w / 2) * k * 0.86, top: top + 1.9, bottom: top, deck: 0.88, keel: 1 }, { z: z - l * 0.3 * k, w: (w / 2) * k, top: top + 2, bottom: top, deck: 0.88, keel: 1 },
      { z: z + l * 0.3 * k, w: (w / 2) * k, top: top + 2, bottom: top, deck: 0.88, keel: 1 }, { z: z + (l / 2) * k, w: (w / 2) * k * 0.7, top: top + 1.7, bottom: top, deck: 0.88, keel: 1 }], i % 2 ? c.hull : c.light);
    b.greeble(r, 10, 0.3, [c.hull, c.dark], (_, n) => Math.abs(n.y) < 0.6);
    top += 1.9;
  }
  const k = 1 - (storeys - 1) * 0.17;
  b.box(0, top - 0.55, z + l * 0.2 * k, w * k * 0.98, 0.6, l * 0.52 * k, GLASS);
  b.strip(0, top - 0.55, z + l * 0.465 * k, w * k * 0.55, 0.26, 0.08, c.glow, 1.5);
  return top;
}

function mast(b: ModelBuilder, y: number, z: number, h: number, c: Livery): void {
  for (const s of [-1, 1]) b.tube(s * 0.4, y + h * 0.42, z, 0.17, 0.09, h * 0.84, c.dark, true, 6);
  b.box(0, y + h * 0.55, z, 2.6, 0.14, 0.2, c.dark);
  b.box(0, y + h * 0.78, z + 0.15, 1.9, 0.75, 0.16, c.light);
  b.antenna(0, y + h * 0.8, z, h * 0.5, c.dark);
  b.strip(0, y + h * 0.88, z, 0.25, 0.25, 0.25, 0xff4030, 4);
}

function funnel(b: ModelBuilder, y: number, z: number, r: number, h: number, c: Livery): void {
  b.tube(0, y + h / 2, z, r * 1.15, r * 0.9, h, c.hull, true, 12);
  b.tube(0, y + h * 0.72, z, r * 1.06, r * 1.0, h * 0.2, c.mark, true, 12);
  b.tube(0, y + h + 0.05, z, r * 0.8, r * 0.8, 0.12, 0x101214, true, 12);
}

/** Gun house with one or more barrels, on a pivot of its own. */
function gun(seed: number, y: number, z: number, size: number, barrels: number, raise: number, c: Livery, aft = false): Part {
  const b = new ModelBuilder(seed, 9);
  b.tube(0, -0.3 * size, 0, 1.15 * size, 1.15 * size, 0.8 * size, c.dark, true, 14);
  b.loft([
    { z: -1.35 * size, w: 0.85 * size, top: 1.25 * size, bottom: 0.1 * size, deck: 0.8, keel: 1 }, { z: -0.7 * size, w: 1.2 * size, top: 1.45 * size, bottom: 0, deck: 0.8, keel: 1 },
    { z: 0.7 * size, w: 1.1 * size, top: 1.3 * size, bottom: 0, deck: 0.8, keel: 1 }, { z: 1.5 * size, w: 0.7 * size, top: 0.85 * size, bottom: 0.15 * size, deck: 0.8, keel: 1 },
  ], (i) => (i === 0 ? c.mark : c.light));
  for (let i = 0; i < barrels; i++) {
    const m = new THREE.Matrix4().makeTranslation((i - (barrels - 1) / 2) * 0.62 * size, 0.72 * size, 0.9 * size).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2 - raise));
    b.add(new THREE.CylinderGeometry(0.11 * size, 0.17 * size, 3.4 * size, 8).translate(0, 1.7 * size, 0), m, c.dark);
    b.add(new THREE.CylinderGeometry(0.17 * size, 0.17 * size, 0.4 * size, 8).translate(0, 3.3 * size, 0), m, c.hull);
  }
  return { model: b.build(), motion: 'turret', pivot: new THREE.Vector3(0, y, z), aft };
}

const ship = (b: ModelBuilder, guns: Part[], muzzle: [number, number, number], height: number): Design => ({
  parts: [{ model: b.build(), motion: 'body', pivot: new THREE.Vector3() }, ...guns], muzzle: new THREE.Vector3(...muzzle), height,
});

function cutter(): Design {
  const c = UNION;
  const b = new ModelBuilder(81, 9);
  hull(b, { length: 13, beam: 4, deck: 1.5, sheer: 0.9 }, c);
  const top = tower(b, -0.6, 1.5, 2.6, 4.4, 1, c);
  mast(b, top, -1.2, 3.4, c);
  for (const s of [-1, 1]) b.tube(s * 0.9, 1.9, -4.6, 0.4, 0.35, 2, c.dark, false, 8);
  return ship(b, [gun(181, 1.75, 3.2, 0.62, 2, 0.2, c)], [0, 0.8, 2.6], 7);
}

function destroyer(): Design {
  const c = UNION;
  const b = new ModelBuilder(82, 11);
  hull(b, { length: 25, beam: 5.6, deck: 2, sheer: 1.6 }, c);
  const top = tower(b, 1.6, 2, 4.2, 6.6, 2, c);
  mast(b, top, 0.4, 5, c);
  funnel(b, 2, -3.6, 1.05, 3.4, c);
  // Depth charge racks at the stern.
  for (const s of [-1, 1]) {
    b.box(s * 1.3, 2.5, -10.6, 0.9, 0.2, 3, c.dark);
    for (let i = 0; i < 4; i++) b.wheel(s * 1.3, 2.95, -11.7 + i * 0.75, 0.36, 0.95, c.mark, 10);
  }
  return ship(b, [gun(182, 2.4, 7, 0.95, 2, 0.15, c), gun(183, 2.3, -7.6, 0.85, 2, 0.15, c, true)], [0, 1, 4.2], 11);
}

function cruiser(): Design {
  const c = UNION;
  const b = new ModelBuilder(83, 12);
  hull(b, { length: 31, beam: 7, deck: 2.4, sheer: 1.7 }, c);
  const top = tower(b, 3, 2.4, 5.4, 8.6, 2, c);
  mast(b, top, 1.6, 5.4, c);
  // Four flat radar faces, which is what the ship is for.
  for (const s of [-1, 1]) b.strip(s * 2.32, 5.1, 4, 0.1, 1.1, 1.3, c.glow, 0.9);
  funnel(b, 2.4, -3.4, 1.3, 3.4, c);
  // Rows of launch cells behind the funnel.
  for (const [z, n] of [[-7.2, 4]] as const) {
    b.box(0, 2.75, z, 4, 0.6, n * 1.25 + 0.4, c.dark);
    for (let i = 0; i < n; i++) for (const x of [-1.35, -0.45, 0.45, 1.35]) b.box(x, 3.1, z + (i - (n - 1) / 2) * 1.25, 0.7, 0.12, 1, (i + Math.round(x)) % 2 ? c.light : c.mark);
  }
  b.box(0, 2.55, -12.6, 4.8, 0.1, 4.4, 0x3b4146);
  b.add(new THREE.RingGeometry(1.4, 1.65, 24).rotateX(-Math.PI / 2), new THREE.Matrix4().makeTranslation(0, 2.64, -12.6), 0xe8ecec);
  // The launcher that swings round to face its target.
  const t = new ModelBuilder(184, 9);
  t.box(0, 0.6, 0, 1, 1.2, 1.2, c.hull);
  for (const s of [-1, 1]) for (const y of [0.9, 1.65]) {
    t.box(s * 0.85, y, 0.3, 0.68, 0.68, 3, c.light);
    t.strip(s * 0.85, y, 1.82, 0.46, 0.46, 0.05, c.glow, 1.4);
  }
  return ship(b, [{ model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, 2.7, 9.6) }], [0, 1.4, 2], 13);
}

function battleship(): Design {
  const c = UNION;
  const b = new ModelBuilder(84, 14);
  hull(b, { length: 42, beam: 9.6, deck: 3, sheer: 2 }, c);
  b.box(0, 3.5, 1.6, 6.6, 1.2, 24, c.hull, 0.96);
  const top = tower(b, 1.6, 4, 5.8, 8, 3, c);
  mast(b, top, 0.4, 6.4, c);
  funnel(b, 4, -5, 1.7, 4.6, c);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    b.tube(s * 3.9, 3.7, -5.4 + i * 3.6, 0.6, 0.5, 1.2, c.light, true, 8);
    b.wheel(s * 4.5, 4, -5.4 + i * 3.6, 0.1, 1.6, c.dark, 6);
  }
  for (const s of [-1, 1]) b.box(s * 3.4, 3.8, -8.8, 1.1, 0.8, 3.6, c.mark, 0.7);
  return ship(b, [gun(185, 3.5, 13.8, 1.45, 3, 0.35, c), gun(186, 5, 8.4, 1.45, 3, 0.35, c), gun(187, 3.6, -13, 1.45, 3, 0.35, c, true)], [0, 3, 5.6], 18);
}

function barge(): Design {
  const c = UNION;
  const b = new ModelBuilder(85, 9);
  hull(b, { length: 14, beam: 6, deck: 1.6, sheer: 0.5 }, c);
  b.box(0, 2.3, -0.4, 4.6, 1.5, 6.4, 0xb9802f, 0.94);
  b.strip(0, 3.08, -0.4, 3.6, 0.1, 5.2, 0x3fe0bb, 1.3);
  tower(b, -5, 1.6, 3, 2.6, 1, c);
  for (const s of [-1, 1]) b.box(s * 1.9, 2, 6, 0.32, 0.4, 4.4, c.mark);
  b.wheel(0, 1.4, 8, 0.8, 4.2, c.dark, 10);
  for (let i = 0; i < 7; i++) b.wheel(-1.8 + i * 0.6, 1.4, 8, 1.05, 0.13, 0x9aa0a4, 7);
  return ship(b, [], [0, 2, 0], 5);
}

/** Patches, rails and mining scrap that every Ascendancy hull wears. */
function scrap(b: ModelBuilder, l: number, w: number, deck: number, c: Livery, n: number): void {
  for (let i = 0; i < n; i++) {
    const s = i % 2 ? 1 : -1;
    const z = -l * 0.38 + (i / n) * l * 0.62;
    b.box(s * w * 0.49, deck * 0.7, z, 0.24, 1.3 + (i % 3) * 0.4, 1.7 + (i % 4) * 0.5, [RUST, c.mark, c.light][i % 3]);
    if (i % 3 === 0) b.add(new THREE.ConeGeometry(0.3, 1.7, 5), new THREE.Matrix4().makeTranslation(s * w * 0.46, deck + 0.7, z), c.mark);
  }
  // Painted eyes at the bow.
  for (const s of [-1, 1]) b.strip(s * w * 0.27, deck * 0.95, l * 0.37, 0.45, 0.42, 0.7, c.glow, 3.4);
}

function skiff(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(86, 9);
  hull(b, { length: 11.5, beam: 3.4, deck: 1.3, sheer: 1.3 }, c);
  scrap(b, 11.5, 3.4, 1.3, c, 7);
  b.box(0, 2.1, -1.8, 1.9, 1.5, 2.4, c.light, 0.7);
  b.strip(0, 2.35, -0.55, 1.1, 0.24, 0.1, c.glow, 2.6);
  b.tube(0, 2.4, -4.4, 0.5, 0.35, 2.4, c.dark, true, 7);
  return ship(b, [gun(188, 1.5, 1.8, 0.56, 2, 0.2, c)], [0, 0.7, 2.4], 5);
}

function corsair(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(87, 11);
  hull(b, { length: 24, beam: 6.4, deck: 2.2, sheer: 2 }, c);
  scrap(b, 24, 6.4, 2.2, c, 13);
  // Ore holds, still with their ribs.
  for (let i = 0; i < 4; i++) b.box(0, 2.9, -1.4 + i * 1.9, 4.4, 1.4, 0.4, c.dark);
  b.box(0, 2.7, 1.4, 3.6, 0.8, 7, RUST);
  const top = tower(b, -6, 2.2, 4.4, 4.6, 2, c);
  mast(b, top, -6.6, 4.4, c);
  for (const s of [-1, 1]) b.tube(s * 1.6, 4, -9.6, 0.6, 0.4, 3.6, c.dark, true, 7);
  return ship(b, [gun(189, 2.6, 7.2, 1, 2, 0.15, c)], [0, 1, 4.4], 11);
}

function bombard(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(88, 11);
  hull(b, { length: 23, beam: 8.6, deck: 1.9, sheer: 0.9 }, c);
  scrap(b, 23, 8.6, 1.9, c, 11);
  tower(b, -7.8, 1.9, 5, 3.6, 2, c);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) b.tube(s * 3.1, 2.7, -3 + i * 2.4, 0.8, 0.8, 1.6, i % 2 ? c.mark : RUST, true, 9);
  const t = new ModelBuilder(190, 9);
  t.tube(0, 0.2, 0, 2.5, 2.3, 0.8, c.dark, true, 12);
  const m = new THREE.Matrix4().makeTranslation(0, 1.1, -1.1).multiply(new THREE.Matrix4().makeRotationX(0.75));
  t.add(new THREE.CylinderGeometry(1.05, 1.35, 6, 12, 1).translate(0, 2.2, 0), m, c.hull);
  t.add(new THREE.CylinderGeometry(1.3, 1.3, 0.8, 12).translate(0, 5, 0), m, c.mark);
  t.addGlow(new THREE.CircleGeometry(0.85, 12).rotateX(-Math.PI / 2).translate(0, 5.42, 0), m, c.glow, 2);
  for (const s of [-1, 1]) t.box(s * 1.6, 1.2, 0, 0.5, 2.4, 2.4, c.light, 0.6);
  return ship(b, [{ model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, 2.1, 3.2) }], [0, 4.9, 3], 9);
}

/** Fifty metres of refinery, with chimneys alight and a lance taken from a mine. */
function leviathan(): Design {
  const c = ASCENDANCY;
  const b = new ModelBuilder(89, 16);
  hull(b, { length: 50, beam: 14, deck: 4.4, sheer: 2.4 }, c);
  scrap(b, 50, 14, 4.4, c, 25);
  const plant = b.loft([
    { z: -19, w: 4.6, top: 8.4, bottom: 4.2, deck: 0.9, keel: 1 }, { z: -15, w: 5.4, top: 10.4, bottom: 4.2, deck: 0.8, keel: 1 },
    { z: -3, w: 5.4, top: 10, bottom: 4.2, deck: 0.8, keel: 1 }, { z: 2, w: 4.6, top: 7, bottom: 4.2, deck: 0.9, keel: 1 },
  ], (i) => (i === 1 ? c.hull : c.light));
  b.greeble(plant, 110, 0.9, [c.dark, c.hull, c.mark]);
  for (const [x, z, h] of [[-2.6, -14, 12], [2.6, -14, 10], [-2.6, -8, 10], [2.6, -8, 13]]) {
    b.tube(x, 9 + h / 2, z, 1.3, 0.9, h, c.dark, true, 9);
    b.tube(x, 9 + h * 0.8, z, 1.15, 1.1, 0.9, c.mark, true, 9);
    b.strip(x, 9 + h + 0.1, z, 1, 0.5, 1, c.glow, 4);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) b.add(new THREE.SphereGeometry(1.9, 12, 8), new THREE.Matrix4().makeTranslation(s * 4.6, 5.6, 5 - i * 0.2 + (i - 1) * 4), i % 2 ? RUST : c.light);
    for (let i = 0; i < 8; i++) b.strip(s * 5.3, 7.4, -16 + i * 2, 0.35, 1, 0.8, c.glow, 1.7);
  }
  tower(b, -20.6, 8, 6, 3.6, 2, c);
  const t = new ModelBuilder(191, 12);
  t.tube(0, 0.6, 0, 3, 2.6, 2, c.dark, true, 12);
  t.add(new THREE.SphereGeometry(2.2, 14, 10), new THREE.Matrix4().makeTranslation(0, 2.4, 0), c.hull);
  t.tube(0, 2.6, 4, 1.4, 0.9, 6.4, c.light);
  t.tube(0, 2.6, 8.2, 0.9, 0.7, 3, c.dark);
  t.tube(0, 2.6, 9.8, 1.2, 0.95, 0.9, c.mark);
  t.strip(0, 2.6, 10.35, 0.8, 0.8, 0.1, c.glow, 6);
  for (const s of [-1, 1]) t.strip(s * 1.15, 2.6, 4, 0.14, 0.4, 4.4, c.glow, 3);
  return ship(b, [{ model: t.build(), motion: 'turret', pivot: new THREE.Vector3(0, 5, 13) }], [0, 2.6, 10.4], 22);
}

export const createShips = () => ({
  barge: barge(), cutter: cutter(), destroyer: destroyer(), cruiser: cruiser(), battleship: battleship(),
  skiff: skiff(), corsair: corsair(), bombard: bombard(), leviathan: leviathan(),
});
