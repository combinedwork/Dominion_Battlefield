import type { ShipEntity } from './entities';
import type { FleetSim } from './FleetSim';
import { FIGHTERS_PER_WING, HOSTILE_WINGS, UNION_WINGS } from './system';
import type { ShipClass, Vec3 } from './system';
import { toWorld } from './vector';

const WARP_TIME = 2.2;

type Berth = [ShipClass, string, Vec3];
/** A group's anchor relative to the flagship's formation, and its ships relative to that anchor. */
interface Group {
  at: Vec3;
  ships: Berth[];
}

const UNION: Group[] = [
  {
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
];

/** Hostile anchors are offsets from the flagship: `x` away from Aurelia, `z` along the line of battle. */
const HOSTILES: Group[] = [
  {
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
];

/** Three fleets strung out along Aurelia's orbit, some 3000 units from end to end. */
export function deployUnion(sim: FleetSim): void {
  const fleets = UNION.map((g, group) => g.ships.map(([shipClass, name, p]) =>
    sim.addShip(shipClass, 'union', name, { x: g.at.x + p.x, y: g.at.y + p.y, z: g.at.z + p.z }, group)));
  const [[flagship, carrier, cruiser, escort], second, third] = fleets;
  sim.flagship = flagship;
  const hosts = [
    carrier, flagship, cruiser, carrier, second[0], sim.station, third[0], escort, second[1], third[0],
    carrier, flagship, third[1], carrier, second[0], cruiser, third[0], third[2], second[2], third[0],
  ];
  for (let i = 0; i < UNION_WINGS; i++) {
    sim.addWing('union', `Strike Wing ${String(i + 1).padStart(2, '0')}`, i * FIGHTERS_PER_WING, hosts[i % hosts.length]);
  }
}

/** Warps three battlegroups in on a wide arc on the side facing away from Aurelia. */
export function deployHostiles(sim: FleetSim): void {
  const lead = sim.flagship;
  const along = toWorld({ x: 0, y: 0, z: 1 }, lead.heading);
  const span = Math.hypot(lead.position.x, lead.position.z);
  const away = { x: lead.position.x / span, z: lead.position.z / span };
  const ships: ShipEntity[] = [];
  HOSTILES.forEach((g, group) => {
    const anchor = {
      x: lead.position.x + away.x * g.at.x + along.x * g.at.z,
      y: lead.position.y + g.at.y,
      z: lead.position.z + away.z * g.at.x + along.z * g.at.z,
    };
    // Arrive facing the middle of the union line, but biased towards the fleet opposite.
    const aim = { x: lead.position.x + along.x * g.at.z * 0.6, z: lead.position.z + along.z * g.at.z * 0.6 };
    const heading = Math.atan2(aim.x - anchor.x, aim.z - anchor.z);
    for (const [shipClass, name, slot] of g.ships) {
      const s = sim.addShip(shipClass, 'ascendancy', name, slot, group);
      const offset = toWorld(slot, heading);
      const to = { x: anchor.x + offset.x, y: anchor.y + offset.y, z: anchor.z + offset.z };
      s.heading = s.previousHeading = heading;
      const from = sim.time + ships.length * 0.16;
      s.order = { type: 'warp', to, from, until: from + WARP_TIME };
      // Waits far astern of its arrival point until its turn.
      s.position = { x: to.x - Math.sin(heading) * 9000, y: to.y, z: to.z - Math.cos(heading) * 9000 };
      s.previous = { ...s.position };
      ships.push(s);
    }
  });
  const hosts = ships.filter((s) => s.radius > 40);
  for (let i = 0; i < HOSTILE_WINGS; i++) {
    const first = (UNION_WINGS + i) * FIGHTERS_PER_WING;
    sim.addWing('ascendancy', `Hostile Wing ${String(i + 1).padStart(2, '0')}`, first, hosts[i % hosts.length]);
  }
}
