/** All balance data lives here. Distances are in tiles (one tile is 8 metres), times in seconds. */
export type Owner = 'union' | 'ascendancy';
export type UnitKind =
  | 'harvester' | 'rifles' | 'scout' | 'tank' | 'artillery' | 'crawler'
  | 'zealots' | 'raider' | 'ravager' | 'mortar' | 'colossus';
export type BuildingKind =
  | 'hq' | 'refinery' | 'barracks' | 'factory' | 'turret' | 'relay' | 'hospital'
  | 'stronghold' | 'foundry' | 'sentinel' | 'depot';

export const PLAYER: Owner = 'union';
export const ENEMY: Owner = 'ascendancy';

export type Armour = 'soft' | 'light' | 'heavy' | 'structure';
/** `arc` rounds fly to where the target stood and burst; everything else follows its target. */
export type WeaponStyle = 'rifle' | 'bolt' | 'shell' | 'arc' | 'lance';

export interface WeaponDef {
  damage: number;
  range: number;
  cooldown: number;
  projectileSpeed: number;
  style: WeaponStyle;
  /** Burst radius in tiles. */
  splash?: number;
}

/** Damage multiplier of each weapon against each kind of armour. */
export const VERSUS: Record<WeaponStyle, Record<Armour, number>> = {
  rifle: { soft: 1.3, light: 0.8, heavy: 0.4, structure: 0.4 },
  bolt: { soft: 1.4, light: 1, heavy: 0.6, structure: 0.5 },
  shell: { soft: 0.5, light: 1.1, heavy: 1, structure: 1 },
  arc: { soft: 1.2, light: 0.8, heavy: 0.6, structure: 1.6 },
  lance: { soft: 0.8, light: 1, heavy: 1.2, structure: 1.2 },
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
  /** Energy carried per trip; only harvesters have this. */
  capacity?: number;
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
  requires?: BuildingKind;
  /** Harvesters can unload here. */
  dropoff?: boolean;
  produces?: UnitKind[];
  /** Unit delivered free when construction completes. */
  bonusUnit?: UnitKind;
}

const unit = (kind: UnitKind, d: Omit<UnitDef, 'kind'>): UnitDef => ({ kind, ...d });
const building = (kind: BuildingKind, d: Omit<BuildingDef, 'kind' | 'armour'>): BuildingDef => ({ kind, armour: 'structure', ...d });

export const UNITS: Record<UnitKind, UnitDef> = {
  harvester: unit('harvester', {
    name: 'Harvester', description: 'Gathers energy crystal on its own. Unarmed.',
    cost: 600, buildTime: 10, hp: 700, armour: 'heavy', speed: 3, turnRate: 3, radius: 0.55, sight: 7, capacity: 400,
  }),
  rifles: unit('rifles', {
    name: 'Rifle Squad', description: 'Five troopers. Cheap, and good against infantry.',
    cost: 120, buildTime: 4, hp: 170, armour: 'soft', speed: 2.3, turnRate: 9, radius: 0.42, sight: 9,
    weapon: { damage: 8, range: 5.5, cooldown: 0.5, projectileSpeed: 34, style: 'rifle' },
  }),
  scout: unit('scout', {
    name: 'Lynx Scout', description: 'Fast buggy that sees further than anything else.',
    cost: 300, buildTime: 6, hp: 230, armour: 'light', speed: 5.2, turnRate: 6, radius: 0.4, sight: 14,
    weapon: { damage: 11, range: 6, cooldown: 0.4, projectileSpeed: 26, style: 'bolt' },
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
  zealots: unit('zealots', {
    name: 'Ember Zealots', description: 'Ascendancy infantry.',
    cost: 0, buildTime: 0, hp: 150, armour: 'soft', speed: 2.4, turnRate: 9, radius: 0.42, sight: 9,
    weapon: { damage: 7, range: 5.2, cooldown: 0.5, projectileSpeed: 34, style: 'rifle' },
  }),
  raider: unit('raider', {
    name: 'Cinder Raider', description: 'Fast Ascendancy skirmisher.',
    cost: 0, buildTime: 0, hp: 190, armour: 'light', speed: 4.6, turnRate: 6, radius: 0.4, sight: 10,
    weapon: { damage: 10, range: 5.6, cooldown: 0.45, projectileSpeed: 26, style: 'bolt' },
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
};

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hq: building('hq', {
    name: 'Command HQ', description: 'Union headquarters. Harvesters can unload here.',
    cost: 0, buildTime: 0, hp: 3600, w: 4, h: 4, sight: 12, dropoff: true,
  }),
  refinery: building('refinery', {
    name: 'Energy Refinery', description: 'Turns crystal into energy. Comes with a free Harvester.',
    cost: 800, buildTime: 10, hp: 1500, w: 4, h: 3, sight: 8, dropoff: true, bonusUnit: 'harvester',
  }),
  barracks: building('barracks', {
    name: 'Barracks', description: 'Trains rifle squads.',
    cost: 400, buildTime: 7, hp: 1100, w: 3, h: 2, sight: 8, produces: ['rifles'],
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
};

export const BUILD_MENU: BuildingKind[] = ['refinery', 'barracks', 'factory', 'turret'];
export const UNIT_MENU: UnitKind[] = ['rifles', 'scout', 'tank', 'artillery', 'harvester'];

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
  /** How far guards chase before going back to their post. */
  leash: 16,
};
