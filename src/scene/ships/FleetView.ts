import * as THREE from 'three';
import { hash2 } from '../../core/noise';
import type { FleetSim, ShipEntity } from '../../fleet/FleetSim';
import { FIGHTERS_PER_WING, SHIPS, UNION_WINGS } from '../../fleet/system';
import type { Owner, ShipClass } from '../../fleet/system';
import { EngineEffects } from '../effects/EngineEffects';
import { createNavLights } from '../effects/NavLights';
import { Trails } from '../effects/Trails';
import { renderPosition } from '../interpolate';
import { fighterModel, shipModel, stationModel } from './designs';
import type { ShipModel } from './HullBuilder';
import { createHullTextures } from './hullTextures';

export const FACTION_LIGHT: Record<Owner, THREE.Color> = {
  union: new THREE.Color(0.22, 0.6, 1),
  ascendancy: new THREE.Color(1, 0.2, 0.09),
};
/** Engine glow falls on hulls from a fixed pool of lights, so the shader never recompiles mid-battle. */
const ENGINE_LIGHTS = 4;
/** Beyond this, fighters are smaller than a pixel. With battles worlds apart, only the one in view costs anything. */
const FIGHTER_RANGE = 6500;
/** Radius over distance below which a ship is only a few pixels and its map marker takes over. */
const SHIP_CUTOFF = 0.0016;

export interface ShipView {
  entity: ShipEntity;
  object: THREE.Group;
  model: ShipModel;
}
interface Squadrons {
  owner: Owner;
  first: number;
  count: number;
  hull: THREE.InstancedMesh;
  glow: THREE.InstancedMesh;
}

/** Draws every vessel in the simulation. Ships share geometry per class; fighters are one batch per side. */
export class FleetView {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  /** Viewport height scaled for point sizes. */
  readonly pointScale = { value: 1000 };
  readonly ships = new Map<number, ShipView>();
  readonly hullMaterial: THREE.MeshStandardMaterial;
  private glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  private models = new Map<ShipClass, ShipModel>();
  private stationRing: THREE.Object3D;
  private engines = new EngineEffects(700);
  private lights: THREE.PointLight[] = [];
  private squadrons: Squadrons[];
  private trails: Trails;
  private exhaust: Float32Array;
  private bank: Float32Array;
  private noses: Float32Array;

