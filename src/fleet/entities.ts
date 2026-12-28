import type { BodyDef, Owner, ShipClass, Vec3, WeaponKind } from './system';

interface EntityBase {
  id: number;
  name: string;
  /** Selection and framing radius. */
  radius: number;
  position: Vec3;
  previous: Vec3;
}
export interface PlanetEntity extends EntityBase { kind: 'planet'; body: BodyDef }
export interface StationEntity extends EntityBase { kind: 'station' }

export type ShipOrder =
  | { type: 'cruise' }
  | { type: 'hold' }
  | { type: 'move'; to: Vec3 }
  | { type: 'attack'; targetId: number }
  /** Charging the jump drive; `then` is carried out on arrival. */
  | { type: 'jump'; to: Vec3; departs: number; then: ShipOrder }
  /** Between departure and arrival. Until `from` the ship is outside normal space; `run` is the visible approach. */
  | { type: 'warp'; to: Vec3; from: number; until: number; run: number; then: ShipOrder };

export interface ShipEntity extends EntityBase {
  kind: 'ship';
  owner: Owner;
  shipClass: ShipClass;
  heading: number;
  previousHeading: number;
  speed: number;
  hull: number;
  shield: number;
  /** Index of the fleet or battlegroup it belongs to. */
  group: number;
  /** Index into THEATRES of the world it patrols. */
  station: number;
  /** Place in the cruising formation, relative to its centre. */
  slot: Vec3;
  order: ShipOrder;
  /** Ship its guns are trained on, 0 for none. */
  targetId: number;
  weapons: { cooldown: number; mount: number }[];
  /** Holds its ground until an enemy comes near. */
  waits: boolean;
  lastHit: number;
  /** Set once the hull fails: the ship burns until this time, then breaks up. */
  dyingUntil: number;
}

export interface WingEntity extends EntityBase {
  kind: 'wing';
  owner: Owner;
  /** Index of the wing's first craft in the shared craft buffers. */
  first: number;
  alive: number;
  hull: number;
  host: number;
  /** Player-given station point, overriding the host. */
  post: Vec3 | null;
  targetId: number;
  /** True when the target came from an order rather than the wing's own judgement. */
  ordered: boolean;
  cooldown: number;
  centre: Vec3;
  scale: number;
  theta: number;
  orbit: { a: number; b: number; h: number; tilt: number; phase: number; rate: number };
}
export type FleetEntity = PlanetEntity | StationEntity | ShipEntity | WingEntity;

export interface Projectile {
  id: number;
  kind: 'plasma' | 'flak' | 'pulse';
  owner: Owner;
  position: Vec3;
  previous: Vec3;
  velocity: Vec3;
  targetId: number;
  /** Craft index when aimed at a fighter, otherwise -1. */
  craft: number;
  /** Aim point relative to the target ship, in its local axes. */
  aim: Vec3;
  damage: number;
  expires: number;
}

export type BattleState = 'calm' | 'engaged' | 'victory' | 'defeat';

export interface FleetEvents {
  beam: { source: ShipEntity; mount: Vec3; target: ShipEntity; hit: Vec3; kind: WeaponKind };
  shot: { projectile: Projectile };
  /** `local` is the hit position in the target's axes. */
  impact: { target: ShipEntity; local: Vec3; shielded: boolean; damage: number };
  dying: { ship: ShipEntity };
  destroyed: { ship: ShipEntity };
  craftLost: { index: number; owner: Owner };
  warp: { ship: ShipEntity };
  jump: { ship: ShipEntity; from: Vec3 };
  radio: { speaker: string; text: string };
  /** A mission stage was completed; `index` is the one that follows. */
  stage: { index: number };
  battle: { state: BattleState };
  reset: object;
}

/** Whether a ship is present and still fighting. */
export const isActive = (e: FleetEntity | undefined): e is ShipEntity =>
  e?.kind === 'ship' && e.dyingUntil === 0 && e.order.type !== 'warp';
