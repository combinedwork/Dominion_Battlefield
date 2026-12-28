import * as THREE from 'three';

const attribute = (count: number, size: number): THREE.InstancedBufferAttribute =>
  new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);

/** Instanced quads whose place, size and colour are rewritten every frame. */
class Quads {
  readonly mesh: THREE.Mesh;
  private geometry = new THREE.InstancedBufferGeometry();
  private at: THREE.InstancedBufferAttribute;
  private info: THREE.InstancedBufferAttribute;
  private colour: THREE.InstancedBufferAttribute;
  private count = 0;

  constructor(private capacity: number, vertexShader: string, fragmentShader: string, depthTest: boolean, order: number, uniforms: Record<string, THREE.IUniform> = {}) {
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    this.geometry.setAttribute('at', (this.at = attribute(capacity, 3)));
    this.geometry.setAttribute('info', (this.info = attribute(capacity, 4)));
    this.geometry.setAttribute('colour', (this.colour = attribute(capacity, 4)));
    this.mesh = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, depthTest, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
  }

  begin(): void {
    this.count = 0;
  }

  add(p: THREE.Vector3, info: [number, number, number, number], c: THREE.Color, alpha: number): void {
    if (this.count >= this.capacity) return;
    this.at.setXYZ(this.count, p.x, p.y, p.z);
    this.info.setXYZW(this.count, ...info);
    this.colour.setXYZW(this.count++, c.r, c.g, c.b, alpha);
  }

  end(): void {
    this.geometry.instanceCount = this.count;
    for (const a of [this.at, this.info, this.colour]) a.needsUpdate = true;
  }
}

/** Selection rings and order markers on the ground, placement tiles, health bars, and the dots units become from high up. */
export class Overlay {
  readonly group = new THREE.Group();
  /** World metres covered by one CSS pixel at one metre's distance. */
  readonly pixel = { value: 0.001 };
  /** `info`: radius, thickness, slope along x and along z. */
  private rings = new Quads(700, /* glsl */ `
    attribute vec3 at; attribute vec4 info, colour; varying vec2 vP; varying vec4 vColour; varying float vThick;
    void main() {
      vP = position.xy; vColour = colour; vThick = info.y;
      vec2 o = position.xy * info.x;
      gl_Position = projectionMatrix * viewMatrix * vec4(at + vec3(o.x, o.x * info.z + o.y * info.w, o.y), 1.0);
      gl_Position.z -= 0.0006 * gl_Position.w;
    }`, /* glsl */ `
    varying vec2 vP; varying vec4 vColour; varying float vThick;
    void main() {
      float a;
      if (vThick < 0.0) a = 0.35 + 0.65 * step(0.86, max(abs(vP.x), abs(vP.y)));
      else {
        float r = length(vP), w = fwidth(r);
        a = smoothstep(1.0, 1.0 - w * 1.5, r) * smoothstep(1.0 - vThick - w * 1.5, 1.0 - vThick, r) + 0.13 * step(r, 1.0);
      }
      gl_FragColor = vec4(vColour.rgb, vColour.a * a);
    }`, true, 5);
  /** `info`: half width and height in pixels, fill, and 0 for a bar or 1 for a dot. */
  private marks = new Quads(700, /* glsl */ `
    attribute vec3 at; attribute vec4 info, colour; uniform float pixel; varying vec2 vP; varying vec4 vInfo, vColour;
    void main() {
      vP = position.xy; vInfo = info; vColour = colour;
      vec4 v = viewMatrix * vec4(at, 1.0);
      v.xy += position.xy * info.xy * pixel * -v.z;
      gl_Position = projectionMatrix * v;
    }`, /* glsl */ `
    varying vec2 vP; varying vec4 vInfo, vColour;
    void main() {
      if (vInfo.w > 0.5) {
        float d = abs(vP.x) + abs(vP.y);
        if (d > 1.0) discard;
        gl_FragColor = vec4(d > 0.68 ? vec3(0.01) : vColour.rgb, vColour.a);
      } else {
        vec2 e = (1.0 - abs(vP)) * vInfo.xy;
        bool rim = min(e.x, e.y) < 1.0;
        gl_FragColor = vec4(rim || vP.x * 0.5 + 0.5 > vInfo.z ? vec3(0.012) : vColour.rgb, rim ? 0.7 : 0.9);
      }
    }`, false, 9, { pixel: this.pixel });

  constructor() {
    this.group.add(this.rings.mesh, this.marks.mesh);
  }

  begin(): void {
    this.rings.begin();
    this.marks.begin();
  }

  /** `slope` tilts the ring to lie on a hillside. */
  ring(p: THREE.Vector3, radius: number, colour: THREE.Color, alpha: number, slope: [number, number], thickness = 0.1): void {
    this.rings.add(p, [radius, thickness, ...slope], colour, alpha);
  }

  tile(p: THREE.Vector3, half: number, colour: THREE.Color, alpha: number, slope: [number, number]): void {
    this.rings.add(p, [half, -1, ...slope], colour, alpha);
  }

  bar(p: THREE.Vector3, width: number, fill: number, colour: THREE.Color): void {
    this.marks.add(p, [width / 2, 3, fill, 0], colour, 1);
  }

  dot(p: THREE.Vector3, size: number, colour: THREE.Color, alpha: number): void {
    this.marks.add(p, [size, size, 1, 1], colour, alpha);
  }

  end(): void {
    this.rings.end();
    this.marks.end();
  }
}
