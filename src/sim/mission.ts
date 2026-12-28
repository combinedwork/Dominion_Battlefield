import { BUILDINGS, ENEMY, PLAYER, UNITS } from '../config/definitions';
import type { BuildingKind, Owner, UnitKind } from '../config/definitions';
import type { Vec } from '../core/vec';
import type { Biome, Place } from './GameMap';
import { roomFor } from './entities';
import type { Unit } from './entities';
import { park } from './systems/flight';
import type { World } from './World';

/** Seconds into the mission, the moment a stage (numbered from 0) is completed, or the loss of something named. */
export type Cue = { at: number } | { after: number } | { lost: string };

export type Stage =
  | { type: 'destroyAll'; text: string }
  /** Every hostile thing with this name. */
  | { type: 'destroy'; name: string; text: string; within?: number }
  | { type: 'survive'; seconds: number; text: string }
  /** Brings the named unit, or any unit when unnamed, to a place. */
  | { type: 'reach'; name?: string; place: Place; text: string };

export interface Line {
  speaker: string;
  text: string;
}

type Troops = [kind: UnitKind, count: number][];

/** Units standing at a place. Hostile ones guard it. */
export interface Force {
  owner: Owner;
  at: Place;
  /** Offset from the place in tiles. */
  dx?: number;
  dy?: number;
  units: Troops;
  /** Given to every unit of the force. */
  name?: string;
}

/** An attack group that heads for the player. */
export interface Raid {
  cue: Cue;
  /** Seconds until the next one, for raids that keep coming. */
  every?: number;
  /** Extra units per repeat, as a share of the first. */
  grow?: number;
  /** Comes out of the nearest surviving foundry, grotto, slipway or stronghold (jets: aerie) to this place, and stops when none is left; or `lands` there directly. */
  from: Place;
  lands?: boolean;
  /** Heads here instead of the player's nearest building. */
  to?: Place;
  units: Troops;
  name?: string;
}

export interface Mission {
  id: string;
  title: string;
  world: string;
  biome: Biome;
  seed: number;
  briefing: Line[];
  money: number;
  /** Set to false for a field without bounties, crates and side jobs. */
  extras?: boolean;
  /** Structures as kind, place, offset and optional name. */
  buildings: { owner: Owner; kind: BuildingKind; at: Place; dx?: number; dy?: number; name?: string }[];
  forces: Force[];
  raids: Raid[];
  /** Union reinforcements. */
  relief?: { cue: Cue; at: Place; units: Troops }[];
  /** Completed in order; finishing the last one wins. */
  stages: Stage[];
  /** Named things whose loss ends the mission. */
  protect?: string[];
  radio?: (Line & { cue: Cue })[];
  victory: string;
}

/** With this few enemies left, the last ones are pointed out so nobody has to search the whole field for them. */
const STRAGGLERS = 6;

/** The same troops in other numbers. No kind drops out, and a single one of its kind stays single for any small change. */
const scaled = (units: Troops, by: number): Troops => units.map(([kind, count]) => [kind, Math.max(1, Math.round(count * by))]);

/** Runs a mission: sets the field, sends raids and radio, and judges the objectives. */
export class MissionRunner {
  stage = 0;
  stageBegan = 0;
  failure = '';
  readonly lost = new Set<string>();
  private spoken = new Set<number>();
  private relieved = new Set<number>();
  private raids: { next: number; count: number }[];

  constructor(readonly world: World, readonly mission: Mission) {
    this.raids = mission.raids.map((r) => ({ next: 'at' in r.cue ? r.cue.at : -1, count: 0 }));
    world.events.on('destroyed', ({ entity }) => {
      // A name shared by several is only lost with the last of them.
      if (entity.name && !this.named(entity.name)) this.lost.add(entity.name);
    });
  }

  setup(): void {
    const { world, mission } = this;
    for (const b of mission.buildings) {
      const p = world.places[b.at];
      const def = BUILDINGS[b.kind];
      const spot = world.freeSite(b.kind, Math.round(p.x + (b.dx ?? 0) - def.w / 2), Math.round(p.y + (b.dy ?? 0) - def.h / 2));
      world.addBuilding(b.kind, b.owner, spot.x, spot.y).name = b.name ?? '';
    }
    for (const f of mission.forces) {
      const units = f.owner === ENEMY ? scaled(f.units, world.level.forces) : f.units;
      const p = world.places[f.at];
      const at = { x: p.x + (f.dx ?? 0), y: p.y + (f.dy ?? 0) };
      for (const u of this.deploy(f.owner, at, units, f.name)) {
        if (u.def.capacity) world.startHarvesting(u);
        else if (f.owner === ENEMY && !u.def.air) u.order = { type: 'guard', x: u.x, y: u.y };
      }
    }
  }

