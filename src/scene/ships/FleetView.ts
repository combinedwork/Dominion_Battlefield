import * as THREE from 'three';
import { hash2 } from '../../core/noise';
import type { FleetSim, ShipEntity } from '../../fleet/FleetSim';
import type { ShipClass } from '../../fleet/system';
import { EngineEffects } from '../effects/EngineEffects';
import { createNavLights } from '../effects/NavLights';
import { Trails } from '../effects/Trails';
import { renderPosition } from '../interpolate';
import { fighterModel, shipModel, stationModel } from './designs';
import type { ShipModel } from './HullBuilder';
import { createHullTextures } from './hullTextures';

/** Draws every vessel in the simulation. Ships share geometry per class; fighters are one instance batch. */
export class FleetView {
  readonly group = new THREE.Group();
  readonly time = { value: 0 };
  /** Viewport height scaled for point sizes. */
  readonly pointScale = { value: 1000 };
  private hullMaterial: THREE.MeshStandardMaterial;
  private glowMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
  private ships: { entity: ShipEntity; object: THREE.Group; model: ShipModel; light?: THREE.PointLight }[] = [];
  private stationRing: THREE.Object3D;
  private engines: EngineEffects;
  private fighterHull: THREE.InstancedMesh;
  private fighterGlow: THREE.InstancedMesh;
  private trails: Trails;
  private exhaust: Float32Array;
  private bank: Float32Array;

  constructor(private sim: FleetSim) {
    const t = createHullTextures();
    this.hullMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true, map: t.map, normalMap: t.normalMap, roughnessMap: t.roughnessMap,
      emissiveMap: t.emissiveMap, emissive: 0xffffff, emissiveIntensity: 2.2, metalness: 0.42, roughness: 1,
      normalScale: new THREE.Vector2(0.9, 0.9),
    });

    const models = new Map<ShipClass, ShipModel>();
    let engineCount = 0;
    for (const entity of sim.ships) {
      let model = models.get(entity.shipClass);
      if (!model) models.set(entity.shipClass, (model = shipModel(entity.shipClass)));
      engineCount += model.engines.length;
      const object = this.assemble(model, entity.id);
      const view: (typeof this.ships)[number] = { entity, object, model };
      if (entity.shipClass !== 'frigate') {
        // Engine light spilling onto the stern.
        view.light = new THREE.PointLight(0x62b8ff, 2600, 70, 1.9);
        view.light.position.set(0, 13, -entity.radius - 7);
        object.add(view.light);
      }
      this.ships.push(view);
      this.group.add(object);
    }

    const station = stationModel();
    const root = new THREE.Group();
    const { x, y, z } = sim.station.position;
    root.position.set(x, y, z);
    root.rotation.set(0.2, 0.5, 0.12);
    this.stationRing = this.assemble(station.ring, 91);
    root.add(this.stationRing, this.assemble(station.hub, 92));
    this.group.add(root);

    this.engines = new EngineEffects(engineCount);
    this.group.add(this.engines.group);

    const fighter = fighterModel();
    this.fighterHull = new THREE.InstancedMesh(fighter.hull, this.hullMaterial, sim.craftCount);
    this.fighterGlow = new THREE.InstancedMesh(fighter.glow, this.glowMaterial, sim.craftCount);
    this.fighterHull.frustumCulled = this.fighterGlow.frustumCulled = false;
    this.exhaust = new Float32Array(sim.craft);
    this.bank = new Float32Array(sim.craftCount);
    this.trails = new Trails(sim.craftCount, 16, 0.06, sim.craft);
    this.group.add(this.fighterHull, this.fighterGlow, this.trails.mesh);
  }

  update(dt: number, alpha: number): void {
    this.time.value += dt;
    const time = this.time.value;
    this.engines.begin(time);
    for (const { entity, object, model, light } of this.ships) {
      renderPosition(entity, alpha, object.position);
      const turn = Math.atan2(Math.sin(entity.heading - entity.previousHeading), Math.cos(entity.heading - entity.previousHeading));
      object.rotation.set(0, entity.previousHeading + turn * alpha, Math.sin(time * 0.16 + entity.id) * 0.008);
      object.updateMatrixWorld();
      const throttle = 0.92 + hash2(Math.floor(time * 20), entity.id) * 0.1;
      for (const e of model.engines) this.engines.add(object.matrixWorld, e, throttle);
      if (light) light.intensity = 2600 * throttle;
    }
    this.engines.end();
    this.stationRing.rotation.y = time * 0.022;
    this.updateFighters(dt, alpha);
  }

  private assemble(model: ShipModel, seed: number): THREE.Group {
    const g = new THREE.Group();
    const hull = new THREE.Mesh(model.hull, this.hullMaterial);
    hull.castShadow = hull.receiveShadow = true;
    g.add(hull, new THREE.Mesh(model.glow, this.glowMaterial));
    if (model.lights.length) g.add(createNavLights(model.lights, hash2(seed, 1), this.time, this.pointScale));
    return g;
  }

  private updateFighters(dt: number, alpha: number): void {
    const { craft, craftPrevious, craftCount } = this.sim;
    const p = new THREE.Vector3();
    const f = new THREE.Vector3();
    const up = new THREE.Vector3();
    const right = new THREE.Vector3();
    const last = new THREE.Vector3();
    const m = new THREE.Matrix4();
    for (let i = 0; i < craftCount; i++) {
      const k = i * 3;
      f.set(craft[k] - craftPrevious[k], craft[k + 1] - craftPrevious[k + 1], craft[k + 2] - craftPrevious[k + 2]);
      p.fromArray(craftPrevious, k).addScaledVector(f, alpha);
      f.normalize();
      // Roll into turns, judged from how the nose moved since the last frame.
      this.fighterHull.getMatrixAt(i, m);
      last.setFromMatrixColumn(m, 2);
      const turn = dt > 0 ? (last.z * f.x - last.x * f.z) / dt : 0;
      this.bank[i] += (Math.max(-1.1, Math.min(1.1, -turn * 2.2)) - this.bank[i]) * Math.min(1, dt * 3);
      right.set(f.z, 0, -f.x).normalize();
      up.crossVectors(f, right).applyAxisAngle(f, this.bank[i]);
      right.crossVectors(up, f);
      m.makeBasis(right, up, f).setPosition(p);
      this.fighterHull.setMatrixAt(i, m);
      this.fighterGlow.setMatrixAt(i, m);
      p.addScaledVector(f, -1.6).toArray(this.exhaust, k);
    }
    this.fighterHull.instanceMatrix.needsUpdate = true;
    this.fighterGlow.instanceMatrix.needsUpdate = true;
    this.trails.update(dt, this.exhaust);
  }
}
