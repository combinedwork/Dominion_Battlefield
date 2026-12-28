import type { BuildingKind, UnitKind } from '../../config/definitions';
import { hash2 } from '../../core/noise';
import { Model } from './Model';
import type { Colour } from './Model';

interface Scheme {
  body: Colour;
  dark: Colour;
  paint: Colour;
  light: Colour;
}

const TERRAN: Scheme = { body: [112, 124, 140], dark: [48, 54, 66], paint: [38, 98, 172], light: [90, 205, 255] };
const SYNDICATE: Scheme = { body: [96, 84, 84], dark: [42, 36, 40], paint: [158, 40, 32], light: [255, 96, 48] };
const AMBER: Colour = [255, 178, 60];
const ENERGY: Colour = [70, 190, 255];

export interface UnitArt {
  hull: Model;
  turret?: Model;
  /** Turret pivot above ground, in tile units. */
  turretZ: number;
}

export function unitArt(kind: UnitKind): UnitArt {
  switch (kind) {
    case 'tank': return tank(TERRAN);
    case 'ravager': return ravager(SYNDICATE);
    case 'scout': return buggy(TERRAN, false);
    case 'raider': return buggy(SYNDICATE, true);
    case 'harvester': return { hull: harvester(TERRAN), turretZ: 0 };
  }
}

function tracks(m: Model, s: Scheme, len: number, y: number, w: number, h: number): void {
  for (const side of [-1, 1]) {
    const c = side * y;
    m.profile(
      [[-len / 2 + 0.06, 0], [len / 2 - 0.12, 0], [len / 2, h * 0.55], [len / 2 - 0.05, h], [-len / 2, h], [-len / 2 - 0.03, h * 0.5]],
      c - w / 2, c + w / 2, s.dark,
    );
    for (let i = 0; i < 5; i++) {
      const x = -len / 2 + 0.12 + (i * (len - 0.26)) / 4;
      m.box(x, c + side * (w / 2 + 0.004), 0.07, 0.012, h * 0.18, h * 0.62, [80, 86, 96]);
    }
  }
}

function tank(s: Scheme): UnitArt {
  const hull = new Model();
  tracks(hull, s, 0.98, 0.25, 0.15, 0.17);
  hull.profile([[-0.46, 0.08], [0.4, 0.08], [0.5, 0.17], [0.3, 0.26], [-0.46, 0.26]], -0.19, 0.19, s.body);
  for (const y of [-0.255, 0.255]) {
    hull.box(-0.02, y, 0.9, 0.17, 0.17, 0.215, s.body);
    hull.box(0.1, y, 0.34, 0.13, 0.215, 0.235, s.paint);
    hull.box(-0.44, y, 0.03, 0.1, 0.215, 0.25, s.light, { glow: 1 });
  }
  hull.box(-0.32, 0, 0.2, 0.26, 0.26, 0.295, s.dark);
  for (const x of [-0.38, -0.32, -0.26]) hull.box(x, 0, 0.025, 0.22, 0.295, 0.31, s.body);
  hull.box(0.4, 0.12, 0.03, 0.06, 0.2, 0.225, [235, 245, 255], { glow: 1 });
  hull.box(0.4, -0.12, 0.03, 0.06, 0.2, 0.225, [235, 245, 255], { glow: 1 });

  const t = new Model();
  t.prism([[0.24, -0.1], [0.24, 0.1], [0.08, 0.21], [-0.22, 0.19], [-0.27, 0.1], [-0.27, -0.1], [-0.22, -0.19], [0.08, -0.21]], 0, 0.15, s.body, { top: 0.78, shift: [-0.02, 0] });
  t.box(-0.06, 0, 0.2, 0.16, 0.15, 0.18, s.paint, { top: 0.85 });
  t.box(0.24, 0, 0.12, 0.13, 0.035, 0.125, s.dark);
  for (const y of [-0.035, 0.035]) {
    t.barrel(0.28, 0.68, y, 0.08, 0.022, s.body);
    t.barrel(0.6, 0.7, y, 0.08, 0.03, s.dark);
  }
  t.box(0.42, 0, 0.18, 0.02, 0.07, 0.09, s.light, { glow: 1 });
  t.cylinder(-0.14, 0.1, 0.035, 0.14, 0.2, s.dark, { sides: 8 });
  t.box(-0.14, 0.1, 0.03, 0.03, 0.2, 0.215, s.light, { glow: 1 });
  return { hull, turret: t, turretZ: 0.26 };
}

