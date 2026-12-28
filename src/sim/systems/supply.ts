import { BUILDINGS, ENEMY, PLAYER, RULES, UNITS } from '../../config/definitions';
import type { WeaponDef } from '../../config/definitions';
import type { Vec } from '../../core/vec';
import type { Entity } from '../entities';
import type { Place } from '../GameMap';
import type { World } from '../World';

/** Lies on the field until a unit of the player's comes past. */
export interface Crate extends Vec {
  id: number;
  money: number;
  ammo: number;
}

/** Extra work on offer, one piece at a time, paid in credits and ammunition. */
export interface Job {
  type: 'hunt' | 'harvest' | 'scout' | 'raze' | 'salvage';
  text: string;
  need: number;
  have: number;
  money: number;
  ammo: number;
  place?: Vec;
}

const JOBS: Job['type'][] = ['hunt', 'harvest', 'scout', 'raze', 'salvage'];
const NAMES: Partial<Record<Place, string>> = { west: 'west', south: 'south', northWest: 'north-west', southEast: 'south-east', north: 'north', east: 'east', centre: 'middle' };
/** Quiet corners where supplies lie waiting from the start. */
const CACHES: Place[] = ['west', 'south', 'northWest', 'southEast'];
/** How near a unit must come to pick a crate up, in tiles. */
const REACH = 1.6;
const MOST_CRATES = 40;
/** Seconds between one job and the next. */
const PAUSE = 6;

/** Rounds one shot takes: the heavier the blow, the more. */
export const roundsFor = (weapon: WeaponDef): number => Math.max(1, Math.round(weapon.damage / 10));
/** Credits paid for destroying something. */
export const bounty = (e: Entity): number => Math.max(10, Math.round((e.maxHp * (e.type === 'building' ? 0.15 : 0.12)) / 5) * 5);

/** The player's ammunition and every way to earn more of it, and money besides harvesting. */
export class Supply {
  ammo: number;
  crates: Crate[] = [];
  job: Job | null = null;
  jobsDone = 0;
  private salvage = 0;
  private nextJob = 12;
  private nextCrate = 1;
  /** Money earned lately, for the rate per minute. */
  private takings: { time: number; money: number }[] = [];

  constructor(private world: World) {
    const { mission } = world;
    const armed = mission.forces.filter((f) => f.owner === PLAYER).flatMap((f) => f.units).reduce((n, [kind, count]) => n + (UNITS[kind].weapon ? count : 0), 0);
    this.ammo = Math.round((RULES.startingAmmo + armed * RULES.ammoPerUnit) * world.level.supplies);
    if (mission.extras === false) return;
    world.events.on('destroyed', ({ entity }) => entity.owner === ENEMY && this.reward(entity));
    for (const name of CACHES) {
      const p = world.places[name];
      if (mission.buildings.some((b) => b.at === name)) continue;
      this.drop({ x: p.x - 2, y: p.y + 2 }, 0, 300);
      this.drop({ x: p.x + 2, y: p.y - 1 }, 300, 0);
    }
  }

  /** Takes the rounds for one shot. False when the stock is empty. */
  spend(weapon: WeaponDef): boolean {
    const had = this.ammo > 0;
    this.ammo = Math.max(0, this.ammo - roundsFor(weapon));
    return had;
  }

  /** Credits and ammunition gained at a place on the field. Harvested money has been added already, as it was unloaded. */
  earn(at: Vec, money: number, ammo: number, why: 'harvest' | 'bounty' | 'crate' | 'job'): void {
    if (why !== 'harvest') this.world.money += money;
    this.ammo += ammo;
    if (money) this.takings.push({ time: this.world.time, money });
    this.world.events.emit('earned', { x: at.x, y: at.y, money, ammo, why });
    if (this.job?.type === 'harvest' && why === 'harvest') this.advance(money);
    if (this.job?.type === 'salvage' && why === 'crate') this.advance(1);
  }

  /** Credits earned over the last minute. */
  perMinute(): number {
    return this.takings.reduce((n, t) => n + t.money, 0);
  }

