import type { Berth } from './formation';
import type { FleetSim } from './FleetSim';
import { isActive } from './entities';
import { deployArrivals } from './scenario';
import { THEATRES, nearestTheatre } from './system';
import type { Owner, Vec3 } from './system';

/** Ships that appear together. For reinforcements `at` is an offset from the defenders: `x` away from the planet, `z` along their line. */
export interface Group {
  /** Index into THEATRES. */
  station: number;
  at: Vec3;
  ships: Berth[];
  /** Which numbered fleet it belongs to; defaults to its place in the list. */
  fleet?: number;
  /** Holds its ground until an enemy comes near. */
  waits?: boolean;
}

/** Seconds into the mission, or the moment a stage (numbered from 0) is completed. */
export type Cue = { at: number } | { after: number } | { lost: string };

export type Stage =
  | { type: 'destroyAll'; text: string }
  | { type: 'destroy'; ship: string; text: string; within?: number }
  | { type: 'survive'; seconds: number; text: string }
  | { type: 'reach'; ship: string; world: number; text: string };

export interface Line {
  speaker: string;
  text: string;
}

export interface Mission {
  id: string;
  title: string;
  /** Index into THEATRES of the world shown behind the briefing. */
  world: number;
  briefing: Line[];
  fleets: Group[];
  /** Fighter wings the player starts with. */
  wings: number;
  arrivals: { cue: Cue; owner: Owner; wings: number; groups: Group[] }[];
  /** Completed in order; finishing the last one wins. */
  stages: Stage[];
  /** Ships whose loss ends the mission. */
  protect?: string[];
  radio?: (Line & { cue: Cue })[];
  victory: string;
}

/** Runs arrivals, radio and objectives. Returns the result once decided. */
export function updateMission(sim: FleetSim): 'victory' | 'defeat' | null {
  const { mission } = sim;
  const elapsed = sim.time - sim.began;
  const due = (cue: Cue): boolean =>
    'at' in cue ? elapsed >= cue.at : 'after' in cue ? sim.stage > cue.after : sim.lost.has(cue.lost);
  mission.arrivals.forEach((a, i) => {
    if (sim.arrived.has(i) || !due(a.cue)) return;
    sim.arrived.add(i);
    deployArrivals(sim, a.owner, a.groups, a.wings);
  });
  speak(sim, due);

  const fallen = mission.protect?.find((name) => sim.lost.has(name));
  if (fallen) return fail(sim, `${fallen} was lost.`);
  // Ships still burning count until they break up, so the result never precedes the explosion.
  if (!sim.ships.some((s) => s.owner === 'union')) return fail(sim, 'The last of your ships was lost.');
  const stage = mission.stages[sim.stage];
  if (stage.type === 'destroy' && stage.within && sim.time - sim.stageBegan > stage.within && !sim.lost.has(stage.ship)) {
    return fail(sim, `${stage.ship} got away.`);
  }
  if (!complete(sim, stage)) return null;
  sim.stage++;
  sim.stageBegan = sim.time;
  sim.events.emit('stage', { index: sim.stage });
  speak(sim, due);
  return sim.stage >= mission.stages.length ? 'victory' : null;
}

function speak(sim: FleetSim, due: (cue: Cue) => boolean): void {
  sim.mission.radio?.forEach((r, i) => {
    if (sim.spoken.has(i) || !due(r.cue)) return;
    sim.spoken.add(i);
    sim.events.emit('radio', { speaker: r.speaker, text: r.text });
  });
}

function fail(sim: FleetSim, reason: string): 'defeat' {
  sim.failure = reason;
  return 'defeat';
}

function complete(sim: FleetSim, stage: Stage): boolean {
  switch (stage.type) {
    case 'survive':
      return sim.time - sim.stageBegan >= stage.seconds;
    case 'destroy':
      return sim.lost.has(stage.ship);
    case 'reach': {
      const ship = sim.ships.find((s) => s.name === stage.ship);
      return isActive(ship) && nearestTheatre(ship.position) === THEATRES[stage.world];
    }
    case 'destroyAll':
      return !sim.ships.some((s) => s.owner === 'ascendancy')
        && sim.mission.arrivals.every((a, i) => a.owner === 'union' || sim.arrived.has(i));
  }
}

/** Seconds left on the current stage's clock, or null if it has none. */
export function timeLeft(sim: FleetSim): number | null {
  const stage = sim.mission.stages[sim.stage];
  const limit = stage?.type === 'survive' ? stage.seconds : stage?.type === 'destroy' ? stage.within : undefined;
  return limit === undefined ? null : Math.max(0, limit - (sim.time - sim.stageBegan));
}
