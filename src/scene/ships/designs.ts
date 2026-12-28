import * as THREE from 'three';
import type { ShipClass } from '../../fleet/system';
import { HullBuilder } from './HullBuilder';
import type { ShipModel } from './HullBuilder';

/** Union livery: pale ceramic armour over graphite structure with signal-orange markings. */
const ARMOUR = 0xb9bcc0;
const PLATE = 0x8f949b;
const FRAME = 0x3d434c;
const DEEP = 0x23272e;
const ORANGE = 0xd9581c;
const PLASMA = 0x5cc8ff;
const WARM = 0xffb469;
const RED = 0xff3a2a;
const GREEN = 0x3dff8a;
const WHITE = 0xdcecff;

const DETAIL = [FRAME, PLATE, FRAME, DEEP, PLATE];

/** Two armoured wedges clamped around a glowing spinal lance, with outrigger drive nacelles. */
function battleship(): ShipModel {
  const b = new HullBuilder(11);
  const core = b.loft([
    { z: -64, w: 8.5, top: 6.5, bottom: -6.5, deck: 0.8, keel: 0.8 }, { z: -30, w: 11, top: 6, bottom: -6, deck: 0.9, keel: 0.9 },
    { z: 40, w: 7.5, top: 4, bottom: -4, deck: 0.9, keel: 0.9 }, { z: 66, w: 2.6, top: 2.2, bottom: -2.2 },
  ], FRAME);
  b.greeble(core, 620, 1.3, DETAIL, (_, n) => Math.abs(n.y) < 0.75);
  // Light escaping from the trench between the armour shells.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) b.strip(s * (11.05 - Math.max(0, i - 3) * 0.55), 0, -30 + i * 8, 0.25, 0.5, 5, WARM, 1.6);
  }

  const upper = b.loft([
    { z: -60, w: 11.5, top: 9.5, bottom: 2.6, deck: 0.62, keel: 0.94, waist: 0.22 },
    { z: -34, w: 15.5, top: 12, bottom: 2.6, deck: 0.55, keel: 0.94, waist: 0.2 },
    { z: 8, w: 14, top: 11, bottom: 2.6, deck: 0.5, keel: 0.94, waist: 0.2 },
    { z: 13, w: 13.6, top: 10.6, bottom: 2.6, deck: 0.5, keel: 0.94, waist: 0.2 },
    { z: 46, w: 8.8, top: 7.6, bottom: 2.2, deck: 0.46, keel: 0.94, waist: 0.2 },
    { z: 78, w: 1.5, top: 3.1, bottom: 1.4, deck: 0.5, keel: 0.9, waist: 0.2 },
  ], (i) => (i === 2 ? ORANGE : ARMOUR));
  b.greeble(upper, 260, 1.15, [PLATE, ARMOUR, ARMOUR, PLATE], (p) => p.z < 60);
  const lower = b.loft([
    { z: -58, w: 11, top: -2.6, bottom: -8.5, deck: 0.94, keel: 0.6, waist: 0.8 },
    { z: -30, w: 14.5, top: -2.6, bottom: -11, deck: 0.94, keel: 0.5, waist: 0.8 },
    { z: 18, w: 11.5, top: -2.6, bottom: -8.8, deck: 0.94, keel: 0.45, waist: 0.8 },
    { z: 23, w: 10.9, top: -2.5, bottom: -8.3, deck: 0.94, keel: 0.45, waist: 0.8 },
    { z: 60, w: 3, top: -1.9, bottom: -4, deck: 0.9, keel: 0.4, waist: 0.8 },
  ], (i) => (i === 2 ? ORANGE : ARMOUR));
  b.greeble(lower, 240, 1.15, [PLATE, ARMOUR, PLATE]);
  // Lance muzzle.
  b.tube(0, 0, 68, 1.7, 1.2, 12, DEEP);
  b.strip(0, 0, 74.3, 1.1, 1.1, 0.6, PLASMA, 7);
  for (const s of [-1, 1]) b.strip(s * 1.75, 0, 63, 0.2, 0.35, 11, PLASMA, 4);

  // Stepped citadel and bridge.
  const deckHouse = b.loft([
    { z: -54, w: 7, top: 15.5, bottom: 9, deck: 0.8, keel: 1 }, { z: -20, w: 7.4, top: 15.5, bottom: 9, deck: 0.72, keel: 1 },
    { z: -9, w: 5, top: 12.4, bottom: 9, deck: 0.7, keel: 1 },
  ], PLATE);
  b.greeble(deckHouse, 170, 1, DETAIL);
  b.box(0, 17.4, -38, 9, 4.4, 20, ARMOUR, 0.82);
  b.box(0, 20.6, -40, 12.5, 2, 7.5, ARMOUR, 0.86);
  b.box(0, 22.2, -41, 6, 1.5, 6, PLATE, 0.7);
  b.strip(0, 20.7, -36.28, 10.4, 0.42, 0.2, WARM, 3.2);
  for (const s of [-1, 1]) {
    b.strip(s * 4.28, 17.4, -38, 0.14, 0.4, 15, WARM, 2.2);
    b.strip(s * 6.05, 20.6, -40, 0.2, 0.4, 5, WARM, 2.6);
    b.antenna(s * 3, 22, -45, 7 + s, FRAME);
    b.tube(s * 5.6, 17.5, -50, 1.5, 1.1, 6, FRAME, true, 10);
  }
  b.antenna(0, 23, -41, 10, FRAME);

  for (const z of [0, 20, 34]) b.turret(0, z === 0 ? 11 : z === 20 ? 9.9 : 8.7, z, z === 34 ? 1.45 : 1.9, ARMOUR, FRAME);
  for (const z of [-22, -4]) b.turret(0, z === -22 ? -10.6 : -9.9, z, 1.6, ARMOUR, FRAME, 0, -1);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) b.turret(s * 11.7, 7.3 - i * 0.12, -30 + i * 9, 0.85, PLATE, FRAME, s * 1.15);

    // Nacelle on a pair of swept pylons.
    const pod = b.loft([
      { z: -76, w: 3.9, top: 4, bottom: -4, deck: 0.7, keel: 0.7 }, { z: -60, w: 4.9, top: 5, bottom: -5, deck: 0.62, keel: 0.62 },
      { z: -56, w: 4.9, top: 5, bottom: -5, deck: 0.62, keel: 0.62 }, { z: -22, w: 4.1, top: 4, bottom: -4, deck: 0.6, keel: 0.6 }, { z: 2, w: 0.9, top: 1, bottom: -1 },
    ], (i) => (i === 1 ? ORANGE : ARMOUR), s * 22);
    b.greeble(pod, 190, 1, [PLATE, FRAME, PLATE], (p) => p.z < -10);
    for (const z of [-58, -36]) {
      const arm = b.loft([{ z: z - 5, w: 6.5, top: 1.1, bottom: -1.1, deck: 0.95, keel: 0.95 }, { z: z + 6, w: 6.5, top: 1.1, bottom: -1.1, deck: 0.95, keel: 0.95 }], FRAME, s * 14);
      b.greeble(arm, 40, 0.8, DETAIL);
    }
    b.strip(s * 26.95, 0, -40, 0.15, 0.35, 22, PLASMA, 3);
    b.engine(s * 22, 0, -77, 3.5, PLASMA, FRAME);
    b.engine(s * 5.4, -1.8, -65.5, 2.9, PLASMA, FRAME);
    b.light(s * 27.2, 0, -20, s < 0 ? RED : GREEN, 4);
    b.light(s * 22, 5.4, -58, WHITE, 3);
  }
  b.engine(0, 4.4, -65.5, 3.1, PLASMA, FRAME);
  b.light(0, 33.5, -41, RED, 4);
  b.light(0, 3.6, 77, WHITE, 3);
  return b.build();
}