  update(): void {
    const { world } = this;
    if (world.tick % 10) return;
    while (this.takings.length && this.takings[0].time < world.time - 60) this.takings.shift();
    if (world.mission.extras === false) return;
    const units = world.units(PLAYER).filter((u) => !u.def.air || u.landed);
    this.crates = this.crates.filter((c) => {
      if (!units.some((u) => Math.hypot(u.x - c.x, u.y - c.y) < REACH + u.def.radius)) return true;
      this.earn(c, c.money, c.ammo, 'crate');
      return false;
    });
    const { job } = this;
    if (job?.type === 'scout' && units.some((u) => Math.hypot(u.x - job.place!.x, u.y - job.place!.y) < 6)) this.advance(1);
    // The last building may fall to something that was not a job at the time.
    if (job?.type === 'raze' && !world.buildings(ENEMY).length) this.job = null;
    if (job?.type === 'harvest' && !this.canHarvest()) this.job = null;
    if (!this.job && world.time >= this.nextJob) this.offer();
  }

  private reward(e: Entity): void {
    this.earn(e, bounty(e), 0, 'bounty');
    if (this.job?.type === 'hunt' && e.type === 'unit') this.advance(1);
    if (this.job?.type === 'raze' && e.type === 'building') this.advance(1);
    if (e.type === 'unit' && (e.def.air || e.def.armour === 'soft')) return;
    this.salvage += e.maxHp;
    if (this.salvage < RULES.salvagePerCrate) return;
    const crates = Math.min(3, Math.floor(this.salvage / RULES.salvagePerCrate));
    this.salvage -= crates * RULES.salvagePerCrate;
    this.drop(e, 0, RULES.crateAmmo * crates);
  }

  private drop(at: Vec, money: number, ammo: number): void {
    const tile = this.world.map.nearestPassable(at.x, at.y);
    if (!tile || this.crates.length >= MOST_CRATES) return;
    this.crates.push({ id: this.nextCrate++, x: tile.x + 0.5, y: tile.y + 0.5, money, ammo });
  }

  private advance(by: number): void {
    const { job, world } = this;
    if (!job) return;
    job.have = Math.min(job.need, job.have + by);
    if (job.have < job.need) return;
    this.job = null;
    this.jobsDone++;
    this.nextJob = world.time + PAUSE;
    const home = world.buildings(PLAYER)[0] ?? world.units(PLAYER)[0] ?? world.places.home;
    this.earn(job.place ?? home, job.money, job.ammo, 'job');
  }

  /** The next piece of work that can be done on this field, in turn. */
  private offer(): void {
    for (let i = 0; i < JOBS.length; i++) {
      const job = this.make(JOBS[(this.jobsDone + i) % JOBS.length]);
      if (!job) continue;
      this.job = job;
      return;
    }
  }

  /** Whether there is anything to dig up, and somebody to do it. */
  private canHarvest(): boolean {
    const { world } = this;
    return world.buildings(PLAYER).some((b) => BUILDINGS[b.kind].dropoff) && world.units(PLAYER).some((u) => u.def.capacity) && world.map.crystals.some((c) => c > 0);
  }

  private make(type: Job['type']): Job | null {
    const { world, jobsDone } = this;
    const level = Math.floor(jobsDone / JOBS.length);
    const pay = { have: 0, money: 400 + level * 200, ammo: 300 + level * 100 };
    if (type === 'hunt') {
      const need = 8 + level * 6;
      return world.units(ENEMY).length ? { type, text: `Destroy ${need} enemy units`, need, ...pay } : null;
    }
    if (type === 'harvest') {
      const need = 1600 + level * 1200;
      return this.canHarvest() ? { type, text: `Harvest $${need.toLocaleString('en')} of crystal`, need, ...pay } : null;
    }
    if (type === 'raze') return world.buildings(ENEMY).length ? { type, text: 'Destroy an enemy building', need: 1, ...pay } : null;
    if (type === 'salvage') return this.crates.length >= 3 ? { type, text: 'Pick up 3 supply crates', need: 3, ...pay } : null;
    const { explored } = world.vision[PLAYER];
    const place = (Object.keys(NAMES) as Place[]).find((p) => !explored[world.map.index(world.places[p].x, world.places[p].y)]);
    return place ? { type, text: `Send a unit to scout the ${NAMES[place]}`, need: 1, place: world.places[place], ...pay } : null;
  }
}
