import * as THREE from 'three';
import { STAR } from '../../fleet/system';
import { NOISE } from '../glsl';

/** The system's star: a churning photosphere with a camera-facing corona. */
export class Sun {
  readonly group = new THREE.Group();
  private time = { value: 0 };

  constructor() {
    const { x, y, z } = STAR.position;
    this.group.position.set(x, y, z);
    const surface = new THREE.Mesh(new THREE.SphereGeometry(STAR.radius, 48, 32), new THREE.ShaderMaterial({
      uniforms: { time: this.time },
      vertexShader: `varying vec3 vP; varying vec3 vN; varying vec3 vV;
        void main() { vP = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float time; varying vec3 vP; varying vec3 vN; varying vec3 vV; ${NOISE}
        void main() {
          float limb = pow(max(dot(vN, vV), 0.0), 0.45);
          float n = fbm(vP * 9.0 + time * 0.03, 4);
          gl_FragColor = vec4(vec3(1.0, 0.72, 0.42) * (1.6 + n * 2.2) * (0.35 + 0.65 * limb), 1.0);
        }`,
    }));
    const corona = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { time: this.time, size: { value: STAR.radius * 15 } },
      vertexShader: `uniform float size; varying vec2 vUv;
        void main() { vUv = uv * 2.0 - 1.0; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * size; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; uniform float time; ${NOISE}
        void main() {
          float r = length(vUv); float a = atan(vUv.y, vUv.x);
          float rays = 0.75 + 0.5 * vnoise(vec3(cos(a) * 5.0, sin(a) * 5.0, time * 0.05));
          float fade = smoothstep(1.0, 0.25, r);
          float glow = (0.0028 / (r * r + 0.0016) + 0.004 / (r + 0.05)) * fade * mix(1.0, rays, smoothstep(0.1, 0.4, r));
          // Faint anamorphic streak, like a real camera lens.
          glow += 0.22 * exp(-abs(vUv.y) * 160.0) * pow(max(1.0 - abs(vUv.x), 0.0), 4.0);
          gl_FragColor = vec4(vec3(1.0, 0.66, 0.38) * glow, 1.0);
        }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    }));
    corona.frustumCulled = false;
    this.group.add(surface, corona);
  }

  update(time: number): void {
    this.time.value = time;
  }
}