/** Layered flight decks: open hangars run the full beam between a lower hull and an armoured roof. */
function carrier(): ShipModel {
  const b = new HullBuilder(23);
  const lower = b.loft([
    { z: -58, w: 22, top: -2, bottom: -11, deck: 0.96, keel: 0.55, waist: 0.75 },
    { z: -20, w: 27, top: -2, bottom: -14, deck: 0.96, keel: 0.5, waist: 0.75 },
    { z: 30, w: 25, top: -2, bottom: -11, deck: 0.96, keel: 0.45, waist: 0.75 },
    { z: 64, w: 14, top: -2, bottom: -5.5, deck: 0.96, keel: 0.4, waist: 0.75 },
  ], ARMOUR);
  b.greeble(lower, 420, 1.3, [PLATE, ARMOUR, PLATE, FRAME, ARMOUR], (_, n) => n.y < 0.7);
  const roof = b.loft([
    { z: -60, w: 18, top: 11, bottom: 5, deck: 0.7, keel: 0.96, waist: 0.35 },
    { z: -30, w: 24, top: 13, bottom: 5, deck: 0.62, keel: 0.96, waist: 0.35 },
    { z: 10, w: 23, top: 12, bottom: 5, deck: 0.6, keel: 0.96, waist: 0.35 },
    { z: 15, w: 22.4, top: 11.6, bottom: 5, deck: 0.6, keel: 0.96, waist: 0.35 },
    { z: 34, w: 17, top: 8.4, bottom: 5, deck: 0.6, keel: 0.96, waist: 0.35 },
  ], (i) => (i === 2 ? ORANGE : ARMOUR));
  b.greeble(roof, 300, 1.25, [PLATE, ARMOUR, ARMOUR, PLATE], (_, n) => n.y > -0.3);

  // Hangar interior: a lit central spine, bulkheads and parked craft.
  b.box(0, 1.5, -14, 12, 7, 86, DEEP);
  for (const s of [-1, 1]) {
    b.strip(s * 6.15, 3.4, -14, 0.2, 0.5, 82, WARM, 3.4);
    b.strip(s * 6.15, -0.8, -14, 0.2, 0.3, 82, PLASMA, 1.8);
    for (let i = 0; i < 8; i++) {
      const z = -52 + i * 11;
      b.box(s * 14, 1.5, z, 16, 7, 1.3, FRAME);
      b.box(s * 21, 1.5, z, 1.6, 7.6, 2.6, i % 2 ? ORANGE : PLATE);
      if (i < 7) {
        b.strip(s * 13, 4.9, z + 5.5, 11, 0.15, 0.6, 0xffd9a8, 2.6);
        b.box(s * 12, -1.2, z + 4, 2, 0.7, 3.6, PLATE, 0.5);
        b.box(s * 17, -1.2, z + 6.5, 2, 0.7, 3.6, PLATE, 0.5);
      }
    }
    // Side sponsons carry the outer drives.
    const pod = b.loft([
      { z: -66, w: 5, top: 5, bottom: -6, deck: 0.7, keel: 0.7 }, { z: -48, w: 6.4, top: 6, bottom: -7, deck: 0.6, keel: 0.6 },
      { z: -44, w: 6.3, top: 5.9, bottom: -6.9, deck: 0.6, keel: 0.6 }, { z: -28, w: 2, top: 1, bottom: -3 },
    ], (i) => (i === 1 ? ORANGE : PLATE), s * 28, -2);
    b.greeble(pod, 170, 1.1, DETAIL);
    b.engine(s * 28, -2.4, -67.5, 4.2, PLASMA, FRAME);
    b.engine(s * 10.5, -6.5, -60, 3.5, PLASMA, FRAME);
    b.light(s * 34.6, -2.5, -46, s < 0 ? RED : GREEN, 4);
    for (let i = 0; i < 4; i++) b.turret(s * 19.5, 10 - i * 0.25, -48 + i * 17, 1, PLATE, FRAME, s * 1.3);
  }

  // Forward flight deck with approach lights.
  for (let i = 0; i < 12; i++) for (const x of [-8, 8]) b.strip(x, -1.9, 32 + i * 2.6, 0.5, 0.16, 1, i % 3 ? PLASMA : 0xffffff, 3);
  for (let i = 0; i < 6; i++) b.box(0, -1.93, 33 + i * 5, 0.8, 0.12, 2.6, WHITE);
  for (const x of [-11.2, 11.2]) b.box(x, -1.85, 46, 0.7, 0.3, 28, ORANGE);
  b.strip(0, 4.2, 33, 25, 0.35, 0.3, WARM, 3);

  // Offset command island.
  b.box(12, 14.6, -26, 7, 6, 18, PLATE, 0.86);
  b.box(12, 19, -27, 5.4, 4, 11, ARMOUR, 0.88);
  b.box(12, 22, -26, 9, 1.8, 6.4, ARMOUR, 0.85);
  b.strip(12, 22.1, -22.85, 7.8, 0.45, 0.2, WARM, 3.4);
  for (const s of [-1, 1]) b.strip(12 + s * 4.35, 22, -26, 0.18, 0.4, 4.4, WARM, 2.8);
  b.strip(12, 18.8, -21.7, 4, 0.35, 0.2, WARM, 2.6);
  b.antenna(12, 22.8, -28, 8, FRAME);
  b.antenna(9.5, 21, -32, 6, FRAME);
  b.add(new THREE.SphereGeometry(2.2, 16, 10), new THREE.Matrix4().makeTranslation(12, 18.4, -37.5), ARMOUR);
  b.box(12, 15, -37.5, 2, 4, 2, FRAME);
  b.engine(0, -7, -60, 3.5, PLASMA, FRAME);
  b.light(12, 31, -28, RED, 4);
  b.light(-13, -2, 63, WHITE, 3);
  b.light(13, -2, 63, WHITE, 3);
  return b.build();
}

