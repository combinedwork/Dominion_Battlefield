/** All balance data lives here. Distances are in tiles (one tile is 8 metres), times in seconds. */
export type Owner = 'union' | 'ascendancy';
export type UnitKind =
  | 'harvester' | 'rifles' | 'rockets' | 'medics' | 'scout' | 'tank' | 'artillery' | 'crawler'
  | 'jet' | 'bomber' | 'manta' | 'barracuda' | 'seawolf'
  | 'barge' | 'cutter' | 'destroyer' | 'cruiser' | 'battleship' | 'skiff' | 'corsair' | 'bombard' | 'leviathan'
  | 'zealots' | 'slingers' | 'raider' | 'ravager' | 'mortar' | 'colossus' | 'wasp' | 'eel' | 'lurker' | 'kraken';
export type BuildingKind =
  | 'hq' | 'refinery' | 'barracks' | 'factory' | 'airfield' | 'turret' | 'flak' | 'relay' | 'hospital' | 'dock' | 'battery' | 'shipyard'
  | 'stronghold' | 'foundry' | 'sentinel' | 'depot' | 'aerie' | 'spire' | 'grotto' | 'urchin' | 'slipway';

export const PLAYER: Owner = 'union';
export const ENEMY: Owner = 'ascendancy';

export type Armour = 'soft' | 'light' | 'heavy' | 'air' | 'structure';
/** `arc` rounds, bombs and depth charges land where the target stood and burst; everything else follows its target. */
export type WeaponStyle = 'rifle' | 'bolt' | 'shell' | 'arc' | 'lance' | 'missile' | 'bomb' | 'torpedo' | 'depth';

export interface WeaponDef {
  damage: number;
  range: number;
  cooldown: number;
  projectileSpeed: number;
  style: WeaponStyle;
  /** Burst radius in tiles. */
  splash?: number;
  /** What it can be aimed at. Only the ground unless it says otherwise. */
  aims?: 'air' | 'both';
}

/** Damage multiplier of each weapon against each kind of armour. */
export const VERSUS: Record<WeaponStyle, Record<Armour, number>> = {
  rifle: { soft: 1.3, light: 0.8, heavy: 0.4, air: 0.5, structure: 0.4 },
  bolt: { soft: 1.4, light: 1, heavy: 0.6, air: 1, structure: 0.5 },
  shell: { soft: 0.5, light: 1.1, heavy: 1, air: 1, structure: 1 },
  arc: { soft: 1.2, light: 0.8, heavy: 0.6, air: 0.5, structure: 1.6 },
  lance: { soft: 0.8, light: 1, heavy: 1.2, air: 1, structure: 1.2 },
  missile: { soft: 0.5, light: 1.1, heavy: 1.15, air: 1.3, structure: 0.7 },
  bomb: { soft: 1.2, light: 1.1, heavy: 0.9, air: 0, structure: 1.4 },
  torpedo: { soft: 1, light: 1, heavy: 1, air: 0, structure: 1.1 },
  depth: { soft: 1, light: 1, heavy: 1, air: 0, structure: 0 },
};

export interface UnitDef {
  kind: UnitKind;
  name: string;
  description: string;
  cost: number;
  buildTime: number;
  hp: number;
  armour: Armour;
  speed: number;
  turnRate: number;
  radius: number;
  sight: number;
  weapon?: WeaponDef;
  /** Used on whatever the main weapon cannot hit. */
  second?: WeaponDef;
  /** Credits' worth of crystal carried per trip; only harvesters have this. */
  capacity?: number;
  /** Flies over everything, and needs an airfield to rearm after this many rounds. */
  air?: boolean;
  ammo?: number;
  /** Sails on the surface. */
  ship?: boolean;
  /** Submarines glide this many metres above the sea floor. Only torpedoes and depth charges reach them. */
  hover?: number;
  /** Health given per second to the most badly hurt soldiers within range. */
  heals?: { rate: number; range: number };
}

export interface BuildingDef {
  kind: BuildingKind;
  name: string;
  description: string;
  cost: number;
  buildTime: number;
  hp: number;
  armour: 'structure';
  w: number;
  h: number;
  sight: number;
  weapon?: WeaponDef;
  second?: WeaponDef;
  requires?: BuildingKind;
  /** Harvesters can unload here. */
  dropoff?: boolean;
  produces?: UnitKind[];
  /** Comes with a free harvester. */
  bonus?: boolean;
  /** Aircraft land and rearm here. */
  pads?: boolean;
}

