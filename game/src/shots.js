// shots.js — the four staged scenes behind ?shot=start|race|drift|finish.
// Each one plays the real race forward from a fresh world with the
// autopilot driving, for a fixed number of steps, so the frame is what a
// real race looks like and the same seed always gives the same frame. The
// drift scene then takes the wheel by hand for a second at the hairpin, so
// the tyre marks and smoke are real too.

import { RACE } from './config.js';
import { createRace, stepRace } from './physics.js';
import { sampleAt } from './track.js';

const STEP = 1 / 60;

// Drive the race forward until `done(race)` is true, or the step cap is hit.
function simulate(race, keys, done, maxSeconds) {
  const maxSteps = Math.floor(maxSeconds / STEP);
  for (let step = 0; step < maxSteps; step += 1) {
    stepRace(race, keys, STEP);
    if (done(race)) return true;
  }
  return false;
}

// Which way the road turns at the player's nose: -1 left, 1 right.
function turnDirection(race) {
  const car = race.player;
  const look = sampleAt(car.trackDist + 200);
  const want = Math.atan2(look.y - car.y, look.x - car.x);
  let d = want - car.angle;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d >= 0 ? 1 : -1;
}

/**
 * Set the game up for the named shot and return the phase to draw.
 * `game` is the live game object from main.js: { race, phase, ... }.
 * The race is rebuilt fresh from the seed every time, so staging is
 * deterministic.
 */
export function stageShot(name, game) {
  const seed = game.seed;
  if (name === 'race') {
    const race = createRace(seed);
    race.autodrive = true;
    game.race = race;
    game.phase = 'racing';
    // Race until the player is on lap 2, on the seaside straight, flat
    // out — and the pack is close, so the frame shows a fight, not a
    // procession.
    simulate(race, {}, (r) => {
      if (r.player.lap < 1 || r.player.trackDist < 600 || r.player.trackDist > 1900) return false;
      if (Math.hypot(r.player.vx, r.player.vy) <= 540) return false;
      let nearest = Infinity;
      for (const car of r.cars) {
        if (car.isPlayer) continue;
        const gap = Math.abs(car.progress - r.player.progress);
        if (gap < nearest) nearest = gap;
      }
      return nearest < 500;
    }, 240);
    return;
  }
  if (name === 'drift') {
    const race = createRace(seed);
    race.autodrive = true;
    game.race = race;
    game.phase = 'racing';
    // Run to the hairpin: the sharpest bend on the circuit, where the
    // curvature tops 0.002.
    simulate(race, {}, (r) => sampleAt(r.player.trackDist).curvature > 0.002, 240);
    // Now take the wheel: handbrake on, steer into the bend, hold the
    // throttle — a real drift, with real marks and smoke. Short enough
    // that the car is still carrying speed when the frame is taken.
    race.autodrive = false;
    const dir = turnDirection(race);
    const keys = { up: true, down: false, left: dir < 0, right: dir > 0, handbrake: true };
    simulate(race, keys, () => false, 0.7);
    return;
  }
  if (name === 'finish') {
    const race = createRace(seed);
    race.autodrive = true;
    game.race = race;
    // A whole race, to the chequered flag: three laps, then the results.
    simulate(race, {}, (r) => r.finished, 300);
    game.phase = 'finished';
    return;
  }
  // The default: the start. The grid, two red lights, the field waiting.
  const race = createRace(seed);
  game.race = race;
  game.phase = 'countdown';
  race.countdown = 1.35;
  race.lights = 2;
}
