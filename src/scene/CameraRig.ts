import * as THREE from 'three';
import { clamp, lerp } from '../core/math';
import { TILE } from './terrain/Heightfield';
import type { Heightfield } from './terrain/Heightfield';

const MIN_DISTANCE = 26;
const MAX_DISTANCE = 760;

/** Commander's camera: looks down at a point on the ground that pans, turns and zooms, always eased. */
export class CameraRig {
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 20000);
  readonly target = new THREE.Vector3();
  private at = new THREE.Vector2();
  private goal = new THREE.Vector2();
  private yaw = 0;
  private yawGoal = 0;
  private log = Math.log(170);
  private logGoal = this.log;
  private height = 0;
  /** Extra tilt the player has dialled in. */
  private tilt = 0;
  private tiltGoal = 0;
  private rate = 10;
  /** Share of the screen width by which the view target sits right of centre, to clear menu text. */
  shift = 0;
  private shifted = 0;
  /** 0..1 camera shake from nearby explosions. */
  shake = 0;
  private field: Heightfield | null = null;

  get distance(): number {
    return Math.exp(this.log);
  }

  /** Low and close when zoomed in, nearly overhead when pulled back. */
  private get pitch(): number {
    const t = clamp((this.log - Math.log(MIN_DISTANCE)) / (Math.log(MAX_DISTANCE) - Math.log(MIN_DISTANCE)), 0, 1);
    return clamp(lerp(0.36, 1.12, t ** 0.8) + this.tilt, 0.2, 1.45);
  }

  bind(field: Heightfield): void {
    this.field = field;
  }

  /** Jumps to a view of a point in scene metres with no easing. */
  place(x: number, z: number, yaw: number, distance: number, tilt = 0): void {
    this.at.set(x, z);
    this.goal.set(x, z);
    this.yaw = this.yawGoal = yaw;
    this.log = this.logGoal = Math.log(distance);
    this.tilt = this.tiltGoal = tilt;
    this.height = this.ground();
  }

  /** Eases to a view; omitted values stay as they are. */
  glide(to: { x?: number; z?: number; yaw?: number; distance?: number; tilt?: number }, rate = 5): void {
    if (to.x !== undefined) this.goal.x = to.x;
    if (to.z !== undefined) this.goal.y = to.z;
    if (to.yaw !== undefined) this.yawGoal = to.yaw;
    if (to.distance !== undefined) this.logGoal = Math.log(clamp(to.distance, MIN_DISTANCE, MAX_DISTANCE));
    if (to.tilt !== undefined) this.tiltGoal = to.tilt;
    this.rate = rate;
    this.keepInside();
  }

  rotate(dx: number, dy: number): void {
    this.rate = 11;
    this.yawGoal -= dx * 0.0052;
    this.tiltGoal = clamp(this.tiltGoal + dy * 0.004, -0.7, 0.7);
  }

  /** Pans over the ground, in screen pixels. */
  pan(dx: number, dy: number, viewportHeight: number): void {
    this.rate = 11;
    const k = (2 * this.distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / viewportHeight;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const up = dy / Math.max(0.5, Math.sin(this.pitch));
    this.goal.x += (-dx * c - up * s) * k;
    this.goal.y += (dx * s - up * c) * k;
    this.keepInside();
  }

  /** Zooms by a factor; zooming in drifts towards the point under the cursor. */
  zoom(factor: number, under: THREE.Vector3 | null): void {
    this.rate = 11;
    const before = Math.exp(this.logGoal);
    const after = clamp(before * factor, MIN_DISTANCE, MAX_DISTANCE);
    this.logGoal = Math.log(after);
    if (!under || after >= before) return;
    this.goal.x += (under.x - this.target.x) * (1 - after / before);
    this.goal.y += (under.z - this.target.z) * (1 - after / before);
    this.keepInside();
  }

  update(dt: number, aspect: number): void {
    const k = 1 - Math.exp(-this.rate * dt);
    this.at.lerp(this.goal, k);
    this.yaw += (this.yawGoal - this.yaw) * k;
    this.log += (this.logGoal - this.log) * k;
    this.tilt += (this.tiltGoal - this.tilt) * k;
    this.height += (this.ground() - this.height) * (1 - Math.exp(-4 * dt));
    this.target.set(this.at.x, this.height, this.at.y);

    const { camera, pitch, distance } = this;
    const cp = Math.cos(pitch);
    const eye = camera.position.set(Math.sin(this.yaw) * cp, Math.sin(pitch), Math.cos(this.yaw) * cp).multiplyScalar(distance).add(this.target);
    // Cliffs lift the camera instead of swallowing it.
    if (this.field) eye.y = Math.max(eye.y, this.field.at(this.field.toTile(eye.x), this.field.toTile(eye.z)) + 7);
    camera.lookAt(this.target);
    if (this.shake > 0.01) {
      const t = performance.now() / 1000;
      const s = this.shake * this.shake * 0.01;
      camera.rotateX(Math.sin(t * 47) * s).rotateY(Math.sin(t * 39 + 1.3) * s);
    }
    camera.aspect = aspect;
    camera.near = clamp(distance * 0.04, 1, 12);
    this.shifted += (this.shift - this.shifted) * (1 - Math.exp(-3 * dt));
    if (this.shift === 0 && this.shifted < 0.001) camera.clearViewOffset();
    else camera.setViewOffset(aspect, 1, -this.shifted * aspect, 0, aspect, 1);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  private ground(): number {
    const f = this.field;
    // Never dips below the plain, so passing over water does not lurch.
    return f ? Math.max(-3, f.at(f.toTile(this.at.x), f.toTile(this.at.y))) : 0;
  }

  private keepInside(): void {
    const edge = this.field ? (this.field.map.size / 2) * TILE : 1e4;
    this.goal.set(clamp(this.goal.x, -edge, edge), clamp(this.goal.y, -edge, edge));
  }
}
