import * as THREE from 'three';
import type { ShipEntity } from '../fleet/FleetSim';
import type { Vec3 } from '../fleet/system';
import { distance } from '../fleet/vector';
import type { CameraRig } from '../scene/CameraRig';
import { renderPosition } from '../scene/interpolate';
import type { GameClient, ViewPreset } from './GameClient';

/** Heading-relative camera poses, so presets look the same wherever the fleet is on its orbit. */
const POSES: Record<ViewPreset, { yaw: number; pitch: number; distance: number }> = {
  system: { yaw: 0.9, pitch: 0.52, distance: 30000 },
  battle: { yaw: 0, pitch: 0.62, distance: 5200 },
  fleet: { yaw: 0.62, pitch: 0.2, distance: 460 },
  flagship: { yaw: 0.5, pitch: 0.12, distance: 175 },
};

/** Turns focus and preset requests into camera moves. */
export class CameraDirector {
  constructor(private client: GameClient, private rig: CameraRig) {
    client.events.on('focus', ({ id }) => this.focus(id));
    client.sim.events.on('battle', ({ state }) => {
      if (state === 'engaged') this.show('battle');
      else if (state === 'calm') this.show('fleet');
    });
    client.events.on('view', ({ preset }) => this.show(preset));
  }

  intro(): void {
    this.track(this.client.sim.flagship.id);
    const pose = this.pose('fleet');
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.rig.place(pose.yaw, pose.pitch, pose.distance);
      return;
    }
    this.rig.place(pose.yaw - 0.75, pose.pitch + 0.3, 5200);
    this.rig.glide(pose, 0.75);
  }

  private show(preset: ViewPreset): void {
    if (preset === 'battle') return this.frameBattle();
    const { sim } = this.client;
    // Once the flagship is lost, the views move to the next surviving ship.
    const lead = sim.entities.has(sim.flagship.id) ? sim.flagship : sim.fleet('union')[0];
    this.track(preset === 'system' || !lead ? sim.planets[0].id : lead.id);
    this.rig.glide(this.pose(preset));
  }

  /** Looks across the whole front from behind the union line. */
  private frameBattle(): void {
    const { sim } = this.client;
    // Arriving ships count where they are heading, or the view would lurch into deep space.
    const place = (s: ShipEntity): Vec3 => (s.order.type === 'warp' ? s.order.to : s.position);
    const centre = (out: THREE.Vector3): THREE.Vector3 => {
      out.set(0, 0, 0);
      let n = 0;
      for (const s of sim.ships) {
        const p = place(s);
        out.x += p.x;
        out.y += p.y;
        out.z += p.z;
        n++;
      }
      return n ? out.divideScalar(n) : out.copy(sim.planets[0].position as THREE.Vector3);
    };
    const smooth = centre(new THREE.Vector3());
    const now = new THREE.Vector3();
    this.rig.follow((out) => out.copy(smooth.lerp(centre(now), 0.02)));
    const spread = Math.max(900, ...sim.ships.map((s) => distance(place(s), smooth)));
    // Camera sits on Aurelia's side of the line, a little off axis.
    this.rig.glide({ yaw: Math.atan2(-smooth.x, -smooth.z) + 0.35, pitch: 0.55, distance: Math.min(7000, spread * 2.1) }, 1.6);
  }

  private focus(id: number): void {
    const e = this.client.sim.entities.get(id);
    if (!e) return;
    this.track(id);
    this.rig.glide({ distance: e.kind === 'wing' ? 55 : e.radius * (e.kind === 'planet' ? 4 : 3.1) });
  }

  private pose(preset: ViewPreset): { yaw: number; pitch: number; distance: number } {
    const p = POSES[preset];
    return preset === 'system' ? p : { ...p, yaw: p.yaw + this.client.sim.flagship.heading };
  }

  private track(id: number): void {
    const e = this.client.sim.entities.get(id)!;
    this.rig.follow((out) => renderPosition(e, this.client.alpha, out));
  }
}
