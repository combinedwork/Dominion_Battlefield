import { TILE_H, TILE_W, TILE_Z } from '../../core/iso';
import { hash2 } from '../../core/noise';
import { normal } from './Model';
import type { Model, P3 } from './Model';

/** Texture pixels per world pixel; sprites are displayed at 1 / TEXTURE_SCALE so they stay sharp on Retina. */
export const TEXTURE_SCALE = 2;
const SUPERSAMPLE = 2;

const LIGHT: P3 = (() => {
  const l = Math.hypot(0.35, 0.6, 0.85);
  return [-0.35 / l, 0.6 / l, 0.85 / l];
})();
const VIEW: P3 = [0.612, 0.612, 0.5];

export interface RenderOptions {
  /** Output size in texture pixels. */
  width: number;
  height: number;
  /** Where the model origin lands, in texture pixels. */
  originX: number;
  originY: number;
  heading?: number;
  shadow?: boolean;
}

/** Scratch buffers shared by every bake and grown on demand. */
let colour = new Float32Array(0);
let depth = new Float32Array(0);
let faceId = new Int32Array(0);
let glowMask = new Float32Array(0);

function newCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: false })!];
}

/** Renders a model with a z-buffer, edge highlights, a cast shadow and bloom, onto `out` at (dx, dy). */
export function renderModel(out: CanvasRenderingContext2D, dx: number, dy: number, model: Model, o: RenderOptions): void {
  const W = o.width * SUPERSAMPLE;
  const H = o.height * SUPERSAMPLE;
  const n = W * H;
  if (colour.length < n * 3) {
    colour = new Float32Array(n * 3);
    depth = new Float32Array(n);
    faceId = new Int32Array(n);
    glowMask = new Float32Array(n);
  }
  depth.fill(-Infinity, 0, n);
  faceId.fill(0, 0, n);
  glowMask.fill(0, 0, n);

  const S = TEXTURE_SCALE * SUPERSAMPLE;
  const ox = o.originX * SUPERSAMPLE;
  const oy = o.originY * SUPERSAMPLE;
  const cos = Math.cos(o.heading ?? 0);
  const sin = Math.sin(o.heading ?? 0);
  const shadowPolys: [number, number][][] = [];
  let maxZ = 0.01;
  for (const f of model.faces) for (const v of f.verts) maxZ = Math.max(maxZ, v[2]);

  let hasGlow = false;
  model.faces.forEach((face, index) => {
    const verts = face.verts.map(([x, y, z]) => [x * cos - y * sin, x * sin + y * cos, z] as P3);
    if (o.shadow !== false) {
      shadowPolys.push(verts.map(([x, y, z]) => {
        const gx = x + z * 0.41;
        const gy = y - z * 0.41;
        return [(ox + ((gx - gy) * TILE_W * S) / 2) / SUPERSAMPLE, (oy + ((gx + gy) * TILE_H * S) / 2) / SUPERSAMPLE];
      }));
    }
    const nrm = normal(verts);
    if (nrm[0] * VIEW[0] + nrm[1] * VIEW[1] + nrm[2] * VIEW[2] <= 0.001) return;
    const lambert = Math.max(0, nrm[0] * LIGHT[0] + nrm[1] * LIGHT[1] + nrm[2] * LIGHT[2]);
    const lit = 0.34 + 0.95 * lambert;
    if (face.glow > 0) hasGlow = true;
    // Project: x, y in pixels; d grows towards the viewer; z kept for height shading.
    const pts = verts.map(([x, y, z]) => [
      ox + ((x - y) * TILE_W * S) / 2,
      oy + ((x + y) * TILE_H * S) / 2 - z * TILE_Z * S,
      (x + y) * 0.612 + z * 0.5,
      z,
    ]);
    for (let i = 1; i < pts.length - 1; i++) {
      fillTriangle(pts[0], pts[i], pts[i + 1], W, H, index + 1, face.colour, lit, face.glow, maxZ);
    }
  });

  // Resolve supersamples, brightening creases so panels read as bevelled metal.
  const img = out.createImageData(o.width, o.height);
  const glowImg = hasGlow ? out.createImageData(o.width, o.height) : null;
  for (let y = 0; y < o.height; y++) {
    for (let x = 0; x < o.width; x++) {
      let r = 0, g = 0, b = 0, a = 0, e = 0;
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const i = (y * SUPERSAMPLE + sy) * W + x * SUPERSAMPLE + sx;
          const id = faceId[i];
          if (!id) continue;
          let k = 1;
          if (!glowMask[i]) {
            for (const j of [i + 1, i + W]) {
              if (j >= n || faceId[j] === id) continue;
              const step = depth[i] - (faceId[j] ? depth[j] : -9);
              k = Math.max(k * (step < -0.05 ? 0.72 : 1), step > -0.05 ? 1.28 : 0);
            }
          }
          r += colour[i * 3] * k;
          g += colour[i * 3 + 1] * k;
          b += colour[i * 3 + 2] * k;
          e += glowMask[i];
          a++;
        }
      }
      if (!a) continue;
      const p = (y * o.width + x) * 4;
      const grain = (hash2(x, y, 3) - 0.5) * 7;
      img.data[p] = r / a + grain;
      img.data[p + 1] = g / a + grain;
      img.data[p + 2] = b / a + grain;
      img.data[p + 3] = (a / (SUPERSAMPLE * SUPERSAMPLE)) * 255;
      if (glowImg && e) {
        glowImg.data[p] = r / a;
        glowImg.data[p + 1] = g / a;
        glowImg.data[p + 2] = b / a;
        glowImg.data[p + 3] = (e / (SUPERSAMPLE * SUPERSAMPLE)) * 255;
      }
    }
  }

  if (shadowPolys.length) {
    const [sc, sctx] = newCanvas(o.width, o.height);
    for (const poly of shadowPolys) {
      sctx.beginPath();
      poly.forEach(([x, y], i) => (i ? sctx.lineTo(x, y) : sctx.moveTo(x, y)));
      sctx.closePath();
      sctx.fill();
    }
    out.globalAlpha = 0.42;
    drawSoft(out, sc, dx, dy, 3);
    out.globalAlpha = 1;
  }
  const [body, bctx] = newCanvas(o.width, o.height);
  bctx.putImageData(img, 0, 0);
  out.drawImage(body, dx, dy);
  if (glowImg) {
    const [gc, gctx] = newCanvas(o.width, o.height);
    gctx.putImageData(glowImg, 0, 0);
    out.globalCompositeOperation = 'lighter';
    out.globalAlpha = 0.9;
    drawSoft(out, gc, dx, dy, 5);
    out.globalAlpha = 0.7;
    drawSoft(out, gc, dx, dy, 14);
    out.globalAlpha = 1;
    out.globalCompositeOperation = 'source-over';
  }
}

