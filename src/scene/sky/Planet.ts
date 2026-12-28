import * as THREE from 'three';
import { bakeCube } from '../bakeCube';
import { NOISE } from '../glsl';
import { CLOUDS, SURFACES } from './surfaces';
import type { BodyType } from './surfaces';

export interface BodyDef {
  type: BodyType;
  radius: number;
  position: { x: number; y: number; z: number };
  /** Radians per second. */
  spin: number;
  rings?: boolean;
}

const ATMOSPHERE: Record<BodyDef['type'], { colour: [number, number, number]; strength: number; height: number }> = {
  terran: { colour: [0.27, 0.56, 1.0], strength: 1, height: 0.055 },
  moon: { colour: [0, 0, 0], strength: 0, height: 0.01 },
  gas: { colour: [0.85, 0.62, 0.45], strength: 0.45, height: 0.03 },
  volcanic: { colour: [0.95, 0.38, 0.16], strength: 0.4, height: 0.035 },
};

export interface PlanetTextures {
  surface: THREE.WebGLCubeRenderTarget;
  relief: THREE.WebGLCubeRenderTarget;
  clouds?: THREE.WebGLCubeRenderTarget;
}

/** Bakes colour, relief + city lights and clouds to cube maps, which have no pole distortion. */
export function bakePlanet(renderer: THREE.WebGLRenderer, body: BodyDef, size: number): PlanetTextures {
  const s = SURFACES[body.type];
  const recipe = s.height + s.surface + s.lights;
  return {
    // Square-root encoding keeps dark tones free of banding in 8 bits.
    surface: bakeCube(renderer, size, recipe, `vec4 c = surface(d, height(d)); outColor = vec4(sqrt(c.rgb), c.a);`),
    relief: bakeCube(renderer, s.bump ? size : 16, recipe, `
      float e = ${(2.2 / size).toFixed(6)};
      vec3 t = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
      vec3 b = cross(d, t);
      float h = height(d);
      float k = ${s.bump.toFixed(3)} / e;
      vec3 n = d - (t * (height(normalize(d + t * e)) - h) + b * (height(normalize(d + b * e)) - h)) * k;
      ${body.type === 'terran' ? 'if (h < 0.285) n = d;' : ''}
      outColor = vec4(normalize(n) * 0.5 + 0.5, lights(d, h));`),
    clouds: body.type === 'terran' ? bakeCube(renderer, size, '', CLOUDS) : undefined,
  };
}

/** A planet with relief, oceans, moving clouds, city lights, atmosphere and optional rings. */
export class Planet {
  readonly group = new THREE.Group();
  private spin = { value: new THREE.Matrix3() };
  private cloudSpin = { value: new THREE.Matrix3() };
  private rotation = new THREE.Matrix4();

