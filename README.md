# Project Dominion

An original space real-time strategy game for the browser. **The Cinder War** is a story campaign of eight
missions fought around three worlds. **System war** puts everything on the field at once: 103 ships and
1,728 fighters at Aurelia, Ossian and Cinder, with fleets jumping between them. There is no economy,
research, construction or multiplayer yet.

Built with TypeScript, Vite, Three.js (WebGL 2) and React. Every model, texture,
planet, sound and note of music is generated in code; there are no external assets.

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
| Right-click | Move there, attack a hostile, or jump to a planet |
| `G`, `X` | Select every ship, hold position |
| `B` | Start the battle (system war) |
| `1` `2` `3` `4` | System, fleet, flagship and next battle |
| `P`, `H`, `M`, `Esc` | Pause, hide the HUD, mute, clear selection |

## Architecture

```
src/
  fleet/    Simulation: ships, wings, navigation, combat, orders. No rendering or DOM code.
  story/    The campaign: briefings, forces, objectives, radio. Data only.
  app/      GameClient (screens, selection, clock), saved progress and camera direction.
  scene/    Three.js: sky, planets, ships, effects, combat, camera, picking.
  audio/    Synthesised effects, the score and the mixer.
  input/    Mouse, trackpad and keyboard.
  ui/       React HUD.
  core/     Shared maths, noise and events.
  sim/, config/   Parked ground-RTS rules (economy, production, combat, commands).
tests/
```

- The simulation is deterministic and runs in fixed 20 Hz steps. The renderer only reads it and
  interpolates. That is the base lockstep or server-authoritative multiplayer would need.
- All player orders go through `fleet/commands.ts`, the single path that networking would later replicate.
- Ship stats and weapons are data in `fleet/system.ts`; fleets are in `fleet/scenario.ts`.
- To add a mission, append an entry to `story/campaign.ts`. The tests play every mission to check it can be won.
- Fighters, effects and small ships are only drawn near the camera, so cost follows the battle in view.
- Fighters live in flat arrays and draw as one instanced batch per side, so craft count barely affects draw calls.
- The score in `audio/score.ts` is data, written a bar at a time from the current mood and how fierce the
  fighting is. Browsers only allow sound after the first click or key press.
- Planet and nebula shaders are baked to cube maps once at startup.
- Quality "Auto" caps rendering at 1.5x pixel density and lowers it if the frame rate drops.

`src/sim` and `src/config` come from the earlier ground version. They are tested but not loaded by the
game; the plan is to reuse their economy and command patterns when gameplay work starts.