function ravager(s: Scheme): UnitArt {
  const hull = new Model();
  tracks(hull, s, 1.0, 0.29, 0.17, 0.2);
  hull.profile([[-0.5, 0.1], [0.38, 0.1], [0.56, 0.12], [0.22, 0.3], [-0.42, 0.32]], -0.21, 0.21, s.body);
  for (const y of [-0.3, 0.3]) {
    hull.profile([[-0.52, 0.2], [0.5, 0.2], [0.24, 0.28], [-0.46, 0.28]], y - 0.09, y + 0.09, s.paint);
    hull.prism([[0.3, y - 0.05], [0.62, y], [0.3, y + 0.05]], 0.12, 0.17, s.dark);
  }
  hull.box(-0.4, 0, 0.05, 0.34, 0.32, 0.345, s.light, { glow: 1 });
  const t = new Model();
  t.prism([[0.3, 0], [0.05, 0.22], [-0.28, 0.17], [-0.28, -0.17], [0.05, -0.22]], 0, 0.17, s.body, { top: 0.66, shift: [-0.05, 0] });
  t.prism([[0.05, 0], [-0.08, 0.09], [-0.24, 0], [-0.08, -0.09]], 0.17, 0.2, s.paint);
  t.barrel(0.15, 0.7, 0, 0.09, 0.04, s.dark);
  t.barrel(0.62, 0.74, 0, 0.09, 0.055, s.body);
  t.box(0.4, 0, 0.16, 0.03, 0.12, 0.14, s.light, { glow: 1 });
  return { hull, turret: t, turretZ: 0.31 };
}

function buggy(s: Scheme, spiked: boolean): UnitArt {
  const hull = new Model();
  for (const x of [-0.24, 0.24]) for (const y of [-0.22, 0.22]) {
    hull.wheel(x, y, 0.105, 0.11, s.dark);
    hull.wheel(x, y * 1.02, 0.05, 0.12, s.body);
  }
  hull.profile([[-0.36, 0.1], [0.3, 0.1], [0.42, 0.14], [0.18, 0.22], [-0.34, 0.24]], -0.15, 0.15, s.body);
  hull.profile([[-0.3, 0.2], [0.12, 0.2], [0.02, 0.29], [-0.24, 0.29]], -0.1, 0.1, spiked ? s.paint : s.dark);
  for (const y of [-0.2, 0.2]) hull.box(0, y, 0.62, 0.07, 0.17, 0.215, s.paint);
  if (spiked) for (const y of [-0.12, 0.12]) hull.prism([[0.3, y - 0.04], [0.56, y], [0.3, y + 0.04]], 0.1, 0.15, s.dark);
  hull.box(-0.35, 0, 0.03, 0.22, 0.16, 0.2, s.light, { glow: 1 });
  hull.box(0.36, 0, 0.03, 0.18, 0.14, 0.17, spiked ? s.light : [235, 245, 255], { glow: 1 });
  const t = new Model();
  t.cylinder(-0.02, 0, 0.1, 0, 0.07, s.body, { sides: 8, top: 0.8 });
  for (const y of [-0.075, 0.075]) {
    t.box(0.02, y, 0.18, 0.05, 0.02, 0.08, s.dark);
    t.barrel(0.1, 0.36, y, 0.05, 0.016, s.body);
  }
  t.box(-0.04, 0, 0.07, 0.05, 0.07, 0.09, s.light, { glow: 1 });
  return { hull, turret: t, turretZ: 0.28 };
}

