import * as THREE from 'three';
import { fbm, hash2 } from '../../core/noise';
import { Terrain } from '../../sim/GameMap';
import type { Biome, GameMap } from '../../sim/GameMap';
import type { Shroud } from '../Shroud';
import { DETAIL, TILE, WATER_LEVEL } from './Heightfield';
import type { Heightfield } from './Heightfield';
import type { GroundTextures } from './noiseTexture';

const CHUNK = 20;
/** Tiles of scenery beyond the edge of the map. */
const BEYOND = 80;

/** Colour of the ground per biome: `wn` world normal, `n1`..`n3` noise from broad to fine, `rock`, `wet` and `plate` masks. */
const GROUND: Record<Biome, string> = {
  green: /* glsl */ `
    vec3 grass = mix(vec3(0.085, 0.115, 0.032), vec3(0.17, 0.175, 0.06), smoothstep(0.35, 0.65, n1.r));
    grass = mix(grass, vec3(0.045, 0.075, 0.024), smoothstep(0.5, 0.68, n2.a) * 0.75);
    vec3 dirt = mix(vec3(0.19, 0.135, 0.08), vec3(0.28, 0.21, 0.135), n2.g);
    col = mix(grass, dirt, smoothstep(0.55, 0.66, n1.a * 0.7 + n2.r * 0.3));
    col = mix(col, vec3(0.36, 0.3, 0.2), smoothstep(-0.9, 0.1, wet) * smoothstep(5.0, 1.5, vGround.y - water));
    vec3 cliff = mix(vec3(0.12, 0.105, 0.092), vec3(0.27, 0.235, 0.195), strata);
    col = mix(col, cliff, steep);
    rough = 0.95;`,
  ash: /* glsl */ `
    col = mix(vec3(0.05, 0.045, 0.046), vec3(0.15, 0.105, 0.085), smoothstep(0.38, 0.62, n1.r));
    // Old lava, cracked as it cooled.
    float crust = smoothstep(0.5, 0.62, n1.b * 0.4 + n2.a * 0.6);
    col = mix(col, vec3(0.032, 0.03, 0.033) * (0.6 + n2.g), crust * 0.85);
    col = mix(col, vec3(0.2, 0.19, 0.19), smoothstep(0.52, 0.68, n1.a) * 0.75);
    vec3 cliff = mix(vec3(0.05, 0.042, 0.042), vec3(0.15, 0.085, 0.06), strata);
    col = mix(col, cliff, steep);
    float vein = smoothstep(0.72, 0.86, n1.b * 0.6 + n2.b * 0.4) * smoothstep(-0.5, 0.9, wet);
    float shore = smoothstep(3.2, 0.2, vGround.y - water);
    heat = (vec3(3.2, 0.65, 0.09) * vein + vec3(1.0, 0.16, 0.02) * shore * shore) * (1.0 - plate);
    rough = 0.9;`,
  sea: /* glsl */ `
    float up = vGround.y - water;
    vec3 sand = mix(vec3(0.42, 0.36, 0.25), vec3(0.55, 0.48, 0.35), n2.g) * mix(0.62, 1.0, smoothstep(0.1, 0.9, up));
    vec3 grass = mix(vec3(0.075, 0.12, 0.035), vec3(0.16, 0.185, 0.06), smoothstep(0.35, 0.65, n1.r * 0.5 + n2.a * 0.5));
    col = mix(sand, grass, smoothstep(2.1, 3.4, up + (n2.r - 0.5) * 2.4));
    vec3 cliff = mix(vec3(0.15, 0.13, 0.11), vec3(0.34, 0.3, 0.25), strata);
    col = mix(col, cliff, steep * smoothstep(1.2, 3.0, up));
    rough = 0.95;`,
  deep: /* glsl */ `
    vec3 silt = mix(vec3(0.13, 0.15, 0.13), vec3(0.27, 0.27, 0.21), smoothstep(0.35, 0.65, n1.r));
    silt *= 0.95 + 0.1 * sin(at.y * 0.55 + at.x * 0.2 + n2.r * 9.0);
    col = mix(silt, vec3(0.05, 0.1, 0.075), smoothstep(0.52, 0.66, n1.a * 0.6 + n2.a * 0.4) * 0.8);
    vec3 cliff = mix(vec3(0.05, 0.075, 0.085), vec3(0.17, 0.2, 0.19), strata);
    cliff = mix(cliff, vec3(0.3, 0.09, 0.1), smoothstep(0.6, 0.75, n2.r) * 0.55);
    col = mix(col, cliff, steep);
    // Sunlight bent by the waves far above.
    vec2 cp = at / 9.0 + (n1.rg - 0.5) * 6.0, ci = cp;
    float cs = 1.0;
    for (int k = 0; k < 4; k++) {
      float ct = time * 0.45 * (1.0 - 3.5 / float(k + 1)) + 23.0;
      ci = cp + vec2(cos(ct - ci.x) + sin(ct + ci.y), sin(ct - ci.y) + cos(ct + ci.x));
      cs += 0.168 / length(1.0 / max(vec2(0.02), abs(vec2(sin(ci.x + ct), cos(ci.y + ct)))));
    }
    float net = smoothstep(1.28, 1.62, cs);
    heat = col * vec3(0.5, 1.15, 1.2) * net * 0.9 * clamp(wn.y, 0.0, 1.0);
    rough = 0.95;`,
  ice: /* glsl */ `
    col = mix(vec3(0.52, 0.6, 0.68), vec3(0.72, 0.77, 0.81), smoothstep(0.3, 0.65, n1.r));
    float bare = smoothstep(0.55, 0.7, n1.a) * (1.0 - steep);
    col = mix(col, vec3(0.2, 0.34, 0.43) + 0.12 * n2.b, bare * 0.8);
    vec3 cliff = mix(vec3(0.13, 0.15, 0.18), vec3(0.34, 0.42, 0.5), strata);
    col = mix(col, cliff, steep);
    col = mix(col, vec3(0.72, 0.78, 0.83), steep * smoothstep(0.62, 0.8, wn.y + n2.r * 0.25));
    rough = mix(0.85, 0.35, bare);`,
};

