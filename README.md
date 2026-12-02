# MERIDIAN DRIFT — Sunset Coast Rally

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/phothan26/makefun-racing-game/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/phothan26/makefun-racing-game/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

A 2D top-down sunset coastal rally for the [make.fun racing game bounty](https://make.fun/bounty/best-racing-game-20261202-2000). You drive the golden Aurelia GT against five rivals over 3 laps of the winding cliffside circuit of Cala Meridian: a long seaside straight, a tight hairpin above the harbour, a sweeping S-bend through the pine grove, and a downhill run to the chequered finish line — while the sun sets over the sea.

Everything is drawn procedurally on canvas (no image assets, no network, no libraries): amber dusk light on teal water, dark asphalt with red-white kerbs, pine silhouettes, long shadows and headlight glow. All sounds are synthesised with WebAudio.

## How to play

- **Race 3 laps** against five rivals with distinct cars, colours and skill. Your place (P1/6 … P6/6) and the gap to the car ahead are always on screen.
- **Brake early for the corners**: the hairpin and the S-bend punish late braking with a wide line onto the dusty verge, which slows you down. The racing line is fastest.
- **Checkpoints** around the circuit stop shortcutting — a lap only counts after every checkpoint is passed in order, then crossing the chequered line.
- **Off-track** (grass and sand) slows the car and kicks up dust; **hitting a barrier** bounces the car and scrubs speed.
- **Space is the handbrake**: drift round the hairpin with tyre smoke and skid marks.
- The field stays close all race: rivals brake for corners and rubber-band gently, so the fight never strings out.
- **Countdown start**: three red lights, then green. Best lap and last lap are shown throughout; the results screen at the finish shows your final place, total time and best lap.

## Controls

- **↑ / W** — accelerate · **↓ / S** — brake / reverse · **← → / A D** — steer
- **Space** — handbrake (drift)
- **P** — pause · **M** — mute · **R** — restart
- Mouse: the pause, restart and mute buttons (top-right) and the Race Again button on the results screen.

## Running it

Serve `game/` with any static server — for example `node serve.ts`, then open http://localhost:8080. It plays offline in a desktop browser with no network requests.
