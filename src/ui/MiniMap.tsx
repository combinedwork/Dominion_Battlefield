import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import type { GameClient } from '../app/GameClient';
import { PLAYER } from '../config/definitions';
import type { Vec } from '../core/vec';
import { Terrain } from '../sim/GameMap';
import type { Biome } from '../sim/GameMap';
import type { World } from '../sim/World';

const SIZE = 248;
type Rgb = [number, number, number];
/** Ground, rock, water and base concrete. */
const TONES: Record<Biome, Record<number, Rgb>> = {
  green: { [Terrain.Ground]: [92, 98, 58], [Terrain.Rock]: [38, 50, 34], [Terrain.Water]: [22, 58, 70], [Terrain.Plate]: [112, 114, 112] },
  ash: { [Terrain.Ground]: [78, 66, 62], [Terrain.Rock]: [32, 27, 27], [Terrain.Water]: [168, 62, 20], [Terrain.Plate]: [112, 110, 108] },
  sea: { [Terrain.Ground]: [26, 74, 98], [Terrain.Rock]: [104, 112, 66], [Terrain.Water]: [26, 74, 98], [Terrain.Plate]: [112, 114, 112] },
  deep: { [Terrain.Ground]: [38, 92, 104], [Terrain.Rock]: [12, 38, 50], [Terrain.Water]: [6, 20, 32], [Terrain.Plate]: [92, 112, 116] },
  ice: { [Terrain.Ground]: [148, 166, 182], [Terrain.Rock]: [62, 76, 94], [Terrain.Water]: [72, 118, 148], [Terrain.Plate]: [118, 122, 126] },
};

/** Land nobody has looked at yet. */
const UNKNOWN: Rgb = [11, 14, 18];

/** The land and what is left of its crystal, one pixel per tile, as far as the player knows it. */
function paintLand(client: GameClient, canvas: HTMLCanvasElement): void {
  const { map, mission, vision } = client.world;
  const { explored, visible } = vision[PLAYER];
  const { fogged } = client;
  canvas.width = canvas.height = map.size;
  const g = canvas.getContext('2d')!;
  const image = g.createImageData(map.size, map.size);
  map.terrain.forEach((t, i) => {
    const known = !fogged || explored[i];
    const light = fogged && known && !visible[i] ? 0.5 : 1;
    const [r, gr, b] = !known ? UNKNOWN : map.crystals[i] > 0 ? [64, 224, 187] : TONES[mission.biome][t];
    image.data.set([r * light, gr * light, b * light, 255], i * 4);
  });
  g.putImageData(image, 0, 0);
}

/** Map of the whole field. Click to look, right-click to send units. */
export function MiniMap({ client }: { client: GameClient }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = canvas.height = SIZE * ratio;
    const g = canvas.getContext('2d')!;
    const land = document.createElement('canvas');
    let painted = -Infinity;
    let fogged = false;
    let world: World | null = null;
    let handle = 0;
    const draw = (): void => {
      handle = requestAnimationFrame(draw);
      if (client.world !== world || client.world.time > painted + 0.25 || client.fogged !== fogged) {
        world = client.world;
        painted = world.time;
        fogged = client.fogged;
        paintLand(client, land);
      }
      const k = SIZE / world.map.size;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.drawImage(land, 0, 0, SIZE, SIZE);
      for (const e of world.entities.values()) {
        if (!client.knows(e)) continue;
        g.fillStyle = e.owner === PLAYER ? '#6cd0ff' : '#ff5a3a';
        if (e.type === 'building') g.fillRect(e.tx * k, e.ty * k, e.def.w * k, e.def.h * k);
        else {
          const s = ['colossus', 'crawler', 'kraken', 'leviathan'].includes(e.kind) ? 6 : e.def.ship ? 3.4 : 2.6;
          g.fillRect(e.x * k - s / 2, e.y * k - s / 2, s, s);
        }
      }
      const pulse = (p: Vec, colour: string, period: number): void => {
        const t = (performance.now() % period) / period;
        g.strokeStyle = colour;
        g.globalAlpha = 1 - t;
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(p.x * k, p.y * k, 4 + t * 13, 0, Math.PI * 2);
        g.stroke();
        g.globalAlpha = 1;
      };
      for (const c of world.supply.crates) {
        if (!client.reveals(c)) continue;
        g.fillStyle = c.money ? '#ffd166' : '#8fe08a';
        g.fillRect(c.x * k - 1.5, c.y * k - 1.5, 3, 3);
      }
      const errand = world.supply.job?.place;
      if (errand && world.status === 'playing') pulse(errand, '#8fe08a', 1900);
      const goal = world.runner.goal();
      if (goal && world.status === 'playing') pulse(goal, '#ffb04a', 1600);
      if (client.alarm && world.time - client.alarm.time < 6) pulse(client.alarm, '#ff5a3a', 700);
      if (client.view.length) {
        g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        g.lineWidth = 1;
        g.beginPath();
        for (const p of client.view) g.lineTo(p.x * k, p.y * k);
        g.closePath();
        g.stroke();
      }
    };
    draw();
    return () => cancelAnimationFrame(handle);
  }, [client]);

  const at = (e: PointerEvent<HTMLCanvasElement>): Vec => {
    const box = e.currentTarget.getBoundingClientRect();
    const { size } = client.world.map;
    return { x: ((e.clientX - box.left) / box.width) * size, y: ((e.clientY - box.top) / box.height) * size };
  };
  return (
    <canvas
      ref={ref}
      className="panel minimap"
      role="img"
      aria-label="Map of the battlefield. Click to move the view, right-click to send the selection."
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (e.button === 2 || (e.button === 0 && e.ctrlKey)) {
          // As on the field, it first gets out of placing or aiming.
          if (client.mode.type !== 'normal') client.set('mode', { type: 'normal' });
          else client.order(at(e));
        } else if (client.mode.type === 'attackMove') client.order(at(e));
        else {
          e.currentTarget.setPointerCapture(e.pointerId);
          client.events.emit('focus', at(e));
        }
      }}
      onPointerMove={(e) => e.buttons === 1 && e.currentTarget.hasPointerCapture(e.pointerId) && client.events.emit('focus', at(e))}
    />
  );
}
