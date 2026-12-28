import * as THREE from 'three';
import type { FleetSim, ShipEntity } from '../fleet/FleetSim';
import { SHIPS } from '../fleet/system';
import type { Owner, Vec3, WeaponKind } from '../fleet/system';
import { Particles, Puff } from './effects/Particles';
import { Shield } from './effects/Shield';
import { Streaks } from './effects/Streaks';
import { Wrecks } from './effects/Wrecks';
import type { FleetView } from './ships/FleetView';

const WEAPON_LIGHT: Record<Owner, Record<WeaponKind | 'pulse', THREE.Color>> = {
  union: {
    lance: new THREE.Color(0.35, 0.75, 1), laser: new THREE.Color(0.25, 0.95, 0.85), plasma: new THREE.Color(0.2, 0.5, 1),
    flak: new THREE.Color(1, 0.82, 0.45), pulse: new THREE.Color(0.35, 0.8, 1),
  },
  ascendancy: {
    lance: new THREE.Color(1, 0.13, 0.05), laser: new THREE.Color(1, 0.1, 0.24), plasma: new THREE.Color(1, 0.34, 0.06),
    flak: new THREE.Color(1, 0.5, 0.2), pulse: new THREE.Color(1, 0.26, 0.1),
  },
};
const FIRE = new THREE.Color(1, 0.42, 0.12);
const SPARK = new THREE.Color(1, 0.66, 0.3);
const BEAMS: Partial<Record<WeaponKind, { width: number; life: number }>> = { lance: { width: 4.6, life: 0.85 }, laser: { width: 1.7, life: 0.45 } };
const BOLTS = { plasma: { width: 2.1, length: 24 }, flak: { width: 0.5, length: 11 }, pulse: { width: 0.4, length: 9 } };
const FLASHES = 3;
/** Sparks, tracers and fires beyond this are too small to see. Explosions still show. */
const DETAIL_RANGE = 8000;
const DEPARTURE = 0.7;

interface Beam {
  source: ShipEntity;
  target: ShipEntity;
  mount: THREE.Vector3;
  hit: THREE.Vector3;
  kind: WeaponKind;
  born: number;
  life: number;
}

/** Turns combat events into light: beams, bolts, shield ripples, fires, explosions and wreckage. */
export class CombatView {
  readonly group = new THREE.Group();
  /** Camera shake requested by nearby blasts, decaying to zero. */
  shake = 0;
  private particles = new Particles(9000);
  private streaks = new Streaks(2400);
  private wrecks: Wrecks;
  private shields = new Map<number, Shield>();
  private beams: Beam[] = [];
  private departures: { from: THREE.Vector3; direction: THREE.Vector3; born: number; ship: ShipEntity }[] = [];
  private flashes: { light: THREE.PointLight; power: number }[] = [];
  private nextFlash = 0;
  private burn = 0;

  constructor(private sim: FleetSim, private fleet: FleetView) {
    this.wrecks = new Wrecks(fleet.hullMaterial);
    this.group.add(this.particles.mesh, this.streaks.mesh, this.wrecks.group);
    for (let i = 0; i < FLASHES; i++) {
      const light = new THREE.PointLight(0xffa050, 0, 900, 1.6);
      this.flashes.push({ light, power: 0 });
      this.group.add(light);
    }
    sim.events.on('beam', ({ source, mount, target, hit, kind }) => {
      const spec = BEAMS[kind]!;
      this.beams.push({ source, target, mount: vec(mount), hit: vec(hit), kind, born: this.time, life: spec.life });
    });
    sim.events.on('impact', (e) => this.impact(e.target, e.local, e.shielded, e.damage));
    sim.events.on('craftLost', ({ index }) => {
      const p = new THREE.Vector3().fromArray(sim.craft, index * 3);
      if (!this.near(p)) return;
      this.particles.emit(p, { kind: Puff.Flash, life: 0.25, from: 7, to: 12, colour: FIRE });
      for (let i = 0; i < 3; i++) this.particles.emit(p, { kind: Puff.Fire, life: 0.6 + Math.random() * 0.5, from: 1, to: 5 + Math.random() * 3, colour: FIRE, velocity: scatter(6) });
      for (let i = 0; i < 6; i++) this.particles.emit(p, { kind: Puff.Spark, life: 0.8 + Math.random() * 0.6, from: 0.35, to: 0.1, colour: SPARK, velocity: scatter(40) });
    });
    sim.events.on('destroyed', ({ ship }) => this.breakUp(ship));
    sim.events.on('warp', ({ ship }) => {
      const p = vec(ship.position);
      const colour = WEAPON_LIGHT[ship.owner].lance;
      this.particles.emit(p, { kind: Puff.Flash, life: 0.8, from: ship.radius * 1.2, to: ship.radius * 3, colour });
      this.particles.emit(p, { kind: Puff.Ring, life: 1.1, from: ship.radius * 0.3, to: ship.radius * 3, colour });
    });
    sim.events.on('jump', ({ ship, from }) => {
      const p = vec(from);
      const colour = WEAPON_LIGHT[ship.owner].lance;
      this.particles.emit(p, { kind: Puff.Flash, life: 0.7, from: ship.radius * 1.5, to: ship.radius * 3, colour });
      this.particles.emit(p, { kind: Puff.Ring, life: 1, from: ship.radius * 0.3, to: ship.radius * 2.6, colour });
      this.departures.push({ from: p, direction: new THREE.Vector3(Math.sin(ship.heading), 0, Math.cos(ship.heading)), born: this.time, ship });
    });
    sim.events.on('reset', () => this.clear());
  }

