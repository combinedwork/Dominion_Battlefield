import type { PerspectiveCamera } from 'three';
import type { GameClient } from '../app/GameClient';
import { PLAYER } from '../config/definitions';
import type { Owner, WeaponStyle } from '../config/definitions';
import type { World } from '../sim/World';
import { TILE } from '../scene/terrain/Heightfield';
import { createMixer } from './mixer';
import type { Buffers, Mixer } from './mixer';
import type { Mood } from './score';
import type { SoundName } from './synth';

const GUNS: Record<WeaponStyle, SoundName> = { rifle: 'rifle', bolt: 'bolt', shell: 'cannon', arc: 'mortar', lance: 'lance', missile: 'missile', bomb: 'bomb', torpedo: 'torpedo', depth: 'mortar' };
/** Ascendancy weapons speak a fourth lower. */
const pitch = (owner: Owner): number => (owner === PLAYER ? 1 : 0.76);
/** Recent nearby damage that brings the music to full heat. */
const FIERCE = 2600;

/** Seconds without progress after which the sound is started afresh. */
const FROZEN = 1;

interface Point { x: number; y: number; z: number }

/** Decides what should be heard: turns simulation events and screens into effects and music. */
export class AudioDirector {
  private ctx: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private fury = 0;
  private fighting = 0;
  private selected: ReadonlySet<number> = new Set();
  /** The sound settings and engine loudness last handed to the mixer. */
  private applied: unknown = null;
  private hum = 0;
  /** The audio clock when last looked at, when it last moved, and for how many seconds it has stood still. */
  private clock = 0;
  private moved = 0;
  private frozen = 0;

