import { PLAYER, RULES } from '../config/definitions';
import type { BuildingKind, UnitKind } from '../config/definitions';
import { harder } from '../config/difficulty';
import type { Difficulty } from '../config/difficulty';
import { Emitter } from '../core/Emitter';
import type { Vec } from '../core/vec';
import { commands } from '../sim/commands';
import { distanceTo } from '../sim/entities';
import type { Building, Entity, Unit } from '../sim/entities';
import type { Mission } from '../sim/mission';
import { World } from '../sim/World';
import { CAMPAIGN, DEEP_SKIRMISH, SEA_SKIRMISH, SKIRMISH } from '../story/campaign';
import { loadDifficulty, loadProgress, saveDifficulty, saveProgress } from './progress';
import { loadSound, saveSound } from './soundSettings';
import type { SoundSettings } from './soundSettings';

/** What is over the battlefield: the title menu, the mission list with its briefing, or nothing. */
export type Screen = 'title' | 'campaign' | 'play';
/** What the next click on the ground means. */
export type PointerMode = { type: 'normal' } | { type: 'place'; kind: BuildingKind } | { type: 'attackMove' };
export type Quality = 'auto' | 'high' | 'performance';
export interface RadioMessage {
  id: number;
  speaker: string;
  text: string;
  /** Simulation time at which it fades. */
  until: number;
}

interface ClientEvents {
  /** A different battlefield is now `client.world`. */
  world: Record<string, never>;
  /** Move the camera to a point on the ground. */
  focus: Vec;
  /** The player gave an order that was obeyed. */
  order: { kind: 'move' | 'attack' };
}

const STEP = 1 / RULES.tickRate;

/** Rounds left at which the player is warned. */
export const LOW_AMMO = 400;

/**
 * State shared by the scene, input and React HUD. The simulation does not know about it, and the
 * renderer and HUD only talk to each other through it.
 */
export class GameClient {
  world: World;
  readonly events = new Emitter<ClientEvents>();
  readonly selection = new Set<number>();
  readonly groups = new Map<number, number[]>();
  /** Pictures of everything that can be built, as data URLs. */
  readonly icons: Partial<Record<BuildingKind | UnitKind, string>> = {};
  screen: Screen = 'title';
  mode: PointerMode = { type: 'normal' };
  /** Completed missions, with the hardest level each was won on. */
  readonly done = loadProgress();
  /** For the next battle; the one under way keeps the level it began with. */
  difficulty = loadDifficulty();
  sound = loadSound();
  /** Whether the browser is letting sound through. It waits for a click first. */
  audible = false;
  radio: RadioMessage[] = [];
  /** Where the base was last hit, for the map and the space bar. */
  alarm: (Vec & { time: number }) | null = null;
  /** Corners of the camera's view on the ground, for the map. */
  view: Vec[] = [];
  /** Whether the building in hand fits where the pointer is, for the hint on screen. */
  fit: 'ok' | 'far' | 'blocked' = 'ok';
  hovered = 0;
  paused = false;
  hudHidden = false;
  quality: Quality = 'auto';
  dragBox: { x0: number; y0: number; x1: number; y1: number } | null = null;
  /** Interpolation factor between the simulation's last two steps. */
  alpha = 0;
  private accumulator = 0;
  private sinceRefresh = 0;
  private version = 0;
  private messages = 0;
  private listeners = new Set<() => void>();

  constructor() {
    this.world = this.open(SKIRMISH);
    this.parade();
  }

  /** True while the battle moves. */
  get running(): boolean {
    return !this.paused && this.screen !== 'campaign';
  }

  /** True while the player only sees what their units see. Menus and the end of a battle show everything. */
  get fogged(): boolean {
    return this.screen === 'play' && this.world.status === 'playing';
  }

  /** Whether the player may know about something: it is in sight, or a structure found earlier. */
  knows(e: Entity): boolean {
    return !this.fogged || this.world.vision[PLAYER].knows(e);
  }

  /** Whether the player can watch what happens at a point. */
  watches(x: number, y: number): boolean {
    return !this.fogged || this.world.vision[PLAYER].at(x, y);
  }

  /** Whether something lying on the ground can be shown: the land there has been seen. */
  reveals(p: Vec): boolean {
    const { map, vision } = this.world;
    return !this.fogged || vision[PLAYER].explored[map.index(Math.floor(p.x), Math.floor(p.y))] === 1;
  }

