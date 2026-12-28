import { BUILDINGS, PLAYER, RULES } from '../config/definitions';
import type { BuildingKind } from '../config/definitions';
import type { Building, Entity, Unit } from './entities';
import { World } from './World';
import { Emitter } from '../core/Emitter';
import type { Vec } from '../core/iso';

export type PointerMode = { type: 'normal' } | { type: 'place'; kind: BuildingKind } | { type: 'attackMove' };
export type Phase = 'briefing' | 'running' | 'paused' | 'over';
export type Tone = 'info' | 'good' | 'alert';

export interface SessionEvents {
  focus: Vec;
  notice: { text: string; tone: Tone };
  marker: Vec & { kind: 'move' | 'attack' };
}

/**
 * Client-side state shared by rendering, input and UI: selection, pointer mode and pause.
 * It owns the world and the fixed-step clock, so neither the renderer nor the HUD drives game rules.
 */
export class GameSession {
  readonly world = new World();
  readonly events = new Emitter<SessionEvents>();
  readonly selection = new Set<number>();
  readonly groups = new Map<number, number[]>();
  mode: PointerMode = { type: 'normal' };
  phase: Phase = 'briefing';
  /** Interpolation factor between the last two simulation steps. */
  alpha = 0;
  /** World-pixel rectangle visible on screen, published by the camera for the minimap. */
  viewport = { x: 0, y: 0, width: 0, height: 0 };
  private accumulator = 0;

  constructor() {
    this.world.events.on('destroyed', ({ entity }) => this.selection.delete(entity.id));
    this.world.events.on('gameOver', () => {
      this.phase = 'over';
      this.mode = { type: 'normal' };
    });
  }

  update(seconds: number): void {
    if (this.phase !== 'running') return;
    const step = 1 / RULES.tickRate;
    // Cap catch-up after a stall or a hidden tab.
    this.accumulator += Math.min(seconds, 0.25);
    while (this.accumulator >= step) {
      this.accumulator -= step;
      this.world.step(step);
    }
    this.alpha = this.accumulator / step;
  }

  start(): void {
    if (this.phase === 'briefing') this.phase = 'running';
  }

  togglePause(): void {
    if (this.phase === 'running') this.phase = 'paused';
    else if (this.phase === 'paused') this.phase = 'running';
    this.mode = { type: 'normal' };
  }

  select(ids: Iterable<number>, add = false): void {
    if (!add) this.selection.clear();
    for (const id of ids) this.selection.add(id);
  }

  selected(): Entity[] {
    const out: Entity[] = [];
    for (const id of this.selection) {
      const e = this.world.entities.get(id);
      if (e) out.push(e);
      else this.selection.delete(id);
    }
    return out;
  }

  selectedUnits(): Unit[] {
    return this.selected().filter((e): e is Unit => e.type === 'unit' && e.owner === PLAYER);
  }

  selectedBuilding(): Building | null {
    const e = this.selected()[0];
    return this.selection.size === 1 && e?.type === 'building' && e.owner === PLAYER ? e : null;
  }

  beginPlacement(kind: BuildingKind): void {
    this.mode = { type: 'place', kind };
    this.notify(`Place ${BUILDINGS[kind].name} near your base`, 'info');
  }

  notify(text: string, tone: Tone = 'info'): void {
    this.events.emit('notice', { text, tone });
  }
}
