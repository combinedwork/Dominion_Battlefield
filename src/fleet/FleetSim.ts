import { hash2 } from '../core/noise';
import { BODIES, FIGHTERS_PER_WING, SHIPS, STATION } from './system';
import type { BodyDef, ShipClass, Vec3 } from './system';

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
export interface ShipEntity extends EntityBase {
  kind: 'ship';
  shipClass: ShipClass;
  heading: number;
  previousHeading: number;
  hull: number;
  shield: number;
  slot: Vec3;
}
export interface WingEntity extends EntityBase {
  kind: 'wing';
  /** Index of the wing's first craft in the shared craft buffers. */
  first: number;
  host: number;
  orbit: { a: number; b: number; h: number; tilt: number; phase: number; rate: number };
}
export type FleetEntity = PlanetEntity | StationEntity | ShipEntity | WingEntity;

export const FLEET_NAME = 'First Fleet';
const ORBIT_RADIUS = 2350;
const CRUISE_SPEED = 5;
/** Side-lit by the star, so both hulls and planet show relief. */
const START_ANGLE = 1.6;

/**
 * Deterministic, renderer-free fleet simulation. It advances in fixed steps and keeps the last two
 * states so any renderer can interpolate. Craft live in flat arrays, which keeps hundreds of them
 * cheap and makes the state easy to snapshot for networking later.
 */
export class FleetSim {
  static readonly STEP = 1 / 20;
  readonly entities = new Map<number, FleetEntity>();
  readonly planets: PlanetEntity[] = [];
  readonly ships: ShipEntity[] = [];
  readonly wings: WingEntity[] = [];
  readonly station: StationEntity;
  readonly craftCount: number;
  /** xyz per craft, current and previous step. */
  readonly craft: Float32Array;
  readonly craftPrevious: Float32Array;
  time = 0;
  private nextId = 1;

  constructor() {
    for (const body of BODIES) {
      const p = this.add<PlanetEntity>({ kind: 'planet', name: body.name, radius: body.radius, position: { ...body.position }, body });
      this.planets.push(p);
    }
    this.station = this.add<StationEntity>({
      kind: 'station', name: STATION.name, radius: STATION.radius, position: { x: -560, y: 150, z: 1900 },
    });

    const flagship = this.addShip('battleship', 'UNS Resolute', { x: 0, y: 0, z: 0 });
    const carrier = this.addShip('carrier', 'UNS Long Meridian', { x: 125, y: -14, z: -95 });
    const cruiser = this.addShip('cruiser', 'UNS Evening Star', { x: -98, y: 16, z: 38 });
    const escorts: [string, Vec3][] = [
      ['UNS Pike', { x: 60, y: 22, z: 118 }], ['UNS Halberd', { x: -36, y: -16, z: 142 }],
      ['UNS Glaive', { x: 208, y: 8, z: -20 }], ['UNS Partisan', { x: -168, y: -6, z: -48 }],
      ['UNS Voulge', { x: 66, y: 26, z: -190 }], ['UNS Ranseur', { x: -62, y: -20, z: -142 }],
    ];
    const frigates = escorts.map(([name, slot]) => this.addShip('frigate', name, slot));

    const hosts = [carrier, flagship, cruiser, carrier, flagship, this.station, carrier, frigates[0], flagship, cruiser];
    for (let i = 0; i < 30; i++) {
      const host = hosts[i % hosts.length];
      const r = (k: number): number => hash2(i, k, 5);
      const reach = host.radius * (1.0 + r(1) * 1.3) + 25;
      this.wings.push(this.add<WingEntity>({
        kind: 'wing', name: `Strike Wing ${String(i + 1).padStart(2, '0')}`, radius: 10, position: { x: 0, y: 0, z: 0 },
        first: i * FIGHTERS_PER_WING, host: host.id,
        orbit: {
          a: reach, b: reach * (1.1 + r(2) * 0.6), h: 12 + r(3) * 38, tilt: (r(4) - 0.5) * 0.9,
          phase: r(5) * Math.PI * 2, rate: ((r(6) < 0.5 ? -1 : 1) * (26 + r(7) * 16)) / (reach * 1.25),
        },
      }));
    }
    this.craftCount = this.wings.length * FIGHTERS_PER_WING;
    this.craft = new Float32Array(this.craftCount * 3);
    this.craftPrevious = new Float32Array(this.craftCount * 3);
    this.place();
    this.rememberPrevious();
  }