  /** A mission opens once the one before it is done, and stays open if missions are added ahead of it. */
  unlocked(index: number): boolean {
    return index === 0 || this.done.has(CAMPAIGN[index - 1].id) || CAMPAIGN.slice(index).some((m) => this.done.has(m.id));
  }

  /** Sets a mission up behind its briefing. */
  brief(mission: Mission): void {
    this.enter('campaign', mission);
  }

  /** Leaves the briefing and starts the clock. */
  begin(): void {
    this.screen = 'play';
    this.changed();
  }

  setDifficulty(level: Difficulty): void {
    this.difficulty = level;
    saveDifficulty(level);
    // The field behind a briefing is already set up, so set it up anew.
    if (this.screen === 'campaign') this.brief(this.world.mission);
    else this.changed();
  }

  retry(): void {
    this.enter('play', this.world.mission);
  }

  skirmish(where: 'land' | 'sea' | 'deep' = 'land'): void {
    this.enter('play', { land: SKIRMISH, sea: SEA_SKIRMISH, deep: DEEP_SKIRMISH }[where]);
  }

  /** Back to the title, with a battle under way behind it. */
  leave(): void {
    this.enter('title', SKIRMISH);
    this.parade();
  }

  /** Store contract for React's useSyncExternalStore. */
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = (): number => this.version;

  update(seconds: number): void {
    if (!this.running) return;
    // Cap catch-up after a stall, or a slow machine would only fall further behind.
    this.accumulator += Math.min(seconds, 0.12);
    while (this.accumulator >= STEP) {
      this.accumulator -= STEP;
      this.world.step(STEP);
    }
    this.alpha = this.accumulator / STEP;
    if (this.screen === 'title' && (this.world.status !== 'playing' || this.world.time > 170)) this.leave();
    // Damage and money change constantly; the HUD only needs to follow a few times a second.
    this.sinceRefresh += seconds;
    if (this.sinceRefresh > 0.2) {
      this.sinceRefresh = 0;
      for (const e of this.selected()) if (!this.knows(e)) this.selection.delete(e.id);
      this.radio = this.radio.filter((r) => r.until > this.world.time);
      this.changed();
    }
  }

  select(ids: Iterable<number>, add = false): void {
    if (!add) this.selection.clear();
    const list = [...ids];
    // Shift-clicking one selected thing drops it; shift-dragging only ever adds.
    if (add && list.length === 1 && this.selection.has(list[0])) this.selection.delete(list[0]);
    else for (const id of list) this.selection.add(id);
    this.changed();
  }

  selected(): Entity[] {
    return [...this.selection].map((id) => this.world.entities.get(id)).filter((e): e is Entity => !!e);
  }

  selectedUnits(): Unit[] {
    return this.selected().filter((e): e is Unit => e.type === 'unit' && e.owner === PLAYER);
  }

  selectedBuilding(): Building | null {
    const e = this.selected()[0];
    return this.selection.size === 1 && e?.type === 'building' && e.owner === PLAYER ? e : null;
  }

  /** Every armed unit the player has, except aircraft, which would arrive long before the rest. */
  army(): Unit[] {
    return this.world.units(PLAYER).filter((u) => u.def.weapon && !u.def.air);
  }

  /** Every aircraft. */
  wing(): Unit[] {
    return this.world.units(PLAYER).filter((u) => u.def.air);
  }

  assignGroup(n: number): void {
    this.groups.set(n, this.selectedUnits().map((u) => u.id));
    this.changed();
  }

  /** Selects a group; asking for the one already selected goes to it. */
  recallGroup(n: number): void {
    const ids = (this.groups.get(n) ?? []).filter((id) => this.world.entities.has(id));
    if (!ids.length) return;
    const same = ids.length === this.selection.size && ids.every((id) => this.selection.has(id));
    if (same) this.focusSelection();
    else this.select(ids);
  }

  focusSelection(): void {
    const all = this.selected();
    if (!all.length) return;
    this.events.emit('focus', { x: all.reduce((n, e) => n + e.x, 0) / all.length, y: all.reduce((n, e) => n + e.y, 0) / all.length });
  }

