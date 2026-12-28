import * as THREE from 'three';
import { NOISE } from '../glsl';

export const Puff = { Spark: 0, Fire: 1, Ring: 2, Flash: 3, Smoke: 4, Dust: 5 } as const;
type PuffKind = (typeof Puff)[keyof typeof Puff];

export interface ParticleOptions {
  kind: PuffKind;
  life: number;
  /** Radius at birth and at death. */
  from: number;
  to: number;
  colour: THREE.Color;
  velocity?: THREE.Vector3;
  delay?: number;
}

/**
 * Fire, sparks, shockwaves, smoke and dust in one draw call. Particles are written once at birth into a
 * ring buffer and animated entirely on the GPU, so large battles cost almost no CPU.
 */
export class Particles {
  readonly mesh: THREE.Mesh;
  private time = { value: 0 };
  private start: THREE.InstancedBufferAttribute;
  private motion: THREE.InstancedBufferAttribute;
  private shape: THREE.InstancedBufferAttribute;
  private colour: THREE.InstancedBufferAttribute;
  private cursor = 0;
  private dirty = false;

  constructor(private capacity: number) {
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const attribute = (size: number): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('start', (this.start = attribute(4)));
    g.setAttribute('motion', (this.motion = attribute(4)));
    g.setAttribute('shape', (this.shape = attribute(4)));
    g.setAttribute('colour', (this.colour = attribute(3)));
    g.instanceCount = capacity;
    this.clear();
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { time: this.time },
      vertexShader: /* glsl */ `
        attribute vec4 start, motion, shape; attribute vec3 colour; uniform float time;
        varying vec2 vP; varying float vAge, vKind, vSeed; varying vec3 vColour;
        void main() {
          float age = (time - start.w) / motion.w;
          vP = position.xy; vAge = age; vKind = shape.z; vSeed = shape.w; vColour = colour;
          if (age < 0.0 || age >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          // Drag: fast at first, then coasting.
          float t = age * motion.w;
          vec3 centre = start.xyz + motion.xyz * (1.0 - exp(-t * 1.6)) / 1.6;
          float grow = 1.0 - pow(1.0 - age, 3.0);
          float size = mix(shape.x, shape.y, grow);
          vec4 mv = viewMatrix * vec4(centre, 1.0);
          vec2 q = position.xy;
          if (shape.z < 0.5) {
            // Sparks stretch along their screen-space motion.
            vec2 dir = (viewMatrix * vec4(motion.xyz, 0.0)).xy;
            float l = length(dir);
            dir = l > 0.001 ? dir / l : vec2(1.0, 0.0);
            q = dir * q.x * (1.0 + 5.0 * (1.0 - age)) + vec2(-dir.y, dir.x) * q.y;
            size = max(size, -mv.z * 0.0007);
          }
          mv.xy += q * size;
          gl_Position = projectionMatrix * mv;
          // Test depth as if the puff stood its own radius nearer, so the ground does not slice it in a line.
          if (shape.z > 0.5) {
            vec4 nearer = projectionMatrix * vec4(mv.xy, min(mv.z + size * 1.2, -1.0), 1.0);
            gl_Position.z = nearer.z / nearer.w * gl_Position.w;
          }
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vAge, vKind, vSeed; varying vec3 vColour; ${NOISE}
        void main() {
          float r = length(vP), left = clamp(1.0 - vAge, 0.0, 1.0);
          if (r > 1.0) discard;
          vec3 c = vec3(0.0); float a = 0.0;
          if (vKind < 0.5) {
            c = vColour * exp(-r * r * 5.0) * left * 3.5;
          } else if (vKind < 1.5) {
            // Boiling fireball: noise erodes it from the rim as it cools from white to ember to soot.
            vec3 q = vec3(vP * 1.9, vAge * 1.6 + vSeed * 40.0);
            float n = fbm(q + fbm(q * 1.7, 3) * 0.9, 5);
            float edge = smoothstep(1.0, 0.35, r + (n - 0.5) * 1.1);
            float body = edge * smoothstep(vAge * 0.85 - 0.12, vAge * 0.85 + 0.22, n + 0.18 * (1.0 - r));
            float heat = clamp(left * left * (0.55 + n) * 1.5, 0.0, 1.0);
            vec3 hot = mix(vColour * 0.55, mix(vColour * 1.25, vec3(1.5, 1.15, 0.75), smoothstep(0.55, 1.0, heat)), heat);
            c = hot * heat * body * 0.75;
            a = body * 0.85 * left;
          } else if (vKind < 2.5) {
            float band = exp(-pow((r - 0.93) * 34.0, 2.0)) + exp(-pow(max(0.93 - r, 0.0) * 7.0, 2.0)) * 0.10 * step(r, 0.93);
            c = vColour * band * left * left * 0.75 * (0.55 + 0.9 * vnoise(vec3(vP * 3.0, vSeed * 20.0)));
          } else if (vKind < 3.5) {
            float s = exp(-r * r * 7.0) + 0.5 * exp(-abs(vP.y) * 34.0) * (1.0 - abs(vP.x));
            c = vColour * s * left * left * left * 3.0;
          } else if (vKind > 4.5) {
            float n = fbm(vec3(vP * 1.4, vSeed * 30.0 + vAge * 0.4), 3);
            a = smoothstep(1.0, 0.1, r + (n - 0.5) * 0.9) * left * smoothstep(0.0, 0.08, vAge) * 0.5;
            c = vColour * a;
          } else {
            float n = fbm(vec3(vP * 1.6, vSeed * 30.0 + vAge * 0.6), 4);
            a = smoothstep(1.0, 0.2, r + (n - 0.5)) * n * left * 0.42;
            c = vec3(0.016, 0.014, 0.014) * a + vColour * a * left * left * 0.25;
          }
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        }`,
      // Premultiplied: alpha 0 adds light, higher alpha also hides what is behind.
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      transparent: true, depthWrite: false,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  emit(p: THREE.Vector3, o: ParticleOptions): void {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.capacity;
    this.start.setXYZW(i, p.x, p.y, p.z, this.time.value + (o.delay ?? 0));
    this.motion.setXYZW(i, o.velocity?.x ?? 0, o.velocity?.y ?? 0, o.velocity?.z ?? 0, o.life);
    this.shape.setXYZW(i, o.from, o.to, o.kind, Math.random());
    this.colour.setXYZ(i, o.colour.r, o.colour.g, o.colour.b);
    this.dirty = true;
  }

  update(time: number): void {
    this.time.value = time;
    if (!this.dirty) return;
    this.dirty = false;
    for (const a of [this.start, this.motion, this.shape, this.colour]) a.needsUpdate = true;
  }

  clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.start.setW(i, -1e6);
      this.motion.setW(i, 1);
    }
    this.dirty = true;
  }
}
