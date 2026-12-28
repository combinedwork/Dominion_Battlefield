import { BUILDINGS, PLAYER, RULES, UNITS } from '../config/definitions';
import type { BuildingKind, Owner, UnitKind, WeaponStyle } from '../config/definitions';
import { levelFor } from '../config/difficulty';
import type { Difficulty, Level } from '../config/difficulty';
import { Emitter } from '../core/Emitter';
import type { Vec } from '../core/vec';
import { roomFor } from './entities';
import type { Building, Entity, Projectile, Unit } from './entities';
import { generateMap } from './GameMap';
import type { GameMap, Place } from './GameMap';
import { MissionRunner } from './mission';
import type { Mission } from './mission';
import { Pathfinder } from './Pathfinder';
import { updateCombat } from './systems/combat';
import { updateConstruction } from './systems/construction';
import { park, updateFlight } from './systems/flight';
import { updateHarvest } from './systems/harvest';
import { Supply } from './systems/supply';
import { updateMovement } from './systems/movement';
import { Vision } from './Vision';

/** Free tiles that must hang together for units to be sent there: anything less is a gap between buildings with no way out. */
const POCKET = 40;

/** Steps between looks around. The sides take turns. */
const LOOK_EVERY = 6;

export interface WorldEvents {
  shot: { projectile: Projectile; source: Entity };
  launched: { unit: Unit };
  impact: { targetId: number; x: number; y: number; style: WeaponStyle; splash: number; owner: Owner };
  damaged: { entity: Entity; attackerId: number; damage: number };
  destroyed: { entity: Entity };
  constructionStarted: { building: Building };
  constructionComplete: { building: Building };
  unitReady: { unit: Unit };
  arrived: { units: Unit[] };
  /** Money or ammunition gained at a point on the field. */
  earned: { x: number; y: number; money: number; ammo: number; why: 'harvest' | 'bounty' | 'crate' | 'job' };
  raid: { size: number; at: Vec };
  radio: { speaker: string; text: string };
  stage: { index: number };
  gameOver: { victory: boolean };
}

export type GameStatus = 'playing' | 'victory' | 'defeat';

/** The complete game state. Contains no rendering, input or DOM code, so it can run headless. */
export class World {
  readonly events = new Emitter<WorldEvents>();
  readonly entities = new Map<number, Entity>();
  readonly map: GameMap;
  readonly places: Record<Place, Vec>;
  readonly paths: Pathfinder;
  readonly runner: MissionRunner;
  readonly supply: Supply;
  readonly vision: Record<Owner, Vision>;
  projectiles: Projectile[] = [];
  /** The player's credits. */
  money: number;
  time = 0;
  tick = 0;
  status: GameStatus = 'playing';
  readonly level: Level;
  private nextId = 1;

  constructor(readonly mission: Mission, size = RULES.mapSize, readonly difficulty: Difficulty = 'normal') {
    this.level = levelFor(difficulty, mission.buildings.some((b) => b.owner === PLAYER && BUILDINGS[b.kind].dropoff));
    const layout = generateMap(size, mission.seed, mission.biome);
    this.map = layout.map;
    this.places = layout.places;
    this.paths = new Pathfinder(this.map);
    this.money = Math.round(mission.money * this.level.supplies);
    this.runner = new MissionRunner(this, mission);
    this.runner.setup();
    this.supply = new Supply(this);
    this.vision = { union: new Vision(this, 'union'), ascendancy: new Vision(this, 'ascendancy') };
    this.vision.union.update();
    this.vision.ascendancy.update();
  }

  /** Advances the simulation by one fixed step. */
  step(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;
    this.tick++;
    for (const e of this.entities.values()) {
      e.prevAim = e.aim;
      if (e.type === 'unit') {
        e.prevX = e.x;
        e.prevY = e.y;
        e.prevHeading = e.heading;
        e.prevAlt = e.alt;
      }
    }
    if (this.tick % LOOK_EVERY === 0) this.vision.union.update();
    else if (this.tick % LOOK_EVERY === LOOK_EVERY / 2) this.vision.ascendancy.update();
    updateConstruction(this, dt);
    updateHarvest(this, dt);
    updateCombat(this, dt);
    updateFlight(this, dt);
    updateMovement(this, dt);
    this.supply.update();
    const result = this.runner.update();
    if (!result) return;
    this.status = result;
    this.events.emit('gameOver', { victory: result === 'victory' });
  }