  private near(p: Vec3): boolean {
    return this.lastEye.distanceToSquared(p as THREE.Vector3) < DETAIL_RANGE ** 2;
  }

  private get time(): number {
    return this.fleet.time.value;
  }

  update(dt: number, alpha: number, eye: THREE.Vector3): void {
    this.lastEye.copy(eye);
    this.shake *= Math.exp(-dt * 2.2);
    this.burnDamagedShips(dt);
    this.streaks.begin();
    this.drawBolts(alpha);
    this.drawBeams();
    this.drawWarps();
    for (const [id, shield] of this.shields) {
      const view = this.fleet.ships.get(id);
      if (!view) {
        shield.dispose();
        this.shields.delete(id);
      } else shield.update(this.time);
    }
    this.wrecks.update(dt, this.time);
    this.particles.update(this.time);
    for (const f of this.flashes) {
      f.power *= Math.exp(-dt * 3.2);
      f.light.intensity = f.power < 10 ? 0 : f.power;
    }
  }
  private lastEye = new THREE.Vector3();

  /** Extra glowing lines for the current frame, such as order paths. Call between update and finish. */
  line(from: THREE.Vector3, to: THREE.Vector3, colour: THREE.Color, intensity: number): void {
    this.streaks.add(from, to, 0.3, colour, intensity);
  }

  finish(): void {
    this.streaks.end();
  }

  /** Compiles the wreck shader during loading rather than at the first explosion. */
  prewarm(): void {
    const { model, object } = this.fleet.ships.values().next().value!;
    this.wrecks.add(model.hull, object, new THREE.Vector3(), 80, this.time);
  }

  clear(): void {
    this.beams = [];
    this.departures = [];
    this.wrecks.clear();
    this.particles.clear();
    for (const s of this.shields.values()) s.dispose();
    this.shields.clear();
  }

  private impact(target: ShipEntity, local: Vec3, shielded: boolean, damage: number): void {
    const view = this.fleet.ships.get(target.id);
    if (!view || !this.near(target.position)) return;
    if (shielded) {
      let shield = this.shields.get(target.id);
      if (!shield) {
        const colour = target.owner === 'union' ? new THREE.Color(0.2, 0.55, 1) : new THREE.Color(1, 0.25, 0.1);
        this.shields.set(target.id, (shield = new Shield(SHIPS[target.shipClass].half, colour)));
        view.object.add(shield.mesh);
      }
      shield.hit(local, damage, this.time);
      return;
    }
    const p = vec(local).applyMatrix4(view.object.matrixWorld);
    const out = p.clone().sub(view.object.position).normalize();
    const drift = velocityOf(target);
    const size = Math.min(12, 1.2 + Math.sqrt(damage) * 0.5);
    this.particles.emit(p, { kind: Puff.Flash, life: 0.18, from: size * 1.4, to: size * 2, colour: SPARK });
    this.particles.emit(p, { kind: Puff.Fire, life: 0.7 + size * 0.05, from: size * 0.4, to: size * 1.3, colour: FIRE, velocity: drift.clone().addScaledVector(out, 5) });
    const sparks = Math.min(16, 2 + damage / 14);
    for (let i = 0; i < sparks; i++) {
      this.particles.emit(p, { kind: Puff.Spark, life: 0.5 + Math.random() * 0.8, from: 0.3, to: 0.08, colour: SPARK, velocity: scatter(18).addScaledVector(out, 30) });
    }
  }