/** Forked prow around an exposed energy emitter, with swept radiator wings. */
function cruiser(): ShipModel {
  const b = new HullBuilder(37);
  const body = b.loft([
    { z: -42, w: 7, top: 5, bottom: -5, deck: 0.6, keel: 0.6 }, { z: -20, w: 9.5, top: 7.5, bottom: -6, deck: 0.5, keel: 0.5 },
    { z: -15, w: 9.7, top: 7.5, bottom: -6, deck: 0.5, keel: 0.5 }, { z: 6, w: 10.5, top: 5, bottom: -4.6, deck: 0.6, keel: 0.6 }, { z: 14, w: 9, top: 3, bottom: -3, deck: 0.7, keel: 0.7 },
  ], (i) => (i === 1 ? ORANGE : ARMOUR));
  b.greeble(body, 280, 0.95, [PLATE, ARMOUR, PLATE, ARMOUR]);
  for (const s of [-1, 1]) {
    const prong = b.loft([
      { z: 4, w: 3.4, top: 3.6, bottom: -3.6, deck: 0.6, keel: 0.6 }, { z: 26, w: 3, top: 3, bottom: -3, deck: 0.55, keel: 0.55 },
      { z: 30, w: 2.9, top: 2.9, bottom: -2.9, deck: 0.55, keel: 0.55 }, { z: 50, w: 0.7, top: 0.9, bottom: -1.2 },
    ], (i) => (i === 1 ? ORANGE : ARMOUR), s * 8);
    b.greeble(prong, 130, 0.8, [PLATE, FRAME], (p) => p.z < 42);
    b.strip(s * 5, 0, 22, 0.25, 0.5, 22, PLASMA, 4);

    // Wing: a thin plate swept back from the shoulder, built from three chordwise strips.
    const wing = (x0: number, z0: number, c0: number, x1: number, z1: number, c1: number, y0: number, y1: number, t: number, col: number): void => {
      const g = new THREE.BoxGeometry(1, 1, 1);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const outer = p.getX(i) > 0;
        const x = outer ? x1 : x0;
        const y = (outer ? y1 : y0) + p.getY(i) * t * (outer ? 0.5 : 1);
        const z = (outer ? z1 : z0) + p.getZ(i) * (outer ? c1 : c0);
        p.setXYZ(i, x, y, z);
      }
      b.add(g, new THREE.Matrix4().makeScale(s, 1, 1), col);
    };
    wing(8, -16, 24, 22, -27, 17, 1, -1.5, 2.2, PLATE);
    wing(22, -27, 17, 25, -29.4, 15.5, -1.5, -2.1, 1.15, ORANGE);
    wing(25, -29.4, 15.5, 33, -36, 9, -2.1, -4, 1.05, ARMOUR);
    wing(4, -32, 14, 9, -40, 8, 5, 13, 1.3, PLATE);
    for (let i = 0; i < 5; i++) {
      // Radiator slots glow along the wing.
      const x = 11 + i * 2.4;
      b.strip(s * x, 1.65 - i * 0.62, -20 - i * 1.85, 0.7, 0.3, 11 - i * 0.8, 0xff7a36, 1.9);
    }
    b.tube(s * 13.5, -0.5, -30, 3, 2.4, 18, FRAME);
    b.engine(s * 13.5, -0.5, -40, 3.1, PLASMA, FRAME);
    b.light(s * 33.2, -4, -36, s < 0 ? RED : GREEN, 3.5);
    b.turret(s * 5.4, 5.9, 0, 0.9, ARMOUR, FRAME, s * 0.12);
    b.turret(s * 6, -4.4, -2, 0.8, ARMOUR, FRAME, 0, -1);
  }
  // Emitter suspended in the fork.
  b.tube(0, 0, 16, 2.6, 1.7, 8, FRAME);
  for (const z of [21, 25, 29]) b.add(new THREE.TorusGeometry(2.3, 0.32, 8, 24), new THREE.Matrix4().makeTranslation(0, 0, z), FRAME);
  for (const s of [-1, 1]) b.box(s * 3.9, 0, 25, 2.6, 0.5, 9, FRAME);
  b.addGlow(new THREE.SphereGeometry(1.35, 20, 14), new THREE.Matrix4().makeTranslation(0, 0, 25).multiply(new THREE.Matrix4().makeScale(1, 1, 3.2)), PLASMA, 5);

  b.box(0, 8.2, -16, 6, 2.6, 14, PLATE, 0.8);
  b.box(0, 10.2, -17, 6.6, 1.5, 5, ARMOUR, 0.82);
  b.strip(0, 10.2, -14.75, 5.6, 0.36, 0.2, WARM, 3.2);
  b.turret(0, 5.9, -2.5, 1.35, ARMOUR, FRAME);
  b.antenna(0, 10.8, -20, 6, FRAME);
  b.engine(0, 0, -43.5, 3.7, PLASMA, FRAME);
  b.light(0, 17.6, -20, RED, 3);
  return b.build();
}

