import * as THREE from 'three';

const COUNT = 2600;
const LIFE = 6;

/** Foam left on the water behind ships: patches that spread, thin out and fade. */
export class Wakes {
  readonly mesh: THREE.Mesh;
  private next = 0;
  private time = { value: 0 };
  /** Centre x and z, half width, half length. */
  private place = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);
  /** Direction x and z, time it was made, strength. */
  private info = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * 4), 4);

  constructor(level: number) {
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    for (const [name, a] of [['place', this.place], ['info', this.info]] as const) g.setAttribute(name, a.setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = COUNT;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { time: this.time, level: { value: level } }, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 place, info; uniform float time, level; varying vec2 vP, vAt; varying float vA;
        void main() {
          float t = (time - info.z) / ${LIFE.toFixed(1)};
          vP = position.xy;
          vA = info.w * step(0.0, t) * (1.0 - smoothstep(0.0, 1.0, t));
          vec2 dir = info.xy, side = vec2(-dir.y, dir.x);
          vec2 at = place.xy + side * position.x * place.z * (1.0 + 2.6 * sqrt(max(t, 0.0))) + dir * position.y * place.w;
          vAt = at;
          gl_Position = vA <= 0.0 ? vec4(2.0) : projectionMatrix * viewMatrix * vec4(at.x, level, at.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP, vAt; varying float vA;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f *= f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
        void main() {
          float edge = abs(vP.x);
          float n = noise(vAt * 0.9) * 0.6 + noise(vAt * 2.3) * 0.4;
          // Churned water in the middle, and brighter crests where it meets the calm.
          float shape = 0.5 * smoothstep(1.0, 0.2, edge) + 0.7 * smoothstep(0.55, 0.8, edge) * smoothstep(1.0, 0.86, edge);
          float a = shape * smoothstep(1.0, 0.3, abs(vP.y)) * smoothstep(0.75 - vA * 0.6, 0.95 - vA * 0.3, n + 0.25) * vA;
          gl_FragColor = vec4(0.62, 0.74, 0.76, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
  }

  add(x: number, z: number, dx: number, dz: number, width: number, length: number, strength: number): void {
    const i = this.next++ % COUNT;
    this.place.setXYZW(i, x, z, width, length);
    this.info.setXYZW(i, dx, dz, this.time.value, strength);
    this.place.needsUpdate = this.info.needsUpdate = true;
  }

  update(time: number, shown: boolean): void {
    this.time.value = time;
    this.mesh.visible = shown;
  }

  clear(): void {
    for (let i = 0; i < COUNT; i++) this.info.setW(i, 0);
    this.info.needsUpdate = true;
  }
}
