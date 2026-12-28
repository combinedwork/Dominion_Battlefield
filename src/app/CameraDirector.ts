import type { CameraRig } from '../scene/CameraRig';
import { renderPosition } from '../scene/interpolate';
import type { GameClient, ViewPreset } from './GameClient';

/** Heading-relative camera poses, so presets look the same wherever the fleet is on its orbit. */
const POSES: Record<ViewPreset, { yaw: number; pitch: number; distance: number }> = {
  system: { yaw: 0.9, pitch: 0.52, distance: 30000 },
  fleet: { yaw: 0.62, pitch: 0.2, distance: 460 },
  flagship: { yaw: 0.5, pitch: 0.12, distance: 175 },
};

/** Turns focus and preset requests into camera moves. */
export class CameraDirector {
  constructor(private client: GameClient, private rig: CameraRig) {
    client.events.on('focus', ({ id }) => this.focus(id));
    client.events.on('view', ({ preset }) => this.show(preset));
  }

  intro(): void {
    this.track(this.client.sim.ships[0].id);
    const pose = this.pose('fleet');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.rig.place(pose.yaw, pose.pitch, pose.distance);
      return;
    }
    this.rig.place(pose.yaw - 0.75, pose.pitch + 0.3, 5200);
    this.rig.glide(pose, 0.75);
  }

  private show(preset: ViewPreset): void {
    this.track(preset === 'system' ? this.client.sim.planets[0].id : this.client.sim.ships[0].id);
    this.rig.glide(this.pose(preset));
  }

  private focus(id: number): void {
    const e = this.client.sim.entities.get(id);
    if (!e) return;
    this.track(id);
    this.rig.glide({ distance: e.kind === 'wing' ? 55 : e.radius * (e.kind === 'planet' ? 4 : 3.1) });
  }

  private pose(preset: ViewPreset): { yaw: number; pitch: number; distance: number } {
    const p = POSES[preset];
    return preset === 'system' ? p : { ...p, yaw: p.yaw + this.client.sim.ships[0].heading };
  }

  private track(id: number): void {
    const e = this.client.sim.entities.get(id)!;
    this.rig.follow((out) => renderPosition(e, this.client.alpha, out));
  }
}
