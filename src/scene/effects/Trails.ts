import * as THREE from 'three';

/** Camera-facing engine ribbons for many small craft, sharing one buffer and one draw call. */
export class Trails {
  readonly mesh: THREE.Mesh;
  private history: Float32Array;
  private head = 0;
  private sinceSample = 0;
  private position: THREE.BufferAttribute;
  private next: THREE.BufferAttribute;

  private hidden: Uint8Array;

  constructor(private count: number, private segments: number, private interval: number, initial: Float32Array, colour: (index: number) => THREE.Color) {
    this.hidden = new Uint8Array(count);
    const points = segments + 1;
    this.history = new Float32Array(count * segments * 3);
    for (let i = 0; i < count; i++) for (let s = 0; s < segments; s++) this.history.set(initial.subarray(i * 3, i * 3 + 3), (i * segments + s) * 3);
    const verts = count * points * 2;
    const side = new Float32Array(verts);
    const age = new Float32Array(verts);
    const tint = new Float32Array(verts * 3);
    const index: number[] = [];
    for (let i = 0; i < count; i++) {
      for (let p = 0; p < points; p++) {
        const v = (i * points + p) * 2;
        side[v] = 1;
        side[v + 1] = -1;
        age[v] = age[v + 1] = p / segments;
        colour(i).toArray(tint, v * 3);
        colour(i).toArray(tint, v * 3 + 3);
        if (p < segments) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    this.position = new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.next = new THREE.BufferAttribute(new Float32Array(verts * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.position);
    g.setAttribute('next', this.next);
    g.setAttribute('side', new THREE.BufferAttribute(side, 1));
    g.setAttribute('age', new THREE.BufferAttribute(age, 1));
    g.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute vec3 next, tint; attribute float side, age; varying vec3 vTint; varying float vAge, vSide, vFade;
        void main() {
          vAge = age; vSide = side; vTint = tint;
          vec3 dir = next - position;
          vec3 view = cameraPosition - position;
          float distance = length(view);
          vec3 across = cross(normalize(dir + vec3(1e-5)), view / distance);
          // Never thinner than about a pixel, so wings stay visible from far away.
          float width = max(0.42 * (1.0 - age * 0.75), distance * 0.00055);
          vFade = 1.0 - smoothstep(2500.0, 7000.0, distance);
          gl_Position = projectionMatrix * viewMatrix * vec4(position + across * side * width, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vAge, vSide, vFade; varying vec3 vTint;
        void main() {
          // MSAA can extrapolate varyings past their range on edge-on triangles; unclamped, bloom turns that into flashes.
          float age = clamp(vAge, 0.0, 1.0);
          float core = max(1.0 - vSide * vSide, 0.0);
          vec3 c = mix(vTint * 0.45 + 0.52, vTint * 0.75, smoothstep(0.0, 0.35, age));
          gl_FragColor = vec4(c * core * pow(1.0 - age, 2.0) * 0.95 * vFade, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** Hides a craft's trail. Hidden trails cost nothing per frame. */
  hide(i: number): void {
    if (this.hidden[i]) return;
    this.hidden[i] = 1;
    const size = (this.segments + 1) * 6;
    (this.position.array as Float32Array).fill(0, i * size, (i + 1) * size);
    (this.next.array as Float32Array).fill(0, i * size, (i + 1) * size);
  }

  /** Brings a trail back, starting afresh from the craft's position. */
  show(i: number, p: THREE.Vector3): void {
    if (!this.hidden[i]) return;
    this.hidden[i] = 0;
    for (let s = 0; s < this.segments; s++) p.toArray(this.history, (i * this.segments + s) * 3);
  }

  /** `heads` holds the current xyz of each craft's exhaust. */
  update(dt: number, heads: Float32Array): void {
    const { segments, count, history } = this;
    this.sinceSample += dt;
    if (this.sinceSample >= this.interval) {
      this.sinceSample %= this.interval;
      this.head = (this.head + segments - 1) % segments;
      for (let i = 0; i < count; i++) {
        if (this.hidden[i]) continue;
        const o = (i * segments + this.head) * 3;
        history[o] = heads[i * 3];
        history[o + 1] = heads[i * 3 + 1];
        history[o + 2] = heads[i * 3 + 2];
      }
    }
    const pos = this.position.array as Float32Array;
    const nxt = this.next.array as Float32Array;
    const points = segments + 1;
    for (let i = 0; i < count; i++) {
      if (this.hidden[i]) continue;
      let px = heads[i * 3];
      let py = heads[i * 3 + 1];
      let pz = heads[i * 3 + 2];
      for (let p = 0; p < points; p++) {
        const h = (i * segments + ((this.head + Math.min(p, segments - 1)) % segments)) * 3;
        const v = (i * points + p) * 6;
        pos[v] = pos[v + 3] = px;
        pos[v + 1] = pos[v + 4] = py;
        pos[v + 2] = pos[v + 5] = pz;
        if (p < segments) {
          px = history[h];
          py = history[h + 1];
          pz = history[h + 2];
          nxt[v] = nxt[v + 3] = px;
          nxt[v + 1] = nxt[v + 4] = py;
          nxt[v + 2] = nxt[v + 5] = pz;
        } else {
          // The tail repeats the previous segment's direction.
          for (let k = 0; k < 6; k++) nxt[v + k] = pos[v + k] * 2 - pos[v - 6 + k];
        }
      }
    }
    this.position.needsUpdate = true;
    this.next.needsUpdate = true;
  }
}