  constructor(readonly body: BodyDef, textures: PlanetTextures, sunDirection: THREE.Vector3) {
    const { x, y, z } = body.position;
    this.group.position.set(x, y, z);
    const air = ATMOSPHERE[body.type];
    const uniforms = {
      surfaceMap: { value: textures.surface.texture },
      reliefMap: { value: textures.relief.texture },
      cloudMap: { value: textures.clouds?.texture ?? null },
      spin: this.spin,
      cloudSpin: this.cloudSpin,
      centre: { value: this.group.position },
      radius: { value: body.radius },
      sunDir: { value: sunDirection },
      airColour: { value: new THREE.Color(...air.colour) },
      airStrength: { value: air.strength },
      airHeight: { value: air.height },
      ringNormal: { value: new THREE.Vector3(0, 1, 0) },
    };
    const defines: Record<string, string> = {};
    if (body.type === 'terran') defines.TERRAN = '';
    if (body.type === 'volcanic') defines.VOLCANIC = '';
    if (body.rings) defines.RINGED = '';

    const ringTilt = new THREE.Euler(0.42, 0, 0.2);
    uniforms.ringNormal.value.applyEuler(ringTilt);

    this.group.add(new THREE.Mesh(new THREE.SphereGeometry(body.radius, 192, 128), new THREE.ShaderMaterial({
      uniforms, defines,
      vertexShader: /* glsl */ `
        varying vec3 vWorld;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform samplerCube surfaceMap, reliefMap, cloudMap;
        uniform mat3 spin, cloudSpin;
        uniform vec3 centre, sunDir, airColour, ringNormal;
        uniform float radius, airStrength;
        varying vec3 vWorld;
        ${NOISE}
        const vec3 SUNLIGHT = vec3(1.0, 0.93, 0.84) * 1.75;
        void main() {
          vec3 N = normalize(vWorld - centre);
          vec3 V = normalize(cameraPosition - vWorld);
          vec3 d = N * spin; // transpose = inverse rotation
          vec4 s = textureCube(surfaceMap, d);
          vec4 r = textureCube(reliefMap, d);
          vec3 albedo = s.rgb * s.rgb;
          vec3 n = normalize(spin * (r.rgb * 2.0 - 1.0));
          // Fine detail the baked maps cannot hold, faded in up close.
          float near = 1.0 - smoothstep(radius * 0.4, radius * 2.0, length(cameraPosition - vWorld));
          albedo *= 1.0 + near * (fbm(d * 420.0, 3) - 0.5) * 0.5 * (1.0 - s.a);

          float geo = dot(N, sunDir);
          float day = smoothstep(-0.10, 0.16, geo);
          float diffuse = max(dot(n, sunDir), 0.0) * smoothstep(-0.04, 0.10, geo);
          float shade = 1.0;
          #ifdef RINGED
            // Shadow of the rings on the cloud tops.
            float denom = dot(sunDir, ringNormal);
            float t = -dot(vWorld - centre, ringNormal) / denom;
            float rr = length(vWorld - centre + sunDir * t) / radius;
            if (t > 0.0) shade = 1.0 - 0.6 * smoothstep(1.35, 1.45, rr) * (1.0 - smoothstep(2.2, 2.35, rr)) * (0.6 + 0.4 * vnoise(vec3(rr * 40.0, 0.0, 0.0)));
          #endif
          vec3 col = albedo * SUNLIGHT * diffuse * shade;

          #ifdef TERRAN
            vec3 cd = N * cloudSpin;
            float cloud = textureCube(cloudMap, cd).r; cloud *= cloud;
            // Offset the lookup towards the sun so clouds cast shadows on the ground.
            float shadowCover = textureCube(cloudMap, normalize(N + sunDir * 0.012) * cloudSpin).r;
            col *= 1.0 - 0.62 * shadowCover * shadowCover;
            vec3 H = normalize(V + sunDir);
            float rough = fbm(d * 160.0, 2);
            float glint = pow(max(dot(N, H), 0.0), 150.0 + rough * 120.0) * 0.34 + pow(max(dot(N, H), 0.0), 18.0) * 0.045;
            col += s.a * glint * SUNLIGHT * vec3(1.0, 0.82, 0.62) * day * (1.0 - cloud);
            float lit = r.a * (1.0 - smoothstep(-0.16, 0.05, geo)) * (1.0 - cloud * 0.85);
            col += vec3(1.0, 0.62, 0.27) * lit * 1.5;
            // Light the cloud deck from its own density gradient so it has volume.
            float density = textureCube(cloudMap, normalize(N + sunDir * 0.02) * cloudSpin).r;
            float cloudLight = smoothstep(-0.12, 0.75, geo) * (1.0 - 0.45 * density * density * (1.0 - geo * 0.5));
            vec3 cloudCol = mix(vec3(0.95, 0.50, 0.30), vec3(0.92, 0.95, 1.0), smoothstep(0.0, 0.35, geo)) * cloudLight * (0.50 + 0.42 * cloud);
            col = mix(col, cloudCol, cloud * 0.92);
          #endif
          #ifdef VOLCANIC
            col += mix(vec3(0.9, 0.10, 0.015), vec3(1.0, 0.45, 0.08), s.a) * s.a * 1.9;
          #endif

          float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
          vec3 airTint = mix(vec3(1.0, 0.42, 0.18), airColour, smoothstep(-0.02, 0.28, geo));
          col = mix(col, airTint * day * 0.80, clamp((0.05 + rim * 0.90) * airStrength * day, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }`,
    })));

    if (air.strength > 0) this.group.add(this.atmosphere(uniforms));
    if (body.rings) this.group.add(this.rings(uniforms, ringTilt));
    this.update(0);
  }

