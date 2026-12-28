import { ENEMY, menuFor, PLAYER, RULES } from '../src/config/definitions';
import type { BuildingKind } from '../src/config/definitions';
import type { Difficulty } from '../src/config/difficulty';
import type { Vec } from '../src/core/vec';
import { commands } from '../src/sim/commands';
import type { Mission } from '../src/sim/mission';
import type { Building, Unit } from '../src/sim/entities';
import { World } from '../src/sim/World';

export const STEP = 1 / RULES.tickRate;

/** A small quiet field with one base each, for testing rules in isolation. */
export const FIELD: Mission = {
  id: 'test', title: 'Test', world: 'Test', biome: 'green', seed: 7, money: 2000, briefing: [], victory: '',
  buildings: [{ owner: 'union', kind: 'hq', at: 'home' }, { owner: 'ascendancy', kind: 'stronghold', at: 'enemy' }],
  forces: [
    { owner: 'union', at: 'home', dx: 5, dy: -4, units: [['tank', 2], ['scout', 2]] },
    { owner: 'union', at: 'home', dx: 4, dy: 4, units: [['harvester', 1]] },
  ],
  raids: [], stages: [{ type: 'destroyAll', text: '' }], extras: false,
};

/** Runs the simulation for up to `seconds`, stopping early once `until` is true. Returns elapsed time. */
export function run(world: World, seconds: number, until?: () => boolean): number {
  let t = 0;
  while (t < seconds && !until?.()) {
    world.step(STEP);
    t += STEP;
  }
  return t;
}

export function placeAnywhere(world: World, kind: BuildingKind): Building | null {
  const { x, y } = world.places.home;
  for (let r = 0; r < 24; r++) {
    for (let ty = y - r; ty <= y + r; ty++) {
      for (let tx = x - r; tx <= x + r; tx++) {
        if (Math.max(Math.abs(tx - x), Math.abs(ty - y)) !== r || !commands.checkPlacement(world, kind, tx, ty).ok) continue;
        return commands.placeBuilding(world, kind, tx, ty);
      }
    }
  }
  return null;
}

/** Plays a mission like a competent person, knowing only what its units have seen: builds an economy, masses an army, then goes for the objective. */
export function play(mission: Mission, seconds = 1500, difficulty: Difficulty = 'normal'): World {
  const world = new World(mission, RULES.mapSize, difficulty);
  let attacking = false;
  for (let i = 0; i < seconds * RULES.tickRate && world.status === 'playing'; i++) {
    if (i % 60 === 0) {
      manageBase(world);
      attacking = command(world, attacking);
    }
    world.step(STEP);
  }
  return world;
}

function manageBase(world: World): void {
  if (world.supply.ammo < 600) commands.buyAmmo(world);
  const have = (kind: BuildingKind): number => world.buildings(PLAYER).filter((b) => b.kind === kind).length;
  if (!have('hq')) return;
  const { biome } = world.mission;
  const { worker, yard } = menuFor(biome);
  const want: Record<string, number> = { refinery: 2, barracks: 1, factory: 2, airfield: 0, turret: 3, flak: 2, dock: 2, battery: 3, shipyard: 2 };
  const next = menuFor(world.mission.biome).buildings.find((k) => have(k) < Math.min(want[k], k === yard && have('refinery') < 2 ? 1 : 9));
  if (next && !commands.buildBlocker(world, next)) placeAnywhere(world, next);
  const count = (kind: string): number => world.units(PLAYER).filter((u) => u.kind === kind).length;
  const jobs = world.buildings(PLAYER).reduce((n, b) => n + b.queue.length, 0);
  if (jobs > 6 || (next && world.money < 1800)) return;
  if (count(worker) < 5) commands.queueUnit(world, worker);
  if (biome === 'sea') {
    const rarest = ([['destroyer', 4], ['cruiser', 2], ['battleship', 1], ['barracuda', 1]] as const).map(([k, share]) => ({ k, n: count(k) / share })).sort((a, b) => a.n - b.n)[0].k;
    commands.queueUnit(world, rarest);
    return;
  }
  if (biome === 'deep') {
    commands.queueUnit(world, count('seawolf') * 5 < count('barracuda') ? 'seawolf' : 'barracuda');
    return;
  }
  commands.queueUnit(world, count('artillery') * 5 < count('tank') ? 'artillery' : 'tank');
  commands.queueUnit(world, count('rockets') * 2 < count('rifles') ? 'rockets' : 'rifles');
  if (have('airfield')) commands.queueUnit(world, 'jet');
}

function command(world: World, attacking: boolean): boolean {
  const { runner, mission } = world;
  const stage = mission.stages[runner.stage];
  const army = world.units(PLAYER).filter((u) => u.def.weapon);
  const free = army.filter((u) => u.order.type === 'idle');
  const { home } = world.places;
  const mean = army.reduce((m, u) => ({ x: m.x + u.x / army.length, y: m.y + u.y / army.length }), { x: 0, y: 0 });
  const hasBase = world.hasBuilding(PLAYER, menuFor(mission.biome).yard);
  const send = (units: Unit[], to: Vec): void => commands.attackMove(world, units.map((u) => u.id), to);

  if (stage.type === 'reach' && stage.name) {
    // The army clears the road in short hops and the passenger keeps close behind it.
    const goal = world.places[stage.place];
    const cargo = world.units(PLAYER).find((u) => u.name === stage.name);
    if (!cargo) return true;
    const road = world.paths.find(cargo, goal);
    let ahead: Vec = cargo;
    for (const p of road) {
      ahead = p;
      if (Math.hypot(p.x - cargo.x, p.y - cargo.y) > 14) break;
    }
    if (free.length > army.length * 0.7) {
      const there = Math.hypot(mean.x - ahead.x, mean.y - ahead.y) < 9;
      if (there) commands.move(world, [cargo.id], ahead);
      else send(free, ahead);
    }
    return true;
  }
  if (stage.type === 'survive') return false;
  const ready = !hasBase || army.length >= (mission.biome === 'sea' ? 18 : 34) || (stage.type === 'destroy' && !!stage.within && world.time > 170);
  if (!attacking && !ready) return false;
  if (attacking && hasBase && army.length < (mission.biome === 'sea' ? 6 : 12)) {
    commands.move(world, army.map((u) => u.id), { x: home.x + 9, y: home.y - 9 });
    return false;
  }
  const targets = [...world.entities.values()].filter((e) => e.owner === ENEMY && world.vision[PLAYER].knows(e));
  const post = hasBase ? mean : world.buildings(PLAYER).find((b) => b.name) ?? mean;
  const nearest = (list: Vec[]): Vec | undefined => [...list].sort((a, b) => Math.hypot(a.x - post.x, a.y - post.y) - Math.hypot(b.x - post.x, b.y - post.y))[0];
  // With nothing in sight it searches: first where it has never been, then round and round.
  const places = Object.values(world.places);
  const unknown = places.filter((p) => !world.vision[PLAYER].explored[world.map.index(p.x, p.y)]);
  // A lone outpost is held until the last announced attack has come, not left to go exploring.
  const lastRaid = Math.max(0, ...mission.raids.map((r) => ('at' in r.cue ? r.cue.at : 0)));
  const hold = !hasBase && post !== mean && world.time < lastRaid + 60 ? post : undefined;
  const goal = runner.goal() ?? nearest(targets) ?? hold ?? nearest(unknown) ?? places[Math.floor(world.time / 45) % places.length];
  send(free, goal);
  return true;
}
