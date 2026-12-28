import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GameClient } from '../app/GameClient';
import { clamp } from '../core/math';
import type { BodyType } from '../fleet/system';
import type { FleetEntity, ShipEntity } from '../fleet/FleetSim';
import { BODIES, STAR, THEATRES, nearestTheatre } from '../fleet/system';
import { CombatView } from './CombatView';
import { CameraRig } from './CameraRig';
import { SelectionRings } from './effects/SelectionRings';
import { renderPosition } from './interpolate';
import { Picker } from './Picker';
import { createAsteroidBelt } from './planets/AsteroidBelt';
import { bakePlanet, Planet } from './planets/Planet';
import { FACTION_LIGHT, FleetView } from './ships/FleetView';
import { bakeNebula } from './sky/nebula';
import { Starfield } from './sky/Starfield';
import { Sun } from './sky/Sun';

const UNION_RING = new THREE.Color(0.36, 0.8, 1);
const HOSTILE_RING = new THREE.Color(1, 0.3, 0.16);
/** Colour of light reflected off each kind of world. */
const BOUNCE: Record<BodyType, number> = { terran: 0x6fa8ff, moon: 0xb8bcc4, gas: 0xe0bd8c, volcanic: 0xff8250 };
const MARKER_LIFE = 1.1;
const SHADOW_EXTENT = 260;
const SHADOW_SIZE = 2048;

