# Amberwing — Island Circuit

[![make.fun bounty](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Oksidasi13/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Oksidasi13/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete flight game in the browser: one low-wing trainer, one island with
a harbor town, a lighthouse, two airstrips and a river canyon, and four ways
to fly her. Built for the make.fun "best flight game" bounty — plain static
files under `game/`, no build step, no network requests, no libraries.

## Sorties

- **Island Circuit** — thread eight golden rings around the island, then land
  at Amber Field for the bonus.
- **Mail Run** — take off from Amber Field, deliver to North Strip, return.
  Both landings are judged on touchdown quality; fuel matters.
- **Canyon Dash** — seven low gates down the river valley. Lower is richer.
- **Free Flight** — the whole island and the evening to yourself.

The flight model rewards throttle and turn discipline: lift and stall, banked
coordinated turns, gear and flap drag, fuel burn, airframe damage, ground
roll, judged landings and ditching. Chase view carries a full HUD (heading,
speed and altitude tapes, pitch ladder, flight-path marker); cockpit view
has a lit six-pack, throttle quadrant and warning lamps. Engine, wind and
chimes are synthesised in WebAudio — no audio files.

## Controls

| Keys | Action |
| --- | --- |
| S / ↓ pull, W / ↑ push | pitch (stick convention) |
| A D / ← → | bank |
| Q / E | rudder, taxi steering |
| Shift / Ctrl, mouse wheel | throttle |
| Mouse drag | fly the stick |
| G / F / B | gear · flaps · brakes |
| C | chase ⇄ cockpit camera |
| R / P / M / Esc / H | restart · pause · mute · menu · help |

## Run it

Serve `game/` with any static HTTP server and open `index.html` in desktop
Chrome. Photo setups live at `index.html?shot=1` … `?shot=4`.

Hand in with Node 22: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`.

## Layout

- `game/js/terrain.js` — seeded island heightfield, airstrips, surface colour
- `game/js/sky.js` — time of day, sun, cloud field
- `game/js/render3d.js` — software 3D: island mesh, sea, runways, rings, town
- `game/js/plane.js` — flight model and aircraft mesh
- `game/js/hud.js` — HUD tapes and cockpit instruments
- `game/js/missions.js` — sorties, objectives, scoring
- `game/js/input.js`, `game/js/audio.js`, `game/js/screens.js`, `game/js/scenes.js`
- `game/js/boot.js` — game loop, cameras, render pipeline
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged

MIT licensed; see `LICENSE`.
