import * as THREE from 'three';
import type { GameClient } from '../app/GameClient';
import type { BuildingKind, UnitKind } from '../config/definitions';
import { BUILDINGS } from '../config/definitions';
import { angleDelta, lerp, lerpAngle } from '../core/math';
import type { Entity } from '../sim/entities';
import type { World } from '../sim/World';
import { createArmourTextures } from './models/armourTextures';
import { createStructures } from './models/structures';
import { createVehicles } from './models/vehicles';
import type { Design, Motion } from './models/vehicles';
import type { Shroud } from './Shroud';
import type { Heightfield } from './terrain/Heightfield';

type Kind = UnitKind | BuildingKind;
const WRECK_TIME = 26;
/** Height aircraft fly at, and of the slab they park on, in metres. */
const FLIGHT = 30;
const PAD = 1.1;
/** Buildings at sea stand on platforms this far above the water. */
const PLATFORM = 2.8;
/** Angle off the bow within which stern turrets cannot fire. */
const ASTERN = 0.9;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const SOOT = new THREE.Color(0.1, 0.085, 0.08);
const UP = new THREE.Vector3(0, 1, 0);

interface Batch {
  design: Design;
  meshes: { solid: THREE.InstancedMesh; glow: THREE.InstancedMesh; motion: Motion; pivot: THREE.Vector3; aft?: boolean }[];
  capacity: number;
  used: number;
}

interface Wreck {
  kind: Kind;
  frame: THREE.Matrix4;
  aim: number;
  heading: number;
  age: number;
  life: number;
  /** Metres it has to fall, and how fast it does. */
  drop: number;
  weight: number;
  /** Turning speed on the way down. */
  roll: number;
}

