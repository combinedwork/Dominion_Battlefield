import * as THREE from 'three';
import { fbm, hash2 } from '../../core/noise';

/** A drifting arc of rock around a planet. */
export function createAsteroidBelt(count: number, radius: number, material: THREE.Material): THREE.InstancedMesh {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(p, i);
    const n = 0.62 + fbm(v.x * 1.5 + 9, v.y * 1.5 + v.z * 2.3 + 9, 3, 4) * 0.8;
    p.setXYZ(i, v.x * n, v.y * n * 0.78, v.z * n);
  }
  g.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(g, material, count);
  const m = new THREE.Matrix4();
  for (let i = 0; i < count; i++) {
    const r = (k: number): number => hash2(i, k, 61);
    const a = r(1) * Math.PI * 2;
    const spread = (r(2) + r(3) + r(4)) / 3 - 0.5;
    const d = radius * (1 + spread * 0.22);
    const s = 3 + Math.pow(r(5), 9) * 60 + r(6) * 6;
    m.compose(
      new THREE.Vector3(Math.cos(a) * d, (r(7) + r(8) - 1) * radius * 0.022, Math.sin(a) * d),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(r(9) * 6, r(10) * 6, r(11) * 6)),
      new THREE.Vector3(s, s * (0.6 + r(12) * 0.4), s),
    );
    mesh.setMatrixAt(i, m);
  }
  return mesh;
}