/** Cheap blur by down- and up-scaling; canvas filters are not available in Safari. */
function drawSoft(out: CanvasRenderingContext2D, src: HTMLCanvasElement, dx: number, dy: number, factor: number): void {
  const w = Math.max(1, Math.round(src.width / factor));
  const h = Math.max(1, Math.round(src.height / factor));
  const [small, ctx] = newCanvas(w, h);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, w, h);
  out.imageSmoothingQuality = 'high';
  out.drawImage(small, 0, 0, w, h, dx, dy, src.width, src.height);
}

function fillTriangle(
  a: number[], b: number[], c: number[], W: number, H: number,
  id: number, col: number[], lit: number, glow: number, maxZ: number,
): void {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (Math.abs(area) < 1e-6) return;
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
  const x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
  const y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
  for (let y = y0; y <= y1; y++) {
    const py = y + 0.5;
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const d = w0 * a[2] + w1 * b[2] + w2 * c[2];
      const i = y * W + x;
      if (d <= depth[i]) continue;
      depth[i] = d;
      faceId[i] = id;
      glowMask[i] = glow;
      const z = w0 * a[3] + w1 * b[3] + w2 * c[3];
      // Darker towards the ground stands in for ambient occlusion.
      const shade = lit * (0.72 + 0.28 * Math.min(1, z / maxZ)) * (1 - glow) + glow * 1.15;
      colour[i * 3] = col[0] * shade;
      colour[i * 3 + 1] = col[1] * shade;
      colour[i * 3 + 2] = col[2] * shade;
    }
  }
}