function frigate(): ShipModel {
  const b = new HullBuilder(53);
  const body = b.loft([
    { z: -13, w: 3, top: 2.2, bottom: -2.2, deck: 0.6, keel: 0.6 }, { z: -4, w: 3.8, top: 2.8, bottom: -2.4 }, { z: -2, w: 3.8, top: 2.7, bottom: -2.4 },
    { z: 16, w: 0.7, top: 0.7, bottom: -0.8 },
  ], (i) => (i === 1 ? ORANGE : ARMOUR));
  b.greeble(body, 110, 0.55, [PLATE, FRAME, PLATE], (p) => p.z < 9);
  b.box(0, 3.2, -6, 2.2, 1.4, 5, PLATE, 0.8);
  b.strip(0, 3.4, -3.62, 1.6, 0.22, 0.1, WARM, 3);
  for (const s of [-1, 1]) {
    const pod = b.loft([{ z: -15, w: 1.4, top: 1.4, bottom: -1.4 }, { z: 3, w: 0.8, top: 0.8, bottom: -0.8 }], PLATE, s * 5.6, -0.4);
    b.greeble(pod, 26, 0.45, DETAIL);
    b.box(s * 4, -0.2, -8, 2.6, 0.5, 4.5, FRAME);
    b.engine(s * 5.6, -0.4, -15.6, 1.15, PLASMA, FRAME);
    b.light(s * 7.1, -0.4, -6, s < 0 ? RED : GREEN, 2);
  }
  b.turret(0, 2.1, 3.5, 0.6, ARMOUR, FRAME);
  b.engine(0, 0, -13.8, 1.7, PLASMA, FRAME);
  return b.build();
}