function harvester(s: Scheme): Model {
  const m = new Model();
  tracks(m, s, 1.04, 0.29, 0.17, 0.19);
  m.box(-0.02, 0, 1.0, 0.44, 0.09, 0.22, s.dark);
  // Hopper with exposed energy.
  m.box(-0.2, 0, 0.6, 0.56, 0.2, 0.42, s.body, { top: 1.06 });
  m.box(-0.2, 0, 0.48, 0.42, 0.42, 0.435, s.dark);
  for (const x of [-0.36, -0.2, -0.04]) m.box(x, 0, 0.1, 0.36, 0.435, 0.455, ENERGY, { glow: 1 });
  m.box(-0.2, 0.3, 0.42, 0.03, 0.27, 0.36, s.paint);
  m.box(-0.2, -0.3, 0.42, 0.03, 0.27, 0.36, s.paint);
  // Cab.
  m.profile([[0.12, 0.2], [0.42, 0.2], [0.4, 0.3], [0.3, 0.4], [0.12, 0.4]], -0.17, 0.17, s.body);
  m.box(0.38, 0, 0.03, 0.26, 0.29, 0.34, [170, 225, 255], { glow: 0.8 });
  // Collector.
  m.profile([[0.44, 0.04], [0.66, 0.02], [0.66, 0.06], [0.52, 0.17], [0.44, 0.17]], -0.34, 0.34, [186, 142, 58]);
  for (const y of [-0.28, -0.14, 0, 0.14, 0.28]) m.box(0.69, y, 0.08, 0.04, 0.01, 0.05, s.dark);
  m.box(0.2, 0.1, 0.04, 0.04, 0.4, 0.44, AMBER, { glow: 1 });
  return m;
}

export interface BuildingArt {
  base: Model;
  turret?: Model;
  turretZ: number;
}

/** Building models are centred on their footprint. */
export function buildingArt(kind: BuildingKind): BuildingArt {
  switch (kind) {
    case 'hq': return { base: hq(TERRAN), turretZ: 0 };
    case 'refinery': return { base: refinery(TERRAN), turretZ: 0 };
    case 'factory': return { base: factory(TERRAN), turretZ: 0 };
    case 'stronghold': return { base: stronghold(SYNDICATE), turretZ: 0 };
    case 'turret': return defence(TERRAN);
    case 'sentinel': return defence(SYNDICATE);
  }
}

function slab(m: Model, l: number, w: number, c: Colour): void {
  const k = 0.22;
  const a = l / 2 - 0.08;
  const b = w / 2 - 0.08;
  m.prism([[-a + k, -b], [a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k]], 0, 0.09, c);
}

