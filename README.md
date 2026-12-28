# Project Dominion

An original science-fiction real-time strategy game for the browser, fought on the ground. Harvest crystal
for money, build a base, raise an army and take a battlefield 1.3 km across. **The Cinder War** is a story
campaign of eleven missions on three worlds: green Aurelia, volcanic Cinder and frozen Hale, one of them on the
open sea and one on the sea floor under Hale's ice. **Open battle** puts two bases and about two hundred units on one
field from the first minute. **Sea battle** does the same with warships among islands, and **Underwater battle** with submarines. There is no multiplayer yet.

- **Soldiers**: rifle squads, rocket squads that can also hit aircraft, and medics who heal the squads around them.
- **Aircraft**: jets and bombers fly from an airfield with four pads, attack, and return to rearm. Flak guns,
  rocket squads and jets can shoot aircraft down.
- **Submarines**: scout, attack and missile submarines, built in a dock. They fight in sea and underwater battles.
- **Warships**: patrol boats, destroyers, missile cruisers and battleships, built in a shipyard. Guns cannot hit
  submarines, so destroyers hunt them with depth charges.

Built with TypeScript, Vite, Three.js (WebGL 2) and React. Every model, texture,
landscape, sound and note of music is generated in code; there are no external assets.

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
| Double-click | Select every unit of that kind in view |
| Right-click | Move, attack, harvest, or set where a factory's units gather |
| `T` then click | Attack-move: fight everything on the way |
| `X` | Stop |
| `B` | Buy 500 rounds of ammunition for $300 |
| `G`, `J` | Select the whole army, select all aircraft |
| `Shift` + `1`-`9`, then `1`-`9` | Save a group, select it (again to go to it) |
| `W` `A` `S` `D`, arrows, middle-drag | Pan |
| Scroll or pinch | Zoom |
| Right-drag, Option-drag, `Q` `E` | Rotate |
| `F`, `Space` | Go to the selection, go to the last alert |
| Map: click, right-click | Look there, send the selection there |
| Build panel: click, Shift-click, right-click | Queue one, queue five, cancel one |
| `P`, `H`, `M`, `Esc` | Pause, hide the HUD, mute, cancel or clear selection |

## Difficulty

Easy, Normal, Hard and Brutal, chosen on the main menu, in a briefing or after a battle. The level sets how many enemies
hold the field, how big and frequent their raids are, how hard they hit, and your starting credits and ammunition.
Enemies never get extra health. The mission list shows the hardest level you have won each mission on. The numbers are
in `src/config/difficulty.ts`.

## Money and ammunition

- **Harvesting pays.** Each full load of crystal brings in $400, shown as it is unloaded. The panel on the right shows
  your credits and what you earned in the last minute.
- **Shooting uses ammunition** from one shared stock. Press `B` or the button to buy more. With none left, your units
  still fire, but three times slower.
- **Other ways to earn:** bounties for everything you destroy, supply crates hidden on the field, ammunition in the
  wrecks of enemy vehicles, and side jobs that pay both credits and rounds.

## Architecture

```
src/
  config/   Balance: every unit, building, weapon and rule.
  sim/      Simulation: map, paths, economy, production, combat, missions. No rendering or DOM code.
  story/    The campaign: briefings, forces, objectives, radio. Data only.
  app/      GameClient (screens, selection, orders, clock), saved progress and camera direction.
  scene/    Three.js: terrain, sky, models, effects, overlays, camera, picking.
  audio/    Synthesised effects, the score and the mixer.
  input/    Mouse, trackpad and keyboard.
  ui/       React HUD and map.
  core/     Shared maths, noise and events.
tests/
```

- The simulation runs in fixed 30 Hz steps with no randomness of its own. The renderer only reads it and
  interpolates. That is the base lockstep or server-authoritative multiplayer would need.
- All player orders go through `sim/commands.ts`, the single path that networking would later replicate.
- Groups share one search outwards from their goal, so ordering a hundred units costs about as much as one.
- To add a mission, append an entry to `story/campaign.ts`. The tests play every mission to check it can be won.
- At sea the open ground is water and rock is islands, so ships use the same movement and paths as tanks.
- Height is only for looks: the rules see a flat grid of tiles where rock and water are impassable.
- Aircraft ignore the grid and live in `sim/systems/flight.ts`: take off, attack run, return to a pad, rearm.
- Units and buildings are instanced per kind, so army size barely affects draw calls.
- The score in `audio/score.ts` is data, written a bar at a time from the current mood and how fierce the
  fighting is. Browsers only allow sound after the first click or key press.
- Fog of war lives in `sim/Vision.ts`, one per side, and binds both: nobody can target what their side does not
  see. Structures are remembered once found. The scene, map, sound and clicks all ask `GameClient.knows`.
- Quality "Auto" caps rendering at 1.5x pixel density and lowers it if the frame rate drops.

An earlier version was fought between fleets in space. It is in the git history, up to commit `372c9ae`.
