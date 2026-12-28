import * as THREE from 'three';

/** Camera-facing glowing lines, rebuilt every frame: beams, plasma bolts, tracers and order lines. */
export class Streaks {
  readonly mesh: THREE.Mesh;
  private a: THREE.InstancedBufferAttribute;
  private b: THREE.InstancedBufferAttribute;
  private colour: THREE.InstancedBufferAttribute;
  private geometry = new THREE.InstancedBufferGeometry();
  private count = 0;

  constructor(private capacity: number) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    const attribute = (size: number): THREE.InstancedBufferAttribute =>
      new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    this.geometry.setAttribute('a', (this.a = attribute(4)));
    this.geometry.setAttribute('b', (this.b = attribute(4)));
    this.geometry.setAttribute('colour', (this.colour = attribute(3)));
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec4 a, b; attribute vec3 colour; varying vec2 vP; varying vec3 vColour; varying float vTaper;
        void main() {
          vP = position.xy; vColour = colour; vTaper = b.w;
          vec3 at = mix(a.xyz, b.xyz, position.x * 0.5 + 0.5);
          vec3 view = cameraPosition - at;
          float d = length(view);
          vec3 across = normalize(cross(b.xyz - a.xyz + vec3(1e-4), view / d));
          float width = max(a.w, d * 0.0009);
          gl_Position = projectionMatrix * viewMatrix * vec4(at + across * position.y * width, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying vec3 vColour; varying float vTaper;
        void main() {
          float y = clamp(abs(vP.y), 0.0, 1.0), x = clamp(vP.x * 0.5 + 0.5, 0.0, 1.0);
          float core = exp(-y * y * 26.0), halo = exp(-y * y * 4.5) * (1.0 - y);
          // Bolts fade towards the tail (x = 0); beams have no taper.
          float along = mix(1.0, x * x * smoothstep(1.0, 0.92, x), vTaper);
          vec3 white = vec3(max(vColour.r, max(vColour.g, vColour.b)));
          gl_FragColor = vec4((mix(vColour, white, 0.65) * core * 2.4 + vColour * halo * 0.8) * along, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
  }

  begin(): void {
    this.count = 0;
  }

  add(from: THREE.Vector3, to: THREE.Vector3, width: number, colour: THREE.Color, intensity = 1, bolt = false): void {
    if (this.count >= this.capacity) return;
    const i = this.count++;
    this.a.setXYZW(i, from.x, from.y, from.z, width);
    this.b.setXYZW(i, to.x, to.y, to.z, bolt ? 1 : 0);
    this.colour.setXYZ(i, colour.r * intensity, colour.g * intensity, colour.b * intensity);
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    for (const x of [this.a, this.b, this.colour]) x.needsUpdate = true;
  }
}