  constructor(private sim: FleetSim) {
    const t = createHullTextures();
    this.hullMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
      emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 2.2, metalness: 0.42, roughness: 1,
      normalScale: new THREE.Vector2(0.9, 0.9),
    });
    // Build every class up front so nothing stalls when the enemy arrives.
    for (const c of Object.keys(SHIPS) as ShipClass[]) this.models.set(c, shipModel(c));

    const station = stationModel();
    const root = new THREE.Group();
    const { x, y, z } = sim.station.position;
    root.position.set(x, y, z);
    root.rotation.set(0.2, 0.5, 0.12);
    this.stationRing = this.assemble(station.ring, 91);
    root.add(this.stationRing, this.assemble(station.hub, 92));
    this.group.add(root, this.engines.group);
    for (let i = 0; i < ENGINE_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 70, 1.9);
      this.lights.push(light);
      this.group.add(light);
    }

    const union = UNION_WINGS * FIGHTERS_PER_WING;
    this.squadrons = [this.squadron('union', 0, union), this.squadron('ascendancy', union, sim.craftCapacity - union)];
    this.exhaust = new Float32Array(sim.craft);
    this.bank = new Float32Array(sim.craftCapacity);
    this.noses = new Float32Array(sim.craftCapacity * 3);
    this.trails = new Trails(sim.craftCapacity, 14, 0.07, sim.craft, (i) => FACTION_LIGHT[i < union ? 'union' : 'ascendancy']);
    this.group.add(this.trails.mesh);
    this.syncShips();
  }

  update(dt: number, alpha: number, eye: THREE.Vector3): void {
    this.time.value += dt;
    const time = this.time.value;
    this.syncShips();
    this.engines.begin(time);
    for (const { entity, object, model } of this.ships.values()) {
      renderPosition(entity, alpha, object.position);
      const turn = Math.atan2(Math.sin(entity.heading - entity.previousHeading), Math.cos(entity.heading - entity.previousHeading));
      const def = SHIPS[entity.shipClass];
      const steer = turn / (0.05 * def.turn);
      const climb = (entity.position.y - entity.previous.y) / (0.05 * def.speed);
      // Lean into turns and climbs; a dying ship loses its trim and rolls.
      const failing = entity.dyingUntil ? 1 - (entity.dyingUntil - this.sim.time) / (entity.radius > 40 ? 3.6 : 1.1) : 0;
      const r = object.rotation;
      const ease = Math.min(1, dt * 1.6);
      r.order = 'YXZ';
      r.y = entity.previousHeading + turn * alpha;
      r.x += (-climb * 0.35 + failing * 0.12 - r.x) * ease;
      r.z += (-steer * 0.16 + failing * 0.3 * (entity.id % 2 ? 1 : -1) + Math.sin(time * 0.16 + entity.id) * 0.008 - r.z) * ease;
      // Ships queued for warp are not in the system yet.
      const arriving = entity.order.type === 'warp';
      object.visible = !(entity.order.type === 'warp' && this.sim.time < entity.order.from)
        && (arriving || entity.radius > SHIP_CUTOFF * object.position.distanceTo(eye));
      object.updateMatrixWorld();
      if (!object.visible || entity.dyingUntil) continue;
      const flicker = 0.92 + hash2(Math.floor(time * 20), entity.id) * 0.1;
      const throttle = (0.45 + Math.min(1.5, entity.speed / def.speed) * 0.75) * flicker;
      for (const e of model.engines) this.engines.add(object.matrixWorld, e, throttle, FACTION_LIGHT[entity.owner]);
    }
    this.engines.end();
    this.placeLights(eye);
    this.stationRing.rotation.y = time * 0.022;
    this.updateFighters(dt, alpha, eye);
  }

  /** Creates views for ships that joined the simulation and drops those that left. */
  private syncShips(): void {
    for (const entity of this.sim.ships) {
      if (this.ships.has(entity.id)) continue;
      const model = this.models.get(entity.shipClass)!;
      const object = this.assemble(model, entity.id);
      this.group.add(object);
      this.ships.set(entity.id, { entity, object, model });
    }
    for (const [id, view] of this.ships) {
      if (this.sim.entities.has(id)) continue;
      this.group.remove(view.object);
      view.object.traverse((o) => {
        // Hull geometry and materials are shared; only the running lights belong to one ship.
        if (o instanceof THREE.Points) {
          o.geometry.dispose();
          (o.material as THREE.Material).dispose();
        }
      });
      this.ships.delete(id);
    }
  }

  private placeLights(eye: THREE.Vector3): void {
    const near = [...this.ships.values()]
      .filter((v) => v.object.visible && v.entity.radius > 40 && !v.entity.dyingUntil)
      .sort((a, b) => a.object.position.distanceToSquared(eye) - b.object.position.distanceToSquared(eye));
    this.lights.forEach((light, i) => {
      const v = near[i];
      light.intensity = v ? 2600 : 0;
      if (!v) return;
      light.color.copy(FACTION_LIGHT[v.entity.owner]);
      light.position.set(0, 13, -v.entity.radius - 7).applyMatrix4(v.object.matrixWorld);
    });
  }

  private assemble(model: ShipModel, seed: number): THREE.Group {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(model.hull, this.hullMaterial);
    hull.castShadow = hull.receiveShadow = true;
    g.add(hull, new THREE.Mesh(model.glow, this.glowMaterial));
    if (model.lights.length) g.add(createNavLights(model.lights, hash2(seed, 1), this.time, this.pointScale));
    return g;
  }

  private squadron(owner: Owner, first: number, count: number): Squadrons {
    const model = fighterModel(owner);
    const hull = new THREE.InstancedMesh(model.hull, this.hullMaterial, count);
    const glow = new THREE.InstancedMesh(model.glow, this.glowMaterial, count);
    hull.frustumCulled = glow.frustumCulled = false;
    this.group.add(hull, glow);
    return { owner, first, count, hull, glow };
  }

  private updateFighters(dt: number, alpha: number, eye: THREE.Vector3): void {
    const { craft, craftPrevious, craftAlive } = this.sim;
    const p = new THREE.Vector3();
    const f = new THREE.Vector3();
    const up = new THREE.Vector3();
    const right = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (const squad of this.squadrons) {
      // Only craft worth drawing are packed into the batch.
      let drawn = 0;
      for (let n = 0; n < squad.count; n++) {
        const i = squad.first + n;
        const k = i * 3;
        f.set(craft[k] - craftPrevious[k], craft[k + 1] - craftPrevious[k + 1], craft[k + 2] - craftPrevious[k + 2]);
        const stride = f.length();
        p.fromArray(craft, k);
        // A jump means the craft just spawned or came out of warp; do not smear a trail across it.
        const jumped = stride > 25;
        if (!craftAlive[i] || jumped || p.distanceToSquared(eye) > FIGHTER_RANGE ** 2) {
          this.trails.hide(i);
          continue;
        }
        this.trails.show(i, p);
        p.fromArray(craftPrevious, k).addScaledVector(f, alpha);
        if (stride > 1e-4) f.divideScalar(stride);
        else f.set(0, 0, 1);
        // Roll into turns, judged from how the nose moved since the last frame.
        const turn = dt > 0 ? (this.noses[k + 2] * f.x - this.noses[k] * f.z) / dt : 0;
        f.toArray(this.noses, k);
        this.bank[i] += (Math.max(-1.1, Math.min(1.1, -turn * 2.2)) - this.bank[i]) * Math.min(1, dt * 3);
        right.set(f.z, 0, -f.x).normalize();
        up.crossVectors(f, right).applyAxisAngle(f, this.bank[i]);
        right.crossVectors(up, f);
        m.makeBasis(right, up, f).setPosition(p);
        squad.hull.setMatrixAt(drawn, m);
        squad.glow.setMatrixAt(drawn++, m);
        p.addScaledVector(f, -1.6).toArray(this.exhaust, k);
      }
      squad.hull.count = squad.glow.count = drawn;
      squad.hull.instanceMatrix.needsUpdate = true;
      squad.glow.instanceMatrix.needsUpdate = true;
    }
    this.trails.update(dt, this.exhaust);
  }
}
