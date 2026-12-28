import { describe, expect, it } from 'vitest';
import { generateMap } from '../src/sim/GameMap';
import { Pathfinder } from '../src/sim/Pathfinder';
import { toScreen, toTile } from '../src/core/iso';

describe('isometric projection', () => {
  it('round-trips', () => {
    const s = toScreen(12.25, 40.5);
    expect(toTile(s.x, s.y)).toEqual({ x: 12.25, y: 40.5 });
  });
});

describe('map generation', () => {
  it('connects both bases and every deposit on any seed', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const { map, playerBase, enemyBase } = generateMap(64, seed);
      const paths = new Pathfinder(map);
      const reaches = (x: number, y: number): boolean => {
        const p = paths.find({ x: playerBase.x + 0.5, y: playerBase.y + 0.5 }, { x, y });
        const end = p[p.length - 1];
        return !!end && Math.hypot(end.x - x, end.y - y) < 0.1;
      };
      expect(reaches(enemyBase.x + 0.5, enemyBase.y + 0.5), `seed ${seed}`).toBe(true);
      let deposits = 0;
      map.crystals.forEach((c, i) => {
        if (c <= 0) return;
        deposits++;
        expect(reaches((i % 64) + 0.5, Math.floor(i / 64) + 0.5), `seed ${seed} deposit ${i}`).toBe(true);
      });
      expect(deposits).toBeGreaterThan(40);
    }
  });
});
