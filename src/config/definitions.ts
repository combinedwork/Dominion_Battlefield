/** All balance data lives here. Distances are in tiles, times in seconds. */
export type Owner = 'terran' | 'syndicate';
export type UnitKind = 'harvester' | 'scout' | 'tank' | 'raider' | 'ravager';
export type BuildingKind = 'hq' | 'refinery' | 'factory' | 'turret' | 'stronghold' | 'sentinel';

export const PLAYER: Owner = 'terran';
export const ENEMY: Owner = 'syndicate';

export interface WeaponDef {
  damage: number;
  range: number;
  cooldown: number;
  projectileSpeed: number;
  style: 'bolt' | 'shell';
}

export interface UnitDef {
  kind: UnitKind;
  name: string;
  description: string;
  cost: number;
  buildTime: number;
  hp: number;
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

export const UNITS: Record<UnitKind, UnitDef> = {
  harvester: {
    kind: 'harvester', name: 'Harvester', description: 'Collects energy automatically. Unarmed.',
    cost: 600, buildTime: 12, hp: 500, speed: 2.1, turnRate: 3, radius: 0.45, sight: 6, capacity: 400,
  },
  scout: {
    kind: 'scout', name: 'Lynx Scout', description: 'Fast attack buggy with twin pulse guns.',
    cost: 300, buildTime: 7, hp: 170, speed: 3.6, turnRate: 6, radius: 0.33, sight: 8,
    weapon: { damage: 9, range: 4.6, cooldown: 0.45, projectileSpeed: 16, style: 'bolt' },
  },
  tank: {
    kind: 'tank', name: 'Vanguard Tank', description: 'Main battle tank with a heavy rail cannon.',
    cost: 700, buildTime: 13, hp: 440, speed: 2.2, turnRate: 3.2, radius: 0.43, sight: 7,
    weapon: { damage: 46, range: 5.6, cooldown: 1.6, projectileSpeed: 14, style: 'shell' },
  },
  raider: {
    kind: 'raider', name: 'Syndicate Raider', description: 'Fast hostile skirmisher.',
    cost: 0, buildTime: 0, hp: 130, speed: 3.2, turnRate: 6, radius: 0.33, sight: 7,
    weapon: { damage: 8, range: 4.3, cooldown: 0.5, projectileSpeed: 16, style: 'bolt' },
  },
  ravager: {
    kind: 'ravager', name: 'Syndicate Ravager', description: 'Heavily armoured hostile siege tank.',
    cost: 0, buildTime: 0, hp: 380, speed: 1.9, turnRate: 2.8, radius: 0.45, sight: 7,
    weapon: { damage: 38, range: 5.3, cooldown: 1.7, projectileSpeed: 13, style: 'shell' },
  },
};

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  hq: {
    kind: 'hq', name: 'Command HQ', description: 'Terran Union headquarters.',
    cost: 0, buildTime: 0, hp: 2500, w: 3, h: 3, sight: 10, dropoff: true,
  },
  refinery: {
    kind: 'refinery', name: 'Energy Refinery', description: 'Drop-off point. Comes with a free Harvester.',
    cost: 800, buildTime: 12, hp: 1100, w: 3, h: 2, sight: 7, dropoff: true, bonusUnit: 'harvester',
  },
  factory: {
    kind: 'factory', name: 'Vehicle Factory', description: 'Produces vehicles.',
    cost: 1000, buildTime: 15, hp: 1400, w: 3, h: 3, sight: 7, produces: ['scout', 'tank', 'harvester'],
  },
  turret: {
    kind: 'turret', name: 'Sentry Turret', description: 'Automated defence cannon.',
    cost: 500, buildTime: 8, hp: 650, w: 1, h: 1, sight: 8, requires: 'factory',
    weapon: { damage: 30, range: 7, cooldown: 1, projectileSpeed: 16, style: 'shell' },
  },
  stronghold: {
    kind: 'stronghold', name: 'Syndicate Stronghold', description: 'Enemy command post. Destroy it.',
    cost: 0, buildTime: 0, hp: 2400, w: 3, h: 3, sight: 10,
  },
  sentinel: {
    kind: 'sentinel', name: 'Syndicate Sentinel', description: 'Enemy defence tower.',
    cost: 0, buildTime: 0, hp: 550, w: 1, h: 1, sight: 8,
    weapon: { damage: 24, range: 6.5, cooldown: 1.1, projectileSpeed: 15, style: 'shell' },
  },
};

export const BUILD_MENU: BuildingKind[] = ['refinery', 'factory', 'turret'];
export const UNIT_MENU: UnitKind[] = ['scout', 'tank', 'harvester'];

export const RULES = {
  mapSize: 64,
  tickRate: 30,
  startingEnergy: 2000,
  /** New structures must be within this many tiles of an existing one. */
  buildRadius: 7,
  maxQueue: 5,
  unitCap: 40,
  sellRefund: 0.5,
  gatherRate: 45,
  unloadRate: 200,
  firstWaveAt: 150,
  waveInterval: 80,
  maxWaveSize: 8,
};