const unit = (kind: UnitKind, d: Omit<UnitDef, 'kind'>): UnitDef => ({ kind, ...d });
const building = (kind: BuildingKind, d: Omit<BuildingDef, 'kind' | 'armour'>): BuildingDef => ({ kind, armour: 'structure', ...d });

export const UNITS: Record<UnitKind, UnitDef> = {
  harvester: unit('harvester', {
    name: 'Harvester', description: 'Gathers crystal on its own and brings it in for credits. Unarmed.',
    cost: 600, buildTime: 10, hp: 700, armour: 'heavy', speed: 3, turnRate: 3, radius: 0.55, sight: 7, capacity: 400,
  }),
  rifles: unit('rifles', {
    name: 'Rifle Squad', description: 'Five troopers. Cheap, and good against infantry.',
    cost: 120, buildTime: 4, hp: 170, armour: 'soft', speed: 2.3, turnRate: 9, radius: 0.42, sight: 9,
    weapon: { damage: 8, range: 5.5, cooldown: 0.5, projectileSpeed: 34, style: 'rifle' },
  }),
  rockets: unit('rockets', {
    name: 'Rocket Squad', description: 'Soldiers with launchers. Good against tanks and jets, weak against infantry.',
    cost: 250, buildTime: 6, hp: 170, armour: 'soft', speed: 2.1, turnRate: 9, radius: 0.42, sight: 10,
    weapon: { damage: 44, range: 8.5, cooldown: 2.2, projectileSpeed: 17, style: 'missile', aims: 'both' },
  }),
  medics: unit('medics', {
    name: 'Medic Team', description: 'Heals soldiers nearby, even under fire.',
    cost: 200, buildTime: 6, hp: 170, armour: 'soft', speed: 2.4, turnRate: 9, radius: 0.42, sight: 9, heals: { rate: 16, range: 5 },
    weapon: { damage: 3, range: 4.5, cooldown: 0.6, projectileSpeed: 34, style: 'rifle' },
  }),
  scout: unit('scout', {
    name: 'Lynx Scout', description: 'Fast buggy that sees further than anything else.',
    cost: 300, buildTime: 6, hp: 230, armour: 'light', speed: 5.2, turnRate: 6, radius: 0.4, sight: 14,
    weapon: { damage: 11, range: 6, cooldown: 0.4, projectileSpeed: 26, style: 'bolt', aims: 'both' },
  }),
  tank: unit('tank', {
    name: 'Vanguard Tank', description: 'Main battle tank with a heavy rail cannon.',
    cost: 700, buildTime: 10, hp: 620, armour: 'heavy', speed: 3, turnRate: 3.2, radius: 0.52, sight: 9,
    weapon: { damage: 58, range: 7.5, cooldown: 1.6, projectileSpeed: 26, style: 'shell' },
  }),
  artillery: unit('artillery', {
    name: 'Longbow Artillery', description: 'Outranges its own sight, so keep others in front to spot for it.',
    cost: 900, buildTime: 13, hp: 260, armour: 'light', speed: 2.4, turnRate: 2.6, radius: 0.52, sight: 10,
    weapon: { damage: 85, range: 14, cooldown: 3.6, projectileSpeed: 11, style: 'arc', splash: 1.6 },
  }),
  crawler: unit('crawler', {
    name: 'Colony Crawler', description: 'Carries a thousand people. Unarmed.',
    cost: 0, buildTime: 0, hp: 2400, armour: 'heavy', speed: 2.1, turnRate: 1.6, radius: 0.8, sight: 8,
  }),
  jet: unit('jet', {
    name: 'Kestrel Jet', description: 'Strike jet with guided missiles. Hits ground and air, then returns to rearm.',
    cost: 900, buildTime: 11, hp: 280, armour: 'air', speed: 11, turnRate: 2.4, radius: 0.5, sight: 12, air: true, ammo: 6,
    weapon: { damage: 52, range: 8, cooldown: 0.35, projectileSpeed: 22, style: 'missile', aims: 'both' },
  }),
  bomber: unit('bomber', {
    name: 'Anvil Bomber', description: 'Drops a stick of heavy bombs on buildings and armour. Cannot fight other aircraft.',
    cost: 1300, buildTime: 15, hp: 460, armour: 'air', speed: 8, turnRate: 1.8, radius: 0.6, sight: 11, air: true, ammo: 6,
    weapon: { damage: 135, range: 2.2, cooldown: 0.14, projectileSpeed: 2.6, style: 'bomb', splash: 1.8 },
  }),
  manta: unit('manta', {
    name: 'Manta Scout', description: 'Small fast submarine. Its sonar reaches further than anything else.',
    cost: 350, buildTime: 6, hp: 270, armour: 'light', speed: 4.8, turnRate: 4, radius: 0.45, sight: 14, hover: 9,
    weapon: { damage: 17, range: 6.5, cooldown: 0.7, projectileSpeed: 14, style: 'torpedo' },
  }),
  barracuda: unit('barracuda', {
    name: 'Barracuda Submarine', description: 'Attack submarine with heavy torpedoes.',
    cost: 750, buildTime: 10, hp: 640, armour: 'heavy', speed: 2.9, turnRate: 2.4, radius: 0.6, sight: 10, hover: 8,
    weapon: { damage: 62, range: 8, cooldown: 1.7, projectileSpeed: 11, style: 'torpedo' },
  }),
  seawolf: unit('seawolf', {
    name: 'Seawolf Submarine', description: 'Long-range giant. Outranges towers, but needs others to spot for it.',
    cost: 1500, buildTime: 16, hp: 900, armour: 'heavy', speed: 2, turnRate: 1.4, radius: 0.8, sight: 10, hover: 11,
    weapon: { damage: 150, range: 13, cooldown: 4.2, projectileSpeed: 9, style: 'torpedo', splash: 1.6 },
  }),
  barge: unit('barge', {
    name: 'Harvest Barge', description: 'Gathers crystal from the shallows on its own and brings it in for credits. Unarmed.',
    cost: 600, buildTime: 10, hp: 800, armour: 'heavy', speed: 3, turnRate: 2.6, radius: 0.7, sight: 8, capacity: 400, ship: true,
  }),
  cutter: unit('cutter', {
    name: 'Petrel Patrol Boat', description: 'Fast boat that sees further than any other ship. Its guns can hit aircraft.',
    cost: 350, buildTime: 6, hp: 320, armour: 'light', speed: 4.8, turnRate: 3.6, radius: 0.65, sight: 14, ship: true,
    weapon: { damage: 14, range: 7, cooldown: 0.4, projectileSpeed: 28, style: 'bolt', aims: 'both' },
  }),
  destroyer: unit('destroyer', {
    name: 'Halberd Destroyer', description: 'Hunts submarines with depth charges and fights ships with its guns.',
    cost: 800, buildTime: 10, hp: 780, armour: 'heavy', speed: 3.3, turnRate: 2, radius: 1.2, sight: 12, ship: true,
    weapon: { damage: 50, range: 8.5, cooldown: 1.4, projectileSpeed: 26, style: 'shell' },
    second: { damage: 125, range: 6, cooldown: 1.6, projectileSpeed: 8, style: 'depth', splash: 2 },
  }),
  cruiser: unit('cruiser', {
    name: 'Bastion Cruiser', description: 'Guided missiles for ships and aircraft alike. Cannot hit submarines.',
    cost: 1200, buildTime: 13, hp: 1050, armour: 'heavy', speed: 2.6, turnRate: 1.5, radius: 1.45, sight: 12, ship: true,
    weapon: { damage: 72, range: 11, cooldown: 1.5, projectileSpeed: 19, style: 'missile', aims: 'both' },
  }),
  battleship: unit('battleship', {
    name: 'Sovereign Battleship', description: 'Three turrets that outrange everything afloat. Helpless against submarines, so give it an escort.',
    cost: 2200, buildTime: 20, hp: 2600, armour: 'heavy', speed: 1.9, turnRate: 0.9, radius: 1.9, sight: 11, ship: true,
    weapon: { damage: 165, range: 15, cooldown: 3.2, projectileSpeed: 14, style: 'arc', splash: 1.9 },
  }),
  zealots: unit('zealots', {
    name: 'Ember Zealots', description: 'Ascendancy infantry.',
    cost: 0, buildTime: 0, hp: 150, armour: 'soft', speed: 2.4, turnRate: 9, radius: 0.42, sight: 9,
    weapon: { damage: 7, range: 5.2, cooldown: 0.5, projectileSpeed: 34, style: 'rifle' },
  }),
  slingers: unit('slingers', {
    name: 'Ember Slingers', description: 'Ascendancy rocket troops.',
    cost: 0, buildTime: 0, hp: 150, armour: 'soft', speed: 2.2, turnRate: 9, radius: 0.42, sight: 10,
    weapon: { damage: 34, range: 8, cooldown: 2.3, projectileSpeed: 16, style: 'missile', aims: 'both' },
  }),
  raider: unit('raider', {
    name: 'Cinder Raider', description: 'Fast Ascendancy skirmisher.',
    cost: 0, buildTime: 0, hp: 190, armour: 'light', speed: 4.6, turnRate: 6, radius: 0.4, sight: 10,
    weapon: { damage: 10, range: 5.6, cooldown: 0.45, projectileSpeed: 26, style: 'bolt', aims: 'both' },
  }),
  ravager: unit('ravager', {
    name: 'Ravager', description: 'Ascendancy siege tank, built from mining plate.',
    cost: 0, buildTime: 0, hp: 540, armour: 'heavy', speed: 2.7, turnRate: 2.8, radius: 0.55, sight: 9,
    weapon: { damage: 48, range: 7, cooldown: 1.7, projectileSpeed: 24, style: 'shell' },
  }),
  mortar: unit('mortar', {
    name: 'Slag Mortar', description: 'Ascendancy artillery.',
    cost: 0, buildTime: 0, hp: 220, armour: 'light', speed: 2.2, turnRate: 2.4, radius: 0.5, sight: 10,
    weapon: { damage: 60, range: 12, cooldown: 4, projectileSpeed: 10, style: 'arc', splash: 1.5 },
  }),
  colossus: unit('colossus', {
    name: 'Colossus', description: 'A walking excavator with a mining lance.',
    cost: 0, buildTime: 0, hp: 5200, armour: 'heavy', speed: 1.7, turnRate: 1.2, radius: 1.05, sight: 12,
    weapon: { damage: 190, range: 9.5, cooldown: 2.6, projectileSpeed: 70, style: 'lance', splash: 0.9 },
  }),
  wasp: unit('wasp', {
    name: 'Wasp', description: 'Ascendancy strike jet, rebuilt from cargo lifters.',
    cost: 0, buildTime: 0, hp: 210, armour: 'air', speed: 10, turnRate: 2.3, radius: 0.5, sight: 11, air: true, ammo: 5,
    weapon: { damage: 36, range: 7, cooldown: 0.4, projectileSpeed: 20, style: 'missile', aims: 'both' },
  }),
  eel: unit('eel', {
    name: 'Eel', description: 'Small, fast Ascendancy submarine.',
    cost: 0, buildTime: 0, hp: 220, armour: 'light', speed: 4.4, turnRate: 4, radius: 0.42, sight: 10, hover: 8,
    weapon: { damage: 14, range: 6, cooldown: 0.7, projectileSpeed: 13, style: 'torpedo' },
  }),
  lurker: unit('lurker', {
    name: 'Lurker', description: 'Ascendancy attack submarine, once an ice drill.',
    cost: 0, buildTime: 0, hp: 540, armour: 'heavy', speed: 2.7, turnRate: 2.2, radius: 0.6, sight: 9, hover: 8,
    weapon: { damage: 48, range: 7.5, cooldown: 1.8, projectileSpeed: 10, style: 'torpedo' },
  }),
  kraken: unit('kraken', {
    name: 'Kraken', description: 'A drowned factory that learned to swim.',
    cost: 0, buildTime: 0, hp: 4800, armour: 'heavy', speed: 1.6, turnRate: 0.9, radius: 1.3, sight: 12, hover: 14,
    weapon: { damage: 165, range: 10, cooldown: 2.8, projectileSpeed: 10, style: 'torpedo', splash: 1.4 },
  }),
  skiff: unit('skiff', {
    name: 'Skiff', description: 'Fast Ascendancy gunboat.',
    cost: 0, buildTime: 0, hp: 260, armour: 'light', speed: 4.5, turnRate: 3.6, radius: 0.55, sight: 11, ship: true,
    weapon: { damage: 12, range: 6.5, cooldown: 0.45, projectileSpeed: 26, style: 'bolt', aims: 'both' },
  }),
  corsair: unit('corsair', {
    name: 'Corsair', description: 'Ascendancy warship, once an ore carrier. Drops depth charges.',
    cost: 0, buildTime: 0, hp: 680, armour: 'heavy', speed: 2.9, turnRate: 1.8, radius: 1.2, sight: 11, ship: true,
    weapon: { damage: 42, range: 8, cooldown: 1.5, projectileSpeed: 24, style: 'shell' },
    second: { damage: 95, range: 5.5, cooldown: 1.9, projectileSpeed: 8, style: 'depth', splash: 1.9 },
  }),
  bombard: unit('bombard', {
    name: 'Bombard', description: 'Ascendancy barge with a mortar the size of a house.',
    cost: 0, buildTime: 0, hp: 620, armour: 'heavy', speed: 2, turnRate: 1.3, radius: 1.25, sight: 11, ship: true,
    weapon: { damage: 105, range: 12.5, cooldown: 4, projectileSpeed: 11, style: 'arc', splash: 1.7 },
  }),
  leviathan: unit('leviathan', {
    name: 'Leviathan', description: 'A floating refinery with a mining lance at its bow.',
    cost: 0, buildTime: 0, hp: 5600, armour: 'heavy', speed: 1.5, turnRate: 0.7, radius: 2.2, sight: 13, ship: true,
    weapon: { damage: 200, range: 10.5, cooldown: 2.6, projectileSpeed: 70, style: 'lance', splash: 1 },
    second: { damage: 110, range: 6, cooldown: 2, projectileSpeed: 8, style: 'depth', splash: 2 },
  }),
};

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hq: building('hq', {
    name: 'Command HQ', description: 'Union headquarters. Harvesters can unload here.',
    cost: 0, buildTime: 0, hp: 3600, w: 4, h: 4, sight: 12, dropoff: true,
  }),
  refinery: building('refinery', {
    name: 'Crystal Refinery', description: 'Turns crystal into credits. Comes with a free harvester.',
    cost: 800, buildTime: 10, hp: 1500, w: 4, h: 3, sight: 8, dropoff: true, bonus: true,
  }),
  barracks: building('barracks', {
    name: 'Barracks', description: 'Trains soldiers.',
    cost: 400, buildTime: 7, hp: 1100, w: 3, h: 2, sight: 8, produces: ['rifles', 'rockets', 'medics'],
  }),
  factory: building('factory', {
    name: 'Vehicle Factory', description: 'Builds vehicles.',
    cost: 1000, buildTime: 13, hp: 1900, w: 4, h: 4, sight: 8, produces: ['scout', 'tank', 'artillery', 'harvester'],
  }),
  turret: building('turret', {
    name: 'Sentry Turret', description: 'Automated defence cannon.',
    cost: 500, buildTime: 7, hp: 900, w: 2, h: 2, sight: 11, requires: 'barracks',
    weapon: { damage: 42, range: 9.5, cooldown: 1, projectileSpeed: 28, style: 'shell' },
  }),
  airfield: building('airfield', {
    name: 'Airfield', description: 'Builds aircraft and has pads for four of them.',
    cost: 1200, buildTime: 13, hp: 1500, w: 5, h: 4, sight: 11, requires: 'factory', produces: ['jet', 'bomber'], pads: true,
  }),
  flak: building('flak', {
    name: 'Flak Gun', description: 'Tears up aircraft. Cannot aim at the ground.',
    cost: 500, buildTime: 7, hp: 800, w: 2, h: 2, sight: 13, requires: 'barracks',
    weapon: { damage: 15, range: 13, cooldown: 0.16, projectileSpeed: 40, style: 'bolt', aims: 'air' },
  }),
  dock: building('dock', {
    name: 'Submarine Dock', description: 'Builds submarines and harvesters.',
    cost: 1000, buildTime: 13, hp: 1900, w: 4, h: 4, sight: 10, produces: ['manta', 'barracuda', 'seawolf', 'harvester'],
  }),
  battery: building('battery', {
    name: 'Torpedo Battery', description: 'Automated torpedo launcher. Hits ships and submarines.',
    cost: 500, buildTime: 7, hp: 900, w: 2, h: 2, sight: 11, requires: 'dock',
    weapon: { damage: 44, range: 9.5, cooldown: 1.1, projectileSpeed: 13, style: 'torpedo' },
  }),
  shipyard: building('shipyard', {
    name: 'Shipyard', description: 'Builds warships, submarines and barges.',
    cost: 1000, buildTime: 13, hp: 2100, w: 5, h: 4, sight: 11, produces: ['cutter', 'destroyer', 'cruiser', 'battleship', 'manta', 'barracuda', 'barge'],
  }),
  relay: building('relay', {
    name: 'Relay Station', description: 'Carries every signal between Cinder and the rest of the Reach.',
    cost: 0, buildTime: 0, hp: 3200, w: 3, h: 3, sight: 10,
  }),
  hospital: building('hospital', {
    name: 'Field Hospital', description: 'Takes anyone, from either side.',
    cost: 0, buildTime: 0, hp: 2600, w: 4, h: 3, sight: 9,
  }),
  stronghold: building('stronghold', {
    name: 'Stronghold', description: 'Ascendancy command post.',
    cost: 0, buildTime: 0, hp: 3400, w: 4, h: 4, sight: 12,
  }),
  foundry: building('foundry', {
    name: 'Foundry', description: 'Sends out Ascendancy attack groups.',
    cost: 0, buildTime: 0, hp: 1900, w: 4, h: 3, sight: 9,
  }),
  sentinel: building('sentinel', {
    name: 'Sentinel Tower', description: 'Ascendancy defence tower.',
    cost: 0, buildTime: 0, hp: 750, w: 2, h: 2, sight: 11,
    weapon: { damage: 34, range: 9, cooldown: 1.1, projectileSpeed: 26, style: 'shell' },
  }),
  depot: building('depot', {
    name: 'Fuel Depot', description: 'Ice melted down for reactor fuel.',
    cost: 0, buildTime: 0, hp: 1400, w: 3, h: 3, sight: 8,
  }),
  aerie: building('aerie', {
    name: 'Aerie', description: 'Ascendancy air base. Without it their jets cannot rearm.',
    cost: 0, buildTime: 0, hp: 1500, w: 5, h: 4, sight: 11, pads: true,
  }),
  spire: building('spire', {
    name: 'Needle Spire', description: 'Ascendancy anti-aircraft tower.',
    cost: 0, buildTime: 0, hp: 650, w: 2, h: 2, sight: 12,
    weapon: { damage: 9, range: 11, cooldown: 0.2, projectileSpeed: 38, style: 'bolt', aims: 'air' },
  }),
  grotto: building('grotto', {
    name: 'Grotto', description: 'Ascendancy submarine yard.',
    cost: 0, buildTime: 0, hp: 1900, w: 4, h: 4, sight: 10,
  }),
  urchin: building('urchin', {
    name: 'Urchin', description: 'Ascendancy torpedo tower.',
    cost: 0, buildTime: 0, hp: 750, w: 2, h: 2, sight: 11,
    weapon: { damage: 36, range: 9, cooldown: 1.2, projectileSpeed: 12, style: 'torpedo' },
  }),
  slipway: building('slipway', {
    name: 'Slipway', description: 'Launches Ascendancy ships.',
    cost: 0, buildTime: 0, hp: 2000, w: 5, h: 4, sight: 11,
  }),
};

