import type { ShipClass, Vec3 } from './system';

/** A ship's class, name and place relative to its group. */
export type Berth = [ShipClass, string, Vec3];

/** Standard battlegroup layout: heavy ships in the middle, escorts ahead and on the flanks. */
const LINE: Vec3[] = [
  { x: 0, y: 0, z: 0 }, { x: 130, y: 14, z: 40 }, { x: -130, y: -14, z: 40 }, { x: 60, y: 20, z: 130 },
  { x: -60, y: -20, z: 130 }, { x: 195, y: 4, z: -30 }, { x: -195, y: 8, z: -40 }, { x: 0, y: 40, z: 175 },
];
export const line = (...ships: [ShipClass, string][]): Berth[] => ships.map(([shipClass, name], i) => [shipClass, name, LINE[i]]);
