import * as THREE from 'three';
import type { Vec3 } from '../../fleet/system';
import { NOISE } from '../glsl';

const HITS = 8;
/** Shield bubble size relative to the hull; matches the hit surface used by the simulation. */
const COVER = 1.28;
const geometry = new THREE.SphereGeometry(1, 48, 32);

/** Invisible until struck, then ripples outwards from each point of impact. */
export class Shield {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private hits = Array.from({ length: HITS }, () => new THREE.Vector4(0, 0, 1, -100));
  private power = new Float32Array(HITS);
  private cursor = 0;
  private lastHit = -100;

  constructor(half: Vec3, colour: THREE.Color) {
    this.mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, hits: { value: this.hits }, power: { value: this.power }, colour: { value: colour }, half_: { value: new THREE.Vector3(half.x, half.y, half.z) } },
      vertexShader: `varying vec3 vLocal; uniform vec3 half_; varying float vRim;
        void main() { vLocal = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vRim = 1.0 - abs(dot(n, normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float time; uniform vec4 hits[${HITS}]; uniform float power[${HITS}]; uniform vec3 colour, half_;
        varying vec3 vLocal; varying float vRim; ${NOISE}
        void main() {
          // Distances are measured in ship units so ripples stay round on a stretched bubble.
          vec3 p = normalize(vLocal) * half_;
          float reach = half_.z * 0.75;
          float glow = 0.0, sheen = 0.0;
          for (int i = 0; i < ${HITS}; i++) {
            float age = (time - hits[i].w) / 0.9;
            if (age < 0.0 || age > 1.0) continue;
            float d = distance(p, hits[i].xyz * half_) / reach, left = 1.0 - age;
            float ring = exp(-pow((d - age * 0.95) * 11.0, 2.0)) * left;
            glow += (exp(-d * d * 42.0) * left * left * 2.6 + ring * 0.8 + exp(-d * d * 7.0) * left * 0.35) * power[i];
            sheen += left * left * power[i] * 0.10;
          }
          // Cellular lattice in the field.
          float cells = 0.55 + 0.9 * smoothstep(0.42, 0.5, abs(vnoise(p * 0.42) - 0.5) + 0.12);
          float v = glow * cells + sheen * vRim * vRim * 1.6;
          if (v < 0.004) discard;
          gl_FragColor = vec4(mix(colour, vec3(1.0), clamp(glow * 0.28, 0.0, 0.7)) * v, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }));
    this.mesh.scale.set(half.x * COVER, half.y * COVER, half.z * COVER);
    this.mesh.renderOrder = 6;
    this.mesh.visible = false;
    this.half = half;
  }
  private half: Vec3;

  hit(local: Vec3, damage: number, time: number): void {
    const v = this.hits[this.cursor];
    v.set(local.x / this.half.x, local.y / this.half.y, local.z / this.half.z, 0);
    const l = Math.hypot(v.x, v.y, v.z) || 1;
    v.set(v.x / l, v.y / l, v.z / l, time);
    this.power[this.cursor] = Math.min(1.5, 0.35 + damage / 220);
    this.cursor = (this.cursor + 1) % HITS;
    this.lastHit = time;
  }

  update(time: number): void {
    this.mesh.visible = time - this.lastHit < 0.95;
    this.mesh.material.uniforms.time.value = time;
  }

  dispose(): void {
    this.mesh.material.dispose();
  }
}
