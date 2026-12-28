import * as THREE from 'three';
import { HullBuilder } from './HullBuilder';
import type { ShipModel } from './HullBuilder';

/** Ascendancy livery: oxidised dark plate, blood-red fins and ember light. Shapes are hooked and blade-like. */
const HULL = 0x7a6f70;
const PLATE = 0x575054;
const FRAME = 0x2f2b31;
const DEEP = 0x1c1a1f;
const BLOOD = 0x9c1f1c;
const EMBER = 0xff5a2a;
const DRIVE = 0xff4638;
const PALE = 0xffb08a;
const DETAIL = [FRAME, PLATE, DEEP, FRAME];

/** A vast crescent prow on a narrow spine, with tall dorsal and ventral blades. */
export function dreadnought(): ShipModel {
  const b = new HullBuilder(131);
  const spine = b.loft([
    { z: -74, w: 9, top: 7, bottom: -7, deck: 0.7, keel: 0.7 }, { z: -44, w: 13, top: 11, bottom: -10, deck: 0.45, keel: 0.45 },
    { z: -6, w: 11, top: 9, bottom: -9, deck: 0.4, keel: 0.4 }, { z: 0, w: 10.6, top: 8.6, bottom: -8.6, deck: 0.4, keel: 0.4 },
    { z: 34, w: 15, top: 7, bottom: -7, deck: 0.5, keel: 0.5 }, { z: 58, w: 7, top: 3.4, bottom: -3.4, deck: 0.6, keel: 0.6 },
  ], (i) => (i === 2 ? BLOOD : HULL));
  b.greeble(spine, 460, 1.25, [PLATE, HULL, PLATE, FRAME]);
  for (const s of [-1, 1]) {
    // Crescent arms sweep out and forward in four segments.
    const arm: [number, number, number, number, number][] = [[10, 24, 34, 0, 9], [23, 30, 29, 1, 7.5], [34, 42, 25, 0, 6], [41, 58, 20, -1.5, 4.4], [43, 78, 5, -3, 1.6]];
    for (let i = 0; i < arm.length - 1; i++) {
      const [x0, z0, c0, y0, t] = arm[i];
      const [x1, z1, c1, y1] = arm[i + 1];
      b.plate(s, x0, z0, c0, x1, z1, c1, y0, y1, t, i === 2 ? BLOOD : i % 2 ? PLATE : HULL);
      b.plate(s, x0, z0 - c0 * 0.18, c0 * 0.4, x1, z1 - c1 * 0.18, c1 * 0.4, y0 + t * 0.55, y1 + t * 0.35, 1.8, FRAME);
    }
    for (let i = 0; i < 6; i++) b.strip(s * (15 + i * 3.7), 0.4, 42.5 + i * 2 + (i > 3 ? (i - 3) * 1.5 : 0), 1.9, 1, 0.6, EMBER, 3);
    // Slotted embers down the spine.
    for (let i = 0; i < 9; i++) b.strip(s * (13.2 - Math.abs(i - 2) * 0.28), 0.3, -52 + i * 5.6, 0.5, 2.2, 1.6, EMBER, 2.2);
    b.plate(s, 9, -44, 40, 27, -58, 20, 2, 9, 3, PLATE);
    b.plate(s, 27, -58, 20, 34, -68, 10, 9, 15, 1.5, BLOOD);
    b.plate(s, 9, -46, 34, 24, -60, 17, -2, -9, 2.6, HULL);
    b.engine(s * 9.5, 0, -76, 4, DRIVE, FRAME);
    b.engine(s * 20, 4.5, -68, 2.6, DRIVE, FRAME);
    b.tube(s * 20, 4.5, -58, 3.2, 2.2, 20, FRAME);
    for (let i = 0; i < 3; i++) b.turret(s * 8.2, 8.2 - i * 0.4, -28 + i * 11, 1.05, PLATE, DEEP, s * 0.8);
    b.turret(s * 18, 5, 30, 1.5, HULL, DEEP);
    b.light(s * 43, -3, 79, EMBER, 4);
  }
  // Blades above and below, staggered.
  const blade = (up: number, z: number, root: number, height: number, y: number): void => {
    const g = new THREE.BoxGeometry(2.6, 1, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const tip = p.getY(i) > 0;
      p.setXYZ(i, p.getX(i) * (tip ? 0.25 : 1), tip ? height : 0, (tip ? -root * 0.55 : 0) + p.getZ(i) * (tip ? root * 0.3 : root));
    }
    b.add(g, new THREE.Matrix4().makeTranslation(0, y * up, z).multiply(new THREE.Matrix4().makeScale(1, up, 1)), up > 0 ? BLOOD : PLATE);
  };
  blade(1, -34, 40, 17, 9);
  blade(-1, -40, 36, 15, 8.5);
  blade(1, -8, 18, 7, 8);
  b.box(0, 12, -20, 7, 6, 14, FRAME, 0.7);
  b.strip(0, 13.2, -13.6, 4.6, 0.5, 0.4, PALE, 3.4);
  // Maw: the lance glows between the crescent horns.
  b.tube(0, 0, 60, 3.4, 2.2, 9, DEEP);
  b.strip(0, 0, 64.8, 2, 2, 0.7, EMBER, 7);
  b.engine(0, 5.5, -76, 3.2, DRIVE, FRAME);
  b.engine(0, -5.5, -76, 3.2, DRIVE, FRAME);
  b.light(0, 26, -58, EMBER, 5);
  return b.build();
}

