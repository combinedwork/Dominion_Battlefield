/** Static content of the first star system. One unit is roughly 10 metres. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type BodyType = 'terran' | 'moon' | 'gas' | 'volcanic';

export interface BodyDef {
  name: string;
  type: BodyType;
  description: string;
  radius: number;
  position: Vec3;
  /** Radians per second. */
  spin: number;
  rings?: boolean;
}

export const SYSTEM_NAME = 'Caldera Reach';
export const STAR = { name: 'Sorrel', position: { x: 34000, y: 9000, z: 21000 }, radius: 2600 };

export const BODIES: BodyDef[] = [
  { name: 'Aurelia', type: 'terran', description: 'Ocean world and seat of the Union', radius: 1400, position: { x: 0, y: 0, z: 0 }, spin: 0.0035 },
  { name: 'Tessel', type: 'moon', description: 'Airless moon of Aurelia', radius: 330, position: { x: -2900, y: 420, z: -3100 }, spin: 0.002 },
  { name: 'Ossian', type: 'gas', description: 'Ringed gas giant', radius: 3000, position: { x: -9500, y: 900, z: -14500 }, spin: 0.006, rings: true },
  { name: 'Cinder', type: 'volcanic', description: 'Volcanic inner world', radius: 820, position: { x: 12500, y: 700, z: -9000 }, spin: 0.003 },
];

/** Worlds that fleets are stationed at and fight over, with the radius of the patrol orbit. */
export const THEATRES = [
  { body: BODIES[0], orbit: 2350 },
  { body: BODIES[2], orbit: 4700 },
  { body: BODIES[3], orbit: 1750 },
];

/** The contested world closest to a point. */
export function nearestTheatre(p: Vec3): (typeof THEATRES)[number] {
  const d = (b: BodyDef): number => Math.hypot(p.x - b.position.x, p.y - b.position.y, p.z - b.position.z);
  return THEATRES.reduce((a, b) => (d(b.body) < d(a.body) ? b : a));
}

export type Owner = 'union' | 'ascendancy';
export type ShipClass = 'battleship' | 'carrier' | 'cruiser' | 'frigate' | 'dreadnought' | 'reaver' | 'raider';
export type WeaponKind = 'lance' | 'laser' | 'plasma' | 'flak';

export interface WeaponDef {
  kind: WeaponKind;
  damage: number;
  /** Seconds between shots. */
  cooldown: number;
  range: number;
  /** Half-angle off the bow in radians; omitted for turrets that fire all round. */
  arc?: number;
  /** Hull positions the weapon fires from, used in turn. */
  mounts: [x: number, y: number, z: number][];
}

export interface ShipDef {
  name: string;
  label: string;
  role: string;
  length: number;
  /** Half extents of the hull: right, up, forward. */
  half: Vec3;
  hull: number;
  shield: number;
  /** Units per second, units per second squared, radians per second. */
  speed: number;
  acceleration: number;
  turn: number;
  /** Distance kept from an attack target. */
  standoff: number;
  /** Circles its target instead of holding its bow on it. */
  circles?: boolean;
  weapons: WeaponDef[];
}

