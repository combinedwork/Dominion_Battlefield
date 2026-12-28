/**
 * Isometric projection. The simulation works in continuous tile coordinates
 * (tile (3,4) spans 3..4 by 4..5); only rendering and input deal in pixels.
 */
export const TILE_W = 96;
export const TILE_H = 48;
/** Pixels per unit of height for a true 2:1 dimetric projection. */
export const TILE_Z = 58.8;

export interface Vec {
  x: number;
  y: number;
}

export const toScreen = (x: number, y: number): Vec => ({
  x: (x - y) * (TILE_W / 2),
  y: (x + y) * (TILE_H / 2),
});

export const toTile = (sx: number, sy: number): Vec => ({
  x: sx / TILE_W + sy / TILE_H,
  y: sy / TILE_H - sx / TILE_W,
});