  /** Right-click on the ground, on something, or on the map. Returns what was ordered. */
  order(at: Vec, targetId = 0): 'move' | 'attack' | null {
    const { world, selection } = this;
    const target = world.entities.get(targetId);
    const kind = this.issue(at, target);
    if (kind) this.events.emit('order', { kind });
    if (this.mode.type === 'attackMove') this.set('mode', { type: 'normal' });
    if (selection.size) this.changed();
    return kind;
  }

  private issue(at: Vec, target?: Entity): 'move' | 'attack' | null {
    const { world, selection } = this;
    if (world.status !== 'playing') return null;
    const building = this.selectedBuilding();
    if (building) {
      if (!building.def.produces) return null;
      commands.setRally(world, building.id, at);
      return 'move';
    }
    const units = this.selectedUnits();
    if (!units.length) return null;
    if (target && target.owner !== PLAYER) {
      if (!units.some((u) => u.def.weapon)) return null;
      if (commands.attack(world, selection, target.id)) return 'attack';
      this.say('Command', `None of the selected units can hit the ${target.def.name}.`, 5);
      return null;
    }
    if (this.mode.type === 'attackMove') {
      commands.attackMove(world, selection, at);
      return 'attack';
    }
    const tile = world.map.index(Math.floor(at.x), Math.floor(at.y));
    const diggers = units.filter((u) => u.def.capacity).map((u) => u.id);
    if (diggers.length && world.map.crystals[tile] > 0) {
      commands.harvest(world, diggers, at);
      commands.move(world, units.filter((u) => !u.def.capacity).map((u) => u.id), at);
    } else if (diggers.length && target?.type === 'building' && target.def.dropoff) commands.returnCargo(world, diggers);
    else commands.move(world, selection, at);
    return 'move';
  }

  /** Places the building in hand. Returns false if it does not fit there. */
  place(at: Vec, keep: boolean): boolean {
    if (this.mode.type !== 'place') return false;
    const { kind } = this.mode;
    const site = commands.siteNear(this.world, kind, at);
    if (!site.ok || !commands.placeBuilding(this.world, kind, site.x, site.y)) {
      const why = commands.buildBlocker(this.world, kind);
      const far = !why && !site.inRange;
      this.say('Command', why ? `${why}.` : far ? 'That is too far from your base. Taking you there now, so you can build next to it.' : 'There is no room here. Pick clear, level ground beside your base.', 5);
      if (far) this.showBase(at);
      return false;
    }
    this.events.emit('order', { kind: 'move' });
    if (!keep || commands.buildBlocker(this.world, kind)) this.mode = { type: 'normal' };
    this.changed();
    return true;
  }

  build(kind: BuildingKind): void {
    const again = this.mode.type === 'place' && this.mode.kind === kind;
    this.set('mode', again ? { type: 'normal' } : { type: 'place', kind });
    if (again || !this.view.length) return;
    // Nothing can be built far from the base, so go there if the camera is elsewhere.
    const middle = { x: this.view.reduce((n, p) => n + p.x, 0) / this.view.length, y: this.view.reduce((n, p) => n + p.y, 0) / this.view.length };
    if (!this.world.buildings(PLAYER).some((b) => distanceTo(middle.x, middle.y, b) <= RULES.buildRadius)) this.showBase(middle);
  }

  /** Moves the camera to the player's building closest to a point. */
  private showBase(from: Vec): void {
    const b = this.world.buildings(PLAYER).sort((a, c) => distanceTo(from.x, from.y, a) - distanceTo(from.x, from.y, c))[0];
    if (b) this.events.emit('focus', { x: b.x, y: b.y });
  }

  train(kind: UnitKind, count = 1): void {
    for (let i = 0; i < count; i++) commands.queueUnit(this.world, kind);
    this.changed();
  }

  cancel(kind: UnitKind): void {
    commands.cancelUnit(this.world, kind);
    this.changed();
  }

  buyAmmo(): void {
    if (this.world.status !== 'playing') return;
    if (!commands.buyAmmo(this.world)) this.say('Command', `Ammunition costs $${RULES.ammoPrice}. Harvest crystal, destroy enemies or finish the side job to earn it.`);
    else this.events.emit('order', { kind: 'move' });
    this.changed();
  }

  sell(id: number): void {
    commands.sell(this.world, id);
    this.selection.delete(id);
    this.changed();
  }

