import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { GameClient } from '../app/GameClient';
import { BUILDINGS, MENUS, PLAYER } from '../config/definitions';
import { clamp } from '../core/math';
import type { Vec } from '../core/vec';
import { commands } from '../sim/commands';
import type { Biome } from '../sim/GameMap';
import { ArmyView } from './ArmyView';
import { BattleView } from './BattleView';
import { BIOMES } from './biomes';
import { CameraRig } from './CameraRig';
import { Crates } from './Crates';
import { Floats } from './Floats';
import { Overlay } from './Overlay';
import { Picker } from './Picker';
import { Shroud } from './Shroud';
import { Sky, sunDirection } from './sky/Sky';
import { Heightfield, TILE } from './terrain/Heightfield';
import { createGroundTextures } from './terrain/noiseTexture';
import type { GroundTextures } from './terrain/noiseTexture';
import { Crystals, Props } from './terrain/Props';
import { TerrainView } from './terrain/TerrainView';

const OURS = new THREE.Color(0.12, 0.62, 1);
const THEIRS = new THREE.Color(1, 0.14, 0.05);
const GOAL = new THREE.Color(1, 0.55, 0.12);
const EARN = new THREE.Color(0.35, 0.9, 0.35);
const HEALTHY = new THREE.Color(0.3, 0.75, 0.28);
const WORN = new THREE.Color(0.95, 0.6, 0.1);
const MARKER_LIFE = 0.9;
const SHADOW_SIZE = 3072;

