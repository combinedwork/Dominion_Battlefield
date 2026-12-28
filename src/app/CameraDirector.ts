import { PLAYER } from '../config/definitions';
import type { Vec } from '../core/vec';
import type { CameraRig } from '../scene/CameraRig';
import { TILE } from '../scene/terrain/Heightfield';
import type { GameClient, Screen } from './GameClient';

/** Nearly north-up, so the view and the map agree, but turned enough to show buildings at an angle. */
const HOME_YAW = -0.38;

/** Moves the camera when the player is not: titles, briefings, mission starts and jumps across the map. */
export class CameraDirector {
  private screen: Screen | null = null;
  private drift = 0;
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor(private client: GameClient, private rig: CameraRig) {
    client.events.on('focus', (p) => this.rig.glide(this.scene(p), 7));
    client.events.on('world', () => (this.screen = null));
  }

  update(dt: number): void {
    const { client, rig } = this;
    if (client.screen !== this.screen) {
      const from = this.screen;
      this.screen = client.screen;
      this.frame(from === 'campaign');
    }
    if (client.screen === 'play' || this.still) return;
    this.drift += dt * 0.018;
    rig.glide({ yaw: this.drift, ...(client.screen === 'title' ? this.scene(this.front()) : {}) }, 1.2);
  }

  private frame(fromBriefing: boolean): void {
    const { client, rig } = this;
    const { world } = client;
    if (client.screen === 'title') {
      this.drift = HOME_YAW + 0.85;
      const p = this.scene(this.front());
      rig.place(p.x, p.z, this.drift, 125, -0.1);
    } else if (client.screen === 'campaign') {
      const p = this.scene(world.runner.goal() ?? world.places.centre);
      this.drift = HOME_YAW;
      rig.place(p.x, p.z, this.drift, 230, -0.25);
    } else {
      const army = client.army()[0];
      const p = this.scene(army ? { x: army.x - 1, y: army.y } : world.nearestOf(world.places.home, PLAYER) ?? world.places.home);
      if (!fromBriefing || this.still) rig.place(p.x, p.z, HOME_YAW, 175);
      else {
        rig.place(p.x, p.z, HOME_YAW, 420);
        rig.glide({ distance: 175 }, 2.2);
      }
    }
  }

  /** Middle of the army that is attacking. */
  private front(): Vec {
    const { world } = this.client;
    const army = this.client.army();
    if (!army.length) return world.places.centre;
    const lead = [...army].sort((a, b) => b.x - b.y - (a.x - a.y)).slice(0, 18);
    return { x: lead.reduce((n, u) => n + u.x, 0) / lead.length + 2, y: lead.reduce((n, u) => n + u.y, 0) / lead.length - 2 };
  }

  private scene(p: Vec): { x: number; z: number } {
    const half = this.client.world.map.size / 2;
    return { x: (p.x - half) * TILE, z: (p.y - half) * TILE };
  }
}