  units(owner?: Owner): Unit[] {
    const out: Unit[] = [];
    for (const e of this.entities.values()) if (e.type === 'unit' && (!owner || e.owner === owner)) out.push(e);
    return out;
  }

  buildings(owner?: Owner): Building[] {
    const out: Building[] = [];
    for (const e of this.entities.values()) if (e.type === 'building' && (!owner || e.owner === owner)) out.push(e);
    return out;
  }

  /** True if the owner has a finished building of this kind. */
  hasBuilding(owner: Owner, kind: BuildingKind): boolean {
    return this.buildings(owner).some((b) => b.kind === kind && b.progress >= 1);
  }

  /** Closest building of a side, or its closest unit when it has none. */
  nearestOf(from: Vec, owner: Owner): Entity | null {
    const d = (e: Entity): number => Math.hypot(e.x - from.x, e.y - from.y) + (e.type === 'unit' ? 1000 : 0);
    let best: Entity | null = null;
    for (const e of this.entities.values()) if (e.owner === owner && (!best || d(e) < d(best))) best = e;
    return best;
  }

  addUnit(kind: UnitKind, owner: Owner, x: number, y: number): Unit {
    const def = UNITS[kind];
    const heading = owner === PLAYER ? -Math.PI / 4 : (Math.PI * 3) / 4;
    const unit: Unit = {
      type: 'unit', id: this.nextId++, name: '', kind, def, owner, hp: def.hp, maxHp: def.hp,
      x, y, prevX: x, prevY: y, heading, prevHeading: heading, aim: heading, prevAim: heading,
      cooldown: 0, targetId: 0, order: { type: 'idle' }, path: [],
      bestDist: Infinity, stuck: 0, repaths: 0, chaseTimer: 0, cargo: 0,
      ammo: def.ammo ?? 0, landed: !!def.air, alt: 0, prevAlt: 0, home: 0, slot: 0, patient: 0,
    };
    this.entities.set(unit.id, unit);
    return unit;
  }

  addBuilding(kind: BuildingKind, owner: Owner, tx: number, ty: number, progress = 1): Building {
    const def = BUILDINGS[kind];
    const aim = owner === PLAYER ? -Math.PI / 4 : (Math.PI * 3) / 4;
    const building: Building = {
      type: 'building', id: this.nextId++, name: '', kind, def, owner, hp: def.hp * Math.max(0.1, progress), maxHp: def.hp,
      tx, ty, x: tx + def.w / 2, y: ty + def.h / 2, aim, prevAim: aim,
      cooldown: 0, targetId: 0, progress, queue: [], rally: null,
    };
    this.entities.set(building.id, building);
    this.map.setOccupied(tx, ty, def.w, def.h, building.id);
    return building;
  }

  remove(e: Entity): void {
    this.entities.delete(e.id);
    if (e.type === 'building') this.map.setOccupied(e.tx, e.ty, e.def.w, e.def.h, 0);
  }

  addProjectile(p: Omit<Projectile, 'id'>): Projectile {
    const projectile = { ...p, id: this.nextId++ };
    this.projectiles.push(projectile);
    return projectile;
  }

  /** Starts a unit along a path; returns false if there is nowhere to go. */
  setPath(u: Unit, to: Vec): boolean {
    if (u.def.air) return true;
    return this.start(u, this.paths.find(u, to));
  }

  /** Sends a unit to its own slot along the route its whole group shares. */
  setGroupPath(u: Unit, goal: Vec, slot: Vec): boolean {
    if (u.def.air) return true;
    return this.start(u, this.paths.follow(u, goal, slot));
  }