function hq(s: Scheme): Model {
  const m = new Model();
  slab(m, 3, 3, [74, 80, 92]);
  // Main keep.
  m.prism([[-1.05, -1.1], [0.35, -1.1], [0.6, -0.85], [0.6, 0.6], [0.35, 0.85], [-1.05, 0.85]], 0.09, 0.75, s.body, { top: 0.93 });
  m.prism([[-0.85, -0.9], [0.2, -0.9], [0.4, -0.7], [0.4, 0.4], [0.2, 0.6], [-0.85, 0.6]], 0.75, 1.15, s.body, { top: 0.88 });
  // Lit window bands sit just proud of the walls.
  for (const y of [-0.6, -0.2, 0.2]) m.box(0.585, y, 0.03, 0.26, 0.42, 0.52, s.light, { glow: 1 });
  for (const x of [-0.8, -0.4, 0]) m.box(x, 0.835, 0.26, 0.03, 0.42, 0.52, s.light, { glow: 1 });
  m.box(0.34, -0.15, 0.06, 0.7, 0.88, 0.96, s.light, { glow: 1 });
  m.box(-0.35, 0.53, 0.7, 0.06, 0.88, 0.96, s.light, { glow: 1 });
  m.box(-0.2, 0.86, 0.9, 0.05, 0.6, 0.68, s.paint);
  m.box(0.6, -0.15, 0.05, 1.0, 0.6, 0.68, s.paint);
  // Command tower.
  m.cylinder(-0.35, -0.3, 0.38, 1.12, 1.5, s.dark, { sides: 8, top: 0.86 });
  m.cylinder(-0.35, -0.3, 0.46, 1.5, 1.66, s.body, { sides: 8 });
  m.cylinder(-0.35, -0.3, 0.475, 1.55, 1.61, s.light, { sides: 8, glow: 1 });
  m.cylinder(-0.35, -0.3, 0.4, 1.66, 1.74, s.paint, { sides: 8, top: 0.7 });
  m.cylinder(-0.35, -0.3, 0.03, 1.74, 2.2, s.body, { sides: 6, top: 0.5 });
  m.box(-0.35, -0.3, 0.05, 0.05, 2.2, 2.25, [255, 90, 70], { glow: 1 });
  // Landing pad and stores.
  m.cylinder(1.0, 0.98, 0.42, 0.09, 0.17, s.dark, { sides: 16 });
  m.cylinder(1.0, 0.98, 0.34, 0.17, 0.18, s.light, { sides: 16, glow: 0.7 });
  m.cylinder(1.0, 0.98, 0.3, 0.18, 0.19, [58, 66, 80], { sides: 16 });
  m.box(1.0, 0.98, 0.3, 0.06, 0.19, 0.2, [220, 228, 236]);
  m.box(1.0, -0.95, 0.5, 0.5, 0.09, 0.45, s.body, { top: 0.9 });
  m.box(1.0, -0.95, 0.34, 0.34, 0.45, 0.5, s.dark);
  m.box(-0.75, 1.12, 0.9, 0.28, 0.09, 0.32, s.dark, { top: 0.92 });
  m.box(0.2, 1.12, 0.4, 0.28, 0.09, 0.26, [186, 142, 58]);
  return m;
}

function refinery(s: Scheme): Model {
  const m = new Model();
  slab(m, 3, 2, [74, 80, 92]);
  m.box(-0.75, 0, 1.1, 1.45, 0.09, 0.7, s.body, { top: 0.92 });
  m.box(-0.75, 0, 0.7, 0.95, 0.7, 0.86, s.dark, { top: 0.9 });
  m.box(-0.75, 0.715, 0.8, 0.04, 0.34, 0.44, s.light, { glow: 1 });
  m.box(-0.75, 0.72, 0.95, 0.04, 0.54, 0.62, s.paint);
  // Energy tanks: glowing core between metal collars.
  for (const y of [-0.42, 0.42]) {
    m.cylinder(0.3, y, 0.34, 0.09, 0.3, s.body);
    m.cylinder(0.3, y, 0.29, 0.3, 0.78, ENERGY, { glow: 0.85 });
    m.cylinder(0.3, y, 0.34, 0.5, 0.57, s.dark);
    m.cylinder(0.3, y, 0.35, 0.78, 0.94, s.body, { top: 0.8 });
    m.cylinder(0.3, y, 0.12, 0.94, 1.02, s.dark, { sides: 8 });
  }
  m.barrel(-0.4, 0.2, -0.42, 0.98, 0.05, s.dark);
  m.barrel(-0.4, 0.2, 0.42, 0.98, 0.05, s.dark);
  // Unloading bay.
  m.box(1.05, 0, 0.62, 1.3, 0.09, 0.15, s.dark);
  for (const y of [-0.6, 0.6]) m.box(1.05, y, 0.62, 0.08, 0.15, 0.2, AMBER);
  m.box(0.8, 0, 0.1, 0.5, 0.15, 0.4, s.body);
  m.box(0.86, 0, 0.02, 0.36, 0.22, 0.34, AMBER, { glow: 0.9 });
  m.cylinder(-1.0, -0.4, 0.1, 0.8, 1.3, s.body, { sides: 8, top: 0.8 });
  m.cylinder(-1.0, -0.4, 0.085, 1.3, 1.33, AMBER, { sides: 8, glow: 0.9 });
  return m;
}

