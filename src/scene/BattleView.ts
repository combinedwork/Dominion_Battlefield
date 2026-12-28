import * as THREE from 'three';
import type { GameClient } from '../app/GameClient';
import type { Owner } from '../config/definitions';
import type { Entity, Projectile } from '../sim/entities';
import type { World } from '../sim/World';
import type { ArmyView } from './ArmyView';
import type { BiomeLook } from './biomes';
import { Particles, Puff } from './effects/Particles';
import { Streaks } from './effects/Streaks';
import { Wakes } from './effects/Wakes';
import { TILE, WATER_LEVEL } from './terrain/Heightfield';
import type { Heightfield } from './terrain/Heightfield';

const FIRE = new THREE.Color(2.6, 1.0, 0.28);
const SPARK = new THREE.Color(2.4, 1.3, 0.5);
const SMOKE = new THREE.Color(0.5, 0.2, 0.08);
const LIGHT: Record<Owner, THREE.Color> = { union: new THREE.Color(0.55, 1.5, 2.4), ascendancy: new THREE.Color(2.6, 0.8, 0.3) };
const SHELL = new THREE.Color(2.6, 1.7, 0.8);
const BUBBLE = new THREE.Color(0.42, 0.62, 0.68);
const SPRAY = new THREE.Color(0.72, 0.82, 0.85);
const VAPOUR = new THREE.Color(0.42, 0.42, 0.42);
const MEND = new THREE.Color(0.5, 2.6, 1.0);
const JET: Record<Owner, THREE.Color> = { union: new THREE.Color(0.5, 1.1, 2.4), ascendancy: new THREE.Color(2.6, 0.9, 0.25) };
const SCORCHES = 160;
/** Metres from the camera beyond which small effects are skipped. */
const FINE = 420;

interface Shot {
  y0: number;
  from: THREE.Vector3;
}
interface Flash {
  light: THREE.PointLight;
  age: number;
  life: number;
  power: number;
}

/** Gunfire, explosions, smoke, dust and scorched ground. */
export class BattleView {
  readonly group = new THREE.Group();
  /** 0..1 camera shake from explosions close by. */
  shake = 0;
  private particles = new Particles(7000);
  private streaks = new Streaks(1400);
  private shots = new Map<number, Shot>();
  private beams: { from: THREE.Vector3; to: THREE.Vector3; age: number; colour: THREE.Color }[] = [];
  private flashes: Flash[] = [];
  private scorch: THREE.InstancedMesh;
  private scorched = 0;
  private time = 0;
  /** On the sea floor nothing burns: fire, smoke and sparks become bubbles. */
  private wet = false;
  /** On the open sea, where misses throw up water and ships leave wakes. */
  private afloat = false;
  private wakes = new Wakes(WATER_LEVEL + 0.12);
  private sinceWake = 0;
  private sinceDust = 0;
  private sinceSmoke = 0;
  private world!: World;
  private field!: Heightfield;
  private dust = new THREE.Color();
  private camera = new THREE.Vector3();

