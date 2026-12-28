import * as THREE from 'three';
import type { NavLight } from '../ships/HullBuilder';

/** Blinking running lights for one vessel. */
export function createNavLights(lights: NavLight[], phase: number, time: THREE.IUniform<number>, height: THREE.IUniform<number>): THREE.Points {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(lights.flatMap((l) => [l.x, l.y, l.z]), 3));
  g.setAttribute('colour', new THREE.Float32BufferAttribute(lights.flatMap((l) => new THREE.Color(l.colour).toArray()), 3));
  g.setAttribute('data', new THREE.Float32BufferAttribute(lights.flatMap((l, i) => [l.size, phase + (i % 3) * 0.33]), 2));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { time, height },
    vertexShader: /* glsl */ `
      attribute vec3 colour; attribute vec2 data; uniform float time, height; varying vec3 vColour;
      void main() {
        float t = fract(time * 0.55 + data.y);
        float flash = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.08, 0.32, t));
        vColour = colour * (0.35 + 4.5 * flash);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        mv.z += 1.0;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(data.x * (0.7 + 0.8 * flash) * height / -mv.z, 90.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColour;
      void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vColour * (exp(-r * r * 22.0) + exp(-r * r * 5.0) * 0.16) * step(r, 1.0), 1.0); }`,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  }));
  points.renderOrder = 6;
  return points;
}