  private start(u: Unit, path: Vec[]): boolean {
    u.path = path;
    u.bestDist = Infinity;
    u.stuck = 0;
    return path.length > 0;
  }

  /** Sends units to fight their way to a point. */
  advance(units: Unit[], to: Vec): void {
    const slots = this.openGround(to, units.length, undefined, roomFor(units));
    units.forEach((u, i) => {
      const slot = slots[i] ?? to;
      u.order = { type: 'attackMove', x: slot.x, y: slot.y };
      this.setGroupPath(u, slots[0] ?? to, slot);
    });
  }

  startHarvesting(u: Unit, tile = -1): void {
    u.order = { type: 'harvest', phase: 'seek', tile, wait: 0 };
    u.path = [];
  }

  /** The closest free tile that is not walled in. */
  private nearestOpen(at: Vec): Vec | null {
    const { map } = this;
    const walled = new Set<number>();
    const roomy = (tx: number, ty: number): boolean => {
      const first = map.index(tx, ty);
      if (walled.has(first)) return false;
      const seen = new Set([first]);
      for (const i of seen) {
        if (seen.size >= POCKET) return true;
        const x = i % map.size;
        const y = Math.floor(i / map.size);
        for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) if (map.passable(x + dx, y + dy)) seen.add(map.index(x + dx, y + dy));
      }
      for (const i of seen) walled.add(i);
      return false;
    };
    return map.nearestPassable(at.x, at.y, undefined, roomy) ?? map.nearestPassable(at.x, at.y);
  }

  /** Centres of free tiles spreading out from a point, all reachable from each other and `apart` tiles from one to the next. */
  openGround(at: Vec, count: number, ignoring: ReadonlySet<Unit> = new Set(), apart = 1): Vec[] {
    const { map } = this;
    const start = this.nearestOpen(at);
    if (!start) return [];
    const taken = new Set(this.units().filter((u) => !ignoring.has(u) && !u.path.length).map((u) => map.index(Math.floor(u.x), Math.floor(u.y))));
    const seen = new Set([map.index(start.x, start.y)]);
    const open = [start];
    const out: Vec[] = [];
    while (open.length && out.length < count) {
      const t = open.shift()!;
      if ((t.x - start.x) % apart === 0 && (t.y - start.y) % apart === 0 && !taken.has(map.index(t.x, t.y))) out.push({ x: t.x + 0.5, y: t.y + 0.5 });
      for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const i = map.index(t.x + dx, t.y + dy);
        if (!map.passable(t.x + dx, t.y + dy) || seen.has(i)) continue;
        seen.add(i);
        open.push({ x: t.x + dx, y: t.y + dy });
      }
    }
    return out;
  }

  /** The buildable site closest to a wanted one. */
  freeSite(kind: BuildingKind, tx: number, ty: number): Vec {
    const { w, h } = BUILDINGS[kind];
    // One tile is kept clear all round, so a base never walls its own units in.
    const fits = (x0: number, y0: number): boolean => {
      for (let y = y0 - 1; y <= y0 + h; y++) for (let x = x0 - 1; x <= x0 + w; x++) if (!this.map.buildable(x, y)) return false;
      return true;
    };
    for (let r = 0; r < this.map.size; r++) {
      for (let y = ty - r; y <= ty + r; y++) {
        for (let x = tx - r; x <= tx + r; x++) {
          if (Math.max(Math.abs(x - tx), Math.abs(y - ty)) === r && fits(x, y)) return { x, y };
        }
      }
    }
    throw new Error(`No room for ${kind}`);
  }

  /** Puts a new unit on free ground in front of a building. */
  spawnFrom(b: Building, kind: UnitKind): Unit {
    const front = { x: b.tx + b.def.w + 0.5, y: b.y };
    const spot = this.openGround(front, 1)[0] ?? front;
    const unit = this.addUnit(kind, b.owner, spot.x, spot.y);
    if (unit.def.air) park(this, unit);
    return unit;
  }
}
