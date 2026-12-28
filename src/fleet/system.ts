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

export type ShipClass = 'battleship' | 'carrier' | 'cruiser' | 'frigate';

export interface ShipDef {
  name: string;
  role: string;
  length: number;
  /** Half extents of the hull: right, up, forward. */
  half: Vec3;
  hull: number;
  shield: number;
}

export const SHIPS: Record<ShipClass, ShipDef> = {
  battleship: { name: 'Bastion-class Battleship', role: 'Line combat and spinal lance', length: 156, half: { x: 26, y: 23, z: 78 }, hull: 8400, shield: 5200 },
  carrier: { name: 'Meridian-class Carrier', role: 'Launches and recovers strike wings', length: 136, half: { x: 34, y: 18, z: 68 }, hull: 6800, shield: 6100 },
  cruiser: { name: 'Vesper-class Cruiser', role: 'Fast pursuit and energy projection', length: 100, half: { x: 33, y: 13, z: 50 }, hull: 3900, shield: 3300 },
  frigate: { name: 'Pike-class Frigate', role: 'Escort screen', length: 32, half: { x: 7, y: 5, z: 16 }, hull: 900, shield: 600 },
};

export const FIGHTERS_PER_WING = 8;
export const STATION = { name: 'Highport Shipyard', role: 'Orbital construction dock', radius: 120 };