function factory(s: Scheme): Model {
  const m = new Model();
  slab(m, 3, 3, [74, 80, 92]);
  // Assembly hall with a barrel-vault roof, running along x.
  m.profile([[-1.2, 0.09], [0.75, 0.09], [0.75, 0.72], [-1.2, 0.72]], -1.05, 0.85, s.body);
  m.loft(
    [[-1.2, -1.05, 0.72], [-1.2, -0.55, 1.02], [-1.2, 0.35, 1.02], [-1.2, 0.85, 0.72]],
    [[0.75, -1.05, 0.72], [0.75, -0.55, 1.02], [0.75, 0.35, 1.02], [0.75, 0.85, 0.72]],
    [98, 110, 126],
  );
  for (const x of [-0.95, -0.35, 0.25]) {
    m.box(x, -0.1, 0.3, 0.7, 1.02, 1.09, s.dark);
    m.box(x, -0.1, 0.18, 0.56, 1.09, 1.1, s.light, { glow: 0.75 });
  }
  // Bay door.
  m.box(0.76, -0.1, 0.06, 1.3, 0.09, 0.68, [186, 142, 58]);
  m.box(0.79, -0.1, 0.04, 1.12, 0.09, 0.6, s.dark);
  for (const z of [0.2, 0.32, 0.44]) m.box(0.815, -0.1, 0.02, 1.04, z, z + 0.05, [70, 78, 92]);
  m.box(0.8, -0.1, 0.05, 1.0, 0.7, 0.75, AMBER, { glow: 1 });
  // Exit ramp with guide lights.
  m.box(1.13, -0.1, 0.62, 1.15, 0.09, 0.11, [58, 64, 76]);
  for (const y of [-0.62, 0.42]) for (const x of [0.95, 1.13, 1.31]) m.box(x, y, 0.08, 0.05, 0.11, 0.14, s.light, { glow: 1 });
  // Side annexe and stacks.
  m.box(-0.45, 1.08, 1.3, 0.42, 0.09, 0.5, s.body, { top: 0.93 });
  m.box(-0.45, 1.285, 0.9, 0.03, 0.28, 0.36, s.light, { glow: 1 });
  m.box(-0.2, 0.86, 1.6, 0.04, 0.56, 0.66, s.paint);
  for (const x of [-1.0, -0.72]) {
    m.cylinder(x, -0.8, 0.11, 0.8, 1.45, s.dark, { sides: 10, top: 0.85 });
    m.cylinder(x, -0.8, 0.09, 1.45, 1.47, AMBER, { sides: 10, glow: 0.8 });
  }
  return m;
}

function stronghold(s: Scheme): Model {
  const m = new Model();
  slab(m, 3, 3, [58, 48, 50]);
  m.prism([[-1.1, -0.7], [-0.7, -1.1], [0.7, -1.1], [1.1, -0.7], [1.1, 0.7], [0.7, 1.1], [-0.7, 1.1], [-1.1, 0.7]], 0.09, 0.6, s.body, { top: 0.8 });
  m.prism([[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]], 0.6, 1.1, s.dark, { top: 0.72 });
  m.box(0, 0, 0.75, 0.75, 1.1, 1.75, s.body, { top: 0.55 });
  m.box(0, 0, 0.44, 0.44, 1.75, 1.82, s.light, { glow: 1 });
  m.box(0, 0, 0.36, 0.36, 1.82, 2.3, s.paint, { top: 0.05 });
  for (const y of [-0.45, 0, 0.45]) m.box(1.0, y, 0.05, 0.12, 0.25, 0.46, s.light, { glow: 1 });
  for (const x of [-0.45, 0, 0.45]) m.box(x, 1.0, 0.12, 0.05, 0.25, 0.46, s.light, { glow: 1 });
  for (const [x, y] of [[-1.1, -1.1], [1.1, -1.1], [1.1, 1.1], [-1.1, 1.1]]) {
    m.box(x, y, 0.42, 0.42, 0.09, 0.5, s.dark, { top: 0.8 });
    m.box(x, y, 0.26, 0.26, 0.5, 1.15, s.paint, { top: 0.05, shift: [-x * 0.14, -y * 0.14] });
  }
  return m;
}

