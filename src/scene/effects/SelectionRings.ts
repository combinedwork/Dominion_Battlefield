import * as THREE from 'three';

/** Selection and hover reticles with constant on-screen line width. */
export class SelectionRings {
  readonly group = new THREE.Group();
  private pool: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private used = 0;
  private geometry = new THREE.PlaneGeometry(2.4, 2.4);

  begin(): void {
    this.used = 0;
  }

  /** `flat` rings lie in the fleet plane; others face the camera, which suits planets. */
  add(position: THREE.Vector3, radius: number, camera: THREE.Camera, flat: boolean, strength: number, colour: THREE.Color, time: number): void {
    const ring = this.pool[this.used] ?? this.create();
    this.used++;
    ring.visible = true;
    ring.position.copy(position);
    ring.scale.setScalar(radius);
    if (flat) ring.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
    else ring.quaternion.copy(camera.quaternion);
    ring.material.uniforms.strength.value = strength;
    (ring.material.uniforms.colour.value as THREE.Color).copy(colour);
    ring.material.uniforms.time.value = time;
  }

  end(): void {
    for (let i = this.used; i < this.pool.length; i++) this.pool[i].visible = false;
  }

  private create(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
    const ring = new THREE.Mesh(this.geometry, new THREE.ShaderMaterial({
      uniforms: { strength: { value: 1 }, colour: { value: new THREE.Color() }, time: { value: 0 } },
      vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float strength, time; uniform vec3 colour;
        void main() {
          float r = length(vP), px = fwidth(r);
          float a = atan(vP.y, vP.x) / 6.28318530718;
          float line = 1.0 - smoothstep(px * 0.6, px * 1.8, abs(r - 1.0));
          // Four heavier arcs turn slowly around the base circle.
          float arcs = smoothstep(0.30, 0.31, abs(fract(a * 4.0 + time * 0.03) - 0.5) * 2.0);
          float outer = (1.0 - smoothstep(px * 1.0, px * 2.2, abs(r - 1.07))) * (1.0 - arcs);
          float ticks = step(0.94, fract(a * 72.0)) * step(0.955, r) * step(r, 0.985) * step(px, 0.012);
          float fill = smoothstep(0.80, 1.0, r) * step(r, 1.0) * 0.07;
          float v = (line * 0.75 + outer * 1.2 + ticks * 0.6 + fill) * strength;
          if (v < 0.004) discard;
          gl_FragColor = vec4(colour * v, 1.0);
        }`,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    ring.renderOrder = 8;
    this.pool.push(ring);
    this.group.add(ring);
    return ring;
  }
}
