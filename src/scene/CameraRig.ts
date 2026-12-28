import * as THREE from 'three';
import { clamp } from '../core/math';

const MIN_DISTANCE = 9;
const MAX_DISTANCE = 42000;

/** An immovable sphere the camera may not enter. */
export interface Obstacle {
  centre: THREE.Vector3;
  radius: number;
}

/**
 * Strategic orbit camera. The view target is an offset from an anchor (usually a ship), so the
 * camera travels with a moving fleet while still panning freely. All motion is eased.
 */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.5, 150000);
  readonly target = new THREE.Vector3();
  private anchor: (out: THREE.Vector3) => THREE.Vector3 = (o) => o.set(0, 0, 0);
  private anchorPosition = new THREE.Vector3();
  private offset = new THREE.Vector3();
  private offsetGoal = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private logDistance = 0;
  private goal = { yaw: 0, pitch: 0, logDistance: 0 };
  /** Share of the screen width by which the view target sits right of centre, to clear menu text. */
  shift = 0;
  private shifted = 0;
  /** 0..1 camera shake from nearby explosions. */
  shake = 0;
  /** Easing rate; lowered for cinematic moves and restored by the next input. */
  private rate = 9;

  constructor(private obstacles: Obstacle[]) {}

  get distance(): number {
    return Math.exp(this.logDistance);
  }

  /** Jumps to a pose with no easing. */
  place(yaw: number, pitch: number, distance: number): void {
    this.yaw = this.goal.yaw = yaw;
    this.pitch = this.goal.pitch = pitch;
    this.logDistance = this.goal.logDistance = Math.log(distance);
    this.offset.copy(this.offsetGoal);
  }

  /** Glides to a pose. Omitted values keep their current goal. */
  glide(pose: { yaw?: number; pitch?: number; distance?: number }, rate = 2.6): void {
    if (pose.yaw !== undefined) this.goal.yaw = this.yaw + Math.atan2(Math.sin(pose.yaw - this.yaw), Math.cos(pose.yaw - this.yaw));
    if (pose.pitch !== undefined) this.goal.pitch = pose.pitch;
    if (pose.distance !== undefined) this.goal.logDistance = Math.log(clamp(pose.distance, MIN_DISTANCE, MAX_DISTANCE));
    this.rate = rate;
  }

  /** Re-centres on a moving object without a visual jump. */
  follow(anchor: (out: THREE.Vector3) => THREE.Vector3): void {
    const world = this.anchorPosition.clone().add(this.offset);
    this.anchor = anchor;
    anchor(this.anchorPosition);
    this.offset.copy(world).sub(this.anchorPosition);
    this.offsetGoal.set(0, 0, 0);
  }

  rotate(dx: number, dy: number): void {
    this.rate = 11;
    this.goal.yaw -= dx * 0.0052;
    this.goal.pitch = clamp(this.goal.pitch + dy * 0.0045, -1.45, 1.5);
  }

  /** Pans in the horizontal plane, in screen pixels. */
  pan(dx: number, dy: number, viewportHeight: number): void {
    this.rate = 11;
    const k = (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / viewportHeight;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.offsetGoal.x += (-dx * c - dy * s) * k;
    this.offsetGoal.z += (dx * s - dy * c) * k;
    this.clampOffset();
  }

  /** Zooms by a factor; zooming in drifts towards the point under the cursor. */
  zoom(factor: number, ray?: THREE.Ray): void {
    this.rate = 11;
    const before = Math.exp(this.goal.logDistance);
    const after = clamp(before * factor, MIN_DISTANCE, MAX_DISTANCE);
    this.goal.logDistance = Math.log(after);
    if (!ray || after >= before) return;
    const hit = ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.target.y), new THREE.Vector3());
    if (!hit || hit.distanceTo(this.target) > before * 1.2) return;
    this.offsetGoal.addScaledVector(hit.sub(this.target), 1 - after / before);
    this.clampOffset();
  }

  update(dt: number, aspect: number): void {
    const k = 1 - Math.exp(-this.rate * dt);
    this.yaw += (this.goal.yaw - this.yaw) * k;
    this.pitch += (this.goal.pitch - this.pitch) * k;
    this.logDistance += (this.goal.logDistance - this.logDistance) * k;
    this.offset.lerp(this.offsetGoal, k);
    const before = this.anchorPosition.clone();
    this.anchor(this.anchorPosition);
    if (before.distanceTo(this.anchorPosition) > 600) {
      // The followed ship jumped: fly after it rather than cutting.
      this.offset.add(before).sub(this.anchorPosition);
      this.rate = 2.2;
    }
    this.target.copy(this.anchorPosition).add(this.offset);

    const cp = Math.cos(this.pitch);
    const eye = this.camera.position;
    eye.set(Math.sin(this.yaw) * cp, Math.sin(this.pitch), Math.cos(this.yaw) * cp).multiplyScalar(this.distance).add(this.target);
    for (const o of this.obstacles) {
      const d = eye.distanceTo(o.centre);
      if (d < o.radius) eye.sub(o.centre).multiplyScalar(o.radius / Math.max(d, 1)).add(o.centre);
    }
    this.camera.lookAt(this.target);
    if (this.shake > 0.01) {
      const t = performance.now() / 1000;
      const k = this.shake * this.shake * 0.012;
      this.camera.rotateX(Math.sin(t * 47) * k).rotateY(Math.sin(t * 39 + 1.3) * k);
    }
    this.camera.aspect = aspect;
    // Near plane scales with zoom to keep depth precision over a 1:5000 zoom range.
    this.camera.near = clamp(this.distance * 0.02, 0.4, 60);
    this.shifted += (this.shift - this.shifted) * (1 - Math.exp(-3 * dt));
    if (this.shift === 0 && this.shifted < 0.001) this.camera.clearViewOffset();
    else this.camera.setViewOffset(aspect, 1, -this.shifted * aspect, 0, aspect, 1);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  private clampOffset(): void {
    const world = this.offsetGoal.clone().add(this.anchorPosition);
    if (world.length() > 26000) this.offsetGoal.copy(world.setLength(26000)).sub(this.anchorPosition);
  }
}
