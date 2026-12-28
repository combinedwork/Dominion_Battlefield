import * as THREE from 'three';
import type { ShipEntity } from '../fleet/FleetSim';
import { THEATRES, nearestTheatre } from '../fleet/system';
import type { Vec3 } from '../fleet/system';
import { distance } from '../fleet/vector';
import type { CameraRig } from '../scene/CameraRig';
import { renderPosition } from '../scene/interpolate';
import type { GameClient, ViewPreset } from './GameClient';

/** Heading-relative camera poses, so presets look the same wherever the fleet is on its orbit. */
const POSES: Record<ViewPreset, { yaw: number; pitch: number; distance: number }> = {
  system: { yaw: 0.9, pitch: 0.52, distance: 38000 },
  battle: { yaw: 0, pitch: 0.62, distance: 5200 },
  fleet: { yaw: 0.62, pitch: 0.2, distance: 460 },
  flagship: { yaw: 0.5, pitch: 0.12, distance: 175 },
};

/** Ships in hyperspace count where they are heading, or the view would lurch into deep space. */
const destination = (s: ShipEntity): Vec3 => (s.order.type === 'warp' ? s.order.to : s.position);

/** Turns focus and preset requests into camera moves. */
export class CameraDirector {
  constructor(private client: GameClient, private rig: CameraRig) {
    client.events.on('focus', ({ id }) => this.focus(id));
    client.sim.events.on('battle', ({ state }) => {
      if (state === 'engaged') this.frameBattle(false);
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
    if (preset === 'battle') return this.frameBattle(true);
    this.world = -1;
    const { sim } = this.client;
    // Once the flagship is lost, the views move to the next surviving ship.
    const lead = sim.entities.has(sim.flagship.id) ? sim.flagship : sim.fleet('union')[0];
    this.track(preset === 'system' || !lead ? sim.planets[0].id : lead.id);
    this.rig.glide(this.pose(preset));
  }

  /** Frames the fighting at one world. Asking again moves on to the next world with ships at it. */
  private frameBattle(next: boolean): void {
    const { sim } = this.client;
    const at = (world: number): Vec3[] => sim.ships.map(destination).filter((p) => nearestTheatre(p) === THEATRES[world]);
    const worlds = THEATRES.map((_, i) => i).filter((i) => at(i).length);
    if (!worlds.length) return;
    // A battle opens on the flagship's world.
    const home = THEATRES.indexOf(nearestTheatre(sim.flagship.position));
    this.world = next ? (worlds.find((i) => i > this.world) ?? worlds[0]) : home;
    const { world } = this;
    const { body } = THEATRES[world];
    const centre = (out: THREE.Vector3): THREE.Vector3 => {
      const all = at(world);
      if (!all.length) return out;
      out.set(0, 0, 0);
      for (const p of all) out.add(p as THREE.Vector3);
      return out.divideScalar(all.length);
    };
    const smooth = centre(new THREE.Vector3());
    const now = smooth.clone();
    this.rig.follow((out) => out.copy(smooth.lerp(centre(now), 0.02)));
    const spread = Math.max(700, ...at(world).map((p) => distance(p, smooth)));
    // Camera sits on the planet's side of the line, a little off axis.
    const yaw = Math.atan2(body.position.x - smooth.x, body.position.z - smooth.z) + 0.35;
    this.rig.glide({ yaw, pitch: 0.55, distance: Math.min(7000, spread * 2.1) }, 1.6);
  }
  private world = -1;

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
    this.rig.follow((out) => (e.kind === 'ship' && e.order.type === 'warp' ? out.copy(e.order.to as THREE.Vector3) : renderPosition(e, this.client.alpha, out)));
  }
}