export const SHIPS: Record<ShipClass, ShipDef> = {
  battleship: {
    name: 'Bastion-class Battleship', label: 'Battleship', role: 'Line combat and spinal lance',
    length: 156, half: { x: 26, y: 23, z: 78 }, hull: 8400, shield: 5200, speed: 24, acceleration: 6, turn: 0.13, standoff: 400,
    weapons: [
      { kind: 'lance', damage: 570, cooldown: 9, range: 640, arc: 0.22, mounts: [[0, 0, 75]] },
      { kind: 'plasma', damage: 37, cooldown: 0.62, range: 540, mounts: [[0, 14, 6], [0, 13, 26], [0, 11, 40], [11.7, 9, -20], [-11.7, 9, -20], [0, -13, -10]] },
      { kind: 'flak', damage: 10, cooldown: 0.3, range: 240, mounts: [[13, 6, -30], [-13, 6, -30], [12, 6, 6], [-12, 6, 6]] },
    ],
  },
  carrier: {
    name: 'Meridian-class Carrier', label: 'Carrier', role: 'Launches and recovers strike wings',
    length: 136, half: { x: 34, y: 18, z: 68 }, hull: 6800, shield: 6100, speed: 21, acceleration: 5, turn: 0.12, standoff: 440,
    weapons: [
      { kind: 'plasma', damage: 28, cooldown: 1.1, range: 500, mounts: [[19.5, 12, -48], [-19.5, 12, -48], [19.5, 11, 0], [-19.5, 11, 0]] },
      { kind: 'flak', damage: 10, cooldown: 0.22, range: 270, mounts: [[27, -2, -20], [-27, -2, -20], [25, -2, 28], [-25, -2, 28]] },
    ],
  },
  cruiser: {
    name: 'Vesper-class Cruiser', label: 'Cruiser', role: 'Fast pursuit and energy projection',
    length: 100, half: { x: 33, y: 13, z: 50 }, hull: 3900, shield: 3300, speed: 36, acceleration: 11, turn: 0.27, standoff: 330,
    weapons: [
      { kind: 'laser', damage: 204, cooldown: 4.6, range: 560, arc: 0.7, mounts: [[0, 0, 32]] },
      { kind: 'plasma', damage: 22, cooldown: 0.7, range: 470, mounts: [[5.4, 7, 2], [-5.4, 7, 2], [0, 8, 0]] },
      { kind: 'flak', damage: 9, cooldown: 0.45, range: 210, mounts: [[6, -5, -2], [-6, -5, -2]] },
    ],
  },
  frigate: {
    name: 'Pike-class Frigate', label: 'Frigate', role: 'Escort screen',
    length: 32, half: { x: 7, y: 5, z: 16 }, hull: 900, shield: 600, speed: 50, acceleration: 20, turn: 0.65, standoff: 220, circles: true,
    weapons: [
      { kind: 'laser', damage: 37, cooldown: 2.1, range: 380, mounts: [[0, 3, 5]] },
      { kind: 'flak', damage: 9, cooldown: 0.4, range: 220, mounts: [[5.6, 1, -6], [-5.6, 1, -6]] },
    ],
  },
  dreadnought: {
    name: 'Scythe Dreadnought', label: 'Dreadnought', role: 'Ascendancy command ship',
    length: 160, half: { x: 44, y: 24, z: 80 }, hull: 11500, shield: 5200, speed: 21, acceleration: 5, turn: 0.12, standoff: 400,
    weapons: [
      { kind: 'lance', damage: 540, cooldown: 8.5, range: 640, arc: 0.24, mounts: [[0, 0, 62]] },
      { kind: 'plasma', damage: 37, cooldown: 0.55, range: 540, mounts: [[0, 12, 0], [18, 5, 30], [-18, 5, 30], [0, -12, 0], [13, 8, -30], [-13, 8, -30]] },
      { kind: 'flak', damage: 9, cooldown: 0.3, range: 240, mounts: [[14, 0, -20], [-14, 0, -20], [30, 0, 40], [-30, 0, 40]] },
    ],
  },
  reaver: {
    name: 'Reaver Cruiser', label: 'Reaver', role: 'Ascendancy strike cruiser',
    length: 92, half: { x: 24, y: 21, z: 46 }, hull: 4700, shield: 2700, speed: 34, acceleration: 10, turn: 0.26, standoff: 320,
    weapons: [
      { kind: 'laser', damage: 198, cooldown: 4.8, range: 540, arc: 0.7, mounts: [[0, -3, 45]] },
      { kind: 'plasma', damage: 23, cooldown: 0.7, range: 470, mounts: [[0, 15, -8], [19, 0, 10], [-19, 0, 10]] },
      { kind: 'flak', damage: 9, cooldown: 0.45, range: 210, mounts: [[7, 5, -20], [-7, 5, -20]] },
    ],
  },
  raider: {
    name: 'Talon Raider', label: 'Raider', role: 'Ascendancy escort',
    length: 34, half: { x: 10, y: 5, z: 17 }, hull: 1000, shield: 450, speed: 52, acceleration: 20, turn: 0.65, standoff: 210, circles: true,
    weapons: [
      { kind: 'laser', damage: 36, cooldown: 2.1, range: 380, mounts: [[0, 1, 12]] },
      { kind: 'flak', damage: 9, cooldown: 0.42, range: 220, mounts: [[6, 0, -4], [-6, 0, -4]] },
    ],
  },
};

/** Damage per hit of a fighter's pulse guns against ships and other fighters. */
export const FIGHTER = { hull: 58, speed: 80, range: 260, cooldown: 0.42, damage: 5 };
/** Far from any enemy, ships under way engage a transit drive that multiplies their speed. */
export const TRANSIT = { boost: 3, minimumTrip: 500, hostileRange: 820 };
/** Trips longer than `minimum` are made by jump drive, after `charge` seconds of lining up. */
export const JUMP = { minimum: 6000, charge: 4, speed: 7000, arrival: 2.2 };
export const FIGHTERS_PER_WING = 8;
export const UNION_WINGS = 120;
export const HOSTILE_WINGS = 96;
export const STATION = { name: 'Highport Shipyard', role: 'Orbital construction dock', radius: 120 };