  constructor(private army: ArmyView, private client: GameClient) {
    this.scorch = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
        vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vP; void main() {
          float a = atan(vP.y, vP.x), r = length(vP) * (1.0 + 0.13 * sin(a * 7.0) + 0.09 * sin(a * 13.0 + 1.0));
          gl_FragColor = vec4(0.012, 0.01, 0.009, smoothstep(1.0, 0.2, r) * 0.72);
        }`,
      }), SCORCHES);
    this.scorch.frustumCulled = false;
    this.scorch.renderOrder = 4;
    this.group.add(this.scorch, this.wakes.mesh, this.streaks.mesh, this.particles.mesh);
    for (let i = 0; i < 3; i++) {
      const light = new THREE.PointLight(0xffa050, 0, 130, 1.6);
      this.flashes.push({ light, age: 1, life: 1, power: 0 });
      this.group.add(light);
    }
  }

  bind(world: World, field: Heightfield, look: BiomeLook): void {
    this.world = world;
    this.field = field;
    this.dust.setRGB(...look.dust);
    this.wet = world.mission.biome === 'deep';
    this.afloat = world.mission.biome === 'sea';
    this.wakes.clear();
    this.particles.clear();
    this.shots.clear();
    this.beams = [];
    this.scorched = 0;
    for (let i = 0; i < SCORCHES; i++) this.scorch.setMatrixAt(i, new THREE.Matrix4().makeScale(0, 0, 0));
    this.scorch.instanceMatrix.needsUpdate = true;

    world.events.on('shot', ({ projectile: p, source }) => this.fire(p, source));
    world.events.on('impact', ({ x, y, style, splash, owner, targetId }) => {
      if (!this.client.watches(x, y)) return;
      const at = this.point(x, y, 1.2);
      const struck = world.entities.get(targetId);
      const above = struck?.type === 'unit' && (struck.def.air || struck.def.hover) ? this.army.position(struck, 1).y + 1.5 - at.y : 0;
      if (above > 3 && style !== 'bomb') at.y += above;
      if (this.afloat && splash && above <= 3) this.geyser(at, splash * (style === 'depth' ? 5.5 : 4));
      if (style === 'depth') return;
      if (style === 'arc' || style === 'bomb') this.explode(at, 7, true);
      else if (style === 'lance') this.explode(at, 5.5, true);
      else if (style === 'torpedo' && splash) this.explode(at, 7, true);
      else if (style === 'shell' || style === 'missile' || style === 'torpedo') this.hit(at, 2.8, owner);
      else this.hit(at, 0.9, owner);
      if (splash && above <= 3) this.burn(x, y, splash * TILE * 0.8);
    });
    world.events.on('destroyed', ({ entity: e }) => {
      if (!this.client.watches(e.x, e.y)) return;
      if (e.type === 'unit' && e.def.armour === 'soft') {
        for (let i = 0; i < 4; i++) this.puff(this.point(e.x, e.y, 0.8), Puff.Dust, 1.1, 0.6, 3.2, this.dust, 3);
        return;
      }
      const at = this.army.position(e, 1);
      at.y += 2;
      const size = e.type === 'building' ? e.def.w * 5.5 : ['colossus', 'kraken', 'leviathan'].includes(e.kind) ? 22 : 7 + e.def.radius * 6;
      this.explode(e.kind === 'colossus' ? at.setY(at.y + 8) : at, size, true);
      if (e.type === 'building' || !(e.def.air || e.def.hover)) this.burn(e.x, e.y, size * 0.9);
      if (size < 16) return;
      for (let i = 0; i < 9; i++) {
        const spread = size * 0.9;
        this.explode(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, Math.random() * 6, (Math.random() - 0.5) * spread)), 5 + Math.random() * 6, false, 0.15 + i * 0.16);
      }
    });
  }

  update(dt: number, alpha: number, camera: THREE.Vector3): void {
    this.time += dt;
    this.camera.copy(camera);
    this.shake *= Math.exp(-dt * 4.5);
    for (const f of this.flashes) {
      f.age += dt;
      f.light.intensity = f.age < f.life ? f.power * (1 - f.age / f.life) ** 2 : 0;
    }
    this.wakes.update(this.time, this.afloat);
    this.sinceWake += dt;
    if (this.afloat && this.sinceWake > 0.16) {
      this.sinceWake = 0;
      this.leaveWakes(alpha);
    }
    this.streaks.begin();
    this.drawShots(alpha);
    this.drawEngines(alpha);
    this.beams = this.beams.filter((b) => {
      b.age += dt;
      const k = Math.max(0, 1 - b.age / 0.32);
      this.streaks.add(b.from, b.to, 1.5 * k + 0.2, b.colour, 3.2 * k);
      return b.age < 0.32;
    });
    this.streaks.end();
    this.sinceDust += dt;
    this.sinceSmoke += dt;
    if (this.sinceDust > 0.12) {
      this.sinceDust = 0;
      this.raiseDust(alpha);
    }
    if (this.sinceSmoke > 0.22) {
      this.sinceSmoke = 0;
      this.raiseSmoke(alpha);
    }
    this.particles.update(this.time);
  }

  private point(x: number, y: number, lift: number): THREE.Vector3 {
    return new THREE.Vector3(this.field.toWorld(x), this.field.at(x, y) + lift, this.field.toWorld(y));
  }

  private far(p: THREE.Vector3): boolean {
    return p.distanceTo(this.camera) > FINE;
  }

  private fire(p: Projectile, source: Entity): void {
    const from = this.army.muzzle(source);
    this.shots.set(p.id, { y0: from.y, from });
    const watched = this.client.watches(source.x, source.y);
    if (p.style === 'lance' && (watched || this.client.watches(p.tx, p.ty))) {
      const target = this.world.entities.get(p.targetId);
      this.beams.push({ from, to: this.point(p.tx, p.ty, target?.type === 'building' ? 5 : 1.5), age: 0, colour: LIGHT[p.owner] });
      if (watched) this.flash(from, 90, 0.3, 0xff7040);
    }
    if (!watched || this.far(from)) return;
    if (p.style === 'depth') return;
    const big = p.style === 'shell' || p.style === 'arc' || p.style === 'missile' || p.style === 'torpedo';
    this.puff(from, Puff.Flash, big ? 0.14 : 0.07, big ? 2.2 : 0.6, big ? 3.4 : 1.1, p.style === 'bolt' ? LIGHT[p.owner] : SHELL);
    if (!big) return;
    const aim = new THREE.Vector3(p.tx - p.fromX, 0.15, p.ty - p.fromY).normalize();
    for (let i = 0; i < 3; i++) this.puff(from, Puff.Dust, 0.9, 0.5, 2.4, new THREE.Color(0.32, 0.31, 0.3), 1.6, aim.clone().multiplyScalar(5 + i * 3));
    if (p.style === 'arc' && !this.afloat) for (let i = 0; i < 5; i++) this.puff(this.point(source.x, source.y, 0.4), Puff.Dust, 1.5, 1, 5, this.dust, 7);
  }

  private drawShots(alpha: number): void {
    const live = new Set<number>();
    for (const p of this.world.projectiles) {
      live.add(p.id);
      const shot = this.shots.get(p.id);
      if (!shot || p.style === 'lance') continue;
      const total = Math.hypot(p.tx - p.fromX, p.ty - p.fromY) || 1;
      const target = this.world.entities.get(p.targetId);
      const high = p.style !== 'arc' && p.style !== 'bomb' && p.style !== 'depth' && target?.type === 'unit' && (target.def.air || target.def.hover) ? this.army.position(target, alpha).y + 1.5 : undefined;
      const place = (x: number, y: number): THREE.Vector3 => {
        const f = Math.min(1, Math.hypot(x - p.fromX, y - p.fromY) / total);
        const end = high ?? this.field.at(p.tx, p.ty) + 1.4;
        // From the muzzle to the target in a line, or over the top for artillery.
        const out = new THREE.Vector3(this.field.toWorld(x), shot.y0 + (end - shot.y0) * f + (p.style === 'arc' || p.style === 'depth' ? total * TILE * 0.42 * 4 * f * (1 - f) : p.style === 'bomb' ? (shot.y0 - end) * (f - f * f) : 0), this.field.toWorld(y));
        return out.lerp(shot.from, Math.max(0, 1 - f * 5));
      };
      const x = p.prevX + (p.x - p.prevX) * alpha;
      const y = p.prevY + (p.y - p.prevY) * alpha;
      // Rounds from the fog appear as they come into sight.
      if (!this.client.watches(x, y)) continue;
      const head = place(x, y);
      const back = { rifle: 0.35, bolt: 0.45, shell: 0.9, arc: 0.55, lance: 0, missile: 0.55, bomb: 0.05, torpedo: 0.35, depth: 0.05 }[p.style];
      const dx = ((p.tx - p.fromX) / total) * back;
      const dy = ((p.ty - p.fromY) / total) * back;
      const tail = place(x - dx, y - dy);
      if (p.style === 'torpedo') {
        this.streaks.add(tail, head, p.splash ? 0.75 : 0.45, LIGHT[p.owner], 0.9, true);
        if (!this.far(head)) this.puff(head, Puff.Dust, 1.5, 0.35, p.splash ? 2 : 1.2, BUBBLE, 0.8, new THREE.Vector3(0, 1.6, 0));
        continue;
      }
      if (p.style === 'missile') {
        this.streaks.add(tail, head, 0.42, SHELL, 1.8, true);
        if (Math.random() < 0.6 && !this.far(head)) this.puff(tail, Puff.Dust, 1.1, 0.35, 1.5, VAPOUR, 0.3);
        continue;
      }
      if (p.style === 'bomb' || p.style === 'depth') {
        this.streaks.add(head.clone().setY(head.y + 1.6), head, 0.55, SHELL, 0.5, true);
        continue;
      }
      if (p.style === 'rifle') this.streaks.add(tail, head, 0.09, LIGHT[p.owner], 0.8, true);
      else if (p.style === 'bolt') this.streaks.add(tail, head, 0.2, LIGHT[p.owner], 1.3, true);
      else this.streaks.add(tail, head, p.style === 'arc' ? 0.5 : 0.36, p.owner === 'union' && p.style === 'shell' ? LIGHT.union : SHELL, 1.7, true);
      if (p.style === 'arc' && Math.random() < 0.35 && !this.far(head)) this.puff(head, Puff.Dust, 1.3, 0.4, 1.6, new THREE.Color(0.3, 0.29, 0.28), 0.4);
    }
    for (const id of this.shots.keys()) if (!live.has(id)) this.shots.delete(id);
  }

  /** Afterburners in the air and wakes under water. */
  private drawEngines(alpha: number): void {
    const p = new THREE.Vector3();
    for (const e of this.world.entities.values()) {
      if (e.type !== 'unit' || !e.def.air || e.landed || !this.client.knows(e)) continue;
      this.army.position(e, alpha, p);
      const back = new THREE.Vector3(-Math.cos(e.heading), -(e.alt - e.prevAlt) * 6, -Math.sin(e.heading));
      const across = new THREE.Vector3(-Math.sin(e.heading), 0, Math.cos(e.heading));
      for (const x of e.kind === 'bomber' ? [-3.4, 3.4] : e.kind === 'jet' ? [-0.5, 0.5] : [0]) {
        const nozzle = p.clone().addScaledVector(back, 4.4).addScaledVector(across, x);
        nozzle.y += e.kind === 'bomber' ? 2.4 : 1.4;
        this.streaks.add(nozzle.clone().addScaledVector(back, 7 + Math.random() * 2), nozzle, 0.55, JET[e.owner], 1.5, true);
      }
    }
  }

  /** A column of water where something bursts in the sea. */
  private geyser(at: THREE.Vector3, size: number): void {
    if (this.far(at)) return;
    const base = at.clone().setY(WATER_LEVEL + 0.5);
    for (let i = 0; i < 9; i++) {
      const up = size * (0.7 + i * 0.32);
      this.puff(base, Puff.Dust, 0.7 + i * 0.07, size * 0.14, size * (0.42 - i * 0.022), SPRAY, 1.4, new THREE.Vector3(0, up, 0));
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.puff(base, Puff.Dust, 1.3, size * 0.15, size * 0.45, SPRAY, 0.6, new THREE.Vector3(Math.cos(a) * size * 0.8, 1, Math.sin(a) * size * 0.8));
    }
  }

  private leaveWakes(alpha: number): void {
    const p = new THREE.Vector3();
    for (const e of this.world.entities.values()) {
      if (e.type !== 'unit' || e.def.air || !this.client.watches(e.x, e.y)) continue;
      const speed = Math.hypot(e.x - e.prevX, e.y - e.prevY) * 30;
      if (speed < 0.4) continue;
      this.army.position(e, alpha, p);
      const dx = Math.cos(e.heading);
      const dz = Math.sin(e.heading);
      const half = e.def.radius * TILE;
      const strength = Math.min(1, speed / 3) * (e.def.hover ? 0.6 : 1);
      this.wakes.add(p.x - dx * half * 1.2, p.z - dz * half * 1.2, dx, dz, half * 0.34, speed * 1.3 + 1.2, strength * 0.75);
      if (e.def.hover || p.distanceTo(this.camera) > 330) continue;
      // Spray from the bow.
      const bow = new THREE.Vector3(p.x + dx * half * 1.15, WATER_LEVEL + 0.4, p.z + dz * half * 1.15);
      for (const s of [-1, 1]) this.puff(bow, Puff.Dust, 0.7, 0.3, 0.9 + half * 0.1, SPRAY, 0.5, new THREE.Vector3(-dz * s * 3, 1.6, dx * s * 3));
    }
  }

  private hit(at: THREE.Vector3, size: number, owner: Owner): void {
    if (this.far(at)) return;
    this.puff(at, Puff.Flash, 0.12, size * 0.8, size * 1.3, size > 2 ? SPARK : LIGHT[owner]);
    const sparks = size > 2 ? 9 : 2;
    for (let i = 0; i < sparks; i++) this.puff(at, Puff.Spark, 0.25 + Math.random() * 0.4, 0.13, 0.03, SPARK, 14 + size * 4);
    if (size < 2) return;
    this.puff(at, Puff.Fire, 0.5, size * 0.4, size * 1.15, FIRE);
    for (let i = 0; i < 3; i++) this.puff(at, Puff.Dust, 1.4, size * 0.4, size * 1.6, this.dust, 5);
  }

  private explode(at: THREE.Vector3, size: number, light: boolean, delay = 0): void {
    const near = Math.max(0, 1 - at.distanceTo(this.camera) / 380);
    if (!delay) this.shake = Math.min(1, this.shake + near * near * size * 0.05);
    if (light) this.flash(at, size * 34, 0.55, 0xffa050);
    this.puff(at, Puff.Flash, 0.22, size * 0.8, size * 1.6, SPARK, 0, undefined, delay);
    this.puff(at, Puff.Fire, 0.9 + size * 0.03, size * 0.35, size * 1.05, FIRE, 2, undefined, delay);
    this.puff(at, Puff.Smoke, 2.6 + size * 0.1, size * 0.5, size * 1.8, SMOKE, 3, new THREE.Vector3(0, 5, 0), delay + 0.12);
    if (this.far(at)) return;
    for (let i = 0; i < 4; i++) this.puff(at, Puff.Fire, 0.5 + Math.random() * 0.6, size * 0.15, size * 0.55, FIRE, size * 1.4, undefined, delay + Math.random() * 0.12);
    for (let i = 0; i < 6 + size; i++) this.puff(at, Puff.Spark, 0.5 + Math.random() * 0.9, 0.2, 0.05, SPARK, 14 + size * 2.4, new THREE.Vector3(0, 9, 0), delay);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      this.puff(at.clone().setY(at.y - 0.8), Puff.Dust, 2.2, size * 0.3, size * 0.95, this.dust, 1, new THREE.Vector3(Math.cos(a) * size * 1.5, 1.4, Math.sin(a) * size * 1.5), delay);
    }
  }

  private raiseDust(alpha: number): void {
    const p = new THREE.Vector3();
    for (const e of this.world.entities.values()) {
      if (e.type !== 'unit' || (this.afloat && !e.def.air) || (e.def.air && e.alt < 0.3) || Math.hypot(e.x - e.prevX, e.y - e.prevY) < 0.02 || Math.random() < 0.35 || !this.client.watches(e.x, e.y)) continue;
      this.army.position(e, alpha, p);
      if (p.distanceTo(this.camera) > 330) continue;
      if (e.def.air || e.def.hover) {
        const stern = e.def.radius * TILE * (e.def.air ? 1.1 : 1.25);
        p.x -= Math.cos(e.heading) * stern;
        p.z -= Math.sin(e.heading) * stern;
        p.y += 1.6;
        if (e.def.air) this.puff(p, Puff.Dust, 1.5, 0.3, 1.3, VAPOUR, 0.2);
        else for (let i = 0; i < 2; i++) this.puff(p, Puff.Dust, 2.2, 0.25, 0.9 + e.def.radius, BUBBLE, 1.4, new THREE.Vector3(0, 2.2, 0));
        continue;
      }
      const soft = e.def.armour === 'soft';
      p.x -= Math.cos(e.heading) * e.def.radius * 6;
      p.z -= Math.sin(e.heading) * e.def.radius * 6;
      p.y += 0.3;
      this.puff(p, Puff.Dust, soft ? 0.8 : 1.7, soft ? 0.3 : 0.9, soft ? 1 : 3 + e.def.radius * 2, this.dust, 1.2, new THREE.Vector3(0, 0.9, 0));
    }
  }

  /** Smoke rises from anything badly damaged, and harvesters throw up crystal glitter. */
  private raiseSmoke(alpha: number): void {
    const p = new THREE.Vector3();
    for (const e of this.world.entities.values()) {
      const patient = e.type === 'unit' && e.patient ? this.world.entities.get(e.patient) : undefined;
      if (patient && this.client.watches(e.x, e.y)) {
        const on = this.army.position(patient, alpha);
        for (let i = 0; i < 3; i++) this.puff(on.clone().add(new THREE.Vector3((Math.random() - 0.5) * 4, 1, (Math.random() - 0.5) * 4)), Puff.Spark, 0.8, 0.16, 0.05, MEND, 0.6, new THREE.Vector3(0, 3, 0));
      }
      const health = e.hp / e.maxHp;
      const mining = e.type === 'unit' && e.order.type === 'harvest' && e.order.phase === 'gather';
      const building = e.type === 'building' && e.progress < 1;
      if ((health > 0.5 && !mining && !building) || !this.client.watches(e.x, e.y)) continue;
      this.army.position(e, alpha, p);
      if (p.distanceTo(this.camera) > FINE * 1.6) continue;
      if (mining) {
        const ahead = new THREE.Vector3(Math.cos(e.heading) * 5, 1, Math.sin(e.heading) * 5).add(p);
        for (let i = 0; i < 2; i++) this.puff(ahead, Puff.Spark, 0.5, 0.14, 0.04, LIGHT.union, 7);
        continue;
      }
      if (e.type === 'unit' && e.def.armour === 'soft') continue;
      const wide = e.type === 'building' ? e.def.w * 2.6 : 1;
      p.add(new THREE.Vector3((Math.random() - 0.5) * wide, e.type === 'building' ? 5 : e.kind === 'colossus' || e.kind === 'leviathan' ? 13 : e.def.ship ? 1.5 + e.def.radius * 3 : 2.4, (Math.random() - 0.5) * wide));
      if (building) {
        this.puff(p.setY(p.y - 4), Puff.Dust, 1.2, 1.5, 5, this.dust, 4);
        continue;
      }
      const size = e.type === 'building' ? 3 : e.def.ship ? 0.6 + e.def.radius : 1;
      this.puff(p, Puff.Smoke, 2.4, 0.7 * size, 2.7 * size, SMOKE, 0.7, new THREE.Vector3(1.6, 5, 0.8));
      if (health < 0.28) this.puff(p, Puff.Fire, 0.7, 0.6 * size, 1.5 * size, FIRE, 0.5, new THREE.Vector3(0.4, 3, 0.2));
    }
  }

  private burn(x: number, y: number, radius: number): void {
    if (this.afloat) return;
    const { field } = this;
    const up = new THREE.Vector3(field.at(x - 0.6, y) - field.at(x + 0.6, y), 1.2 * TILE, field.at(x, y - 0.6) - field.at(x, y + 0.6)).normalize();
    const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28));
    this.scorch.setMatrixAt(this.scorched++ % SCORCHES, new THREE.Matrix4().compose(this.point(x, y, 0.35), turn, new THREE.Vector3(radius, 1, radius)));
    this.scorch.instanceMatrix.needsUpdate = true;
  }

  private flash(at: THREE.Vector3, power: number, life: number, colour: number): void {
    // Reuse whichever light has faded the most.
    const f = this.flashes.reduce((a, b) => (b.light.intensity < a.light.intensity ? b : a));
    if (at.distanceTo(this.camera) > 700) return;
    f.light.position.copy(at).y += 4;
    f.light.color.set(colour);
    Object.assign(f, { age: 0, life, power: power * 5 });
  }

  private puff(
    at: THREE.Vector3, kind: (typeof Puff)[keyof typeof Puff], life: number, from: number, to: number, colour: THREE.Color, scatter = 0, push?: THREE.Vector3, delay = 0,
  ): void {
    const velocity = new THREE.Vector3((Math.random() - 0.5) * 2, Math.random(), (Math.random() - 0.5) * 2).multiplyScalar(scatter);
    if (push) velocity.add(push);
    if (this.wet && kind !== Puff.Flash) {
      const spark = kind === Puff.Spark;
      if (kind === Puff.Fire || kind === Puff.Smoke || spark) {
        velocity.multiplyScalar(0.4).add(new THREE.Vector3(0, spark ? 5 : 3, 0));
        this.particles.emit(at, { kind: Puff.Dust, life: life * (spark ? 3 : 1.7), from: spark ? 0.2 : from, to: spark ? 0.5 : to, colour: BUBBLE, velocity, delay });
        return;
      }
    }
    this.particles.emit(at, { kind, life, from, to, colour, velocity, delay });
  }
}