export function shipModel(kind: ShipClass): ShipModel {
  return { battleship, carrier, cruiser, frigate }[kind]();
}

/** Strike fighter, about three units long. Its engine glow is merged in so wings draw as one instance batch. */
export function fighterModel(): ShipModel {
  const b = new HullBuilder(71);
  b.loft([{ z: -1.2, w: 0.42, top: 0.36, bottom: -0.3 }, { z: 0.2, w: 0.4, top: 0.42, bottom: -0.3 }, { z: 2, w: 0.08, top: 0.07, bottom: -0.1 }], ARMOUR);
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(1, 0.08, 1);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const outer = p.getX(i) > 0;
      p.setXYZ(i, outer ? 1.7 : 0.3, p.getY(i) * (outer ? 0.5 : 1) - (outer ? 0.25 : 0), (outer ? -0.9 : -0.3) + p.getZ(i) * (outer ? 0.5 : 1.5));
    }
    b.add(g, new THREE.Matrix4().makeScale(s, 1, 1), ORANGE);
    b.box(s * 0.55, 0.02, -0.7, 0.42, 0.42, 1.5, FRAME);
    b.strip(s * 0.55, 0.02, -1.5, 0.34, 0.34, 0.12, PLASMA, 7);
  }
  b.strip(0, 0.4, 0.45, 0.26, 0.12, 0.5, 0x9fdcff, 1.4);
  return b.build();
}

