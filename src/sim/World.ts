import { BUILDINGS, ENEMY, PLAYER, RULES, UNITS } from '../config/definitions';
import type { BuildingKind, Owner, UnitKind } from '../config/definitions';
import { Emitter } from '../core/Emitter';
import type { Vec } from '../core/iso';
import type { Building, Entity, Projectile, Unit } from './entities';
import { generateMap } from './GameMap';
import type { GameMap } from './GameMap';
import { Pathfinder } from './Pathfinder';
import { updateCombat } from './systems/combat';
import { updateConstruction } from './systems/construction';
import { EnemyDirector } from './systems/enemyDirector';
import { updateHarvest } from './systems/harvest';
import { updateMovement } from './systems/movement';

export interface WorldEvents {
  shot: { projectile: Projectile; source: Entity };
  impact: { x: number; y: number; style: 'bolt' | 'shell' };
  damaged: { entity: Entity; attackerId: number };
  destroyed: { entity: Entity };
  constructionStarted: { building: Building };
  constructionComplete: { building: Building };
  unitReady: { unit: Unit };
  waveLaunched: { size: number };
  gameOver: { victory: boolean };
}

export type GameStatus = 'playing' | 'victory' | 'defeat';

/** The complete game state. Contains no rendering, input or DOM code, so it can run headless. */
export class World {
  readonly events = new Emitter<WorldEvents>();
  readonly entities = new Map<number, Entity>();
  readonly map: GameMap;
  readonly paths: Pathfinder;
  readonly playerBase: Vec;
  readonly enemyBase: Vec;
  projectiles: Projectile[] = [];
  energy = RULES.startingEnergy;
  time = 0;
  status: GameStatus = 'playing';
  readonly director: EnemyDirector;
  private nextId = 1;

  constructor(seed = 7) {
    const layout = generateMap(RULES.mapSize, seed);
    this.map = layout.map;
    this.playerBase = layout.playerBase;
    this.enemyBase = layout.enemyBase;
    this.paths = new Pathfinder(this.map);
    this.director = new EnemyDirector();

    const p = this.playerBase;
    this.addBuilding('hq', PLAYER, p.x - 1, p.y - 1);
    this.addUnit('tank', PLAYER, p.x + 3.5, p.y - 1.5);
    this.addUnit('tank', PLAYER, p.x + 3.5, p.y + 0.5);
    this.addUnit('scout', PLAYER, p.x + 5, p.y - 2.5);
    this.addUnit('scout', PLAYER, p.x + 5, p.y - 0.5);
    this.startHarvesting(this.addUnit('harvester', PLAYER, p.x + 2.5, p.y + 3.5));
    this.director.setup(this, layout.centre);
  }

  /** Advances the simulation by one fixed step. */
  step(dt: number): void {
    if (this.status !== 'playing') return;
    this.time += dt;
    for (const e of this.entities.values()) {
      e.prevAim = e.aim;
      if (e.type === 'unit') {
        e.prevX = e.x;
        e.prevY = e.y;
        e.prevHeading = e.heading;
      }
    }
    updateConstruction(this, dt);
    updateHarvest(this, dt);
    updateCombat(this, dt);
    updateMovement(this, dt);
    this.director.update(this, dt);
    this.checkOutcome();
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

  addUnit(kind: UnitKind, owner: Owner, x: number, y: number): Unit {
    const def = UNITS[kind];
    const heading = owner === PLAYER ? -Math.PI / 4 : (Math.PI * 3) / 4;
    const unit: Unit = {
      type: 'unit', id: this.nextId++, kind, def, owner, hp: def.hp, maxHp: def.hp,
      x, y, prevX: x, prevY: y, heading, prevHeading: heading, aim: heading, prevAim: heading,
      cooldown: 0, targetId: 0, order: { type: 'idle' }, path: [],
      bestDist: Infinity, stuck: 0, repaths: 0, chaseTimer: 0, cargo: 0,
    };
    this.entities.set(unit.id, unit);
    return unit;
  }

  addBuilding(kind: BuildingKind, owner: Owner, tx: number, ty: number, progress = 1): Building {
    const def = BUILDINGS[kind];
    const aim = owner === PLAYER ? -Math.PI / 4 : (Math.PI * 3) / 4;
    const building: Building = {
      type: 'building', id: this.nextId++, kind, def, owner, hp: def.hp * Math.max(0.1, progress), maxHp: def.hp,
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
    u.path = this.paths.find(u, to);
    u.bestDist = Infinity;
    u.stuck = 0;
    return u.path.length > 0;
  }

  startHarvesting(u: Unit, tile = -1): void {
    u.order = { type: 'harvest', phase: 'seek', tile, wait: 0 };
    u.path = [];
  }

  /** Spawns a unit on the free tile nearest a building's front edge. */
  spawnFrom(b: Building, kind: UnitKind): Unit {
    const units = this.units();
    const front = { x: b.tx + b.def.w + 0.5, y: b.y };
    let spot: Vec | null = null;
    for (let r = 0; r < 8 && !spot; r++) {
      for (let y = Math.floor(front.y) - r; y <= Math.floor(front.y) + r && !spot; y++) {
        for (let x = Math.floor(front.x) - r; x <= Math.floor(front.x) + r && !spot; x++) {
          if (!this.map.passable(x, y)) continue;
          if (units.some((u) => Math.hypot(u.x - x - 0.5, u.y - y - 0.5) < 0.8)) continue;
          spot = { x: x + 0.5, y: y + 0.5 };
        }
      }
    }
    spot ??= front;
    return this.addUnit(kind, b.owner, spot.x, spot.y);
  }

  private checkOutcome(): void {
    const victory = this.buildings(ENEMY).length === 0;
    if (!victory && this.buildings(PLAYER).length > 0) return;
    this.status = victory ? 'victory' : 'defeat';
    this.events.emit('gameOver', { victory });
  }
}