  /** Where the space bar goes: the latest trouble, or the base once that is old news. */
  trouble(): Vec | null {
    const { alarm, world } = this;
    return alarm && world.time - alarm.time < 45 ? alarm : world.nearestOf(world.places.home, PLAYER);
  }

  stop(): void {
    commands.stop(this.world, this.selection);
    this.changed();
  }

  set<K extends 'hovered' | 'paused' | 'hudHidden' | 'quality' | 'dragBox' | 'mode' | 'fit' | 'audible'>(key: K, value: this[K]): void {
    if (this[key] === value) return;
    this[key] = value;
    this.changed();
  }

  setSound(change: Partial<SoundSettings>): void {
    this.sound = { ...this.sound, ...change };
    saveSound(this.sound);
    this.changed();
  }

  private enter(screen: Screen, mission: Mission): void {
    this.screen = screen;
    this.paused = false;
    this.world = this.open(mission);
    this.events.emit('world', {});
    this.changed();
  }

  private open(mission: Mission): World {
    // The battle behind the title is only a show.
    const world = new World(mission, RULES.mapSize, this.screen === 'title' ? 'normal' : this.difficulty);
    this.selection.clear();
    this.groups.clear();
    this.radio = [];
    this.alarm = null;
    this.hovered = 0;
    this.mode = { type: 'normal' };
    this.accumulator = this.alpha = 0;
    world.events.on('gameOver', ({ victory }) => {
      if (this.screen !== 'play') return;
      this.mode = { type: 'normal' };
      // Whoever hid the HUD to watch still needs to see how it ended.
      this.hudHidden = false;
      if (victory && CAMPAIGN.includes(mission)) {
        const best = this.done.get(mission.id);
        if (!best || harder(world.difficulty, best)) this.done.set(mission.id, world.difficulty);
        saveProgress(this.done);
      }
      this.changed();
    });
    world.events.on('radio', ({ speaker, text }) => this.say(speaker, text));
    world.events.on('stage', () => this.changed());
    world.events.on('arrived', ({ units }) => {
      this.alarm = { x: units[0].x, y: units[0].y, time: world.time };
    });
    world.events.on('destroyed', ({ entity }) => {
      this.selection.delete(entity.id);
      if (this.hovered === entity.id) this.hovered = 0;
    });
    world.events.on('damaged', ({ entity: e }) => {
      if (e.owner !== PLAYER || (e.type === 'unit' && e.def.weapon)) return;
      const quiet = !this.alarm || world.time - this.alarm.time > 25;
      this.alarm = { x: e.x, y: e.y, time: world.time };
      if (quiet) this.say('Command', `${e.name || e.def.name} under attack. Press Space to go there.`);
    });
    world.events.on('earned', ({ why, money, ammo }) => {
      if (why === 'job') this.say('Command', `Side job done. You earned $${money} and ${ammo} rounds.`);
      else if (why === 'crate') this.changed();
    });
    // Speaks up once when supplies run low, and once more when they are gone.
    let warned = 0;
    world.events.on('shot', ({ source }) => {
      if (source.owner !== PLAYER) return;
      const { ammo } = world.supply;
      const level = ammo <= 0 ? 2 : ammo < LOW_AMMO ? 1 : 0;
      if (level > warned) this.say('Command', level === 2 ? 'We are out of ammunition, so everyone is firing slowly. Press B to buy more.' : 'Ammunition is running low. Press B to buy more, or pick up supply crates.');
      if (level > warned || ammo > LOW_AMMO * 2) warned = level;
    });
    world.events.on('constructionComplete', ({ building: b }) => b.owner === PLAYER && this.say('Command', `${b.def.name} ready.`, 4));
    return world;
  }

  private say(speaker: string, text: string, seconds = 7 + text.length * 0.06): void {
    this.radio = [...this.radio.slice(-2), { id: this.messages++, speaker, text, until: this.world.time + seconds }];
    this.changed();
  }

  /** The title screen's battle: the whole army goes for the middle of the field. */
  private parade(): void {
    commands.attackMove(this.world, [...this.army(), ...this.wing()].map((u) => u.id), this.world.places.centre);
    // Open on the fight, not on the march to it.
    for (let i = 0; i < 13 * RULES.tickRate; i++) this.world.step(STEP);
  }

  private changed(): void {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
}