  update(time: number): void {
    this.rotation.makeRotationY(time * this.body.spin);
    this.spin.value.setFromMatrix4(this.rotation);
    this.rotation.makeRotationY(time * this.body.spin * 1.35);
    this.cloudSpin.value.setFromMatrix4(this.rotation);
  }

  /** Halo outside the limb, brightest where the grazing ray passes through sunlit air. */
  private atmosphere(uniforms: Record<string, THREE.IUniform>): THREE.Mesh {
    const outer = 1 + (uniforms.airHeight.value as number) * 3.2;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(this.body.radius * outer, 128, 96), new THREE.ShaderMaterial({
      uniforms, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 centre, sunDir, airColour; uniform float radius, airStrength, airHeight; varying vec3 vWorld;
        void main() {
          vec3 ray = normalize(vWorld - cameraPosition);
          vec3 toC = centre - cameraPosition;
          vec3 closest = cameraPosition + ray * max(dot(toC, ray), 0.0) - centre;
          float b = length(closest) / radius;
          float alt = max(b - 1.0, 0.0) / airHeight;
          float sun = dot(closest / (b * radius), sunDir);
          float lit = smoothstep(-0.28, 0.35, sun);
          float fade = 1.0 - smoothstep(2.2, 3.1, alt);
          float glow = (exp(-alt * 5.5) * 1.0 + exp(-alt * 1.7) * 0.22) * lit * airStrength * fade;
          // Looking towards the star through the air scatters strongly forward.
          float forward = 1.0 + 2.2 * pow(max(dot(ray, sunDir), 0.0), 6.0);
          vec3 c = mix(vec3(1.0, 0.45, 0.20), airColour, smoothstep(-0.22, 0.12, sun));
          gl_FragColor = vec4(c * glow * forward * 0.85, 1.0);
        }`,
    }));
    mesh.renderOrder = 1;
    return mesh;
  }

  private rings(uniforms: Record<string, THREE.IUniform>, tilt: THREE.Euler): THREE.Mesh {
    const r = this.body.radius;
    const mesh = new THREE.Mesh(new THREE.RingGeometry(r * 1.35, r * 2.35, 220, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms, side: THREE.DoubleSide, transparent: true, depthWrite: false,
      vertexShader: `varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 centre, sunDir; uniform float radius; varying vec3 vWorld; ${NOISE}
        void main() {
          vec3 p = vWorld - centre; float r = length(p) / radius;
          float a = 0.25 + 0.75 * fbm(vec3(r * 26.0, 1.0, 2.0), 5);
          a *= 0.55 + 0.45 * vnoise(vec3(r * 150.0, 5.0, 1.0));
          a *= smoothstep(1.35, 1.42, r) * (1.0 - smoothstep(2.22, 2.35, r));
          a *= 1.0 - 0.92 * smoothstep(0.03, 0.015, abs(r - 1.93));
          // The planet's shadow falls across the rings.
          float along = dot(p, sunDir);
          float off = length(p - sunDir * along) / radius;
          float shadow = along < 0.0 ? smoothstep(0.97, 1.02, off) : 1.0;
          vec3 c = mix(vec3(0.42, 0.35, 0.31), vec3(0.86, 0.76, 0.66), vnoise(vec3(r * 18.0, 9.0, 3.0)));
          gl_FragColor = vec4(c * (0.03 + 0.62 * shadow), a * 0.92);
        }`,
    }));
    mesh.rotation.copy(tilt);
    mesh.renderOrder = 2;
    return mesh;
  }
}