  /** Fires on crippled hulls, and the chain of blasts that precedes a break-up. */
  private burnDamagedShips(dt: number): void {
    this.burn += dt;
    if (this.burn < 0.07) return;
    this.burn = 0;
    for (const { entity, object } of this.fleet.ships.values()) {
      if (!this.near(entity.position)) continue;
      const def = SHIPS[entity.shipClass];
      const damage = 1 - entity.hull / def.hull;
      const dying = entity.dyingUntil > 0;
      if (!dying && (damage < 0.4 || Math.random() > damage * 0.6)) continue;
      // Fires stay at the same few places on each hull; blasts can happen anywhere.
      const slot = Math.floor(Math.random() * 4) + entity.id * 7;
      const r = (k: number): number => (dying ? Math.random() : fract(Math.sin(slot * 12.9898 + k * 78.233) * 43758.5453)) - 0.5;
      const p = new THREE.Vector3(r(1) * def.half.x * 0.7, r(2) * def.half.y * 0.9, r(3) * def.half.z * 1.5).applyMatrix4(object.matrixWorld);
      const scale = Math.sqrt(entity.radius / 16);
      const drift = velocityOf(entity).multiplyScalar(0.5);
      this.particles.emit(p, { kind: Puff.Fire, life: 1 + Math.random() * 0.6, from: scale, to: scale * (dying ? 7 : 3.2), colour: FIRE, velocity: drift.clone().add(scatter(4)) });
      this.particles.emit(p, { kind: Puff.Smoke, life: 3 + Math.random() * 2, from: scale * 1.5, to: scale * 6, colour: FIRE, velocity: scatter(3) });
      if (!dying) continue;
      this.particles.emit(p, { kind: Puff.Flash, life: 0.3, from: scale * 6, to: scale * 11, colour: SPARK });
      for (let i = 0; i < 5; i++) this.particles.emit(p, { kind: Puff.Spark, life: 1 + Math.random(), from: 0.5, to: 0.1, colour: SPARK, velocity: scatter(45) });
      if (Math.random() < 0.3) this.flash(p, 5000 * scale);
    }
  }

  private breakUp(ship: ShipEntity): void {
    const view = this.fleet.ships.get(ship.id);
    if (!view) return;
    const p = view.object.position.clone();
    const R = ship.radius;
    const big = R > 40;
    const drift = velocityOf(ship);
    const axis = new THREE.Vector3(0, 0, 1).applyQuaternion(view.object.quaternion);
    this.wrecks.add(view.model.hull, view.object, drift, R, this.time);
    const glow = ship.owner === 'union' ? new THREE.Color(0.6, 0.85, 1) : new THREE.Color(1, 0.55, 0.32);
    this.particles.emit(p, { kind: Puff.Flash, life: big ? 1.1 : 0.6, from: R * 1.4, to: R * 3, colour: glow });
    this.particles.emit(p, { kind: Puff.Ring, life: big ? 2.2 : 1.2, from: R * 0.3, to: R * 5, colour: glow });
    const puffs = big ? 34 : 12;
    for (let i = 0; i < puffs; i++) {
      const at = p.clone().addScaledVector(axis, (Math.random() - 0.5) * R * 1.5).add(scatter(R * 0.18));
      this.particles.emit(at, {
        kind: Puff.Fire, life: 1.2 + Math.random() * (big ? 2.4 : 1), from: R * 0.1, to: R * (0.3 + Math.random() * 0.5),
        colour: FIRE, velocity: drift.clone().multiplyScalar(0.4).add(scatter(R * 0.35)), delay: Math.random() * 0.35,
      });
    }
    for (let i = 0; i < puffs * 0.6; i++) {
      this.particles.emit(p, { kind: Puff.Smoke, life: 6 + Math.random() * 5, from: R * 0.25, to: R * (0.7 + Math.random() * 0.6), colour: FIRE, velocity: scatter(R * 0.3), delay: 0.4 });
    }
    for (let i = 0; i < puffs * 6; i++) {
      this.particles.emit(p, { kind: Puff.Spark, life: 1.5 + Math.random() * 3, from: 0.3 + R * 0.012, to: 0.1, colour: SPARK, velocity: scatter(R * (0.8 + Math.random() * 2.2)) });
    }
    this.flash(p, big ? 45000 : 12000);
    const near = 1 - p.distanceTo(this.lastEye) / (R * 16);
    if (near > 0) this.shake = Math.min(1, this.shake + near * (big ? 1 : 0.35));
  }