/** Tall and narrow: a hooked vertical hull flanked by two forward claws. */
export function reaver(): ShipModel {
  const b = new HullBuilder(149);
  const hull = b.loft([
    { z: -42, w: 5, top: 7, bottom: -5, deck: 0.7, keel: 0.7 }, { z: -14, w: 6.5, top: 13, bottom: -7, deck: 0.35, keel: 0.5, waist: 0.35 },
    { z: -9, w: 6.5, top: 12.4, bottom: -7, deck: 0.35, keel: 0.5, waist: 0.35 }, { z: 18, w: 5.4, top: 6, bottom: -7, deck: 0.4, keel: 0.4 },
    { z: 46, w: 1, top: -1.6, bottom: -4.4 },
  ], (i) => (i === 1 ? BLOOD : HULL));
  b.greeble(hull, 330, 0.95, [PLATE, HULL, FRAME, PLATE], (p) => p.z < 36);
  for (const s of [-1, 1]) {
    b.plate(s, 5, -14, 26, 17, -8, 20, 0, 0, 3, PLATE);
    b.plate(s, 17, -8, 20, 23, 8, 18, 0, -1, 2.6, HULL);
    b.plate(s, 23, 8, 18, 19, 34, 4, -1, -2, 2.4, BLOOD);
    b.plate(s, 5, -30, 18, 15, -40, 8, 5, 15, 1.6, BLOOD);
    for (let i = 0; i < 5; i++) b.strip(s * (6.1 + i * 2.5), 1.6, -10 + i, 1.1, 0.4, 5, EMBER, 2.4);
    b.tube(s * 9.5, -1, -32, 2.8, 2, 18, FRAME);
    b.engine(s * 9.5, -1, -42, 2.8, DRIVE, FRAME);
    b.light(s * 19, -2, 36, EMBER, 3);
    b.turret(s * 18.5, 1.6, 6, 0.95, PLATE, DEEP);
  }
  b.plate(1, 0, -22, 26, 0.6, -36, 10, 12, 21, 2, BLOOD);
  b.box(0, 13, -4, 4, 3, 8, FRAME, 0.7);
  b.strip(0, 13.4, -0.1, 2.8, 0.4, 0.3, PALE, 3.4);
  b.strip(0, -3, 46.4, 1, 1, 0.8, EMBER, 6);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.strip(s * (6.45 - i * 0.2), -1, -28 + i * 8, 0.3, 1.6, 1.1, EMBER, 2);
  b.engine(0, 2, -43.5, 3.2, DRIVE, FRAME);
  return b.build();
}

/** Three-pronged escort. */
export function raider(): ShipModel {
  const b = new HullBuilder(163);
  const hull = b.loft([
    { z: -14, w: 2.4, top: 2.2, bottom: -1.8 }, { z: -2, w: 3.2, top: 2.8, bottom: -2.2, deck: 0.4 }, { z: 0.5, w: 3, top: 2.6, bottom: -2.1, deck: 0.4 }, { z: 15, w: 0.6, top: 0.7, bottom: -0.6 },
  ], (i) => (i === 1 ? BLOOD : HULL));
  b.greeble(hull, 80, 0.5, DETAIL, (p) => p.z < 8);
  for (const s of [-1, 1]) {
    b.plate(s, 2.4, -6, 11, 7.6, -6, 9, 0, -0.8, 1.2, PLATE);
    b.plate(s, 7.6, -6, 9, 9.4, 8, 5, -0.8, -1.4, 1.1, HULL);
    b.plate(s, 9.4, 8, 5, 8, 17, 1, -1.4, -1.8, 0.9, BLOOD);
    b.strip(s * 5, 0.5, -3, 3, 0.25, 0.6, EMBER, 2.6);
    b.engine(s * 5.2, -0.5, -12, 1.15, DRIVE, FRAME);
    b.tube(s * 5.2, -0.5, -8, 1.2, 0.9, 8, FRAME);
  }
  b.plate(1, 0, -8, 9, 0.3, -13, 4, 2.2, 6, 0.8, BLOOD);
  b.strip(0, 2.7, 1.2, 1.2, 0.25, 0.9, PALE, 2.8);
  b.engine(0, 0, -14.8, 1.6, DRIVE, FRAME);
  b.light(0, 5.6, -13, EMBER, 2);
  return b.build();
}

export function hostileFighter(): ShipModel {
  const b = new HullBuilder(179);
  b.loft([{ z: -1.1, w: 0.36, top: 0.34, bottom: -0.3 }, { z: 0.3, w: 0.34, top: 0.36, bottom: -0.26 }, { z: 1.3, w: 0.1, top: 0.1, bottom: -0.1 }], HULL);
  for (const s of [-1, 1]) {
    b.plate(s, 0.3, -0.4, 1.2, 1.3, -0.3, 1, 0, 0.3, 0.12, PLATE);
    b.plate(s, 1.3, -0.3, 1, 1.45, 1.4, 0.3, 0.3, 0.05, 0.12, BLOOD);
    b.strip(s * 0.4, 0, -1.2, 0.3, 0.3, 0.14, DRIVE, 6);
  }
  return b.build();
}