  /** Returns the result once decided. */
  update(): 'victory' | 'defeat' | null {
    const { world, mission } = this;
    mission.radio?.forEach((r, i) => {
      if (this.spoken.has(i) || !this.due(r.cue)) return;
      this.spoken.add(i);
      world.events.emit('radio', { speaker: r.speaker, text: r.text });
    });
    mission.relief?.forEach((r, i) => {
      if (this.relieved.has(i) || !this.due(r.cue)) return;
      this.relieved.add(i);
      const units = this.deploy(PLAYER, world.places[r.at], r.units);
      if (units.length) world.events.emit('arrived', { units });
    });
    mission.raids.forEach((r, i) => this.raid(r, this.raids[i]));

    const gone = mission.protect?.find((name) => this.lost.has(name));
    if (gone) return this.fail(`${gone} was lost.`);
    if (!world.units(PLAYER).some((u) => u.def.weapon) && !world.buildings(PLAYER).some((b) => b.def.produces || b.def.dropoff)) {
      return this.fail('Every Union unit on the field was lost.');
    }
    const left = this.timeLeft();
    const stage = mission.stages[this.stage];
    if (stage.type === 'destroy' && left !== null && left <= 0) return this.fail(`${stage.name} got away.`);
    if (!this.complete(stage)) return null;
    this.stage++;
    this.stageBegan = world.time;
    if (this.stage >= mission.stages.length) return 'victory';
    world.events.emit('stage', { index: this.stage });
    return null;
  }

  /** Seconds left on the current objective's clock, if it has one. */
  timeLeft(): number | null {
    const s = this.mission.stages[this.stage];
    const limit = s?.type === 'survive' ? s.seconds : s?.type === 'destroy' ? s.within : undefined;
    return limit === undefined ? null : Math.max(0, limit - (this.world.time - this.stageBegan));
  }

  /** Where the current objective is, for the map and the camera. */
  goal(): Vec | null {
    const s = this.mission.stages[this.stage];
    if (s?.type === 'reach') return this.world.places[s.place];
    if (s?.type === 'destroy') return this.named(s.name) ?? null;
    if (s?.type === 'destroyAll' && !this.raidsPending()) {
      const left = [...this.world.entities.values()].filter((e) => e.owner === ENEMY);
      if (left.length <= STRAGGLERS) return left[0] ?? null;
    }
    return null;
  }

  private named(name: string) {
    for (const e of this.world.entities.values()) if (e.name === name) return e;
    return undefined;
  }

  private due(cue: Cue): boolean {
    return 'at' in cue ? this.world.time >= cue.at : 'after' in cue ? this.stage > cue.after : this.lost.has(cue.lost);
  }

  private complete(s: Stage): boolean {
    const { world } = this;
    if (s.type === 'survive') return this.timeLeft() === 0;
    if (s.type === 'destroy') return this.lost.has(s.name);
    if (s.type === 'reach') {
      const p = world.places[s.place];
      return world.units(PLAYER).some((u) => (!s.name || u.name === s.name) && Math.hypot(u.x - p.x, u.y - p.y) < 7);
    }
    if (this.raidsPending()) return false;
    for (const e of world.entities.values()) if (e.owner === ENEMY) return false;
    return true;
  }

  /** Attack groups still to come count as undefeated, but endless raids end with the buildings that send them. */
  private raidsPending(): boolean {
    return this.mission.raids.some((r, i) => !r.every && this.raids[i].count === 0 && (r.lands || !!this.source(r)));
  }

  private fail(why: string): 'defeat' {
    this.failure = why;
    return 'defeat';
  }

  private source(r: Raid) {
    const p = this.world.places[r.from];
    const d = (b: Vec): number => Math.hypot(b.x - p.x, b.y - p.y);
    return this.world.buildings(ENEMY)
      .filter((b) => (UNITS[r.units[0][0]].air ? b.def.pads : ['foundry', 'grotto', 'slipway', 'stronghold'].includes(b.kind)))
      .sort((a, b) => d(a) - d(b))[0];
  }

  private raid(r: Raid, state: { next: number; count: number }): void {
    const { world } = this;
    if (state.next < 0) {
      if (!this.due(r.cue)) return;
      state.next = world.time;
    }
    if (world.time < state.next) return;
    const n = state.count++;
    state.next = r.every ? world.time + r.every * world.level.pause : Infinity;
    const base = r.lands ? null : this.source(r);
    if (!base && !r.lands) return;
    // A field already full of raiders needs no more of them.
    if (r.every && world.units(ENEMY).length > 170) return;
    const units = scaled(r.units, (1 + n * (r.grow ?? 0)) * world.level.raids);
    const from = base ?? world.places[r.from];
    const group = this.deploy(ENEMY, from, units, r.name);
    const target = r.to ? world.places[r.to] : world.nearestOf(from, PLAYER);
    if (target) world.advance(group, target);
    world.events.emit('raid', { size: group.length, at: { x: from.x, y: from.y } });
  }

  private deploy(owner: Owner, at: Vec, units: Troops, name = ''): Unit[] {
    const { world } = this;
    const all = units.flatMap(([kind, count]) => Array.from({ length: count }, () => ({ def: UNITS[kind] })));
    const spots = world.openGround(at, all.length, undefined, all.length ? roomFor(all) : 1);
    const out: Unit[] = [];
    for (const [kind, count] of units) {
      for (let i = 0; i < count; i++) {
        const spot = spots[out.length];
        if (!spot) return out;
        const u = world.addUnit(kind, owner, spot.x, spot.y);
        u.name = name;
        if (u.def.air) park(world, u);
        out.push(u);
      }
    }
    return out;
  }
}
