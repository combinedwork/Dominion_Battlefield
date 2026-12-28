export type BodyType = 'terran' | 'moon' | 'gas' | 'volcanic';

/**
 * Procedural surface recipes. Each defines `float height(vec3 p)` in 0..1 and
 * `vec4 surface(vec3 p, float h)`: linear colour, with alpha as water mask (terran) or heat (volcanic).
 */
export const SURFACES: Record<BodyType, { bump: number; height: string; surface: string; lights: string }> = {
  terran: {
    bump: 0.030,
    height: /* glsl */ `
      float height(vec3 p) {
        vec3 w = vec3(fbm(p * 1.9 + 4.0, 4), fbm(p * 1.9 + 19.0, 4), fbm(p * 1.9 + 37.0, 4)) - 0.5;
        float c = fbm(p * 1.55 + w * 1.3 + 2.0, 9);
        float m = ridged(p * 6.0 + w * 0.6, 7);
        float land = smoothstep(0.49, 0.62, c);
        return clamp((c - 0.28) * 1.25 + land * m * m * 0.42, 0.0, 1.0);
      }`,
    surface: /* glsl */ `
      vec4 surface(vec3 p, float h) {
        float sea = 0.285;
        float lat = abs(p.y) + (fbm(p * 5.0, 4) - 0.5) * 0.22;
        float wet = fbm(p * 2.6 + 70.0, 5);
        float e = (h - sea) / (1.0 - sea);
        if (h < sea) {
          float depth = clamp((sea - h) / 0.17, 0.0, 1.0);
          vec3 c = mix(vec3(0.030, 0.165, 0.190), vec3(0.004, 0.022, 0.062), pow(depth, 0.45));
          float ice = smoothstep(0.86, 0.93, lat);
          return vec4(mix(c, vec3(0.62, 0.70, 0.76), ice), 1.0 - ice);
        }
        vec3 desert = mix(vec3(0.36, 0.23, 0.12), vec3(0.48, 0.34, 0.20), fbm(p * 22.0, 4));
        vec3 forest = mix(vec3(0.022, 0.060, 0.026), vec3(0.060, 0.098, 0.034), fbm(p * 30.0, 4));
        vec3 rock = mix(vec3(0.15, 0.125, 0.11), vec3(0.24, 0.21, 0.19), fbm(p * 40.0, 3));
        float green = smoothstep(0.36, 0.50, wet);
        vec3 c = mix(desert, forest, green);
        c = mix(c, vec3(0.13, 0.13, 0.10), smoothstep(0.62, 0.8, lat));
        c = mix(c, rock, smoothstep(0.30, 0.52, e));
        c = mix(vec3(0.42, 0.36, 0.24), c, smoothstep(0.0, 0.018, e));
        c = mix(c, vec3(0.74, 0.79, 0.84), max(smoothstep(0.80, 0.90, lat), smoothstep(0.56, 0.68, e + lat * 0.18)));
        return vec4(c, 0.0);
      }`,
    lights: /* glsl */ `
      float lights(vec3 p, float h) {
        float land = step(0.288, h) * (1.0 - smoothstep(0.52, 0.62, h)) * (1.0 - smoothstep(0.66, 0.8, abs(p.y)));
        float regions = smoothstep(0.54, 0.74, fbm(p * 7.0 + 90.0, 6));
        float coast = 1.0 - smoothstep(0.288, 0.36, h);
        float grid = pow(vnoise(p * 260.0), 7.0) * 3.2 + pow(vnoise(p * 110.0 + 8.0), 9.0) * 2.6;
        float roads = pow(ridged(p * 34.0, 3), 14.0) * 0.7;
        return clamp(land * (regions + coast * 0.5 * regions + 0.05) * (grid + roads), 0.0, 1.0);
      }`,
  },
  moon: {
    bump: 0.07,
    height: /* glsl */ `
      float craters(vec3 p, float s) {
        vec3 q = p * s, i = floor(q); float r = 0.0;
        for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
          vec3 c = i + vec3(x, y, z);
          vec3 o = c + 0.2 + 0.6 * vec3(hash13(c), hash13(c + 7.7), hash13(c + 13.1));
          float rad = 0.16 + 0.32 * hash13(c + 3.3);
          float d = length(q - o) / rad;
          r += (smoothstep(1.25, 1.0, d) * smoothstep(0.75, 1.0, d) * 0.5 - (1.0 - smoothstep(0.0, 0.95, d)) * 0.8) * rad;
        }
        return r;
      }
      float height(vec3 p) {
        return clamp(0.5 + (fbm(p * 3.0, 7) - 0.5) * 0.6 + craters(p, 3.0) * 0.45 + craters(p + 4.0, 7.0) * 0.3 + craters(p + 9.0, 17.0) * 0.16, 0.0, 1.0);
      }`,
    surface: /* glsl */ `
      vec4 surface(vec3 p, float h) {
        float maria = smoothstep(0.46, 0.60, fbm(p * 1.8 + 12.0, 5));
        vec3 c = mix(vec3(0.27, 0.255, 0.245), vec3(0.10, 0.10, 0.108), maria);
        return vec4(c * (0.6 + h * 0.8) * (0.85 + 0.3 * vnoise(p * 60.0)), 0.0);
      }`,
    lights: `float lights(vec3 p, float h) { return 0.0; }`,
  },
  volcanic: {
    bump: 0.06,
    height: /* glsl */ `
      float height(vec3 p) { return clamp(fbm(p * 2.4, 8) * 0.6 + ridged(p * 3.2 + 8.0, 7) * 0.45, 0.0, 1.0); }`,
    surface: /* glsl */ `
      vec4 surface(vec3 p, float h) {
        vec3 c = mix(vec3(0.035, 0.028, 0.028), vec3(0.17, 0.10, 0.075), smoothstep(0.35, 0.75, h));
        float cracks = pow(ridged(p * 5.0 + fbm(p * 4.0, 4), 5), 7.0);
        float heat = smoothstep(0.10, 0.45, cracks) * (1.0 - smoothstep(0.42, 0.60, h)) + 0.6 * (1.0 - smoothstep(0.24, 0.32, h));
        return vec4(c, clamp(heat, 0.0, 1.0));
      }`,
    lights: `float lights(vec3 p, float h) { return 0.0; }`,
  },
  gas: {
    bump: 0,
    height: `float height(vec3 p) { return 0.5; }`,
    surface: /* glsl */ `
      vec4 surface(vec3 p, float h) {
        vec3 s = p * vec3(2.2, 5.0, 2.2);
        float w = fbm(s + 3.0, 6) - 0.5;
        float w2 = fbm(s * 3.0 + w * 3.0, 6) - 0.5;
        float y = p.y * 7.5 + w * 0.9 + w2 * 0.42;
        float bands = 0.5 + 0.5 * sin(y * 2.4 + sin(y * 0.9) * 2.0);
        vec3 c = mix(vec3(0.20, 0.145, 0.16), vec3(0.62, 0.49, 0.38), bands);
        c = mix(c, vec3(0.34, 0.20, 0.15), smoothstep(0.62, 0.92, 0.5 + 0.5 * sin(y * 5.3 + 1.0)) * 0.6);
        vec3 storm = normalize(vec3(0.62, -0.28, 0.73));
        float d = length((p - storm) * vec3(1.0, 1.9, 1.0));
        float swirl = 0.5 + 0.5 * sin(d * 60.0 - w2 * 16.0);
        c = mix(c, mix(vec3(0.55, 0.23, 0.13), vec3(0.75, 0.50, 0.36), swirl), smoothstep(0.26, 0.12, d));
        return vec4(c * (0.86 + w2 * 0.7) * mix(1.0, 0.55, smoothstep(0.6, 1.0, abs(p.y))), 0.0);
      }`,
    lights: `float lights(vec3 p, float h) { return 0.0; }`,
  },
};

export const CLOUDS = /* glsl */ `
  vec3 w = vec3(fbm(d * 2.2 + 50.0, 5), fbm(d * 2.2 + 71.0, 5), fbm(d * 2.2 + 93.0, 5)) - 0.5;
  // Stretch along latitude so weather reads as belts, then break up with fine detail.
  vec3 p = d * vec3(2.0, 3.6, 2.0) + w * 2.6;
  float c = fbm(p, 8);
  float detail = fbm(d * 17.0 + w * 6.0, 6);
  float belts = 0.5 + 0.5 * cos(d.y * 9.0 + w.x * 4.0);
  float cover = smoothstep(0.535 - belts * 0.05, 0.80, c + (detail - 0.5) * 0.42);
  outColor = vec4(vec3(sqrt(cover)), 1.0);
`;