interface Menu {
  buildings: BuildingKind[];
  units: UnitKind[];
  /** What gathers crystal here. */
  worker: UnitKind;
  /** Stands in for required structures that cannot be built here. */
  yard: BuildingKind;
}
/** What can be built on dry land, on the open sea and on the sea floor. */
export const MENUS: Record<'land' | 'sea' | 'deep', Menu> = {
  land: {
    buildings: ['refinery', 'barracks', 'factory', 'airfield', 'turret', 'flak'],
    units: ['rifles', 'rockets', 'medics', 'scout', 'tank', 'artillery', 'jet', 'bomber', 'harvester'], worker: 'harvester', yard: 'factory',
  },
  sea: {
    buildings: ['refinery', 'shipyard', 'airfield', 'turret', 'flak', 'battery'],
    units: ['cutter', 'destroyer', 'cruiser', 'battleship', 'manta', 'barracuda', 'jet', 'bomber', 'barge'], worker: 'barge', yard: 'shipyard',
  },
  deep: { buildings: ['refinery', 'dock', 'battery'], units: ['manta', 'barracuda', 'seawolf', 'harvester'], worker: 'harvester', yard: 'dock' },
};
export const menuFor = (biome: string): Menu => MENUS[biome === 'deep' || biome === 'sea' ? biome : 'land'];

export const RULES = {
  mapSize: 160,
  tickRate: 30,
  /** New structures must be within this many tiles of an existing one. */
  buildRadius: 10,
  maxQueue: 9,
  unitCap: 120,
  sellRefund: 0.5,
  gatherRate: 48,
  unloadRate: 260,
  /** Rounds in stock at the start: a reserve, and more for every armed unit. */
  startingAmmo: 1000,
  ammoPerUnit: 25,
  /** What one purchase gives and costs. */
  ammoPack: 500,
  ammoPrice: 300,
  /** Health of wrecked vehicles and buildings that makes up one crate of ammunition. */
  salvagePerCrate: 1000,
  crateAmmo: 50,
  /** How much slower everything fires with no ammunition left. */
  dryRate: 3,
  /** How far guards chase before going back to their post. */
  leash: 16,
};
