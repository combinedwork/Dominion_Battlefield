import type { ShipEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { line } from './formation';
import type { Group, Mission } from './mission';
import { approachRun, patrolPoint } from './navigation';
import { HOSTILE_WINGS, JUMP, THEATRES, UNION_WINGS, nearestTheatre } from './system';
import type { Owner } from './system';
import { toWorld } from './vector';

/** The Union order of battle, on patrol at three worlds. */
export const UNION: Group[] = [
  {
    station: 0,
    at: { x: 0, y: 0, z: 0 },
    ships: [
      ['battleship', 'UNS Resolute', { x: 0, y: 0, z: 0 }],
      ['carrier', 'UNS Long Meridian', { x: 125, y: -14, z: -95 }],
      ['cruiser', 'UNS Evening Star', { x: -98, y: 16, z: 38 }],
      ['frigate', 'UNS Pike', { x: 60, y: 22, z: 118 }],
      ['frigate', 'UNS Halberd', { x: -36, y: -16, z: 142 }],
      ['frigate', 'UNS Glaive', { x: 208, y: 8, z: -20 }],
      ['frigate', 'UNS Partisan', { x: -168, y: -6, z: -48 }],
      ['frigate', 'UNS Voulge', { x: 66, y: 26, z: -190 }],
      ['frigate', 'UNS Ranseur', { x: -62, y: -20, z: -142 }],
    ],
  },
  {
    station: 0,
    at: { x: 230, y: 60, z: 1500 },
    ships: [
      ['battleship', 'UNS Steadfast', { x: 0, y: 0, z: 0 }],
      ['cruiser', 'UNS Northern Light', { x: 120, y: 14, z: 30 }],
      ['cruiser', 'UNS First Watch', { x: -120, y: -10, z: 10 }],
      ['frigate', 'UNS Lance', { x: 50, y: 20, z: 130 }],
      ['frigate', 'UNS Javelin', { x: -60, y: -18, z: 125 }],
      ['frigate', 'UNS Sabre', { x: 190, y: 0, z: -60 }],
      ['frigate', 'UNS Cutlass', { x: -190, y: 10, z: -70 }],
    ],
  },
  {
    station: 0,
    at: { x: 230, y: -50, z: -1500 },
    ships: [
      ['carrier', 'UNS Wide Horizon', { x: 0, y: 0, z: 0 }],
      ['cruiser', 'UNS Quiet Harbour', { x: 125, y: 14, z: 60 }],
      ['cruiser', 'UNS Morning Tide', { x: -125, y: -12, z: 50 }],
      ['frigate', 'UNS Falchion', { x: 55, y: 18, z: 135 }],
      ['frigate', 'UNS Rapier', { x: -55, y: -18, z: 130 }],
      ['frigate', 'UNS Scimitar', { x: 195, y: 4, z: -30 }],
      ['frigate', 'UNS Claymore', { x: -195, y: 8, z: -40 }],
    ],
  },
  {
    station: 1,
    at: { x: 0, y: 0, z: 480 },
    ships: line(['battleship', 'UNS Indomitable'], ['cruiser', 'UNS Winter Sun'], ['cruiser', 'UNS Long Reach'], ['frigate', 'UNS Halfmoon'], ['frigate', 'UNS Partridge'], ['frigate', 'UNS Kestrel'], ['frigate', 'UNS Merlin']),
  },
  {
    station: 1,
    at: { x: 160, y: 40, z: -520 },
    ships: line(['carrier', 'UNS Far Meridian'], ['cruiser', 'UNS Clear Water'], ['cruiser', 'UNS Second Dawn'], ['frigate', 'UNS Osprey'], ['frigate', 'UNS Harrier'], ['frigate', 'UNS Goshawk'], ['frigate', 'UNS Falcon']),
  },
  {
    station: 2,
    at: { x: 40, y: 0, z: 420 },
    ships: line(['battleship', 'UNS Vigilant'], ['cruiser', 'UNS Ember Road'], ['cruiser', 'UNS High Summer'], ['frigate', 'UNS Anvil'], ['frigate', 'UNS Hammer'], ['frigate', 'UNS Tongs'], ['frigate', 'UNS Bellows']),
  },
  {
    station: 2,
    at: { x: 180, y: -40, z: -460 },
    ships: line(['carrier', 'UNS Open Sky'], ['cruiser', 'UNS Lodestar'], ['cruiser', 'UNS Fair Wind'], ['frigate', 'UNS Granite'], ['frigate', 'UNS Basalt'], ['frigate', 'UNS Flint'], ['frigate', 'UNS Slate']),
  },
];

/** The Ascendancy's full strength. */
export const HOSTILES: Group[] = [
  {
    station: 0,
    at: { x: 1700, y: 40, z: 150 },
    ships: [
      ['dreadnought', 'Unbroken Vow', { x: 0, y: 10, z: 0 }],
      ['reaver', 'Hollow Crown', { x: 135, y: -18, z: 55 }],
      ['reaver', 'Red Inheritance', { x: -140, y: 26, z: 40 }],
      ['raider', 'Ember I', { x: 60, y: 24, z: 130 }],
      ['raider', 'Ember II', { x: -62, y: -14, z: 135 }],
      ['raider', 'Ember III', { x: 205, y: 6, z: 110 }],
      ['raider', 'Ember IV', { x: -210, y: 0, z: 100 }],
    ],
  },
  {
    station: 0,
    at: { x: 1500, y: 180, z: 2300 },
    ships: [
      ['dreadnought', 'Last Sermon', { x: 0, y: 0, z: 0 }],
      ['reaver', 'Broken Oath', { x: 135, y: 10, z: 40 }],
      ['reaver', 'Pale Verdict', { x: -135, y: -16, z: 40 }],
      ['raider', 'Cinder I', { x: 60, y: 24, z: 130 }],
      ['raider', 'Cinder II', { x: -60, y: -20, z: 130 }],
      ['raider', 'Cinder III', { x: 200, y: 0, z: 90 }],
      ['raider', 'Cinder IV', { x: -200, y: 0, z: 90 }],
    ],
  },
  {
    station: 0,
    at: { x: 1500, y: -140, z: -2100 },
    ships: [
      ['reaver', 'Iron Lament', { x: 0, y: 0, z: 0 }],
      ['reaver', 'Grief Eternal', { x: 130, y: 14, z: -20 }],
      ['reaver', 'Burning Psalm', { x: -130, y: -14, z: -20 }],
      ['raider', 'Ash I', { x: 60, y: 20, z: 100 }],
      ['raider', 'Ash II', { x: -60, y: -20, z: 100 }],
      ['raider', 'Ash III', { x: 190, y: 0, z: 60 }],
      ['raider', 'Ash IV', { x: -190, y: 0, z: 60 }],
      ['raider', 'Ash V', { x: 0, y: 40, z: 150 }],
    ],
  },
  {
    station: 1,
    at: { x: 1700, y: 120, z: 1000 },
    ships: line(['dreadnought', 'Tithe of Iron'], ['reaver', 'Drowned Choir'], ['reaver', 'Cold Liturgy'], ['raider', 'Rime I'], ['raider', 'Rime II'], ['raider', 'Rime III'], ['raider', 'Rime IV'], ['raider', 'Rime V']),
  },
  {
    station: 1,
    at: { x: 1600, y: -60, z: -1000 },
    ships: line(['reaver', 'Empty Throne'], ['reaver', 'Ninth Ruin'], ['reaver', 'Silent Accord'], ['raider', 'Frost I'], ['raider', 'Frost II'], ['raider', 'Frost III'], ['raider', 'Frost IV']),
  },
  {
    station: 2,
    at: { x: 1600, y: 100, z: 950 },
    ships: line(['dreadnought', 'Ashen Crown'], ['reaver', 'Furnace Hymn'], ['reaver', 'Molten Creed'], ['raider', 'Slag I'], ['raider', 'Slag II'], ['raider', 'Slag III'], ['raider', 'Slag IV'], ['raider', 'Slag V']),
  },
  {
    station: 2,
    at: { x: 1500, y: -80, z: -950 },
    ships: line(['reaver', 'Kindled Wrath'], ['reaver', 'Bitter Flame'], ['reaver', 'Last Kiln'], ['raider', 'Soot I'], ['raider', 'Soot II'], ['raider', 'Soot III'], ['raider', 'Soot IV']),
  },
];

/** Everything at once: all fleets, all worlds, no story. */
export const SKIRMISH: Mission = {
  id: 'skirmish',
  title: 'System war',
  world: 0,
  briefing: [],
  fleets: UNION,
  wings: UNION_WINGS,
  arrivals: [{ cue: { at: 0 }, owner: 'ascendancy', wings: HOSTILE_WINGS, groups: HOSTILES }],
  stages: [{ type: 'destroyAll', text: 'Destroy the Ascendancy fleet' }],
  victory: 'Caldera Reach holds.',
};

/** Puts the player's starting fleets on patrol. */
export function deployFleets(sim: FleetSim): void {
  const { fleets, wings } = sim.mission;
  const ships = fleets.flatMap((g, i) => g.ships.map(([shipClass, name, p]) =>
    sim.addShip(shipClass, 'union', name, { x: g.at.x + p.x, y: g.at.y + p.y, z: g.at.z + p.z }, g.fleet ?? i, g.station)));
  sim.flagship = ships[0];
  addWings(sim, 'union', ships, wings);
}

/** Warps groups in around the player's line at each world, or around its patrol orbit if nobody is there. */
export function deployArrivals(sim: FleetSim, owner: Owner, groups: Group[], wings: number): void {
  const ships: ShipEntity[] = [];
  groups.forEach((g, i) => {
    const { body, orbit } = THEATRES[g.station];
    const lead = sim.fleet('union').find((s) => nearestTheatre(s.position).body === body);
    const base = lead ? lead.position : patrolPoint(sim, g.station);
    const span = Math.hypot(base.x - body.position.x, base.z - body.position.z);
    const away = { x: (base.x - body.position.x) / span, z: (base.z - body.position.z) / span };
    const along = { x: -away.z, z: away.x };
    // Offsets are from the patrol orbit, so arrivals keep clear of the planet wherever the lead ship is.
    const out = Math.max(span, orbit) + g.at.x;
    const anchor = {
      x: body.position.x + away.x * out + along.x * g.at.z,
      y: body.position.y + 90 + g.at.y,
      z: body.position.z + away.z * out + along.z * g.at.z,
    };
    // Arrive facing the middle of the union line, but biased towards the ships opposite.
    const aim = { x: base.x + along.x * g.at.z * 0.6, z: base.z + along.z * g.at.z * 0.6 };
    const heading = Math.atan2(aim.x - anchor.x, aim.z - anchor.z);
    g.ships.forEach(([shipClass, name, slot], n) => {
      const s = sim.addShip(shipClass, owner, name, slot, g.fleet ?? i, g.station);
      const offset = toWorld(slot, heading);
      const to = { x: anchor.x + offset.x, y: anchor.y + offset.y, z: anchor.z + offset.z };
      s.heading = s.previousHeading = heading;
      s.waits = !!g.waits;
      const from = sim.time + n * 0.2 + i * 0.4;
      const run = approachRun(to, heading);
      s.order = { type: 'warp', to, from, until: from + JUMP.arrival, run, then: { type: 'hold' } };
      // Waits far astern of its arrival point until its turn.
      s.position = { x: to.x - Math.sin(heading) * run, y: to.y, z: to.z - Math.cos(heading) * run };
      s.previous = { ...s.position };
      ships.push(s);
    });
  });
  addWings(sim, owner, ships, wings);
}

/** Shares wings out among the capital ships; carriers take three shares. */
function addWings(sim: FleetSim, owner: Owner, ships: ShipEntity[], count: number): void {
  const capitals = ships.filter((s) => s.radius > 40);
  const hosts = [...(capitals.length ? capitals : ships), ...capitals.filter((s) => s.shipClass === 'carrier').flatMap((s) => [s, s])];
  const guarded = owner === 'union' && ships.some((s) => s.station === 0);
  for (let i = 0; i < count; i++) {
    const first = sim.reserveWing(owner);
    if (first < 0) return;
    // The shipyard keeps a small guard of its own.
    const host = guarded && i % 40 === 5 ? sim.station : hosts[i % hosts.length];
    const label = owner === 'union' ? 'Strike Wing' : 'Hostile Wing';
    sim.addWing(owner, `${label} ${String(i + 1).padStart(2, '0')}`, first, host);
  }
}