/** Draws every unit and building, instanced per kind and moving part. */
export class ArmyView {
  readonly group = new THREE.Group();
  readonly designs: Record<Kind, Design>;
  private batches = new Map<Kind, Batch>();
  private wrecks: Wreck[] = [];
  private solid: THREE.MeshStandardMaterial;
  private structure: THREE.MeshStandardMaterial;
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private world!: World;
  private field!: Heightfield;
  private gait = new Map<number, number>();
  private banks = new Map<number, number>();
  private clock = 0;
  /** On the open sea, where the ground is water. */
  private afloat = false;
  private salvo = 0;
  private ghost: THREE.Mesh;
  private ghostMaterial = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, depthWrite: false, emissiveIntensity: 0.35 });

  constructor(private client: GameClient, shroud: Shroud) {
    const t = createArmourTextures();
    const armour = { map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap, vertexColors: true, metalness: 0.25 };
    this.solid = new THREE.MeshStandardMaterial(armour);
    this.structure = new THREE.MeshStandardMaterial({ ...armour, emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.9 });
    for (const m of [this.solid, this.structure, this.glow]) shroud.cover(m);
    this.designs = { ...createVehicles(), ...createStructures() };
    this.ghost = new THREE.Mesh(this.designs.hq.parts[0].model.solid, this.ghostMaterial);
    this.ghost.visible = false;
    this.group.add(this.ghost);
  }

  bind(world: World, field: Heightfield): void {
    this.world = world;
    this.field = field;
    this.wrecks = [];
    this.afloat = world.mission.biome === 'sea';
    this.gait.clear();
    this.banks.clear();
    world.events.on('destroyed', ({ entity: e }) => {
      if ((e.type === 'unit' && e.def.armour === 'soft') || !this.client.watches(e.x, e.y)) return;
      this.wrecks.push({ kind: e.kind, frame: this.frame(e, 1, new THREE.Matrix4()), aim: e.aim, heading: e.type === 'unit' ? e.heading : 0, age: 0, life: e.type === 'unit' ? WRECK_TIME : 9,
        ...this.fall(e) });
    });
  }

  update(dt: number, alpha: number): void {
    this.clock += dt;
    for (const b of this.batches.values()) b.used = 0;
    const frame = new THREE.Matrix4();
    for (const e of this.world.entities.values()) {
      if (!this.client.knows(e)) continue;
      let stride = 0;
      if (e.type === 'unit') {
        const moved = Math.hypot(e.x - e.prevX, e.y - e.prevY) > 0.004;
        stride = this.gait.get(e.id) ?? e.id;
        if (moved) this.gait.set(e.id, (stride += dt * (e.kind === 'colossus' ? 2.6 : 11)));
        // Standing troops settle on both feet.
        else if (e.def.armour === 'soft' || e.kind === 'colossus') stride = Math.round(stride / Math.PI) * Math.PI;
      }
      const heading = e.type === 'unit' ? lerpAngle(e.prevHeading, e.heading, alpha) : 0;
      this.put(e.kind, this.frame(e, alpha, frame), e.def.weapon ? lerpAngle(e.prevAim, e.aim, alpha) : heading, heading, stride, 0);
    }
    this.wrecks = this.wrecks.filter((w) => {
      w.age += dt;
      const sink = Math.max(0, w.age - (w.life - 7)) * (this.designs[w.kind].height / 7);
      frame.copy(w.frame);
      const falling = Math.min(w.drop, w.weight * w.age * w.age);
      // Rolls over on the way down and stays as it landed.
      if (w.drop) frame.multiply(new THREE.Matrix4().makeRotationZ(Math.min(w.age, Math.sqrt(w.drop / w.weight)) * w.roll));
      frame.elements[13] -= sink + falling;
      this.put(w.kind, frame, w.aim, w.heading, 0, 1);
      return w.age < w.life;
    });
    for (const b of this.batches.values()) {
      for (const m of b.meshes) {
        m.solid.count = m.glow.count = b.used;
        m.solid.instanceMatrix.needsUpdate = m.glow.instanceMatrix.needsUpdate = true;
        if (m.solid.instanceColor) m.solid.instanceColor.needsUpdate = true;
      }
    }
  }

  /** How a wreck goes down: aircraft crash, submarines settle, and ships roll over and sink. */
  private fall(e: Entity): { drop: number; weight: number; roll: number } {
    if (e.type === 'building') return { drop: 0, weight: 1, roll: 0 };
    const under = this.afloat ? this.designs[e.kind].height + 5 : 0;
    if (e.def.air) return { drop: this.lift(e, 1) + under, weight: 14, roll: 2.2 };
    if (this.afloat) return { drop: under, weight: 0.3, roll: e.id % 2 ? 0.11 : -0.11 };
    return { drop: this.lift(e, 1), weight: 1.2, roll: 0.3 };
  }

  /** Where shots leave an entity's gun. Ships fire their turrets in turn. */
  muzzle(e: Entity, out = new THREE.Vector3()): THREE.Vector3 {
    const { parts, muzzle } = this.designs[e.kind];
    const ahead = e.type === 'unit' && Math.abs(angleDelta(e.heading, e.aim)) < ASTERN;
    const turrets = parts.filter((p) => p.motion === 'turret' && !(ahead && p.aft));
    const turret = turrets.length ? turrets[this.salvo++ % turrets.length] : undefined;
    const frame = this.frame(e, 1, new THREE.Matrix4());
    const heading = e.type === 'unit' ? e.heading : 0;
    out.copy(muzzle).applyAxisAngle(UP, heading - e.aim + (e.type === 'unit' ? 0 : Math.PI / 2));
    if (turret) out.add(turret.pivot);
    return out.applyMatrix4(frame);
  }

  /** How far above the ground or the water something is: aircraft climb, submarines hover, or lie awash at sea. */
  private lift(e: Entity, alpha: number): number {
    const platform = this.afloat ? PLATFORM : 0;
    if (e.type === 'building') return platform;
    if (e.def.air) return PAD + platform + lerp(e.prevAlt, e.alt, alpha) ** 1.5 * FLIGHT;
    if (e.def.ship) return Math.sin(this.clock * 1.1 + e.id) * 0.22;
    if (this.afloat) return this.designs[e.kind].height * -0.4 + Math.sin(this.clock * 0.7 + e.id) * 0.3;
    return e.def.hover ? e.def.hover + Math.sin(this.clock * 0.7 + e.id) * 0.5 : 0;
  }

  /** Scene position of an entity's middle, at the height it is at. */
  position(e: Entity, alpha: number, out = new THREE.Vector3()): THREE.Vector3 {
    const x = e.type === 'unit' ? lerp(e.prevX, e.x, alpha) : e.x;
    const y = e.type === 'unit' ? lerp(e.prevY, e.y, alpha) : e.y;
    return out.set(this.field.toWorld(x), this.field.at(x, y) + this.lift(e, alpha), this.field.toWorld(y));
  }

  showGhost(kind: BuildingKind | null, x = 0, y = 0, ok = true): void {
    this.ghost.visible = !!kind;
    if (!kind) return;
    this.ghost.geometry = this.designs[kind].parts[0].model.solid;
    this.ghost.position.set(this.field.toWorld(x), this.field.at(x, y) + 0.4 + (this.afloat ? PLATFORM : 0), this.field.toWorld(y));
    this.ghostMaterial.color.set(ok ? 0x9fe0ff : 0xff6a4a);
    this.ghostMaterial.emissive.set(ok ? 0x2a86b8 : 0xb02a10);
  }

  /** Places an entity on the ground: vehicles tilt with the slope, buildings rise as they are built. */
  private frame(e: Entity, alpha: number, out: THREE.Matrix4): THREE.Matrix4 {
    const { field } = this;
    const at = this.position(e, alpha);
    if (e.type === 'building') {
      const lift = 0.4 - (1 - e.progress) * (this.designs[e.kind].height + 1);
      return out.makeTranslation(at.x, at.y + lift, at.z);
    }
    const heading = lerpAngle(e.prevHeading, e.heading, alpha);
    const x = field.toTile(at.x);
    const y = field.toTile(at.z);
    const fwd = new THREE.Vector3(Math.cos(heading), 0, Math.sin(heading));
    const up = new THREE.Vector3(0, 1, 0);
    if (e.def.air || e.def.hover || e.def.ship) {
      // Lean into turns, eased so that small corrections do not make it twitch.
      const turn = angleDelta(e.prevHeading, e.heading) * (e.def.air ? 11 : 4);
      const swell = e.def.ship ? 0.045 / (0.5 + e.def.radius) : 0;
      const bank = (this.banks.get(e.id) ?? 0) * 0.93 + Math.max(-0.95, Math.min(0.95, turn)) * 0.07;
      this.banks.set(e.id, bank);
      // Ships heel outwards and roll with the swell.
      const tilt = (e.def.ship ? -0.35 * bank : bank) + swell * Math.sin(this.clock * 0.9 + e.id * 1.7);
      up.set(-Math.sin(heading) * tilt, 1, Math.cos(heading) * tilt).normalize();
      fwd.y = e.def.air ? (e.alt - e.prevAlt) * 9 : swell * Math.sin(this.clock * 1.3 + e.id);
    } else if (e.def.armour !== 'soft' && e.kind !== 'colossus') {
      const r = e.def.radius;
      up.set(field.at(x - r, y) - field.at(x + r, y), r * 16, field.at(x, y - r) - field.at(x, y + r)).normalize();
      // Beside a cliff the samples reach up its face; a vehicle must not stand on edge for that.
      if (up.y < 0.9) up.set(up.x, Math.max(up.y, 0.9), up.z).normalize();
    }
    fwd.addScaledVector(up, -fwd.dot(up)).normalize();
    return out.makeBasis(new THREE.Vector3().crossVectors(up, fwd), up, fwd).setPosition(at);
  }

  private put(kind: Kind, frame: THREE.Matrix4, aim: number, heading: number, stride: number, dead: number): void {
    const b = this.batch(kind);
    if (b.used >= b.capacity) this.grow(kind, b);
    const i = b.used++;
    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const swing = Math.sin(stride);
    for (const part of b.meshes) {
      local.makeTranslation(part.pivot);
      if (part.motion === 'turret') {
        const turn = angleDelta(aim, heading);
        // Stern turrets look back until there is something for them to aim at.
        const rest = part.aft ? Math.PI * (1 - THREE.MathUtils.smoothstep(Math.abs(turn), ASTERN * 0.4, ASTERN)) * (turn < 0 ? -1 : 1) : 0;
        local.multiply(m.makeRotationY(turn + rest + (kind in BUILDINGS ? Math.PI / 2 : 0)));
      }
      else if (part.motion === 'strideA' || part.motion === 'strideB') local.elements[13] += Math.max(0, part.motion === 'strideA' ? swing : -swing) * 0.32;
      else if (part.motion === 'legA' || part.motion === 'legB') {
        const s = part.motion === 'legA' ? swing : -swing;
        local.elements[13] += Math.max(0, s) * 1.1;
        local.elements[14] += Math.cos(stride) * (part.motion === 'legA' ? 1.6 : -1.6) * (dead ? 0 : 1);
      }
      m.multiplyMatrices(frame, local);
      part.solid.setMatrixAt(i, m);
      part.solid.setColorAt(i, dead ? SOOT : WHITE);
      part.glow.setMatrixAt(i, dead ? HIDDEN : m);
    }
  }

  private batch(kind: Kind): Batch {
    let b = this.batches.get(kind);
    if (!b) {
      b = { design: this.designs[kind], meshes: [], capacity: 0, used: 0 };
      this.batches.set(kind, b);
      this.grow(kind, b);
    }
    return b;
  }

  /** Doubles the room for a kind, keeping what this frame has already placed. */
  private grow(kind: Kind, b: Batch): void {
    const old = b.meshes;
    b.capacity = Math.max(16, b.capacity * 2);
    b.meshes = b.design.parts.map((p, i) => {
      const make = (g: THREE.BufferGeometry, m: THREE.Material, shadow: boolean): THREE.InstancedMesh => {
        const mesh = new THREE.InstancedMesh(g, m, b.capacity);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.castShadow = mesh.receiveShadow = shadow;
        mesh.frustumCulled = false;
        this.group.add(mesh);
        return mesh;
      };
      const solid = make(p.model.solid, kind in BUILDINGS ? this.structure : this.solid, true);
      const glow = make(p.model.glow, this.glow, false);
      solid.setColorAt(0, WHITE);
      if (old[i]) {
        solid.instanceMatrix.array.set(old[i].solid.instanceMatrix.array);
        solid.instanceColor!.array.set(old[i].solid.instanceColor!.array);
        glow.instanceMatrix.array.set(old[i].glow.instanceMatrix.array);
      }
      return { solid, glow, motion: p.motion, pivot: p.pivot, aft: p.aft };
    });
    for (const m of old) {
      this.group.remove(m.solid, m.glow);
      m.solid.dispose();
      m.glow.dispose();
    }
  }

  /** A stand-alone copy of a design for the build menu's pictures. */
  portrait(kind: Kind): THREE.Group {
    const g = new THREE.Group();
    for (const p of this.designs[kind].parts) {
      for (const mesh of [new THREE.Mesh(p.model.solid, kind in BUILDINGS ? this.structure : this.solid), new THREE.Mesh(p.model.glow, this.glow)]) {
        mesh.position.copy(p.pivot);
        g.add(mesh);
      }
    }
    return g;
  }
}

const WHITE = new THREE.Color(1, 1, 1);