/** Orbital shipyard: a rotating habitat ring around a spindle, with a frigate-sized slip under construction. */
export function stationModel(): { ring: ShipModel; hub: ShipModel } {
  const r = new HullBuilder(83);
  const R = 92;
  const segments = 40;
  for (let i = 0; i < segments; i++) {
    const m = new THREE.Matrix4().makeRotationY((i / segments) * Math.PI * 2);
    const at = (x: number, y: number, z: number): THREE.Matrix4 => m.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    const wide = i % 5 === 0;
    r.add(new THREE.BoxGeometry(wide ? 15 : 10, wide ? 13 : 9, 14.9), at(R, 0, 0), wide ? ORANGE : i % 2 ? ARMOUR : PLATE);
    r.add(new THREE.BoxGeometry(5, 12, 9), at(R, 0, 0), FRAME);
    for (const y of [-2.4, 0, 2.4]) if (!wide) r.addGlow(new THREE.BoxGeometry(0.2, 0.5, 11), at(R + 5.05, y, 0), WARM, y ? 1.7 : 2.6);
    if (!wide) r.addGlow(new THREE.BoxGeometry(0.2, 0.5, 9), at(R - 5.05, 0, 0), PLASMA, 2);
    if (i % 10 === 0) {
      r.add(new THREE.BoxGeometry(R - 12, 4, 5), at(R / 2 + 5, 0, 0), FRAME);
      r.add(new THREE.BoxGeometry(R - 30, 6, 2), at(R / 2 + 2, 0, 0), PLATE);
      r.addGlow(new THREE.BoxGeometry(R - 34, 0.4, 5.2), at(R / 2 + 2, 0, 0), WARM, 1.6);
      const p = new THREE.Vector3(R + 8, 7, 0).applyMatrix4(m);
      r.light(p.x, p.y, p.z, RED, 5);
    }
  }
  const h = new HullBuilder(89);
  h.tube(0, 0, 0, 13, 13, 26, PLATE, true, 20);
  h.tube(0, 34, 0, 9, 5, 42, ARMOUR, true, 16);
  h.tube(0, -36, 0, 5, 10, 46, ARMOUR, true, 16);
  h.tube(0, 14, 0, 15, 15, 3, ORANGE, true, 20);
  h.tube(0, -14, 0, 15, 15, 3, ORANGE, true, 20);
  for (const y of [-9, -4.5, 0, 4.5, 9]) {
    h.addGlow(new THREE.CylinderGeometry(13.08, 13.08, 0.7, 20, 1, true), new THREE.Matrix4().makeTranslation(0, y, 0), WARM, 1.9);
  }
  for (let i = 0; i < 90; i++) {
    const a = hash(i, 1) * Math.PI * 2;
    const y = (hash(i, 2) - 0.5) * 92;
    const rad = Math.abs(y) < 13 ? 13 : 7.5;
    h.box(Math.cos(a) * rad, y, Math.sin(a) * rad, 2 + hash(i, 3) * 3, 2 + hash(i, 4) * 5, 2 + hash(i, 5) * 3, DETAIL[i % DETAIL.length]);
  }
  h.antenna(0, 55, 0, 26, FRAME);
  h.light(0, 82, 0, RED, 6);
  h.light(0, -61, 0, WHITE, 6);
  // Construction slip under the spindle.
  for (const s of [-1, 1]) {
    h.box(s * 17, -66, 0, 3, 3, 92, FRAME);
    for (let i = 0; i < 8; i++) {
      h.box(s * 17, -56, -42 + i * 12, 2, 20, 2, PLATE);
      h.strip(s * 15.3, -66, -42 + i * 12, 0.3, 0.8, 4, WARM, 3);
    }
  }
  for (let i = 0; i < 8; i++) h.box(0, -47, -42 + i * 12, 36, 2, 2, FRAME);
  h.box(0, -46, 0, 5, 5, 92, PLATE);
  return { ring: r.build(), hub: h.build() };
}

const hash = (i: number, k: number): number => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
