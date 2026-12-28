import * as THREE from 'three';
import { hash2 } from '../../core/noise';

const TINTS: [number, number, number][] = [[0.62, 0.74, 1], [0.8, 0.88, 1], [1, 1, 1], [1, 0.93, 0.8], [1, 0.78, 0.56]];

/** Pole of the nebula band; must match the axis in nebula.ts. */
const GALACTIC_AXIS = new THREE.Vector3(0.32, 0.86, -0.4).normalize();

/** Point stars with a natural brightness distribution. Follows the camera so it never shows parallax. */
export class Starfield {
  readonly points: THREE.Points;
  private material: THREE.ShaderMaterial;

  constructor(count: number, pixelRatio: number) {
    const position = new Float32Array(count * 3);
    const colour = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const v = new THREE.Vector3();
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), GALACTIC_AXIS);
    for (let i = 0; i < count; i++) {
      // Two thirds spread evenly; the rest crowd into the galactic band.
      const inBand = hash2(i, 6) < 0.34;
      const z = inBand ? (hash2(i, 1) + hash2(i, 7) + hash2(i, 8) - 1.5) * 0.42 : hash2(i, 1) * 2 - 1;
      const a = hash2(i, 2) * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      v.set(r * Math.cos(a), z, r * Math.sin(a));
      if (inBand) v.applyQuaternion(tilt);
      v.toArray(position, i * 3);
      // Few bright stars, very many faint ones.
      const magnitude = Math.pow(hash2(i, 3), 16);
      const tint = TINTS[Math.floor(hash2(i, 4) * TINTS.length)];
      const brightness = 0.12 + hash2(i, 5) * 0.34 + magnitude * 2.6;
      colour.set(tint.map((c) => c * brightness), i * 3);
      size[i] = 1.35 + magnitude * 4.2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('colour', new THREE.BufferAttribute(colour, 3));
    geometry.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.material = new THREE.ShaderMaterial({
      uniforms: { ratio: { value: pixelRatio } },
      vertexShader: /* glsl */ `
        attribute vec3 colour; attribute float size; uniform float ratio; varying vec3 vColour;
        void main() {
          vColour = colour;
          vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
          gl_Position = p.xyww;
          gl_PointSize = size * ratio;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColour;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vColour * exp(-r * r * 4.0) * step(r, 1.0), 1.0);
        }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.points = new THREE.Points(geometry, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = -10;
  }

  setPixelRatio(ratio: number): void {
    this.material.uniforms.ratio.value = ratio;
  }
}
