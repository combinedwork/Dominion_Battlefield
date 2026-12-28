import * as THREE from 'three';
import type { Biome } from '../../sim/GameMap';
import { BIOMES } from '../biomes';
import type { BiomeLook } from '../biomes';
import type { GroundTextures } from '../terrain/noiseTexture';
import { bakePlanet, Planet } from './Planet';
import type { BodyDef } from './Planet';

/** Worlds hanging over the horizon: Aurelia's moon, and the ringed giant that Hale circles. */
const NEIGHBOURS: Partial<Record<Biome, BodyDef>> = {
  green: { type: 'moon', radius: 620, position: { x: -6500, y: 4300, z: -8200 }, spin: 0.001 },
  ice: { type: 'gas', radius: 3300, position: { x: -7600, y: 2900, z: -9800 }, spin: 0.004, rings: true },
};

export const sunDirection = (look: BiomeLook): THREE.Vector3 => {
  const { yaw, pitch } = look.sun;
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
};

/** Sky dome with sun and drifting cloud. Neighbouring worlds shine through it from behind. */
export class Sky {
  readonly group = new THREE.Group();
  readonly environment: THREE.Texture;
  private time = { value: 0 };
  private planet: Planet | null = null;

  constructor(renderer: THREE.WebGLRenderer, biome: Biome, textures: GroundTextures) {
    const look = BIOMES[biome];
    const sun = sunDirection(look);
    const { sky, fog } = look;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 32), new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: {
        time: this.time, noiseMap: { value: textures.noise }, sun: { value: sun }, sunColour: { value: new THREE.Color(look.sun.colour) },
        zenith: { value: sky.zenith }, horizon: { value: sky.horizon }, haze: { value: fog.colour }, cloud: { value: sky.cloud },
        clouds: { value: sky.clouds }, opacity: { value: sky.opacity },
      },
      vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform sampler2D noiseMap; uniform float time, clouds, opacity; uniform vec3 sun, sunColour, zenith, horizon, haze, cloud;
        void main() {
          vec3 d = normalize(vDir);
          float up = max(d.y, 0.0);
          vec3 c = mix(horizon, zenith, pow(up, 0.42));
          float towards = max(dot(d, sun), 0.0);
          c += sunColour * (pow(towards, 6.0) * 0.12 + pow(towards, 90.0) * 0.5 + smoothstep(0.9994, 0.9998, towards) * 14.0);
          vec2 q = d.xz / (up + 0.12);
          float n = texture2D(noiseMap, q * 0.045 + time * 0.0004).a * 0.62 + texture2D(noiseMap, q * 0.17 - time * 0.0006).r * 0.38;
          float cover = smoothstep(0.62 - clouds * 0.22, 0.78 - clouds * 0.1, n) * smoothstep(0.02, 0.22, up);
          c = mix(c, cloud * (0.55 + 0.6 * pow(towards, 3.0) + 0.3 * (1.0 - cover)), cover * 0.85);
          c = mix(haze, c, smoothstep(-0.02, 0.16, d.y));
          float a = mix(1.0, opacity, smoothstep(0.0, 0.25, d.y));
          gl_FragColor = vec4(c, max(a, cover * 0.7));
        }`,
    }));
    dome.renderOrder = 3;
    dome.frustumCulled = false;
    this.group.add(dome);

    const alone = new THREE.Scene();
    alone.add(this.group);
    const pmrem = new THREE.PMREMGenerator(renderer);
    this.environment = pmrem.fromScene(alone, 0, 10, 10000).texture;
    pmrem.dispose();
    alone.remove(this.group);

    const body = NEIGHBOURS[biome];
    if (body) {
      this.planet = new Planet(body, bakePlanet(renderer, body, 512), sun);
      this.group.add(this.planet.group);
    }
  }

  /** Moves the clouds and turns the neighbouring world. */
  update(time: number): void {
    this.time.value = time;
    this.planet?.update(time);
  }
}
