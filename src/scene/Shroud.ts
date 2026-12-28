import * as THREE from 'three';
import type { Vision } from '../sim/Vision';
import { TILE } from './terrain/Heightfield';

/** How quickly ground clears and clouds over again, per second. */
const CLEARING = 7;
const FADE = 1.6;

/**
 * Fog of war. Unexplored ground is lost in dark cloud and ground out of sight goes grey. Every material of
 * the battlefield takes its share of it through `cover`, so markers and gunfire on top stay clear.
 */
export class Shroud {
  private uniforms = {
    shroudMap: { value: null as THREE.DataTexture | null },
    shroudNoise: { value: null as THREE.Texture | null },
    shroudExtent: { value: 1 },
    shroudOn: { value: 0 },
    shroudTime: { value: 0 },
  };
  private vision: Vision | null = null;
  private version = -1;
  /** Sight and knowledge per tile, as shown and as they should become. */
  private shown = new Float32Array(0);
  private wanted = new Float32Array(0);
  private settled = false;

  set noise(texture: THREE.Texture) {
    this.uniforms.shroudNoise.value = texture;
  }

  bind(vision: Vision, size: number): void {
    this.vision = vision;
    this.version = -1;
    this.uniforms.shroudExtent.value = size * TILE;
    this.uniforms.shroudOn.value = 0;
    if (this.shown.length !== size * size * 2) {
      this.shown = new Float32Array(size * size * 2);
      this.wanted = new Float32Array(size * size * 2);
      this.uniforms.shroudMap.value?.dispose();
      const map = new THREE.DataTexture(new Uint8Array(size * size * 2), size, size, THREE.RGFormat);
      map.minFilter = map.magFilter = THREE.LinearFilter;
      map.unpackAlignment = 1;
      this.uniforms.shroudMap.value = map;
    }
    this.look();
    this.shown.set(this.wanted);
    this.upload();
  }

  update(dt: number, on: boolean): void {
    const { shroudOn, shroudTime } = this.uniforms;
    shroudOn.value = THREE.MathUtils.clamp(shroudOn.value + (on ? dt : -dt) * FADE, 0, 1);
    shroudTime.value += dt;
    if (!shroudOn.value) return;
    if (this.vision!.version !== this.version) this.look();
    if (this.settled) return;
    const k = 1 - Math.exp(-dt * CLEARING);
    let furthest = 0;
    for (let i = 0; i < this.shown.length; i++) {
      const d = this.wanted[i] - this.shown[i];
      if (d === 0) continue;
      this.shown[i] = Math.abs(d) < 0.004 ? this.wanted[i] : this.shown[i] + d * k;
      furthest = Math.max(furthest, Math.abs(d));
    }
    this.settled = furthest < 0.004;
    this.upload();
  }

  /** Makes a material disappear in the fog. */
  cover<M extends THREE.Material>(material: M): M {
    const before = material.onBeforeCompile;
    const { uniforms } = this;
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vShroud; uniform float shroudExtent;')
        .replace('#include <fog_vertex>', /* glsl */ `#include <fog_vertex>
          vec4 shroudAt = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            shroudAt = instanceMatrix * shroudAt;
          #endif
          vShroud = (modelMatrix * shroudAt).xz / shroudExtent + 0.5;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vShroud; uniform sampler2D shroudMap, shroudNoise; uniform float shroudOn, shroudTime;')
        .replace('#include <fog_fragment>', /* glsl */ `#include <fog_fragment>
          if (shroudOn > 0.0) {
            // Glints can overflow to infinity, which would shine through any amount of fog.
            gl_FragColor.rgb = clamp(gl_FragColor.rgb, 0.0, 60.0);
            float drift = shroudTime * 0.0035;
            float cloud = texture2D(shroudNoise, vShroud * 5.0 + drift).r * 0.6 + texture2D(shroudNoise, vShroud * 13.0 - drift * 1.7).g * 0.4;
            // Cloud also frays the edges, so they do not follow the grid of tiles.
            vec2 seen = smoothstep(0.12, 0.88, texture2D(shroudMap, vShroud).rg + (cloud - 0.5) * 0.35);
            float grey = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
            vec3 memory = mix(gl_FragColor.rgb, vec3(grey) * vec3(0.86, 0.96, 1.12), 0.6) * 0.36;
            vec3 dark = vec3(0.007, 0.0095, 0.013) * (0.5 + 1.6 * smoothstep(0.3, 0.7, cloud));
            vec3 veiled = mix(dark, mix(memory, gl_FragColor.rgb, seen.r), seen.g);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, veiled, shroudOn);
          }`);
    };
    const key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `shroud-${key}`;
    return material;
  }

  /** Reads what is in sight, softened over neighbouring tiles. */
  private look(): void {
    const { visible, explored, version } = this.vision!;
    this.version = version;
    this.settled = false;
    const n = Math.sqrt(visible.length);
    [visible, explored].forEach((from, channel) => {
      for (let y = 0; y < n; y++) {
        const up = Math.max(0, y - 1) * n;
        const row = y * n;
        const down = Math.min(n - 1, y + 1) * n;
        for (let x = 0; x < n; x++) {
          const l = Math.max(0, x - 1);
          const r = Math.min(n - 1, x + 1);
          const sum = from[up + l] + from[up + x] + from[up + r] + from[row + l] + from[row + x] + from[row + r] + from[down + l] + from[down + x] + from[down + r];
          this.wanted[(row + x) * 2 + channel] = sum / 9;
        }
      }
    });
  }

  private upload(): void {
    const map = this.uniforms.shroudMap.value!;
    const data = map.image.data as Uint8Array;
    for (let i = 0; i < data.length; i++) data[i] = this.shown[i] * 255;
    map.needsUpdate = true;
  }
}
