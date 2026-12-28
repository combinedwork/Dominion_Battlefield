import * as THREE from 'three';
import { bakeCube } from '../bakeCube';

/** Bakes the deep-space backdrop: layered gas, dark dust lanes and a dense galactic band. */
export function bakeNebula(renderer: THREE.WebGLRenderer, sunDirection: THREE.Vector3, size: number): THREE.WebGLCubeRenderTarget {
  const s = sunDirection;
  return bakeCube(renderer, size, '', /* glsl */ `
    vec3 sun = vec3(${s.x.toFixed(4)}, ${s.y.toFixed(4)}, ${s.z.toFixed(4)});
    vec3 q = vec3(fbm(d * 1.7 + 3.1, 5), fbm(d * 1.7 + 17.4, 5), fbm(d * 1.7 + 41.9, 5)) - 0.5;
    vec3 p = d + q * 1.5;

    // Main veil lies along a tilted great circle, thickest away from the star.
    vec3 axis = normalize(vec3(0.32, 0.86, -0.4));
    float lane = dot(d, axis) + (fbm(d * 1.3 + 7.0, 4) - 0.5) * 0.7;
    float band = exp(-lane * lane * 7.0);
    float gas = smoothstep(0.42, 0.86, fbm(p * 2.0 + 9.0, 7)) * (0.22 + band * 1.25);
    float filaments = pow(ridged(p * 2.7 + 21.0, 6), 3.2) * (0.12 + band);
    float dust = smoothstep(0.46, 0.7, fbm(p * 3.1 + 60.0, 7)) * band;

    float hue = smoothstep(0.35, 0.68, fbm(d * 1.1 + 33.0, 4));
    vec3 teal = vec3(0.035, 0.24, 0.34), violet = vec3(0.20, 0.07, 0.36), ember = vec3(0.62, 0.20, 0.07);
    vec3 col = vec3(0.0022, 0.0030, 0.0062);
    col += mix(teal, violet, hue) * gas * 0.30;
    col += mix(vec3(0.10, 0.42, 0.50), vec3(0.50, 0.16, 0.40), hue) * filaments * 0.17;

    // A bright stellar nursery sits in the band.
    vec3 core = normalize(vec3(-0.62, 0.10, -0.78));
    float nursery = exp(-pow(length(d - core + q * 0.55) * 2.6, 2.0));
    col += ember * nursery * (0.12 + 0.9 * filaments + 0.45 * gas);
    col += vec3(0.9, 0.55, 0.32) * pow(nursery, 5.0) * 0.16;

    col *= 1.0 - 0.86 * dust;
    col += vec3(0.30, 0.17, 0.09) * pow(max(dot(d, sun), 0.0), 7.0) * 0.16;
    outColor = vec4(col, 1.0);
  `, true);
}