  step(): void {
    this.rememberPrevious();
    this.time += FleetSim.STEP;
    this.place();
  }

  private addShip(shipClass: ShipClass, name: string, slot: Vec3): ShipEntity {
    const def = SHIPS[shipClass];
    const ship = this.add<ShipEntity>({
      kind: 'ship', name, shipClass, radius: def.length / 2, slot, position: { x: 0, y: 0, z: 0 },
      heading: 0, previousHeading: 0, hull: def.hull, shield: def.shield,
    });
    this.ships.push(ship);
    return ship;
  }

  private add<T extends FleetEntity>(e: Omit<T, 'id' | 'previous'>): T {
    const entity = { ...e, id: this.nextId++, previous: { ...e.position } } as unknown as T;
    this.entities.set(entity.id, entity);
    return entity;
  }

  private rememberPrevious(): void {
    for (const s of this.ships) {
      Object.assign(s.previous, s.position);
      s.previousHeading = s.heading;
    }
    for (const w of this.wings) Object.assign(w.previous, w.position);
    this.craftPrevious.set(this.craft);
  }

  /** The fleet cruises on a wide orbit around Aurelia, holding formation. */
  private place(): void {
    const angle = START_ANGLE + (this.time * CRUISE_SPEED) / ORBIT_RADIUS;
    const cx = Math.cos(angle) * ORBIT_RADIUS;
    const cz = Math.sin(angle) * ORBIT_RADIUS;
    // Direction of travel; heading 0 faces +z and turns towards +x.
    const fx = -Math.sin(angle);
    const fz = Math.cos(angle);
    for (const s of this.ships) {
      const sway = Math.sin(this.time * 0.18 + s.id * 1.7) * 0.012 * s.radius;
      s.position.x = cx + fx * s.slot.z + fz * s.slot.x;
      s.position.y = 90 + s.slot.y + sway;
      s.position.z = cz + fz * s.slot.z - fx * s.slot.x;
      s.heading = Math.atan2(fx, fz);
    }
    for (const w of this.wings) this.placeWing(w);
  }

  private placeWing(w: WingEntity): void {
    const host = this.entities.get(w.host)!.position;
    const o = w.orbit;
    const ct = Math.cos(o.tilt);
    const st = Math.sin(o.tilt);
    const cx = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < FIGHTERS_PER_WING; i++) {
      // Each craft flies the leader's path slightly behind and to one side, forming a loose V.
      const row = Math.ceil(i / 2);
      const side = i % 2 ? 1 : -1;
      const theta = o.phase + (this.time - row * 0.17) * o.rate;
      const spread = 1 + (row * side * 4.2) / o.a;
      const x = Math.cos(theta) * o.a * spread;
      const z = Math.sin(theta) * o.b * spread;
      const y = Math.sin(theta * 2 + o.phase) * o.h + Math.sin(this.time * 0.9 + i * 2.1 + o.phase) * 0.7 + 6;
      const k = (w.first + i) * 3;
      this.craft[k] = host.x + x * ct - y * st;
      this.craft[k + 1] = host.y + x * st + y * ct;
      this.craft[k + 2] = host.z + z;
      cx.x += this.craft[k] / FIGHTERS_PER_WING;
      cx.y += this.craft[k + 1] / FIGHTERS_PER_WING;
      cx.z += this.craft[k + 2] / FIGHTERS_PER_WING;
    }
    Object.assign(w.position, cx);
  }
}