function defence(s: Scheme): BuildingArt {
  const base = new Model();
  base.cylinder(0, 0, 0.44, 0, 0.12, [74, 78, 88], { sides: 8 });
  base.cylinder(0, 0, 0.34, 0.12, 0.42, s.body, { sides: 8, top: 0.72 });
  base.cylinder(0, 0, 0.262, 0.42, 0.46, s.light, { sides: 8, glow: 1 });
  base.cylinder(0, 0, 0.27, 0.46, 0.5, s.dark, { sides: 8 });
  const t = new Model();
  t.prism([[0.2, -0.12], [0.2, 0.12], [-0.08, 0.2], [-0.26, 0.14], [-0.26, -0.14], [-0.08, -0.2]], 0, 0.2, s.body, { top: 0.8 });
  t.box(-0.06, 0, 0.22, 0.18, 0.2, 0.24, s.paint);
  for (const y of [-0.07, 0.07]) {
    t.barrel(0.15, 0.62, y, 0.1, 0.03, s.dark);
    t.barrel(0.56, 0.64, y, 0.1, 0.04, s.body);
  }
  t.box(0.21, 0, 0.03, 0.05, 0.12, 0.16, s.light, { glow: 1 });
  return { base, turret: t, turretZ: 0.5 };
}

/** Irregular tapered boulder cluster filling roughly one tile. */
export function rockModel(seed: number): Model {
  const m = new Model();
  const rnd = (i: number): number => hash2(seed, i, 11);
  const lump = (x: number, y: number, r: number, h: number, k: number): void => {
    const n = 6;
    const poly: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd(k + i) * 0.7) / n) * Math.PI * 2;
      const rr = r * (0.82 + rnd(k + i + 20) * 0.32);
      poly.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
    }
    const tone = 0.88 + rnd(k + 40) * 0.24;
    const c: Colour = [92 * tone, 84 * tone, 88 * tone];
    m.prism(poly, 0, h * 0.55, c, { top: 0.88 });
    m.prism(poly.map(([px, py]) => [x + (px - x) * 0.88, y + (py - y) * 0.88]), h * 0.55, h, c, {
      top: 0.5, shift: [(rnd(k + 50) - 0.5) * 0.2, (rnd(k + 51) - 0.5) * 0.2],
    });
  };
  const tall = 0.4 + rnd(1) * 0.65;
  lump(0, 0, 0.6, tall, 100);
  lump(0.3, 0.22, 0.34, tall * 0.55, 200);
  lump(-0.28, 0.3, 0.3, tall * 0.4, 300);
  return m;
}

/** Cluster of leaning energy shards. */
export function crystalModel(seed: number): Model {
  const m = new Model();
  const rnd = (i: number): number => hash2(seed, i, 23);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd(i) * 0.8;
    const d = i === 0 ? 0 : 0.14 + rnd(i + 10) * 0.18;
    const r = 0.06 + rnd(i + 20) * 0.055;
    const h = (i === 0 ? 0.62 : 0.24) + rnd(i + 30) * 0.26;
    const x = Math.cos(a) * d;
    const y = Math.sin(a) * d;
    const lean = 0.35 * d + 0.03;
    const poly: [number, number][] = [];
    for (let k = 0; k < 5; k++) poly.push([x + Math.cos((k / 5) * 6.283 + a) * r, y + Math.sin((k / 5) * 6.283 + a) * r]);
    const sx = Math.cos(a) * lean;
    const sy = Math.sin(a) * lean;
    const c: Colour = [52 + rnd(i + 40) * 40, 168 + rnd(i + 50) * 40, 255];
    m.prism(poly, 0, h * 0.7, c, { top: 1.15, shift: [sx, sy], glow: 0.42 });
    m.prism(poly.map(([px, py]) => [x + sx + (px - x) * 1.15, y + sy + (py - y) * 1.15]), h * 0.7, h, [150, 228, 255], {
      top: 0.05, shift: [sx * 0.4, sy * 0.4], glow: 0.6,
    });
  }
  return m;
}
