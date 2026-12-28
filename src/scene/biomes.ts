import type { Biome } from '../sim/GameMap';

type Colour = [number, number, number];

/** How each kind of world looks. Colours are linear. */
export interface BiomeLook {
  sun: { yaw: number; pitch: number; colour: number; intensity: number };
  sky: { zenith: Colour; horizon: Colour; cloud: Colour; clouds: number; opacity: number };
  ambient: { sky: number; ground: number; intensity: number };
  fog: { colour: Colour; density: number };
  exposure: number;
  /** Dust kicked up by wheels and shells. */
  dust: Colour;
}

export const BIOMES: Record<Biome, BiomeLook> = {
  green: {
    sun: { yaw: 0.6, pitch: 0.72, colour: 0xffe6c2, intensity: 3.6 },
    sky: { zenith: [0.1, 0.24, 0.5], horizon: [0.62, 0.7, 0.76], cloud: [1, 0.96, 0.9], clouds: 0.55, opacity: 0.8 },
    ambient: { sky: 0xa9c8ee, ground: 0x59573d, intensity: 0.75 },
    fog: { colour: [0.5, 0.6, 0.68], density: 0.00062 },
    exposure: 1.08,
    dust: [0.3, 0.25, 0.17],
  },
  ash: {
    sun: { yaw: 0.9, pitch: 0.5, colour: 0xffd6b0, intensity: 3.6 },
    sky: { zenith: [0.12, 0.1, 0.105], horizon: [0.5, 0.29, 0.19], cloud: [0.16, 0.1, 0.09], clouds: 0.8, opacity: 1 },
    ambient: { sky: 0xb0a49c, ground: 0x5a3426, intensity: 0.8 },
    fog: { colour: [0.22, 0.14, 0.11], density: 0.00075 },
    exposure: 1.15,
    dust: [0.16, 0.12, 0.1],
  },
  deep: {
    sun: { yaw: 0.5, pitch: 1.05, colour: 0xb4ecf4, intensity: 3.4 },
    sky: { zenith: [0.03, 0.2, 0.26], horizon: [0.008, 0.07, 0.1], cloud: [0.1, 0.4, 0.45], clouds: 0.2, opacity: 1 },
    ambient: { sky: 0x4fa3b8, ground: 0x24606c, intensity: 1.3 },
    fog: { colour: [0.012, 0.11, 0.145], density: 0.0019 },
    exposure: 0.95,
    dust: [0.2, 0.26, 0.24],
  },
  sea: {
    sun: { yaw: 0.75, pitch: 0.7, colour: 0xffecce, intensity: 3.7 },
    sky: { zenith: [0.09, 0.25, 0.54], horizon: [0.56, 0.7, 0.8], cloud: [1, 0.97, 0.93], clouds: 0.5, opacity: 0.85 },
    ambient: { sky: 0xa6cbf0, ground: 0x3f6670, intensity: 0.75 },
    fog: { colour: [0.42, 0.57, 0.67], density: 0.00055 },
    exposure: 1.02,
    dust: [0.42, 0.45, 0.45],
  },
  ice: {
    sun: { yaw: 0.4, pitch: 0.42, colour: 0xfff0dc, intensity: 3.1 },
    sky: { zenith: [0.012, 0.024, 0.06], horizon: [0.3, 0.42, 0.55], cloud: [0.7, 0.8, 0.95], clouds: 0.25, opacity: 0.3 },
    ambient: { sky: 0x9cc0ea, ground: 0x7d93ad, intensity: 0.55 },
    fog: { colour: [0.32, 0.43, 0.55], density: 0.0007 },
    exposure: 0.85,
    dust: [0.55, 0.62, 0.7],
  },
};