/** Final grade: vignette plus dithering, which removes banding in fog and sky. */
const GRADE = {
  uniforms: { tDiffuse: { value: null } },
  vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      vec2 p = vUv - 0.5;
      c *= 1.0 - dot(p, p) * 0.4;
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor = vec4(c + (n - 0.5) / 255.0, 1.0);
    }`,
};

/** Owns the Three.js scene and draws the current battlefield. It never changes game state. */
export class GroundRenderer {
  readonly rig = new CameraRig();
  readonly canvas: HTMLCanvasElement;
  picker!: Picker;
  /** Cursor position on the ground, set by input, for placing buildings. */
  cursor: Vec | null = null;
  private readonly size = { width: 1, height: 1 };
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private composer: EffectComposer;
  private army!: ArmyView;
  private battle!: BattleView;
  private overlay = new Overlay();
  private crates!: Crates;
  private floats: Floats;
  private shroud = new Shroud();
  private textures!: GroundTextures;
  private skies = new Map<Biome, Sky>();
  private sky!: Sky;
  private field!: Heightfield;
  private terrain: TerrainView | null = null;
  private props: Props | null = null;
  private crystals: Crystals | null = null;
  private shown = '';
  private sun = new THREE.DirectionalLight(0xffffff, 3);
  private ambient = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  private sunDirection = new THREE.Vector3(0, 1, 0);
  private shadowExtent = 0;
  private markers: { at: Vec; hostile: boolean; age: number }[] = [];
  private calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private time = 0;
  private sinceCrystals = 0;
  private ratio = 1;
  private slowFrames = 0;
  private sampled = 0;

  constructor(private client: GameClient, private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.canvas = this.renderer.domElement;
    container.append(this.canvas);
    this.floats = new Floats(container);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.3, 0.5, 1.25);
    // Stacked sparks can reach any brightness; capped here, one hot pixel cannot flood the screen with glow.
    const bright = bloom.materialHighPassFilter;
    bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv )', 'min( texture2D( tDiffuse, vUv ), vec4( 16.0 ) )');
    this.composer.addPass(new RenderPass(this.scene, this.rig.camera));
    this.composer.addPass(bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass(GRADE));

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(SHADOW_SIZE, SHADOW_SIZE);
    this.scene.fog = new THREE.FogExp2(0, 0.001);
    this.scene.add(this.sun, this.sun.target, this.ambient, this.overlay.group);
    this.ratio = this.maxRatio();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    // After sleep a browser may hand back an empty graphics card. Models and maps are sent again by themselves, but the skies were painted on it.
    this.canvas.addEventListener('webglcontextrestored', () => {
      if (!this.sky) return;
      this.skies.clear();
      this.hangSky(client.world.mission.biome);
    });
  }

  /** Builds models and the first battlefield, yielding between steps so the loading screen can update. */
  async load(progress: (label: string, fraction: number) => void): Promise<void> {
    const steps: [string, () => void][] = [
      ['Surveying the ground', () => {
        this.textures = createGroundTextures();
        this.shroud.noise = this.textures.noise;
      }],
      ['Assembling vehicles', () => {
        this.army = new ArmyView(this.client, this.shroud);
        this.battle = new BattleView(this.army, this.client);
        this.picker = new Picker(this.rig.camera, this.size, this.army, this.client);
        this.crates = new Crates(this.shroud);
        this.scene.add(this.army.group, this.battle.group, this.crates.group);
      }],
      ['Photographing the motor pool', () => this.drawIcons()],
      ['Deploying to Aurelia', () => this.bind()],
      ['Warming engines', () => {
        this.army.update(0, 1);
        this.renderer.setRenderTarget(this.composer.renderTarget1);
        this.renderer.compile(this.scene, this.rig.camera);
        this.renderer.setRenderTarget(null);
      }],
    ];
    for (let i = 0; i < steps.length; i++) {
      progress(steps[i][0], i / steps.length);
      await new Promise((r) => setTimeout(r, 16));
      steps[i][1]();
    }
    this.client.events.on('world', () => this.bind());
    progress('Ready', 1);
  }

  /** Shows the client's current world. The land is only rebuilt when it is a different one. */
  private bind(): void {
    const { world } = this.client;
    const { biome, seed } = world.mission;
    const look = BIOMES[biome];
    const land = `${biome}-${seed}`;
    if (land === this.shown) this.field.map = world.map;
    else this.field = new Heightfield(world.map, seed, biome === 'sea');
    if (land !== this.shown) {
      this.shown = land;
      for (const old of [this.terrain, this.props]) {
        if (!old) continue;
        this.scene.remove(old.group);
        old.dispose();
      }
      this.terrain = new TerrainView(this.field, biome, this.textures, this.shroud);
      this.props = new Props(this.field, biome, seed, this.shroud);
      this.scene.add(this.terrain.group, this.props.group);

      this.hangSky(biome);
      this.scene.environmentIntensity = 0.7;
      this.scene.fog = new THREE.FogExp2(new THREE.Color(...look.fog.colour), look.fog.density);
      this.renderer.toneMappingExposure = look.exposure;
      this.sun.color.set(look.sun.colour);
      this.sun.intensity = look.sun.intensity;
      this.sunDirection = sunDirection(look);
      this.ambient.color.set(look.ambient.sky);
      this.ambient.groundColor.set(look.ambient.ground);
      this.ambient.intensity = look.ambient.intensity;
    }
    if (this.crystals) {
      this.scene.remove(this.crystals.mesh);
      this.crystals.dispose();
    }
    this.crystals = new Crystals(this.field, this.shroud);
    this.scene.add(this.crystals.mesh);
    this.army.bind(world, this.field);
    this.battle.bind(world, this.field, look);
    this.rig.bind(this.field);
    this.picker.field = this.field;
    this.shroud.bind(world.vision[PLAYER], world.map.size);
    this.markers = [];
    this.floats.clear();
    world.events.on('earned', ({ x, y, money, ammo, why }) => {
      if (why === 'job' || !this.client.watches(x, y)) return;
      const at = this.toWorld({ x, y });
      at.y += 5;
      this.floats.add(money ? `+$${money}` : `+${ammo} rounds`, money ? 'money' : 'ammo', at);
    });
  }

  private hangSky(biome: Biome): void {
    if (this.sky) this.scene.remove(this.sky.group);
    let sky = this.skies.get(biome);
    if (!sky) this.skies.set(biome, (sky = new Sky(this.renderer, biome, this.textures)));
    this.sky = sky;
    this.scene.add(sky.group);
    this.scene.environment = sky.environment;
  }

  frame(dt: number): void {
    const { client, rig } = this;
    const simDt = client.running ? dt : 0;
    this.time += simDt;
    this.army.update(simDt, client.alpha);
    this.battle.update(simDt, client.alpha, rig.camera.position);
    rig.shift = client.screen === 'play' || this.size.width < 820 ? 0 : client.screen === 'title' ? 0.2 : 0.27;
    rig.shake = this.calm ? 0 : this.battle.shake;
    rig.update(dt, this.size.width / this.size.height);
    this.sky.update(this.time);
    this.terrain!.update(this.time);
    this.props!.update(rig.target, rig.distance);
    this.sinceCrystals += dt;
    if (this.sinceCrystals > 0.4) {
      this.sinceCrystals = 0;
      this.crystals!.update();
    }
    this.shroud.update(dt, client.fogged);
    this.updateSun();
    this.crates.update(client.world.supply.crates.filter((c) => client.reveals(c)), this.field, this.time, client.world.mission.biome === 'sea');
    this.updateOverlay(dt);
    this.floats.update(simDt, client.screen === 'play' && !client.hudHidden, (p) => this.picker.project(p));
    this.composer.render();
    this.adaptResolution(dt);
  }

  toWorld(p: Vec): THREE.Vector3 {
    return new THREE.Vector3(this.field.toWorld(p.x), this.field.at(p.x, p.y), this.field.toWorld(p.y));
  }

  /** Briefly marks where an order was given. */
  mark(at: Vec, hostile: boolean): void {
    this.markers.push({ at: { x: at.x, y: at.y }, hostile, age: 0 });
  }

  /** Shadows cover what is in view: tight and crisp up close, wide from above. */
  private updateSun(): void {
    const { target, distance } = this.rig;
    const extent = clamp(distance * 1.15, 70, 520);
    // Resizing only in steps keeps shadow edges still while zooming.
    const step = 2 ** (Math.ceil(Math.log2(extent) * 2) / 2);
    const s = this.sun.shadow;
    if (step !== this.shadowExtent) {
      this.shadowExtent = step;
      Object.assign(s.camera, { left: -step, right: step, top: step, bottom: -step, near: 10, far: 2400 });
      s.camera.updateProjectionMatrix();
      s.bias = -0.0004;
      s.normalBias = step * 0.0022;
    }
    const d = this.sunDirection;
    const right = new THREE.Vector3(0, 1, 0).cross(d).normalize();
    const up = d.clone().cross(right);
    const texel = (step * 2) / SHADOW_SIZE;
    // The far half of the view needs more shadow than the ground behind the camera.
    const centre = target.clone().add(target.clone().sub(this.rig.camera.position).setY(0).multiplyScalar(0.25));
    centre.addScaledVector(right, Math.round(centre.dot(right) / texel) * texel - centre.dot(right));
    centre.addScaledVector(up, Math.round(centre.dot(up) / texel) * texel - centre.dot(up));
    this.sun.target.position.copy(centre);
    this.sun.position.copy(centre).addScaledVector(d, 1200);
  }

  private slope(x: number, y: number): [number, number] {
    const f = this.field;
    return [(f.at(x + 0.5, y) - f.at(x - 0.5, y)) / TILE, (f.at(x, y + 0.5) - f.at(x, y - 0.5)) / TILE];
  }

  private updateOverlay(dt: number): void {
    const { client, overlay, rig, army } = this;
    overlay.begin();
    const { height } = this.size;
    overlay.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(rig.camera.fov / 2))) / height;
    this.army.showGhost(null);
    if (client.screen === 'play' && !client.hudHidden) {
      const p = new THREE.Vector3();
      const high = THREE.MathUtils.smoothstep(rig.distance, 260, 380);
      for (const e of client.world.entities.values()) {
        if (!client.knows(e)) continue;
        const selected = client.selection.has(e.id);
        const colour = e.owner === PLAYER ? OURS : THEIRS;
        const radius = e.type === 'unit' ? e.def.radius * TILE * 1.25 + 0.6 : Math.max(e.def.w, e.def.h) * TILE * 0.62;
        army.position(e, client.alpha, p);
        if (selected || client.hovered === e.id) {
          overlay.ring(p.clone().setY(p.y + 0.5), radius, colour, selected ? 0.95 : 0.5, e.type === 'unit' ? this.slope(e.x, e.y) : [0, 0], e.type === 'unit' ? 0.13 : 0.05);
        }
        const hurt = e.hp < e.maxHp * 0.995;
        const share = e.type === 'building' && e.progress < 1 ? e.progress : e.hp / e.maxHp;
        if (e.type === 'unit' && high > 0.02) overlay.dot(p.clone().setY(p.y + 3), ['colossus', 'kraken', 'leviathan'].includes(e.kind) ? 9 : e.def.weapon ? 5 : 4, colour, high);
        // From high up, a bar per unit would bury the army it describes.
        const close = high < 0.5 || e.type === 'building' || client.selection.size <= 5;
        if (client.hovered === e.id || ((selected || hurt) && close)) {
          p.y += army.designs[e.kind].height + 1.5;
          const width = e.type === 'building' ? 58 : clamp((radius * 1.7) / (overlay.pixel.value * rig.distance), 16, 64);
          overlay.bar(p, width, share, e.type === 'building' && e.progress < 1 ? OURS : e.owner !== PLAYER ? THEIRS : share > 0.5 ? HEALTHY : WORN);
        }
        if (selected && e.type === 'building' && e.rally) {
          const r = this.toWorld(e.rally);
          overlay.ring(r.setY(r.y + 0.5), 3, OURS, 0.9, this.slope(e.rally.x, e.rally.y), 0.25);
        }
      }
      const goal = client.world.runner.goal();
      if (goal && client.world.status === 'playing') {
        const g = this.toWorld(goal);
        overlay.ring(g.setY(g.y + 0.6), 40 + Math.sin(performance.now() / 420) * 2, GOAL, 0.6, [0, 0], 0.04);
      }
      for (const c of client.world.supply.crates) {
        if (!client.reveals(c)) continue;
        const g = this.toWorld(c);
        overlay.ring(g.setY(g.y + 0.5), 4.2 + Math.sin(performance.now() / 300 + c.id) * 0.4, EARN, 0.55, this.slope(c.x, c.y), 0.06);
      }
      const errand = client.world.supply.job?.place;
      if (errand && client.world.status === 'playing') {
        const g = this.toWorld(errand);
        overlay.ring(g.setY(g.y + 0.6), 44, EARN, 0.5, [0, 0], 0.04);
      }
      this.updatePlacement();
    }
    this.markers = this.markers.filter((m) => {
      m.age += dt;
      const t = m.age / MARKER_LIFE;
      const p = this.toWorld(m.at);
      overlay.ring(p.setY(p.y + 0.6), 7 * (1 - t * 0.7), m.hostile ? THEIRS : OURS, 1 - t, this.slope(m.at.x, m.at.y), 0.2);
      return t < 1;
    });
    overlay.end();
  }

  /** The building being placed, with each tile it needs marked clear or blocked. */
  private updatePlacement(): void {
    const { mode, world } = this.client;
    if (mode.type !== 'place' || !this.cursor) return;
    const { w, h } = BUILDINGS[mode.kind];
    const { x: tx, y: ty, ok, inRange } = commands.siteNear(world, mode.kind, this.cursor);
    const { tiles } = commands.checkPlacement(world, mode.kind, tx, ty);
    const fit = ok ? 'ok' : inRange ? 'blocked' : 'far';
    if (this.client.fit !== fit) this.client.set('fit', fit);
    this.army.showGhost(mode.kind, tx + w / 2, ty + h / 2, ok);
    tiles.forEach((free, i) => {
      const at = { x: tx + (i % w) + 0.5, y: ty + Math.floor(i / w) + 0.5 };
      const p = this.toWorld(at);
      this.overlay.tile(p.setY(p.y + 0.6), TILE * 0.47, free && inRange ? OURS : THEIRS, 0.8, this.slope(at.x, at.y));
    });
  }

  /** Pictures for the build menu, taken of the real models. */
  private drawIcons(): void {
    const width = 176;
    const height = 112;
    const scene = new THREE.Scene();
    const key = new THREE.DirectionalLight(0xfff0dc, 3.6);
    key.position.set(2, 3, 2.4);
    scene.add(key, new THREE.HemisphereLight(0xb8d4f0, 0x40464c, 2.2));
    const camera = new THREE.PerspectiveCamera(22, width / height, 1, 500);
    const target = new THREE.WebGLRenderTarget(width, height, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const pixels = new Uint8Array(width * height * 4);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext('2d')!;
    this.renderer.setClearColor(0x000000, 0);
    for (const kind of new Set(Object.values(MENUS).flatMap((m) => [...m.buildings, ...m.units]))) {
      const model = this.army.portrait(kind);
      scene.add(model);
      const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
      const building = kind in BUILDINGS;
      const mid = building ? sphere.center.clone().setY(this.army.designs[kind].height * 0.35) : sphere.center;
      camera.position.set(0.85, 0.62, 1).normalize().multiplyScalar(sphere.radius * (building ? 5 : 4.6)).add(mid);
      camera.lookAt(mid);
      this.renderer.setRenderTarget(target);
      this.renderer.clear();
      this.renderer.render(scene, camera);
      this.renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      const image = g.createImageData(width, height);
      for (let y = 0; y < height; y++) image.data.set(pixels.subarray((height - 1 - y) * width * 4, (height - y) * width * 4), y * width * 4);
      g.putImageData(image, 0, 0);
      this.client.icons[kind] = canvas.toDataURL();
      scene.remove(model);
    }
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(0x000000, 1);
    target.dispose();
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
  }
}