  constructor(private client: GameClient, private camera: PerspectiveCamera, private buffers: Buffers) {
    // Browsers only allow sound after the first click or key press, and Safari may take it away again at any time.
    const unlock = (): void => {
      if (document.hidden) return;
      if (!this.ctx || this.ctx.state === 'closed' || this.frozen > FROZEN) this.start();
      if (this.ctx!.state !== 'running') this.wake();
    };
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'] as const) window.addEventListener(type, unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) this.ctx.suspend().catch(() => {});
      else this.wake();
    });
    document.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('button')) this.mixer?.stage.play('click');
    });
    client.events.on('order', ({ kind }) => this.play(kind));
    client.events.on('world', () => this.listen(client.world));
    client.subscribe(() => {
      const now = new Set(client.selection);
      // Losing one of those selected is no new choice.
      const dropped = [...this.selected].some((id) => !now.has(id) && client.world.entities.has(id));
      if (now.size && (dropped || [...now].some((id) => !this.selected.has(id)))) this.play('select');
      this.selected = now;
    });
    client.subscribe(() => client.sound !== this.applied && this.applyVolume());
    this.listen(client.world);
  }

  /** Once per frame, after the camera has moved. */
  update(dt: number, zoom: number): void {
    const { client, mixer, ctx } = this;
    // The clock can stop while the state still says it is running, after sleep or a change of headphones.
    const time = ctx?.currentTime ?? 0;
    const now = performance.now() / 1000;
    if (ctx?.state !== 'running' || time !== this.clock) this.moved = now;
    this.clock = time;
    this.frozen = now - this.moved;
    const audible = !!mixer && ctx?.state === 'running' && this.frozen < FROZEN;
    if (audible !== client.audible) client.set('audible', audible);
    if (!mixer || !ctx || !audible) return;
    const { stage, score } = mixer;
    const e = this.camera.matrixWorld.elements;
    stage.listener = { position: this.camera.position, right: { x: e[0], y: e[1], z: e[2] }, zoom };

    if (client.running) {
      this.fury *= Math.exp(-dt / 9);
      this.fighting = Math.max(0, this.fighting - dt);
    }
    score.heat = Math.min(1, this.fury / FIERCE);
    score.play(this.mood());
    score.update();

    // Engines are heard only from low over the ground.
    let near = 0;
    if (client.running && client.screen === 'play') {
      const p = this.camera.position;
      for (const u of client.world.entities.values()) {
        if (u.type !== 'unit' || !client.knows(u) || u.def.armour === 'soft' || !u.path.length) continue;
        const at = this.point(u.x, u.y);
        near = Math.max(near, 1 - Math.hypot(at.x - p.x, p.y, at.z - p.z) / 130);
      }
    }
    // Only when it changes: browsers keep every one of these for as long as the sound runs.
    if (Math.abs(near - this.hum) < 0.02 && (near > 0 || this.hum === 0)) return;
    this.hum = near;
    mixer.hum.gain.setTargetAtTime(near * 0.45, ctx.currentTime, 0.3);
  }

  private start(): void {
    this.ctx?.close().catch(() => {});
    this.frozen = 0;
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.mixer = createMixer(this.ctx, this.buffers);
    this.hum = 0;
    this.applyVolume();
  }

  /** Asks for sound again. Refused outside a click or key press, in which case the next one asks once more. */
  private wake(): void {
    this.ctx?.resume().catch(() => {});
  }

  private applyVolume(): void {
    const { mixer, ctx } = this;
    const { music, effects, muted } = this.client.sound;
    if (!mixer || !ctx) return;
    this.applied = this.client.sound;
    // Squared, so the sliders feel even to the ear.
    mixer.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
    mixer.music.gain.setTargetAtTime(music ** 2, ctx.currentTime, 0.03);
    mixer.effects.gain.setTargetAtTime(effects ** 2, ctx.currentTime, 0.03);
  }

  private mood(): Mood {
    const { screen, world } = this.client;
    if (screen === 'title') return 'title';
    if (screen === 'play' && world.status !== 'playing') return world.status;
    return screen === 'play' && this.fighting > 0 ? 'battle' : 'patrol';
  }

  private play(...a: Parameters<Mixer['stage']['play']>): void {
    if (this.client.screen === 'play') this.mixer?.stage.play(...a);
  }

  private listen(world: World): void {
    const { events } = world;
    this.fury = this.fighting = 0;
    events.on('shot', ({ projectile: p }) => this.client.watches(p.x, p.y) && this.play(GUNS[p.style], { at: this.point(p.x, p.y), rate: pitch(p.owner) }));
    events.on('impact', ({ x, y, style }) => {
      if (!this.client.watches(x, y)) return;
      if (style === 'arc' || style === 'lance' || style === 'bomb' || style === 'depth') this.play('pop', { at: this.point(x, y) });
      else if (style === 'shell' || style === 'missile' || style === 'torpedo') this.play('hit', { at: this.point(x, y) });
    });
    events.on('launched', ({ unit: u }) => this.client.watches(u.x, u.y) && this.play('jet', { at: this.point(u.x, u.y), rate: pitch(u.owner) }));
    events.on('damaged', ({ entity, damage }) => {
      if (!this.client.watches(entity.x, entity.y)) return;
      const at = this.point(entity.x, entity.y);
      const c = this.camera.position;
      this.fury += damage / (1 + (Math.hypot(at.x - c.x, at.y - c.y, at.z - c.z) / 420) ** 2);
      // Battle music holds through short lulls.
      this.fighting = 14;
    });
    events.on('destroyed', ({ entity: e }) => {
      if ((e.type === 'unit' && e.def.armour === 'soft') || !this.client.watches(e.x, e.y)) return;
      const at = this.point(e.x, e.y);
      if (e.kind === 'colossus' || e.kind === 'leviathan') this.play('groan', { at });
      this.play(e.type === 'building' || e.kind === 'colossus' || e.kind === 'leviathan' ? 'boom' : 'blast', { at, rate: e.def.armour === 'light' ? 1.2 : 1 });
    });
    events.on('constructionComplete', ({ building }) => building.owner === PLAYER && this.play('built'));
    events.on('unitReady', ({ unit }) => unit.owner === PLAYER && this.play('ready'));
    events.on('earned', ({ x, y, why }) => {
      if (why === 'crate') this.play('built');
      else if (why === 'job') this.play('stage');
      else if (why === 'harvest') this.play('ready', { at: this.point(x, y), gain: 0.7 });
    });
    events.on('radio', () => this.play('radio'));
    events.on('stage', () => this.play('stage'));
  }

  private point(x: number, y: number): Point {
    const half = this.client.world.map.size / 2;
    return { x: (x - half) * TILE, y: 0, z: (y - half) * TILE };
  }
}
