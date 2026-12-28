import * as THREE from 'three';

const LIFETIME = 48;

interface Wreck {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  born: number;
  heat: { value: number };
}

/** Splits a destroyed hull in two along a ragged, glowing tear and lets the halves tumble apart. */
export class Wrecks {
  readonly group = new THREE.Group();
  private wrecks: Wreck[] = [];

  constructor(private base: THREE.MeshStandardMaterial) {}

  add(hull: THREE.BufferGeometry, ship: THREE.Object3D, velocity: THREE.Vector3, radius: number, time: number): void {
    const cut = (Math.random() - 0.5) * radius * 0.5;
    for (const side of [-1, 1]) {
      const heat = { value: 1 };
      const mesh = new THREE.Mesh(hull, this.material(cut, side, radius, heat));
      mesh.position.copy(ship.position);
      mesh.quaternion.copy(ship.quaternion);
      const apart = new THREE.Vector3((Math.random() - 0.5) * 0.7, (Math.random() - 0.5) * 0.9, side).applyQuaternion(ship.quaternion);
      const rate = 0.16 / Math.sqrt(radius / 16);
      this.group.add(mesh);
      this.wrecks.push({
        mesh, heat, born: time,
        velocity: velocity.clone().multiplyScalar(0.7).addScaledVector(apart, 3 + radius * 0.05),
        spin: new THREE.Vector3((Math.random() - 0.5) * 2 * rate, (Math.random() - 0.5) * rate, (Math.random() - 0.5) * 3 * rate),
      });
    }
  }

  update(dt: number, time: number): void {
    this.wrecks = this.wrecks.filter((w) => {
      const age = time - w.born;
      w.mesh.position.addScaledVector(w.velocity, dt);
      w.mesh.rotateX(w.spin.x * dt).rotateY(w.spin.y * dt).rotateZ(w.spin.z * dt);
      w.heat.value = Math.exp(-age * 0.13);
      // Shrinking at the very end hides the removal from any distance.
      w.mesh.scale.setScalar(Math.max(0.001, Math.min(1, (LIFETIME - age) / 6)));
      if (age < LIFETIME) return true;
      this.group.remove(w.mesh);
      w.mesh.material.dispose();
      return false;
    });
  }

  clear(): void {
    for (const w of this.wrecks) {
      this.group.remove(w.mesh);
      w.mesh.material.dispose();
    }
    this.wrecks = [];
  }

  /** The hull material, discarding everything past the tear and heating what is next to it. */
  private material(cut: number, side: number, radius: number, heat: { value: number }): THREE.MeshStandardMaterial {
    const m = this.base.clone();
    m.side = THREE.DoubleSide;
    m.emissiveIntensity = 0;
    m.color.setScalar(0.5);
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { cut: { value: new THREE.Vector3(cut, side, radius) }, heat });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vHull;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHull = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vHull; uniform vec3 cut; uniform float heat;
          float tearHash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float chunk = tearHash(floor(vHull * 14.0 / cut.z) + 40.0) + 0.4 * tearHash(floor(vHull * 40.0 / cut.z) + 90.0);
          float beyond = (vHull.z - cut.x) * cut.y + (chunk - 0.7) * cut.z * 0.22;
          if (beyond < 0.0) discard;
          diffuseColor.rgb *= 0.35 + 0.65 * smoothstep(0.0, cut.z * 0.5, beyond);`)
        .replace('#include <emissivemap_fragment>', `
          float ember = exp(-beyond / (cut.z * 0.045)) + step(0.965, chunk / 1.4) * 0.5;
          totalEmissiveRadiance = vec3(2.6, 0.62, 0.12) * ember * heat * (gl_FrontFacing ? 1.0 : 1.8);`);
    };
    m.customProgramCacheKey = () => 'wreck';
    return m;
  }
}
