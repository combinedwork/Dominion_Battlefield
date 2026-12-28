import * as THREE from 'three';
import { NOISE } from './glsl';

/**
 * Evaluates an expensive procedural shader once into a cube map, so it costs a texture read at
 * runtime. The fragment body receives `vec3 d` (unit direction) and writes `vec4 outColor`.
 */
export function bakeCube(
  renderer: THREE.WebGLRenderer, size: number, declarations: string, body: string, hdr = false,
): THREE.WebGLCubeRenderTarget {
  const target = new THREE.WebGLCubeRenderTarget(size, {
    type: hdr ? THREE.HalfFloatType : THREE.UnsignedByteType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    anisotropy: 4,
  });
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec3 vDir; ${NOISE} ${declarations} void main() { vec3 d = normalize(vDir); vec4 outColor = vec4(0.0); ${body} gl_FragColor = outColor; }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), material);
  const scene = new THREE.Scene();
  scene.add(mesh);
  new THREE.CubeCamera(0.1, 10, target).update(renderer, scene);
  mesh.geometry.dispose();
  material.dispose();
  return target;
}
