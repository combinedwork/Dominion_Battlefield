import { Emitter } from '../core/Emitter';
import { hash2 } from '../core/noise';
import { updateCombat } from './combat';
import { isActive } from './entities';
import type {
  BattleState, FleetEntity, FleetEvents, PlanetEntity, Projectile, ShipEntity, StationEntity, WingEntity,
} from './entities';
import { updateNavigation } from './navigation';
import { updateMission } from './mission';
import type { Mission } from './mission';
import { SKIRMISH, deployFleets } from './scenario';
import { BODIES, FIGHTER, FIGHTERS_PER_WING, HOSTILE_WINGS, SHIPS, STATION, UNION_WINGS } from './system';
import type { Owner, ShipClass, Vec3 } from './system';
import { updateWings } from './wings';

export type * from './entities';
export const FLEET_NAMES = ['First Fleet', 'Second Fleet', 'Third Fleet', 'Fourth Fleet', 'Fifth Fleet', 'Sixth Fleet', 'Seventh Fleet'];

/**
 * Deterministic, renderer-free fleet simulation. It advances in fixed steps and keeps the last two
 * states so any renderer can interpolate. Craft live in flat arrays, which keeps hundreds of them
 * cheap and makes the state easy to snapshot for networking later.
 */
export class FleetSim {
  static readonly STEP = 1 / 20;
  readonly events = new Emitter<FleetEvents>();
  readonly entities = new Map<number, FleetEntity>();
  readonly planets: PlanetEntity[] = [];
  readonly station: StationEntity;
  ships: ShipEntity[] = [];
  wings: WingEntity[] = [];
  projectiles: Projectile[] = [];
  /** The player's command ship. Stays referenced after its loss so views keep a point of interest. */
  flagship!: ShipEntity;
  readonly craftCapacity = (UNION_WINGS + HOSTILE_WINGS) * FIGHTERS_PER_WING;
  /** xyz per craft, current and previous step. */
  readonly craft = new Float32Array(this.craftCapacity * 3);
  readonly craftPrevious = new Float32Array(this.craftCapacity * 3);
  readonly craftAlive = new Uint8Array(this.craftCapacity);
  battle: BattleState = 'calm';
  time = 0;
  mission: Mission = SKIRMISH;
  /** Mission progress: current stage, when it and the battle began, and which one-off cues have fired. */
  stage = 0;
  stageBegan = 0;
  began = 0;
  arrived = new Set<number>();
  spoken = new Set<number>();
  /** Names of ships destroyed so far. */
  lost = new Set<string>();
  /** Why the mission failed. */
  failure = '';
  private wingsUsed: Record<Owner, number> = { union: 0, ascendancy: 0 };
  private committed: Record<Owner, number> = { union: 0, ascendancy: 0 };
  private nextId = 1;
  private draws = 0;

  constructor() {
    for (const body of BODIES) {
      this.planets.push(this.add<PlanetEntity>({ kind: 'planet', name: body.name, radius: body.radius, position: { ...body.position }, body }));
    }
    this.station = this.add<StationEntity>({
      kind: 'station', name: STATION.name, radius: STATION.radius, position: { x: -560, y: 150, z: 1900 },
    });
    this.muster();
  }

  step(): void {
    this.rememberPrevious();
    this.time += FleetSim.STEP;
    updateNavigation(this, FleetSim.STEP);
    updateWings(this, FleetSim.STEP);
    updateCombat(this, FleetSim.STEP);
    if (this.battle === 'engaged') {
      const result = updateMission(this);
      if (result) this.setBattle(result);
    }
  }

  /** Takes the player's fleets off patrol and starts the mission clock. */
  startBattle(): void {
    if (this.battle !== 'calm') return;
    for (const s of this.ships) if (s.order.type === 'cruise') s.order = { type: 'hold' };
    this.began = this.stageBegan = this.time;
    this.setBattle('engaged');
  }

  /** Sets up a mission, or the current one again, with fresh fleets on patrol. */
  reset(mission = this.mission): void {
    this.mission = mission;
    this.stage = 0;
    this.failure = '';
    for (const s of [this.arrived, this.spoken, this.lost]) s.clear();
    this.wingsUsed = { union: 0, ascendancy: 0 };
    for (const e of [...this.ships, ...this.wings]) this.entities.delete(e.id);
    this.ships = [];
    this.wings = [];
    this.projectiles = [];
    this.craftAlive.fill(0);
    this.committed = { union: 0, ascendancy: 0 };
    this.muster();
    this.events.emit('reset', {});
    this.setBattle('calm');
  }

  fighters(owner: Owner): number {
    return this.wings.reduce((n, w) => n + (w.owner === owner ? w.alive : 0), 0);
  }

