import type { BuildingDef, BuildingKind, Owner, UnitDef, UnitKind, WeaponStyle } from '../config/definitions';
import type { Vec } from '../core/vec';

export type Order =
  | { type: 'idle' }
  | { type: 'move'; x: number; y: number }
  | { type: 'attackMove'; x: number; y: number }
  | { type: 'attack'; targetId: number }
  /** Holds a post, chasing intruders a short way. */
  | { type: 'guard'; x: number; y: number; back?: boolean }
  | { type: 'harvest'; phase: 'seek' | 'toField' | 'gather' | 'toDrop' | 'unload'; tile: number; wait: number; /** Deposits that turned out to be out of reach. */ shun?: number[] };

interface EntityBase {
  id: number;
  /** Empty unless the mission refers to it. */
  name: string;
  owner: Owner;
  hp: number;
  maxHp: number;
  /** Centre position in tile coordinates. */
  x: number;
  y: number;
  /** Turret heading, radians in tile space. */
  aim: number;
  prevAim: number;
  cooldown: number;
  /** Entity currently being shot at, 0 for none. */
  targetId: number;
}

export interface Unit extends EntityBase {
  type: 'unit';
  kind: UnitKind;
  def: UnitDef;
  prevX: number;
  prevY: number;
  heading: number;
  prevHeading: number;
  order: Order;
  path: Vec[];
  /** Closest distance reached to the current waypoint, and time since it last improved. */
  bestDist: number;
  stuck: number;
  repaths: number;
  chaseTimer: number;
  cargo: number;
  /** Aircraft only: rounds left, standing on the ground, height from 0 to 1, and the pad they use. */
  ammo: number;
  landed: boolean;
  alt: number;
  prevAlt: number;
  home: number;
  slot: number;
  /** Medics only: who they are treating, 0 for nobody. */
  patient: number;
}

export interface Building extends EntityBase {
  type: 'building';
  kind: BuildingKind;
  def: BuildingDef;
  tx: number;
  ty: number;
  /** Construction progress 0..1; the building is inert until it reaches 1. */
  progress: number;
  queue: { kind: UnitKind; progress: number }[];
  rally: Vec | null;
}

export type Entity = Unit | Building;

export interface Projectile {
  id: number;
  x: number;
  y: number;
  /** Where it was fired from. */
  fromX: number;
  fromY: number;
  prevX: number;
  prevY: number;
  tx: number;
  ty: number;
  targetId: number;
  sourceId: number;
  owner: Owner;
  damage: number;
  speed: number;
  style: WeaponStyle;
  splash: number;
  /** Fired at something in the air, so its burst does not reach the ground. */
  high: boolean;
}

/** Tiles between neighbours when a group lines up: large ships need more than one each. */
export const roomFor = (units: { def: UnitDef }[]): number => Math.max(1, Math.round((units.reduce((n, u) => n + u.def.radius, 0) / units.length) * 2 + 0.3));

/** Distance from a point to an entity's edge (0 when inside). */
export function distanceTo(x: number, y: number, e: Entity): number {
  if (e.type === 'unit') return Math.max(0, Math.hypot(e.x - x, e.y - y) - e.def.radius);
  const dx = Math.max(e.tx - x, 0, x - (e.tx + e.def.w));
  const dy = Math.max(e.ty - y, 0, y - (e.ty + e.def.h));
  return Math.hypot(dx, dy);
}
