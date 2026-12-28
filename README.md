# Project Dominion

An original space real-time strategy game for the browser. Three Union fleets hold a living star system
against three Ascendancy battlegroups, on a front more than 4,000 units wide with 45 ships and over 800
fighters. There is no economy, research, construction or multiplayer yet.

Built with TypeScript, Vite, Three.js (WebGL 2) and React. Every model, texture and planet is
generated in code at startup; there are no external art assets.

## Run it

Needs [Node.js](https://nodejs.org) 22.12 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:5173 in Chrome, Safari or Edge.

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm test` | Run the simulation tests |

## Controls

| Input | Action |
| --- | --- |
| Click, Shift-click, drag | Select one, add or remove, box select |
| Double-click or `F` | Focus the camera on an object |
| Scroll or pinch | Zoom, from one fighter to the whole system |
| Right-drag, Option-drag, `Q` `E` | Rotate |
| `W` `A` `S` `D`, arrows, middle-drag | Pan |
| Right-click | Move there, or attack a hostile |
| `G`, `X` | Select every ship, hold position |
| `B` | Start the battle |
| `1` `2` `3` `4` | System, fleet, flagship and battlefield views |
| `P`, `H`, `Esc` | Pause, hide the HUD, clear selection |

## Architecture

```
src/
  fleet/    Simulation: ships, wings, navigation, combat, orders. No rendering or DOM code.
  app/      GameClient (selection, pause, clock) and camera direction.
  scene/    Three.js: sky, planets, ships, effects, combat, camera, picking.
  input/    Mouse, trackpad and keyboard.
  ui/       React HUD.
  core/     Shared maths, noise and events.
  sim/, config/   Parked ground-RTS rules (economy, production, combat, commands).
tests/
```

- The simulation is deterministic and runs in fixed 20 Hz steps. The renderer only reads it and
  interpolates. That is the base lockstep or server-authoritative multiplayer would need.
- All player orders go through `fleet/commands.ts`, the single path that networking would later replicate.
- Ship stats, weapons and fleet sizes are data in `fleet/system.ts` and `fleet/scenario.ts`.
- Fighters live in flat arrays and draw as one instanced batch per side, so craft count barely affects draw calls.
- Planet and nebula shaders are baked to cube maps once at startup.
- Quality "Auto" caps rendering at 1.5x pixel density and lowers it if the frame rate drops.

`src/sim` and `src/config` come from the earlier ground version. They are tested but not loaded by the
game; the plan is to reuse their economy and command patterns when gameplay work starts.