/** Final grade: vignette plus dithering, which removes banding in the dark gradients of space. */
const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 p = vUv - 0.5;
      c *= 1.0 - dot(p, p) * 0.55;
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
    }`,
};

/** Owns the Three.js scene and draws the current simulation state. It never changes game state. */
export class SpaceRenderer {
  readonly rig: CameraRig;
  readonly picker: Picker;
  readonly canvas: HTMLCanvasElement;
  private readonly size = { width: 1, height: 1 };
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private stars: Starfield;
  private sun = new Sun();
  private planets: Planet[] = [];
  private belt!: THREE.InstancedMesh;
  private fleet!: FleetView;
  private combat!: CombatView;
  private markers: { at: THREE.Vector3; colour: THREE.Color; age: number }[] = [];
  private calmMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private rings = new SelectionRings();
  private sunLight = new THREE.DirectionalLight(0xfff0dc, 4.2);
  private bounce = new THREE.DirectionalLight(0x5f9dff, 0.5);
  private orbits = new THREE.Group();
  private time = 0;
  private ratio = 1;
  private slowFrames = 0;
  private sampled = 0;

  constructor(private client: GameClient, private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    container.append(this.canvas);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.rig = new CameraRig(BODIES.map((b) => ({ centre: new THREE.Vector3(b.position.x, b.position.y, b.position.z), radius: b.radius * 1.12 })));
    this.picker = new Picker(client, this.rig.camera, this.size);
    this.stars = new Starfield(22000, 1);

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.62, 1.0);
    // Stacked sparks can reach any brightness; capped here, one hot pixel cannot flood the screen with glow.
    const bright = this.bloom.materialHighPassFilter;
    bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 24.0 ) )');
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(GRADE));

    this.ratio = this.maxRatio();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Bakes textures and builds models, yielding between steps so the loading screen can update. */
  async load(progress: (label: string, fraction: number) => void): Promise<void> {
    const sunPosition = new THREE.Vector3(STAR.position.x, STAR.position.y, STAR.position.z);
    const steps: [string, () => void][] = [
      ['Condensing nebula', () => {
        const sky = bakeNebula(this.renderer, sunPosition.clone().normalize(), 1024);
        this.scene.background = sky.texture;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        this.scene.environment = pmrem.fromCubemap(sky.texture).texture;
        this.scene.environmentIntensity = 3;
        pmrem.dispose();
      }],
      ...BODIES.map((body): [string, () => void] => [`Surveying ${body.name}`, () => {
        const planet = new Planet(body, bakePlanet(this.renderer, body, body.type === 'terran' ? 1536 : 768), sunPosition);
        this.planets.push(planet);
        this.scene.add(planet.group);
      }]),
      ['Commissioning fleet', () => {
        this.fleet = new FleetView(this.client.sim);
        this.combat = new CombatView(this.client.sim, this.fleet);
        this.scene.add(this.fleet.group, this.combat.group);
      }],
      ['Lighting reactors', () => {
        const rock = new THREE.MeshStandardMaterial({ color: 0x6b6058, roughness: 1, flatShading: true });
        const cinder = BODIES[3];
        this.belt = createAsteroidBelt(1400, cinder.radius * 3.1, rock);
        this.belt.position.set(cinder.position.x, cinder.position.y, cinder.position.z);
        this.belt.rotation.set(0.12, 0, 0.09);
        this.scene.add(this.belt, this.sun.group, this.stars.points, this.rings.group);
        this.addLights(sunPosition);
        this.addOrbits();
        this.resize();
        // Compile against the HDR target the scene really renders to, wreck shader included.
        this.combat.prewarm();
        this.renderer.setRenderTarget(this.composer.renderTarget1);
        this.renderer.compile(this.scene, this.rig.camera);
        this.renderer.setRenderTarget(null);
        this.combat.clear();
      }],
    ];
    for (let i = 0; i < steps.length; i++) {
      progress(steps[i][0], i / steps.length);
      await new Promise((r) => setTimeout(r, 16));
      steps[i][1]();
    }
    progress('Ready', 1);
  }

  frame(dt: number): void {
    const { client, rig } = this;
    const simDt = client.paused ? 0 : dt;
    this.time += simDt;
    this.fleet.update(simDt, client.alpha, rig.camera.position);
    this.combat.update(simDt, client.alpha, rig.camera.position);
    rig.shift = client.screen === 'play' || this.size.width < 820 ? 0 : client.screen === 'title' ? 0.16 : 0.27;
    rig.shake = this.calmMotion ? 0 : this.combat.shake;
    rig.update(dt, this.size.width / this.size.height);
    for (const p of this.planets) p.update(this.time);
    this.belt.rotation.y = this.time * 0.0016;
    this.sun.update(this.time);
    this.updateLights();
    this.updateOverlays(dt);
    this.combat.finish();
    this.composer.render();
    client.events.emit('frame', { project: this.picker.project, cameraDistance: rig.distance });
    this.adaptResolution(dt);
  }

  private addLights(sunPosition: THREE.Vector3): void {
    this.sunLight.userData.direction = sunPosition.clone().normalize();
    this.sunLight.castShadow = true;
    const s = this.sunLight.shadow;
    s.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    Object.assign(s.camera, { left: -SHADOW_EXTENT, right: SHADOW_EXTENT, top: SHADOW_EXTENT, bottom: -SHADOW_EXTENT, near: 10, far: 1600 });
    s.camera.updateProjectionMatrix();
    s.bias = -0.0006;
    s.normalBias = 0.25;
    this.scene.add(this.sunLight, this.sunLight.target, this.bounce, this.bounce.target, new THREE.AmbientLight(0x31425c, 0.55));
  }

  private updateLights(): void {
    const target = this.rig.target;
    const direction = this.sunLight.userData.direction as THREE.Vector3;
    // Snap the shadow frustum to whole texels so shadows do not shimmer as the camera moves.
    const right = new THREE.Vector3(0, 1, 0).cross(direction).normalize();
    const up = direction.clone().cross(right);
    const texel = (SHADOW_EXTENT * 2) / SHADOW_SIZE;
    const centre = target.clone();
    centre.addScaledVector(right, Math.round(target.dot(right) / texel) * texel - target.dot(right));
    centre.addScaledVector(up, Math.round(target.dot(up) / texel) * texel - target.dot(up));
    this.sunLight.target.position.copy(centre);
    this.sunLight.position.copy(centre).addScaledVector(direction, 800);
    this.sunLight.shadow.autoUpdate = this.rig.distance < 1800;

    // Ships dim while the nearest world eclipses the star, and catch light reflected from its day side.
    const { body } = nearestTheatre(target);
    const centreOfWorld = new THREE.Vector3(body.position.x, body.position.y, body.position.z);
    const p = target.clone().sub(centreOfWorld);
    const along = p.dot(direction);
    const miss = p.clone().addScaledVector(direction, -along).length();
    const open = along > 0 || p.length() < body.radius * 1.05;
    this.sunLight.intensity = 4.2 * (open ? 1 : THREE.MathUtils.smoothstep(miss, body.radius * 0.98, body.radius * 1.06));
    this.bounce.color.set(BOUNCE[body.type]);
    this.bounce.position.copy(centreOfWorld);
    this.bounce.target.position.copy(target);
    this.bounce.intensity = 0.15 + 0.75 * Math.max(0, p.normalize().dot(direction) * 0.5 + 0.5);
  }

  /** Thin orbit lines that only appear at system scale. */
  private addOrbits(): void {
    const ring = (radius: number, y: number, centre: THREE.Vector3): void => {
      const points = Array.from({ length: 257 }, (_, i) => new THREE.Vector3(Math.cos((i / 128) * Math.PI) * radius, y, Math.sin((i / 128) * Math.PI) * radius));
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: 0x3f7ea8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      );
      line.position.copy(centre);
      this.orbits.add(line);
    };
    const origin = new THREE.Vector3();
    for (const b of BODIES.slice(1)) ring(Math.hypot(b.position.x, b.position.z), b.position.y, origin);
    for (const { body, orbit } of THEATRES) ring(orbit, 90, new THREE.Vector3(body.position.x, body.position.y, body.position.z));
    this.scene.add(this.orbits);
  }

  position(e: FleetEntity): THREE.Vector3 {
    return renderPosition(e, this.client.alpha, new THREE.Vector3());
  }

  /** Briefly marks where an order was given. */
  mark(at: THREE.Vector3, hostile: boolean): void {
    this.markers.push({ at: at.clone(), colour: hostile ? HOSTILE_RING : UNION_RING, age: 0 });
  }

  private updateOverlays(dt: number): void {
    const { client, rings, rig } = this;
    const fade = THREE.MathUtils.smoothstep(rig.distance, 3500, 9000) * 0.5;
    this.orbits.visible = fade > 0.01 && !client.hudHidden;
    for (const line of this.orbits.children) ((line as THREE.Line).material as THREE.LineBasicMaterial).opacity = fade;
    rings.begin();
    if (!client.hudHidden) {
      const p = new THREE.Vector3();
      const ids = new Set(client.selection);
      if (client.hovered) ids.add(client.hovered);
      for (const id of ids) {
        const e = client.sim.entities.get(id);
        if (!e) continue;
        const hostile = (e.kind === 'ship' || e.kind === 'wing') && e.owner === 'ascendancy';
        const flat = e.kind === 'ship' || e.kind === 'station';
        const radius = e.kind === 'planet' ? e.radius * 1.12 : e.kind === 'wing' ? 15 : e.radius * 1.18;
        rings.add(renderPosition(e, client.alpha, p), radius, rig.camera, flat, client.selection.has(id) ? 1 : 0.4, hostile ? HOSTILE_RING : UNION_RING, this.time);
        if (e.kind === 'ship' && client.selection.has(id)) this.drawOrder(e, p);
      }
      this.markers = this.markers.filter((m) => {
        m.age += dt / MARKER_LIFE;
        if (m.age < 1) rings.add(m.at, (0.02 + 0.03 * (1 - m.age)) * rig.distance, rig.camera, true, 1.4 * (1 - m.age), m.colour, this.time);
        return m.age < 1;
      });
    }
    rings.end();
  }

  /** A faint line from a selected ship to where it has been told to go. */
  private drawOrder(e: ShipEntity, from: THREE.Vector3): void {
    if (e.owner !== 'union') return;
    const o = e.order;
    const target = o.type === 'attack' ? this.client.sim.entities.get(o.targetId)?.position : o.type === 'move' || o.type === 'jump' ? o.to : null;
    if (!target) return;
    this.combat.line(from, new THREE.Vector3(target.x, target.y, target.z), FACTION_LIGHT[o.type === 'attack' ? 'ascendancy' : 'union'], 0.16);
  }

  private maxRatio(): number {
    const cap = { auto: 1.5, high: 2, performance: 1 }[this.client.quality];
    return Math.min(window.devicePixelRatio || 1, cap);
  }

  /** Applies a changed quality setting. */
  applyQuality(): void {
    this.ratio = this.maxRatio();
    this.slowFrames = this.sampled = 0;
    this.resize();
  }

  /** In auto mode, trades resolution for frame rate when the machine cannot keep up. */
  private adaptResolution(dt: number): void {
    if (this.client.quality !== 'auto' || document.hidden) return;
    this.sampled++;
    if (dt > 1 / 45) this.slowFrames++;
    if (this.sampled < 90) return;
    if (this.slowFrames > 45 && this.ratio > 0.8) {
      this.ratio = clamp(this.ratio - 0.2, 0.75, 2);
      this.resize();
    }
    this.slowFrames = this.sampled = 0;
  }

  private resize(): void {
    this.size.width = Math.max(1, this.container.clientWidth);
    this.size.height = Math.max(1, this.container.clientHeight);
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(this.size.width, this.size.height);
    this.composer.setPixelRatio(this.ratio);
    this.composer.setSize(this.size.width, this.size.height);
    this.stars.setPixelRatio(this.ratio);
    if (this.fleet) this.fleet.pointScale.value = this.size.height * this.ratio * 1.3;
  }
}