  /** Remaining hull and shields of one side as a share of what it brought to the battle. */
  strength(owner: Owner): number {
    const now = this.ships.reduce((n, s) => n + (s.owner === owner ? s.hull + s.shield : 0), 0);
    return this.committed[owner] ? now / this.committed[owner] : 1;
  }

  /** Active ships belonging to one side. */
  fleet(owner: Owner): ShipEntity[] {
    return this.ships.filter((s) => s.owner === owner && isActive(s));
  }

  nearestShip(from: Vec3, owner: Owner, range = Infinity, minRadius = 0): ShipEntity | null {
    let best: ShipEntity | null = null;
    let bestD = range;
    for (const s of this.ships) {
      if (s.owner !== owner || s.radius < minRadius || !isActive(s)) continue;
      const d = Math.hypot(s.position.x - from.x, s.position.y - from.y, s.position.z - from.z);
      if (d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  /** Deterministic random number; the sequence is part of the simulation state. */
  random(): number {
    return hash2(this.draws++, 0, 1409);
  }

  newId(): number {
    return this.nextId++;
  }

  addShip(shipClass: ShipClass, owner: Owner, name: string, slot: Vec3, group: number, station: number): ShipEntity {
    const def = SHIPS[shipClass];
    const ship = this.add<ShipEntity>({
      kind: 'ship', name, shipClass, owner, group, station, radius: def.length / 2, slot, position: { x: 0, y: 0, z: 0 },
      heading: 0, previousHeading: 0, speed: 0, hull: def.hull, shield: def.shield, order: { type: 'cruise' }, targetId: 0,
      // Staggered so a fleet does not fire in unison.
      weapons: def.weapons.map((w) => ({ cooldown: this.random() * w.cooldown, mount: 0 })),
      waits: false, lastHit: -Infinity, dyingUntil: 0,
    });
    this.ships.push(ship);
    this.committed[owner] += def.hull + def.shield;
    return ship;
  }

  /** First craft index for a new wing, or -1 when that side's buffers are full. */
  reserveWing(owner: Owner): number {
    const n = this.wingsUsed[owner];
    if (n >= (owner === 'union' ? UNION_WINGS : HOSTILE_WINGS)) return -1;
    this.wingsUsed[owner]++;
    return ((owner === 'union' ? 0 : UNION_WINGS) + n) * FIGHTERS_PER_WING;
  }

  addWing(owner: Owner, name: string, first: number, host: ShipEntity | StationEntity): WingEntity {
    const r = (k: number): number => hash2(first, k, 5);
    const reach = host.radius * (1 + r(1) * 1.3) + 25;
    const phase = r(5) * Math.PI * 2;
    const wing = this.add<WingEntity>({
      kind: 'wing', name, owner, radius: 10, position: { ...host.position }, first, host: host.id,
      alive: FIGHTERS_PER_WING, hull: FIGHTERS_PER_WING * FIGHTER.hull, post: null, targetId: 0, ordered: false,
      cooldown: r(8), centre: { ...host.position }, scale: 1, theta: phase,
      orbit: {
        a: reach, b: reach * (1.1 + r(2) * 0.6), h: 12 + r(3) * 38, tilt: (r(4) - 0.5) * 0.9,
        phase, rate: ((r(6) < 0.5 ? -1 : 1) * (26 + r(7) * 16)) / (reach * 1.25),
      },
    });
    this.craftAlive.fill(1, first, first + FIGHTERS_PER_WING);
    this.wings.push(wing);
    return wing;
  }

  removeShip(ship: ShipEntity): void {
    this.lost.add(ship.name);
    this.entities.delete(ship.id);
    this.ships = this.ships.filter((s) => s !== ship);
  }

  removeWing(wing: WingEntity): void {
    this.entities.delete(wing.id);
    this.wings = this.wings.filter((w) => w !== wing);
  }

  private add<T extends FleetEntity>(e: Omit<T, 'id' | 'previous'>): T {
    const entity = { ...e, id: this.newId(), previous: { ...e.position } } as unknown as T;
    this.entities.set(entity.id, entity);
    return entity;
  }

  private muster(): void {
    deployFleets(this);
    // Settle positions so the first rendered frame already has a valid previous state.
    updateNavigation(this, 0);
    for (const w of this.wings) Object.assign(w.centre, this.entities.get(w.host)!.position);
    updateWings(this, 0);
    this.rememberPrevious();
  }

  private rememberPrevious(): void {
    for (const s of this.ships) {
      Object.assign(s.previous, s.position);
      s.previousHeading = s.heading;
    }
    for (const w of this.wings) Object.assign(w.previous, w.position);
    for (const p of this.projectiles) Object.assign(p.previous, p.position);
    this.craftPrevious.set(this.craft);
  }

  private setBattle(state: BattleState): void {
    this.battle = state;
    this.events.emit('battle', { state });
  }
}
