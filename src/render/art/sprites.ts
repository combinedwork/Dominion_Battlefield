import Phaser from 'phaser';
import { BUILDINGS, UNITS } from '../../config/definitions';
import type { BuildingKind, UnitKind } from '../../config/definitions';
import { TILE_H, TILE_Z } from '../../core/iso';
import type { Model } from './Model';
import { buildingArt, crystalModel, rockModel, unitArt } from './models';
import { renderModel, TEXTURE_SCALE } from './rasterize';

export const HEADINGS = 32;
export const UNIT_FRAME = 256;
export const PROP_FRAME = 256;
export const ROCK_VARIANTS = 8;
export const CRYSTAL_VARIANTS = 4;
/** Ground anchor inside unit frames (fraction of the frame height). */
export const UNIT_ORIGIN_Y = 0.6;
export const PROP_ORIGIN_Y = 0.7;

export interface BuildingSprite {
  size: number;
  originY: number;
  /** Height of the model in world pixels above its centre, for bars and picking. */
  top: number;
}
export const buildingSprites = new Map<BuildingKind, BuildingSprite>();
/** Turret mount height in world pixels. */
export const turretLift = new Map<UnitKind | BuildingKind, number>();

export const headingFrame = (angle: number): number =>
  ((Math.round((angle / (Math.PI * 2)) * HEADINGS) % HEADINGS) + HEADINGS) % HEADINGS;

export type BakeStep = (textures: Phaser.Textures.TextureManager) => void;

function rotationSheet(textures: Phaser.Textures.TextureManager, key: string, model: Model, shadow: boolean): void {
  const cols = 8;
  const F = UNIT_FRAME;
  const tex = textures.createCanvas(key, cols * F, (HEADINGS / cols) * F)!;
  for (let i = 0; i < HEADINGS; i++) {
    const x = (i % cols) * F;
    const y = Math.floor(i / cols) * F;
    renderModel(tex.context, x, y, model, {
      width: F, height: F, originX: F / 2, originY: F * UNIT_ORIGIN_Y, heading: (i / HEADINGS) * Math.PI * 2, shadow,
    });
    tex.add(i, 0, x, y, F, F);
  }
  tex.refresh();
}

function strip(textures: Phaser.Textures.TextureManager, key: string, count: number, make: (i: number) => Model): void {
  const F = PROP_FRAME;
  const tex = textures.createCanvas(key, F * count, F)!;
  for (let i = 0; i < count; i++) {
    renderModel(tex.context, i * F, 0, make(i), { width: F, height: F, originX: F / 2, originY: F * PROP_ORIGIN_Y });
    tex.add(i, 0, i * F, 0, F, F);
  }
  tex.refresh();
}

function building(textures: Phaser.Textures.TextureManager, kind: BuildingKind): void {
  const def = BUILDINGS[kind];
  const art = buildingArt(kind);
  const large = def.w > 1;
  const size = large ? 1024 : 256;
  const originY = large ? 0.66 : 0.68;
  const tex = textures.createCanvas(`b-${kind}`, size, size)!;
  renderModel(tex.context, 0, 0, art.base, { width: size, height: size, originX: size / 2, originY: size * originY });
  tex.refresh();
  let maxZ = 0;
  for (const f of art.base.faces) for (const v of f.verts) maxZ = Math.max(maxZ, v[2]);
  if (art.turret) {
    rotationSheet(textures, `b-${kind}-turret`, art.turret, false);
    turretLift.set(kind, art.turretZ * TILE_Z);
    maxZ += 0.25;
  }
  buildingSprites.set(kind, { size, originY, top: maxZ * TILE_Z + (large ? TILE_H / 2 : 0) });
}

