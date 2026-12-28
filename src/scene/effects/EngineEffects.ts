import * as THREE from 'three';
import type { Engine } from '../ships/HullBuilder';
import { NOISE } from '../glsl';

/** Exhaust plumes and halos for every large engine, drawn as two instanced batches. */
export class EngineEffects {
  readonly group = new THREE.Group();
  private plumes: THREE.InstancedMesh;
  private halos: THREE.InstancedMesh;
  private time = { value: 0 };
  private count = 0;
  private local = new THREE.Matrix4();
  private tint: THREE.InstancedBufferAttribute;

  constructor(capacity: number) {
    this.tint = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
    // Open cone along -z from the nozzle; uv.y runs from nozzle (1) to tail (0).
    const cone = new THREE.CylinderGeometry(0.92, 0.16, 1, 20, 12, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
    this.plumes = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({
      uniforms: { time: this.time },
      vertexShader: /* glsl */ `
        attribute vec3 tint; varying vec3 vTint;
        varying float vAlong; varying float vFacing; varying vec3 vNoise; uniform float time;
        void main() {
          vTint = tint;
          vAlong = -position.z;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * vec3(normal.xy, 0.0));
          vFacing = abs(dot(n, normalize(cameraPosition - w.xyz)));
          vNoise = vec3(position.xy * 1.6, position.z * 5.0 + time * 7.0 + instanceMatrix[3][0]);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlong; varying float vFacing; varying vec3 vNoise; varying vec3 vTint; ${NOISE}
        void main() {
          // MSAA can extrapolate varyings past their range on edge-on triangles; unclamped, bloom turns that into flashes.
          float left = clamp(1.0 - vAlong, 0.0, 1.0);
          float body = pow(clamp(vFacing, 0.0, 1.0), 1.6);
          float fade = pow(left, 2.2);
          float turbulence = 0.7 + 0.6 * vnoise(vNoise);
          vec3 c = mix(vTint * 0.75, vTint * 0.4 + 0.58, pow(left, 6.0));
          gl_FragColor = vec4(c * body * fade * turbulence * 1.35, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }), capacity);

    this.halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 tint; varying vec3 vTint; varying vec2 vUv; varying float vBehind;
        void main() {
          vTint = tint;
          vUv = uv * 2.0 - 1.0;
          vec3 centre = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          vec3 back = -normalize(instanceMatrix[2].xyz);
          float scale = length(instanceMatrix[0].xyz);
          vec3 toCamera = normalize(cameraPosition - centre);
          vBehind = smoothstep(-0.35, 0.6, dot(back, toCamera));
          vec4 mv = viewMatrix * vec4(centre + toCamera * scale * 0.4, 1.0);
          mv.xy += position.xy * scale * 4.2;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying float vBehind; varying vec3 vTint;
        void main() {
          float r = length(vUv);
          float g = (exp(-r * r * 9.0) * 0.55 + exp(-r * r * 60.0) * 1.2) * smoothstep(1.0, 0.7, r);
          gl_FragColor = vec4(vTint * g * (0.12 + vBehind), 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    }), capacity);
    for (const m of [this.plumes, this.halos]) {
      m.geometry.setAttribute('tint', this.tint);
      m.frustumCulled = false;
      m.renderOrder = 5;
      this.group.add(m);
    }
  }

  begin(time: number): void {
    this.time.value = time;
    this.count = 0;
  }

  add(ship: THREE.Matrix4, e: Engine, throttle: number, colour: THREE.Color): void {
    if (this.count >= this.plumes.instanceMatrix.count) return;
    this.tint.setXYZ(this.count, colour.r, colour.g, colour.b);
    const i = this.count++;
    this.local.makeScale(e.radius, e.radius, e.radius * 9 * throttle).setPosition(e.x, e.y, e.z).premultiply(ship);
    this.plumes.setMatrixAt(i, this.local);
    this.local.makeScale(e.radius, e.radius, e.radius).setPosition(e.x, e.y, e.z).premultiply(ship);
    this.halos.setMatrixAt(i, this.local);
  }

  end(): void {
    this.tint.needsUpdate = true;
    for (const m of [this.plumes, this.halos]) {
      m.count = this.count;
      m.instanceMatrix.needsUpdate = true;
    }
  }
}
