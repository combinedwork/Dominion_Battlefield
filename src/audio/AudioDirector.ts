import type { PerspectiveCamera } from 'three';
import type { GameClient } from '../app/GameClient';
import type { ShipEntity } from '../fleet/FleetSim';
import type { Owner, Vec3, WeaponKind } from '../fleet/system';
import { toWorld } from '../fleet/vector';
import { createMixer } from './mixer';
import type { Buffers, Mixer } from './mixer';
import type { Mood } from './score';

/** Ascendancy weapons speak a fourth lower. */
const pitch = (owner: Owner): number => (owner === 'union' ? 1 : 0.76);
/** Recent nearby damage that brings the music to full heat. Scales with the ships present, so a skirmish builds like a war. */
const fierce = (ships: number): number => 5000 + 250 * ships;

/** Decides what should be heard: turns simulation events and screens into effects and music. */
export class AudioDirector {
  private ctx: AudioContext | null = null;
  private mixer: Mixer | null = null;
  private fury = 0;
  private selected = '';

  constructor(private client: GameClient, private camera: PerspectiveCamera, private buffers: Buffers) {
    // Browsers only allow sound after the first click or key press.
    const unlock = (): void => {
      if (!this.ctx) this.start();
      if (this.ctx!.state === 'suspended' && !document.hidden) void this.ctx!.resume();
    };
    for (const type of ['pointerdown', 'keydown'] as const) window.addEventListener(type, unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      void (document.hidden ? this.ctx.suspend() : this.ctx.resume());
    });
    document.addEventListener('click', (e) => {
      if (e.target instanceof Element && e.target.closest('button')) this.mixer?.stage.play('click');
    });
    this.listen();
  }

  /** Once per frame, after the camera has moved. */
  update(dt: number, zoom: number): void {
    const { client, mixer, ctx } = this;
    if (!mixer || !ctx || ctx.state !== 'running') return;
    const { stage, score } = mixer;
    const e = this.camera.matrixWorld.elements;
    stage.listener = { position: this.camera.position, right: { x: e[0], y: e[1], z: e[2] }, zoom };

    if (!client.paused) this.fury *= Math.exp(-dt / 9);
    score.heat = Math.min(1, this.fury / fierce(client.sim.ships.length));
    score.play(this.mood());
    score.update();

    // Engines are heard only right beside a ship.
    let near = 0;
    if (!client.paused && client.screen === 'play') {
      const p = this.camera.position;
      for (const s of client.sim.ships) {
        const d = Math.hypot(s.position.x - p.x, s.position.y - p.y, s.position.z - p.z);
        near = Math.max(near, 1 - d / (s.radius * 7));
      }
    }
    mixer.hum.gain.setTargetAtTime(near * near * 0.3, ctx.currentTime, 0.3);
  }

  private start(): void {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.mixer = createMixer(this.ctx, this.buffers);
    this.applyVolume();
    this.client.subscribe(() => this.applyVolume());
  }

  private applyVolume(): void {
    const { mixer, ctx } = this;
    const { music, effects, muted } = this.client.sound;
    if (!mixer || !ctx) return;
    // Squared, so the sliders feel even to the ear.
    mixer.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.03);
    mixer.music.gain.setTargetAtTime(music ** 2, ctx.currentTime, 0.03);
    mixer.effects.gain.setTargetAtTime(effects ** 2, ctx.currentTime, 0.03);
  }

  private mood(): Mood {
    const { screen, sim } = this.client;
    if (screen === 'title') return 'title';
    if (sim.battle === 'engaged') return 'battle';
    if (sim.battle === 'calm') return 'patrol';
    // The closing music plays once and then settles; asking for it again must not restart it.
    return this.ending ?? 'patrol';
  }
  private ending: Mood | null = null;

  private listen(): void {
    const { client } = this;
    const { events } = client.sim;
    const play = (...a: Parameters<Mixer['stage']['play']>): void => {
      if (client.screen === 'play') this.mixer?.stage.play(...a);
    };
    const muzzle = (s: ShipEntity, mount: Vec3): Vec3 => {
      const o = toWorld(mount, s.heading);
      return { x: s.position.x + o.x, y: s.position.y + o.y, z: s.position.z + o.z };
    };
    events.on('beam', ({ source, mount, kind }) => play(kind as Extract<WeaponKind, 'laser' | 'lance'>, { at: muzzle(source, mount), rate: pitch(source.owner) }));
    events.on('shot', ({ projectile: p }) => play(p.kind, { at: p.position, rate: pitch(p.owner) }));
    events.on('impact', ({ target, shielded, damage }) => {
      const near = 1 / (1 + (this.distance(target.position) / 4000) ** 2);
      this.fury += damage * near;
      play(shielded ? 'shield' : 'hull', { at: target.position, gain: Math.min(1.2, 0.3 + damage / 250), rate: 1.25 - Math.min(0.5, target.radius / 160) });
    });
    events.on('craftLost', ({ index }) => {
      const { craft } = client.sim;
      play('pop', { at: { x: craft[index * 3], y: craft[index * 3 + 1], z: craft[index * 3 + 2] } });
    });
    events.on('dying', ({ ship }) => ship.radius > 40 && play('groan', { at: ship.position }));
    events.on('destroyed', ({ ship }) => {
      this.fury += ship.radius * 12;
      play(ship.radius > 40 ? 'boom' : 'blast', { at: ship.position });
    });
    events.on('jump', ({ ship, from }) => play('jump', { at: from, rate: ship.radius > 40 ? 0.85 : 1.1 }));
    events.on('warp', ({ ship }) => play('arrive', { at: ship.position, rate: ship.radius > 40 ? 0.8 : 1.1 }));
    events.on('radio', () => play('radio'));
    events.on('stage', () => play('stage'));
    events.on('battle', ({ state }) => {
      this.fury = state === 'engaged' ? fierce(client.sim.ships.length) * 0.15 : this.fury;
      this.ending = state === 'victory' || state === 'defeat' ? state : null;
    });
    client.events.on('order', ({ kind }) => play(kind));
    client.subscribe(() => {
      const now = [...client.selection].join();
      if (now && now !== this.selected) play('select');
      this.selected = now;
    });
  }

  private distance(p: Vec3): number {
    const c = this.camera.position;
    return Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
  }
}