  private flash(p: THREE.Vector3, power: number): void {
    // Only interrupt a brighter light when every slot is brighter.
    const slot = this.flashes.reduce((a, b) => (b.power < a.power ? b : a), this.flashes[this.nextFlash++ % FLASHES]);
    // Lit from the viewer's side and clear of the hull; a light touching plating would burn out to white.
    slot.light.position.copy(this.lastEye).sub(p).setLength(70).add(p);
    slot.power = power;
  }

  private drawBolts(alpha: number): void {
    const head = new THREE.Vector3();
    const tail = new THREE.Vector3();
    for (const p of this.sim.projectiles) {
      if (!this.near(p.position)) continue;
      const spec = BOLTS[p.kind];
      head.set(
        p.previous.x + (p.position.x - p.previous.x) * alpha,
        p.previous.y + (p.position.y - p.previous.y) * alpha,
        p.previous.z + (p.position.z - p.previous.z) * alpha,
      );
      tail.set(p.velocity.x, p.velocity.y, p.velocity.z);
      const speed = tail.length();
      if (speed < 1) continue;
      tail.multiplyScalar(-spec.length / speed).add(head);
      this.streaks.add(tail, head, spec.width, WEAPON_LIGHT[p.owner][p.kind], p.kind === 'plasma' ? 2 : 1.5, true);
    }
  }

  private drawBeams(): void {
    const from = new THREE.Vector3();
    const to = new THREE.Vector3();
    this.beams = this.beams.filter((b) => {
      const age = (this.time - b.born) / b.life;
      const source = this.fleet.ships.get(b.source.id);
      const target = this.fleet.ships.get(b.target.id);
      if (age >= 1 || !source || !target) return false;
      from.copy(b.mount).applyMatrix4(source.object.matrixWorld);
      to.copy(b.hit).applyMatrix4(target.object.matrixWorld);
      // Snaps on, holds, then narrows out, with a slight electrical flutter.
      const envelope = Math.min(1, age * 14) * Math.pow(1 - age, 0.7) * (0.88 + 0.12 * Math.sin(this.time * 90));
      const colour = WEAPON_LIGHT[b.source.owner][b.kind];
      const { width } = BEAMS[b.kind]!;
      this.streaks.add(from, to, width * (0.35 + envelope), colour, envelope * (b.kind === 'lance' ? 3.2 : 2.2));
      if (Math.random() < 0.5) {
        this.particles.emit(from, { kind: Puff.Flash, life: 0.12, from: width * 2.4, to: width * 3, colour });
        this.particles.emit(to, { kind: Puff.Flash, life: 0.14, from: width * 2, to: width * 3.4, colour });
      }
      return true;
    });
  }

  private drawWarps(): void {
    const tail = new THREE.Vector3();
    const head = new THREE.Vector3();
    this.departures = this.departures.filter((d) => {
      const age = (this.time - d.born) / DEPARTURE;
      if (age >= 1) return false;
      head.copy(d.from).addScaledVector(d.direction, 200 + 5000 * age * age);
      tail.copy(d.from).addScaledVector(d.direction, 3800 * age * age * age);
      this.streaks.add(tail, head, d.ship.radius * 0.3 * (1 - age), WEAPON_LIGHT[d.ship.owner].lance, 2 * (1 - age), true);
      return true;
    });
    for (const { entity, object } of this.fleet.ships.values()) {
      if (entity.order.type !== 'warp' || !object.visible) continue;
      tail.set(0, 0, -1).applyQuaternion(object.quaternion).multiplyScalar(1600).add(object.position);
      this.streaks.add(tail, object.position, entity.radius * 0.35, WEAPON_LIGHT[entity.owner].lance, 1.6, true);
    }
  }
}

const vec = (v: Vec3): THREE.Vector3 => new THREE.Vector3(v.x, v.y, v.z);
const fract = (v: number): number => v - Math.floor(v);
const velocityOf = (s: ShipEntity): THREE.Vector3 => new THREE.Vector3(Math.sin(s.heading) * s.speed, 0, Math.cos(s.heading) * s.speed);

/** Random vector inside a sphere of the given radius. */
function scatter(radius: number): THREE.Vector3 {
  const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
  return v.multiplyScalar(radius * Math.cbrt(Math.random()));
}
