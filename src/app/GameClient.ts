import { Emitter } from '../core/Emitter';
import { FleetSim } from '../fleet/FleetSim';
import type { FleetEntity } from '../fleet/FleetSim';

export type ViewPreset = 'system' | 'battle' | 'fleet' | 'flagship';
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
    this.sim.events.on('battle', () => this.changed());
    this.sim.events.on('destroyed', ({ ship }) => {
      this.selection.delete(ship.id);
      this.changed();
    });
    this.sim.events.on('reset', () => this.selection.clear());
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

  private changed(): void {
    this.version++;
    this.listeners.forEach((fn) => fn());
  }
}
