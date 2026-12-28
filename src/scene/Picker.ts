import * as THREE from 'three';
import type { GameClient, ScreenPoint } from '../app/GameClient';
import { FIGHTERS_PER_WING, SHIPS } from '../fleet/system';
import { isActive } from '../fleet/entities';
import type { FleetEntity, ShipEntity, WingEntity } from '../fleet/FleetSim';
import { renderPosition } from './interpolate';

/** Converts between screen and world, and finds what is under the cursor. */
export class Picker {
  private raycaster = new THREE.Raycaster();
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  /** Reserved for inFront, whose argument may itself be a scratch vector. */
  private view = new THREE.Vector3();

  constructor(private client: GameClient, private camera: THREE.PerspectiveCamera, private size: { width: number; height: number }) {}

  ray(x: number, y: number): THREE.Ray {
    this.raycaster.setFromCamera(new THREE.Vector2((x / this.size.width) * 2 - 1, 1 - (y / this.size.height) * 2), this.camera);
    return this.raycaster.ray;
  }

  project = (e: FleetEntity): ScreenPoint => {
    renderPosition(e, this.client.alpha, this.p);
    const visible = !this.occluded(this.p, e.id);
    return { ...this.toScreen(this.p, e.radius), visible: visible && this.inFront(this.p) };
  };

  /** Where a click lands on the horizontal plane at height y, kept within a sensible distance. */
  groundPoint(x: number, y: number, height: number): THREE.Vector3 {
    const ray = this.ray(x, y);
    const reach = Math.max(6000, this.camera.position.length());
    const hit = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), new THREE.Vector3());
    if (hit && hit.distanceTo(ray.origin) < reach) return hit;
    // Aiming at or above the horizon: go that way, as far as allowed.
    const p = ray.direction.clone().setY(0).normalize().multiplyScalar(reach * 0.6).add(ray.origin);
    return p.setY(height);
  }

  /** Nearest entity under a point. Ships use their oriented bounds, with a minimum target size when far away. */
  pick(x: number, y: number): number {
    const ray = this.ray(x, y).clone();
    let best = 0;
    let bestDepth = Infinity;
    const consider = (id: number, depth: number): void => {
      if (depth < bestDepth) {
        bestDepth = depth;
        best = id;
      }
    };
    for (const e of this.client.sim.entities.values()) {
      if (e.kind === 'ship' && !isActive(e)) continue;
      renderPosition(e, this.client.alpha, this.p);
      const depth = this.p.distanceTo(ray.origin);
      if (e.kind === 'planet') {
        const hit = ray.intersectSphere(new THREE.Sphere(this.p, e.radius), this.q);
        if (hit) consider(e.id, hit.distanceTo(ray.origin));
        else if (this.near(this.p, x, y, 12)) consider(e.id, depth);
      } else if (e.kind === 'ship') {
        const h = SHIPS[e.shipClass].half;
        const inverse = new THREE.Matrix4().makeRotationY(e.heading).setPosition(this.p).invert();
        const local = ray.clone().applyMatrix4(inverse);
        const box = new THREE.Box3(new THREE.Vector3(-h.x, -h.y, -h.z), new THREE.Vector3(h.x, h.y, h.z));
        if (local.intersectsBox(box) || this.near(this.p, x, y, 11)) consider(e.id, depth);
      } else if (e.kind === 'station') {
        if (ray.intersectsSphere(new THREE.Sphere(this.p, e.radius * 0.8)) || this.near(this.p, x, y, 13)) consider(e.id, depth);
      } else {
        const { craft, craftAlive } = this.client.sim;
        for (let i = 0; i < FIGHTERS_PER_WING; i++) {
          if (!craftAlive[e.first + i]) continue;
          this.q.fromArray(craft, (e.first + i) * 3);
          // Small and fast, so allow some slack around each craft.
          if (this.near(this.q, x, y, 9)) consider(e.id, this.q.distanceTo(ray.origin));
        }
      }
    }
    return best;
  }

  /** The player's ships inside a screen rectangle; fighter wings only if no ships are. */
  pickBox(x0: number, y0: number, x1: number, y1: number): number[] {
    const inside = (e: ShipEntity | WingEntity): boolean => {
      if (e.owner !== 'union') return false;
      const s = this.project(e);
      return s.visible && s.x >= Math.min(x0, x1) && s.x <= Math.max(x0, x1) && s.y >= Math.min(y0, y1) && s.y <= Math.max(y0, y1);
    };
    const ships = this.client.sim.ships.filter(inside);
    return (ships.length ? ships : this.client.sim.wings.filter(inside)).map((e) => e.id);
  }

  private toScreen(p: THREE.Vector3, radius: number): { x: number; y: number; size: number } {
    const depth = p.distanceTo(this.camera.position);
    const s = this.q.copy(p).project(this.camera);
    const scale = this.size.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    return { x: ((s.x + 1) / 2) * this.size.width, y: ((1 - s.y) / 2) * this.size.height, size: (radius / depth) * scale };
  }

  private inFront(p: THREE.Vector3): boolean {
    return this.view.copy(p).applyMatrix4(this.camera.matrixWorldInverse).z < 0;
  }

  private near(p: THREE.Vector3, x: number, y: number, px: number): boolean {
    if (!this.inFront(p)) return false;
    const v = p.clone().project(this.camera);
    return Math.hypot(((v.x + 1) / 2) * this.size.width - x, ((1 - v.y) / 2) * this.size.height - y) < px;
  }

  /** True when a planet other than `self` hides the point. */
  private occluded(p: THREE.Vector3, self: number): boolean {
    const origin = this.camera.position;
    const dir = p.clone().sub(origin);
    const length = dir.length();
    const ray = new THREE.Ray(origin, dir.normalize());
    return this.client.sim.planets.some((b) => {
      if (b.id === self) return false;
      const hit = ray.intersectSphere(new THREE.Sphere(new THREE.Vector3(b.position.x, b.position.y, b.position.z), b.radius), new THREE.Vector3());
      return !!hit && hit.distanceTo(origin) < length;
    });
  }
}