/** The battlefield's ground, the hills around it, and its water, lava or ice. */
export class TerrainView {
  readonly group = new THREE.Group();
  private time = { value: 0 };

  constructor(private field: Heightfield, private biome: Biome, private textures: GroundTextures, private shroud: Shroud) {
    const material = this.groundMaterial();
    const n = CHUNK * DETAIL;
    const across = (field.n - 1) / n;
    for (let cy = 0; cy < across; cy++) for (let cx = 0; cx < across; cx++) {
      const chunk = this.chunk(cx * n, cy * n, n);
      if (chunk) this.group.add(this.mesh(chunk, material));
    }
    // The open sea simply goes on.
    if (biome !== 'sea') this.group.add(this.mesh(this.surroundings(), material, false));
    if (biome !== 'deep') this.group.add(this.liquid());
    else this.group.add(this.shafts());
  }

  update(time: number): void {
    this.time.value = time;
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      (o.material as THREE.Material).dispose();
    });
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh {
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.castShadow = shadow;
    return mesh;
  }

  /** One square of ground, or null where it is all far under opaque water. */
  private chunk(i0: number, j0: number, size: number): THREE.BufferGeometry | null {
    const { field } = this;
    const { n, bed: heights, map } = field;
    let hidden = this.biome === 'sea';
    const side = size + 1;
    const position = new Float32Array(side * side * 3);
    const normal = new Float32Array(side * side * 3);
    const mask = new Float32Array(side * side * 3);
    const step = TILE / DETAIL;
    const h = (i: number, j: number): number => heights[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
    for (let j = 0, k = 0; j < side; j++) {
      for (let i = 0; i < side; i++, k += 3) {
        const gi = i0 + i;
        const gj = j0 + j;
        if (h(gi, gj) > WATER_LEVEL - 1) hidden = false;
        position.set([field.toWorld(gi / DETAIL), h(gi, gj), field.toWorld(gj / DETAIL)], k);
        const v = new THREE.Vector3(h(gi - 1, gj) - h(gi + 1, gj), 2 * step, h(gi, gj - 1) - h(gi, gj + 1)).normalize();
        normal.set([v.x, v.y, v.z], k);
        mask.set([field.rock[gj * n + gi], this.nearWater(gi / DETAIL, gj / DETAIL), plate(map, gi / DETAIL, gj / DETAIL)], k);
      }
    }
    if (hidden) return null;
    const index: number[] = [];
    for (let j = 0; j < size; j++) {
      for (let i = 0; i < size; i++) {
        const a = j * side + i;
        // Split along the flatter diagonal, which keeps cliff tops from looking serrated.
        const cut = Math.abs(position[a * 3 + 1] - position[(a + side + 1) * 3 + 1]) < Math.abs(position[(a + 1) * 3 + 1] - position[(a + side) * 3 + 1]);
        if (cut) index.push(a, a + side, a + side + 1, a, a + side + 1, a + 1);
        else index.push(a, a + side, a + 1, a + 1, a + side, a + side + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    g.setAttribute('mask', new THREE.BufferAttribute(mask, 3));
    g.setIndex(index);
    return g;
  }

  /** 1 in water, falling to -1 a few tiles away from it. */
  private nearWater(x: number, y: number): number {
    const { map } = this.field;
    let best = 4;
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const tx = Math.floor(x) + dx;
        const ty = Math.floor(y) + dy;
        if (map.inBounds(tx, ty) && map.terrain[map.index(tx, ty)] === Terrain.Water) best = Math.min(best, Math.hypot(tx + 0.5 - x, ty + 0.5 - y));
      }
    }
    return 1 - best / 2;
  }

  /** Coarse mountains around the field, so it does not end at a drop. */
  private surroundings(): THREE.BufferGeometry {
    const { field } = this;
    const { size } = field.map;
    const step = 2;
    const count = (size + BEYOND * 2) / step + 1;
    const g = new THREE.PlaneGeometry(1, 1, count - 1, count - 1);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const mask = new Float32Array(p.count * 3);
    const index: number[] = [];
    for (let j = 0; j < count; j++) {
      for (let i = 0; i < count; i++) {
        const x = i * step - BEYOND;
        const y = j * step - BEYOND;
        const out = Math.max(-x, -y, x - size, y - size);
        const ramp = Math.min(1, Math.max(0, out) / 34);
        const rise = ramp * ramp * (30 + 150 * fbm(x * 0.045, y * 0.045, 21, 5) ** 1.5) + Math.max(0, out) * 0.5 * fbm(x * 0.2, y * 0.2, 4, 3);
        const k = j * count + i;
        p.setXYZ(k, field.toWorld(x), field.at(x, y) + rise - (out <= 0 ? 2.5 : 0), field.toWorld(y));
        mask.set([3, -1, 0], k * 3);
        if (i === count - 1 || j === count - 1) continue;
        const inside = Math.max(-x, -y, x + step - size, y + step - size) < -1;
        if (!inside) index.push(k, k + count, k + 1, k + 1, k + count, k + count + 1);
      }
    }
    g.setAttribute('mask', new THREE.BufferAttribute(mask, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    return g;
  }

  private groundMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { noiseMap: { value: this.textures.noise }, bumpMapping: { value: this.textures.normal }, water: { value: WATER_LEVEL }, time: this.time });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 mask; varying vec3 vMask, vGround, vUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = mask; vGround = position; vUp = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vMask, vGround, vUp; uniform sampler2D noiseMap, bumpMapping; uniform float water, time;
          float rough; vec3 heat; vec3 wn;`)
        .replace('#include <map_fragment>', /* glsl */ `
          vec2 at = vGround.xz;
          vec4 n1 = texture2D(noiseMap, at / 430.0), n2 = texture2D(noiseMap, at / 71.0), n3 = texture2D(noiseMap, at / 13.0);
          wn = normalize(vUp);
          // Seen from above, cliff faces would smear the texture downwards; there it is laid on from the side.
          float side = smoothstep(0.86, 0.68, wn.y);
          vec2 face = abs(wn.x) > abs(wn.z) ? vGround.zy : vGround.xy;
          vec4 f2 = texture2D(noiseMap, face / 47.0), f3 = texture2D(noiseMap, face / 13.0);
          n2 = mix(n2, f2, side); n3 = mix(n3, f3, side);
          float wet = vMask.y, plate = smoothstep(0.3, 0.7, vMask.z);
          float steep = smoothstep(0.88, 0.74, wn.y + (n2.g - 0.5) * 0.12);
          float strata = clamp(0.5 + 0.35 * sin(vGround.y * 0.9 + n1.r * 9.0) + (n2.b - 0.5) * 0.9, 0.0, 1.0);
          vec3 col; heat = vec3(0.0); rough = 0.95;
          ${GROUND[this.biome]}
          // Poured slabs under the bases.
          vec2 slab = abs(fract(at / 16.0) - 0.5);
          float seam = smoothstep(0.485, 0.497, max(slab.x, slab.y));
          vec3 concrete = mix(vec3(0.17, 0.175, 0.18), vec3(0.25, 0.25, 0.245), n2.r) * (1.0 - 0.5 * seam);
          col = mix(col, concrete, plate * (0.75 + 0.25 * n2.g));
          col *= 0.62 + 0.76 * n3.g;
          diffuseColor.rgb = col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          vec2 b1 = texture2D(bumpMapping, vGround.xz / 34.0).xy - 0.5, b2 = texture2D(bumpMapping, vGround.xz / 7.0).xy - 0.5;
          vec2 b = (b1 * 0.9 + b2 * 0.6) * (1.0 - 0.7 * smoothstep(0.3, 0.7, vMask.z));
          float side2 = smoothstep(0.86, 0.68, wn.y);
          vec2 face2 = abs(wn.x) > abs(wn.z) ? vGround.zy : vGround.xy;
          vec2 fb = (texture2D(bumpMapping, face2 / 31.0).xy - 0.5) * 1.6 + (texture2D(bumpMapping, face2 / 9.0).xy - 0.5) * 0.8;
          vec3 across = abs(wn.x) > abs(wn.z) ? vec3(0.0, fb.y, fb.x) : vec3(fb.x, fb.y, 0.0);
          vec3 bent = normalize(wn + mix(vec3(b.x, 0.0, b.y), across, side2));
          normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += heat;');
    };
    m.customProgramCacheKey = () => `ground-${this.biome}`;
    return this.shroud.cover(m);
  }

  /** Slanting beams of light from the surface. */
  private shafts(): THREE.Mesh {
    const reach = this.field.map.size * TILE;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const count = 90;
    const spot = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) spot.set([(hash2(i, 1, 5) - 0.5) * reach, (hash2(i, 2, 5) - 0.5) * reach, 10 + hash2(i, 3, 5) * 26, hash2(i, 4, 5)], i * 4);
    g.setAttribute('spot', new THREE.InstancedBufferAttribute(spot, 4));
    g.instanceCount = count;
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { time: this.time }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 spot; uniform float time; varying vec2 vP; varying float vGlow;
        void main() {
          vP = position.xy + vec2(0.0, 0.5);
          vec3 foot = vec3(spot.x, -4.0, spot.y);
          vec3 across = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
          vec3 at = foot + across * position.x * spot.z * (1.2 - 0.5 * vP.y) + vec3(0.3, 1.0, 0.34) * vP.y * 110.0;
          vGlow = (0.5 + 0.5 * sin(time * (0.25 + spot.w * 0.3) + spot.w * 40.0)) * smoothstep(40.0, 160.0, distance(cameraPosition, foot));
          gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vGlow;
        void main() {
          float a = pow(max(0.0, 1.0 - abs(vP.x) * 2.0), 1.6) * smoothstep(0.0, 0.25, vP.y) * smoothstep(1.0, 0.45, vP.y);
          gl_FragColor = vec4(vec3(0.1, 0.32, 0.36) * a * vGlow * 0.22, 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    return mesh;
  }

  /** Depth of the sea, for the colour of the shallows and the surf: 0 at the shore, 1 at ten metres. */
  private soundings(): THREE.DataTexture {
    const { bed, n } = this.field;
    const data = new Uint8Array(n * n);
    bed.forEach((h, i) => (data[i] = Math.max(0, Math.min(255, (WATER_LEVEL - h) * 25.5))));
    const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }

  private liquid(): THREE.Mesh {
    const sea = this.biome === 'sea';
    const field = this.field.map.size * TILE;
    const extent = sea ? 13000 : field + BEYOND * TILE;
    const g = new THREE.PlaneGeometry(extent, extent).rotateX(-Math.PI / 2);
    const uniforms = { time: this.time, noiseMap: { value: this.textures.noise }, bumpMapping: { value: this.textures.normal }, soundings: { value: sea ? this.soundings() : null }, field: { value: field } };
    const lava = this.biome === 'ash';
    const m = new THREE.MeshStandardMaterial({
      color: { green: 0x0e3a40, ash: 0x140a08, ice: 0x5d8fae, sea: 0x0b3a4a, deep: 0 }[this.biome],
      roughness: { green: 0.09, ash: 0.8, ice: 0.16, sea: 0.16, deep: 1 }[this.biome], metalness: 0,
      transparent: this.biome === 'green', opacity: 0.86,
    });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D noiseMap, bumpMapping, soundings; uniform float time, field;')
        .replace('#include <normal_fragment_maps>', sea ? /* glsl */ `
          vec2 r = texture2D(bumpMapping, vAt.xz / 97.0 + time * vec2(0.012, 0.007)).xy + texture2D(bumpMapping, vAt.xz / 41.0 - time * vec2(0.013, 0.02)).xy + texture2D(bumpMapping, vAt.xz / 13.0 + time * vec2(0.03, -0.05)).xy - 1.5;
          // From far off the ripples blur into one sheet.
          r *= 0.42 / (1.0 + length(vViewPosition) * 0.0016);
          normal = normalize((viewMatrix * vec4(r.x, 1.0, r.y, 0.0)).xyz);` : this.biome === 'green' ? /* glsl */ `
          vec2 r = texture2D(bumpMapping, vAt.xz / 46.0 + time * vec2(0.011, 0.007)).xy + texture2D(bumpMapping, vAt.xz / 29.0 - time * vec2(0.009, 0.012)).xy - 1.0;
          normal = normalize((viewMatrix * vec4(r.x * 0.35, 1.0, r.y * 0.35, 0.0)).xyz);` : '')
        .replace('#include <emissivemap_fragment>', lava ? /* glsl */ `
          vec2 q = vAt.xz / 120.0;
          vec2 flow = (texture2D(noiseMap, q * 0.7 + time * 0.0012).ra - 0.5) * 0.35;
          float crust = texture2D(noiseMap, q + flow + time * vec2(0.0016, 0.0009)).b * 0.65 + texture2D(noiseMap, q * 3.1 - flow).b * 0.35;
          float molten = smoothstep(0.42, 0.78, crust);
          totalEmissiveRadiance += mix(vec3(0.28, 0.02, 0.003), vec3(3.6, 0.95, 0.14), molten * molten);` : '')
        .replace('#include <map_fragment>', sea ? /* glsl */ `
          float depth = texture2D(soundings, vAt.xz / field + 0.5).r;
          float broad = texture2D(noiseMap, vAt.xz / 510.0 + time * 0.0006).r, fine = texture2D(noiseMap, vAt.xz / 37.0 + time * vec2(0.007, 0.003)).g;
          vec3 c = mix(vec3(0.09, 0.34, 0.33), vec3(0.012, 0.115, 0.15), smoothstep(0.03, 0.5, depth));
          c = mix(c, vec3(0.006, 0.05, 0.085), smoothstep(0.35, 1.0, depth + (broad - 0.5) * 0.4));
          // Surf rolls in towards the beach, and wind breaks a few crests further out.
          float surf = smoothstep(0.3, 0.0, depth) * smoothstep(0.55, 0.95, 0.5 + 0.5 * sin(depth * 55.0 + time * 1.3 + fine * 7.0)) * smoothstep(0.35, 0.6, fine + 0.12);
          surf = max(surf, smoothstep(0.075, 0.02, depth + (fine - 0.5) * 0.06));
          float crest = smoothstep(0.6, 0.85, texture2D(noiseMap, vAt.xz / vec2(31.0, 15.0) + time * vec2(0.004, 0.016)).a * 0.6 + broad * 0.4) * smoothstep(0.45, 0.7, fine) * 0.3;
          diffuseColor.rgb = mix(c, vec3(0.72, 0.8, 0.8), clamp(surf * 0.8 + crest, 0.0, 0.9));` : this.biome === 'ice' ? /* glsl */ `
          float crack = smoothstep(0.62, 0.86, texture2D(noiseMap, vAt.xz / 90.0).b);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75, 0.84, 0.9), crack * 0.6 + 0.35 * texture2D(noiseMap, vAt.xz / 260.0).r);` : '');
    };
    m.customProgramCacheKey = () => `liquid-${this.biome}`;
    const mesh = new THREE.Mesh(g, this.shroud.cover(m));
    mesh.position.y = WATER_LEVEL;
    mesh.receiveShadow = !lava;
    return mesh;
  }
}

/** Share of base concrete around a point. */
function plate(map: GameMap, x: number, y: number): number {
  let sum = 0;
  for (const [dx, dy] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
    const tx = Math.floor(x + dx);
    const ty = Math.floor(y + dy);
    if (map.inBounds(tx, ty) && map.terrain[map.index(tx, ty)] === Terrain.Plate) sum += 0.25;
  }
  return sum;
}