/** One closure per texture so the loader can yield to the browser between them. */
export function bakeSteps(): BakeStep[] {
  const steps: BakeStep[] = [];
  for (const kind of Object.keys(UNITS) as UnitKind[]) {
    const art = unitArt(kind);
    steps.push((t) => rotationSheet(t, `u-${kind}`, art.hull, true));
    if (art.turret) {
      const turret = art.turret;
      turretLift.set(kind, art.turretZ * TILE_Z);
      steps.push((t) => rotationSheet(t, `u-${kind}-turret`, turret, false));
    }
  }
  for (const kind of Object.keys(BUILDINGS) as BuildingKind[]) steps.push((t) => building(t, kind));
  steps.push((t) => strip(t, 'rocks', ROCK_VARIANTS, rockModel));
  steps.push((t) => strip(t, 'crystals', CRYSTAL_VARIANTS, crystalModel));
  steps.push(effects);
  return steps;
}

function effects(textures: Phaser.Textures.TextureManager): void {
  const radial = (key: string, size: number, stops: [number, string][]): void => {
    const tex = textures.createCanvas(key, size, size)!;
    const g = tex.context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    for (const [p, c] of stops) g.addColorStop(p, c);
    tex.context.fillStyle = g;
    tex.context.fillRect(0, 0, size, size);
    tex.refresh();
  };
  radial('fx-glow', 128, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,.55)'], [1, 'rgba(255,255,255,0)']]);
  radial('fx-spark', 32, [[0, 'rgba(255,255,255,1)'], [0.4, 'rgba(255,255,255,.8)'], [1, 'rgba(255,255,255,0)']]);
  radial('fx-smoke', 64, [[0, 'rgba(255,255,255,.55)'], [0.6, 'rgba(255,255,255,.25)'], [1, 'rgba(255,255,255,0)']]);
  radial('fx-ring', 128, [[0, 'rgba(255,255,255,0)'], [0.72, 'rgba(255,255,255,0)'], [0.86, 'rgba(255,255,255,.9)'], [1, 'rgba(255,255,255,0)']]);
  radial('fx-scorch', 128, [[0, 'rgba(6,5,8,.85)'], [0.45, 'rgba(8,7,10,.55)'], [1, 'rgba(8,7,10,0)']]);
  const bolt = textures.createCanvas('fx-bolt', 64, 16)!;
  const g = bolt.context.createLinearGradient(0, 0, 64, 0);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.8, 'rgba(255,255,255,1)');
  bolt.context.fillStyle = g;
  bolt.context.beginPath();
  bolt.context.ellipse(34, 8, 28, 4, 0, 0, Math.PI * 2);
  bolt.context.fill();
  bolt.refresh();
}

/** Renders a cropped portrait of a unit or building for HUD cards. */
export function portrait(kind: UnitKind | BuildingKind, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const full = document.createElement('canvas');
  const isUnit = kind in UNITS;
  const large = !isUnit && BUILDINGS[kind as BuildingKind].w > 1;
  full.width = full.height = large ? 1024 : 256;
  const ctx = full.getContext('2d', { willReadFrequently: true })!;
  const art = isUnit ? { ...unitArt(kind as UnitKind), base: unitArt(kind as UnitKind).hull } : buildingArt(kind as BuildingKind);
  const heading = isUnit || !large ? 0.35 : 0;
  const at = { width: full.width, height: full.height, originX: full.width / 2, originY: full.height * 0.66, heading };
  renderModel(ctx, 0, 0, art.base, at);
  if (art.turret) renderModel(ctx, 0, 0, art.turret, { ...at, originY: at.originY - art.turretZ * TILE_Z * TEXTURE_SCALE, shadow: false });

  // Fit the solid pixels, ignoring faint shadow and glow.
  const { data } = ctx.getImageData(0, 0, full.width, full.height);
  let x0 = full.width, y0 = full.height, x1 = 0, y1 = 0;
  for (let y = 0; y < full.height; y++) {
    for (let x = 0; x < full.width; x++) {
      if (data[(y * full.width + x) * 4 + 3] < 200) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  }
  const scale = Math.min((width * 0.92) / (x1 - x0), (height * 0.92) / (y1 - y0));
  const out = canvas.getContext('2d')!;
  out.imageSmoothingQuality = 'high';
  out.translate(width / 2, height / 2);
  out.scale(scale, scale);
  out.drawImage(full, -(x0 + x1) / 2, -(y0 + y1) / 2);
  return canvas;
}
