import { Emitter } from '../core/Emitter';
import { FleetSim } from '../fleet/FleetSim';
import type { FleetEntity } from '../fleet/FleetSim';
import type { Mission } from '../fleet/mission';
import { SKIRMISH } from '../fleet/scenario';
import { CAMPAIGN } from '../story/campaign';
import { loadProgress, saveProgress } from './progress';
import { loadSound, saveSound } from './soundSettings';
import type { SoundSettings } from './soundSettings';

export type ViewPreset = 'system' | 'battle' | 'fleet' | 'flagship';
/** What is over the battlefield: the title menu, the mission list with its briefing, or nothing. */
export type Screen = 'title' | 'campaign' | 'play';
export interface RadioMessage {
  id: number;
  speaker: string;
  text: string;
  /** Simulation time at which it fades. */
  until: number;
}
export type Quality = 'auto' | 'high' | 'performance';

export interface ScreenPoint {
  x: number;
  y: number;
  visible: boolean;
  /** Projected radius in CSS pixels. */
  size: number;
}

interface ClientEvents {
  /** Move the camera to frame an entity. */
  focus: { id: number };
  view: { preset: ViewPreset };
  /** The player gave an order that was obeyed. */
  order: { kind: 'move' | 'attack' };
  /** After every rendered frame, for HUD elements that track objects in space. */
  frame: { project: (e: FleetEntity) => ScreenPoint; cameraDistance: number };
}

/**
 * State shared by the scene, input and React HUD. The simulation does not know about it, and the
 * renderer and HUD only talk to each other through it.
 */
export class GameClient {
  readonly sim = new FleetSim();
  readonly events = new Emitter<ClientEvents>();
  readonly selection = new Set<number>();
  screen: Screen = 'title';
  /** Completed missions. */
  readonly done = loadProgress();
  sound = loadSound();
  radio: RadioMessage[] = [];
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
  private listeners = new Set<() => void>();

  constructor() {
    this.sim.events.on('battle', ({ state }) => {
      if (state === 'victory' && this.sim.mission !== SKIRMISH) {
        this.done.add(this.sim.mission.id);
        saveProgress(this.done);
      }
      this.changed();
    });
    let id = 0;
    this.sim.events.on('radio', ({ speaker, text }) => {
      this.radio = [...this.radio.slice(-2), { id: id++, speaker, text, until: this.sim.time + 7 + text.length * 0.06 }];
      this.changed();
    });
    this.sim.events.on('stage', () => this.changed());
    this.sim.events.on('destroyed', ({ ship }) => {
      this.selection.delete(ship.id);
      this.changed();
    });
    this.sim.events.on('reset', () => {
      this.selection.clear();
      this.radio = [];
    });
  }

  /** A mission opens once the one before it is done. */
  unlocked(index: number): boolean {
    return index === 0 || this.done.has(CAMPAIGN[index - 1].id);
  }

  /** Sets a mission up behind its briefing. */
  brief(mission: Mission): void {
    this.paused = false;
    this.screen = 'campaign';
    this.sim.reset(mission);
  }

  /** Leaves the menus and starts fighting. */
  begin(): void {
    this.screen = 'play';
    this.sim.startBattle();
  }

  /** Runs the same mission again from the top. */
  retry(): void {
    this.paused = false;
    this.sim.reset();
    this.begin();
  }

  skirmish(): void {
    this.paused = false;
    this.screen = 'play';
    this.sim.reset(SKIRMISH);
  }

  /** Back to the title, with the fleets on patrol behind it. */
  leave(): void {
    this.paused = false;
    this.screen = 'title';
    this.sim.reset(SKIRMISH);
  }

  /** Store contract for React's useSyncExternalStore. */
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getVersion = (): number => this.version;

  update(seconds: number): void {
    if (this.paused) return;
    this.accumulator += Math.min(seconds, 0.25);
    while (this.accumulator >= FleetSim.STEP) {
      this.accumulator -= FleetSim.STEP;
      this.sim.step();
    }
    this.alpha = this.accumulator / FleetSim.STEP;
    // Damage changes constantly; the HUD only needs to follow a few times a second.
    this.sinceRefresh += seconds;
    if (this.sinceRefresh > (this.sim.battle === 'engaged' ? 0.25 : 1)) {
      this.sinceRefresh = 0;
      this.radio = this.radio.filter((r) => r.until > this.sim.time);
      this.changed();
    }
  }

  select(ids: Iterable<number>, add = false): void {
    if (!add) this.selection.clear();
    for (const id of ids) {
      if (add && this.selection.has(id)) this.selection.delete(id);
      else this.selection.add(id);
    }
    this.changed();
  }

  selected(): FleetEntity[] {
    return [...this.selection].map((id) => this.sim.entities.get(id)).filter((e): e is FleetEntity => !!e);
  }

  set<K extends 'hovered' | 'paused' | 'hudHidden' | 'quality' | 'dragBox'>(key: K, value: this[K]): void {
    if (this[key] === value) return;
    this[key] = value;
    this.changed();
  }

  setSound(change: Partial<SoundSettings>): void {
    this.sound = { ...this.sound, ...change };
    saveSound(this.sound);
    this.changed();
  }

  private changed(): void {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
}
