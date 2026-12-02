// physics.js — the cars, the race, and the rules. Each car is a position, a
// heading and a velocity vector; the engine pushes along the heading, the
// tyres scrub off sideways slide (less of it on the handbrake, so the car
// drifts), the verge drags, and the barrier bounces. The AI drivers chase a
// point up the racing line, brake for the corners they can see, and stay
// close to the player with a little rubber-banding so the field never
// strings out. Laps count only after every checkpoint is passed in order.

import { DRIVERS, PHYSICS, RACE, TRACK } from './config.js';
import { CHECKPOINTS, TRACK_LENGTH, angleDiff, maxCurvatureAhead, nearestOnTrack, sampleAt } from './track.js';
import { makeRng, range } from './random.js';

const STEP = 1 / 60;
const CAR_HALF = PHYSICS.carLength / 2;

// How far ahead, in world units, each driver looks when choosing a speed:
// far enough to brake for the hairpin from flat out.
const BRAKE_LOOKAHEAD = 650;

export function createCar(driver, index) {
  return {
    index,
    driver,
    name: driver.name,
    isPlayer: driver.player,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    // Distance round the lap, and which lap (0-based) the car is on.
    trackDist: 0,
    trackIndex: 0,
    lateral: 0,
    lap: 0,
    nextCheckpoint: 0,
    finished: false,
    finishTime: 0,
    // Best and last lap times, in seconds; null until a lap is done.
    bestLap: null,
    lastLap: null,
    lapStartTime: 0,
    // The last few seconds of progress, for the rubber-band and the gap.
    progress: 0,
    // Skid marks: {x, y, angle, life} at each rear wheel, fading out.
    skids: [],
    // Dust and smoke puffs: {x, y, vx, vy, r, life, maxLife, kind}.
    puffs: [],
    // Sparks from a barrier scrape: {x, y, vx, vy, life}.
    sparks: [],
    offTrack: false,
    // True while the car is pressed against a barrier, so an impact
    // scrubs speed only on its first step.
    wasBeyond: false,
    sliding: false,
    // The AI's current target, for the drift test and the debug view.
    aiTargetSpeed: 0,
  };
}

/**
 * A fresh race: every car on the grid, two to a row behind the chequered
 * line, the player at the back of the front row so the start is a fight.
 * The grid is seeded, so the same seed always lines the field up the same.
 */
export function createRace(seed) {
  const rng = makeRng(seed);
  const cars = DRIVERS.map((driver, i) => createCar(driver, i));
  // Each car gets its own small generator for dust and smoke, so a puff
  // never disturbs the grid shuffle or another car's.
  cars.forEach((car, i) => {
    car.rng = makeRng(seed * 31 + i * 7919 + 13);
  });
  // Shuffle the rivals (never the player) so the grid order varies by seed.
  const rivals = cars.slice(1);
  for (let i = rivals.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }
  const grid = [cars[0], ...rivals];
  grid.forEach((car, slot) => {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -1 : 1;
    const behind = 46 + row * 62;
    const spot = sampleAt(-behind);
    const nx = Math.cos(spot.angle + Math.PI / 2);
    const ny = Math.sin(spot.angle + Math.PI / 2);
    car.x = spot.x + nx * side * 30;
    car.y = spot.y + ny * side * 30;
    car.angle = spot.angle;
    car.trackDist = TRACK_LENGTH - behind;
    car.trackIndex = spot.index;
    car.lateral = side * 30;
    car.lap = 0;
    car.nextCheckpoint = 0;
    car.progress = car.trackDist;
  });
  return {
    cars,
    player: cars[0],
    rng,
    // Race clock, in seconds, running from the green light.
    time: 0,
    // Countdown state: lights lit so far, 0..3, then the green.
    lights: 0,
    countdown: RACE.countdownSeconds,
    started: false,
    finished: false,
    // Events the frame collects for sound and the HUD: 'checkpoint',
    // 'lap', 'scrape', 'finish'.
    events: [],
  };
}

// The speed a corner of this sharpness allows, in world units per second.
function cornerSpeed(curvature) {
  if (curvature <= 0.0004) return RACE.topSpeed;
  if (curvature <= 0.001) return 560;
  if (curvature <= 0.0016) return 430;
  if (curvature <= 0.0024) return 330;
  return 265;
}

/**
 * What a driver wants to do this step. The player answers from the keys;
 * an AI driver steers toward a point up the racing line, eases off for the
 * corner it can see ahead, and nudges its pace to stay near the player.
 */
export function driverInput(race, car, keys) {
  if (car.isPlayer && !race.autodrive) return keys;
  const speed = Math.hypot(car.vx, car.vy);
  // Pure pursuit with a lookahead that grows with speed: far ahead on a
  // straight for stability, close in on a tight corner so the car follows
  // the road round the bend instead of cutting the chord across it.
  const lookDistance = Math.max(130, Math.min(420, speed * 0.45));
  const look = sampleAt(car.trackDist + lookDistance);
  // Aim for the inside of the corner ahead: the road's turn over the next
  // stretch pulls the target across the track toward the inside line.
  const aheadAngle = sampleAt(car.trackDist + 260).angle;
  const turnAhead = angleDiff(aheadAngle, car.angle);
  const inside = Math.max(-42, Math.min(42, -turnAhead * 90));
  const nx = Math.cos(look.angle + Math.PI / 2);
  const ny = Math.sin(look.angle + Math.PI / 2);
  const tx = look.x + nx * (car.driver.lateralOffset + inside);
  const ty = look.y + ny * (car.driver.lateralOffset + inside);
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const turn = angleDiff(wantAngle, car.angle);
  // Brake for the worst bend in the braking lookahead, sooner when it is
  // close: the hairpin needs the speed down before the turn-in.
  const worst = maxCurvatureAhead(car.trackDist, BRAKE_LOOKAHEAD);
  let target = cornerSpeed(worst) * car.driver.skill;
  // Rubber-banding: a rival far ahead of the player eases off, one far
  // behind finds a little extra, so the field stays close all race.
  if (!car.isPlayer) {
    const gap = race.player.progress - car.progress;
    if (gap > 700) target *= 1.06;
    else if (gap < -700) target *= 0.93;
  }
  car.aiTargetSpeed = target;
  const steer = Math.max(-1, Math.min(1, turn * 2.2));
  return {
    up: speed < target,
    down: speed > target + 60,
    left: steer < -0.06,
    right: steer > 0.06,
    handbrake: Math.abs(turn) > 0.9 && speed > 300,
  };
}

function addSkid(car, x, y, angle) {
  car.skids.push({ x, y, angle, life: 1 });
  if (car.skids.length > 420) car.skids.splice(0, car.skids.length - 420);
}

function addPuff(car, x, y, kind) {
  car.puffs.push({
    x, y,
    vx: range(car.rng, -24, 24),
    vy: range(car.rng, -24, 24),
    r: kind === 'smoke' ? 7 : 9,
    life: 1,
    maxLife: 1,
    kind,
  });
  if (car.puffs.length > 160) car.puffs.splice(0, car.puffs.length - 160);
}

// One physics step for one car. `onEvent` receives 'scrape' when the car
// kisses a barrier, so the frame can play the sound and the sparks.
function stepCar(race, car, input, dt, onEvent) {
  const p = PHYSICS;
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  // Split the velocity into along-heading and sideways parts.
  let forward = car.vx * fx + car.vy * fy;
  let lx = car.vx - forward * fx;
  let ly = car.vy - forward * fy;
  const lateralSpeed = Math.hypot(lx, ly);

  // Steering: sharper at low speed, and a touch sharper on the handbrake.
  const speedAbs = Math.abs(forward);
  let steer = 0;
  if (input.left) steer -= 1;
  if (input.right) steer += 1;
  const steerRate = p.steerRate / (1 + speedAbs * p.steerSpeedFalloff)
    * (input.handbrake ? p.handbrakeSteerBoost : 1);
  car.angle += steer * steerRate * dt * (forward < 0 ? -1 : 1);

  // Recompute the forward axis after the turn.
  const nfx = Math.cos(car.angle);
  const nfy = Math.sin(car.angle);
  forward = car.vx * nfx + car.vy * nfy;
  lx = car.vx - forward * nfx;
  ly = car.vy - forward * nfy;

  // Engine, brake and reverse.
  if (input.up) forward += p.engineAccel * dt;
  if (input.down) {
    if (forward > 40) forward -= p.brakeDecel * dt;
    else forward -= p.reverseAccel * dt;
  }
  if (forward > RACE.topSpeed) forward = RACE.topSpeed;
  if (forward < -p.reverseTopSpeed) forward = -p.reverseTopSpeed;

  // Drag, then the tyres scrub the sideways slide away.
  const drag = 1 - (p.drag + p.quadDrag * Math.abs(forward)) * dt;
  forward *= drag;
  const grip = input.handbrake ? p.handbrakeGrip : p.grip;
  const keep = Math.max(0, 1 - grip * dt);
  lx *= keep;
  ly *= keep;

  car.vx = forward * nfx + lx;
  car.vy = forward * nfy + ly;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Where on the circuit is it now, and is it still on the asphalt?
  const near = nearestOnTrack(car.x, car.y, car.trackIndex);
  car.trackIndex = near.index;
  car.lateral = near.lateral;
  const limit = TRACK.halfWidth + TRACK.verge;
  car.offTrack = Math.abs(near.lateral) > TRACK.halfWidth;
  if (Math.abs(near.lateral) > limit) {
    // The barrier: push the car back inside and take the outward speed
    // out of it. The speed scrub and the sparks happen only on the first
    // step of an impact — scrubbing every step would pin the car to the
    // wall at a crawl, and a wall should never be a trap.
    const nx = Math.cos(near.angle + Math.PI / 2);
    const ny = Math.sin(near.angle + Math.PI / 2);
    const over = Math.abs(near.lateral) - limit;
    const sign = near.lateral > 0 ? 1 : -1;
    car.x -= nx * sign * over;
    car.y -= ny * sign * over;
    const vn = car.vx * nx + car.vy * ny;
    if (vn * sign > 0) {
      car.vx -= nx * vn * 1.6;
      car.vy -= ny * vn * 1.6;
    }
    if (!car.wasBeyond) {
      car.vx *= p.barrierKeep;
      car.vy *= p.barrierKeep;
      if (Math.hypot(car.vx, car.vy) > 120) {
        car.sparks.push({ x: car.x + nx * sign * 18, y: car.y + ny * sign * 18, vx: -nx * sign * 90, vy: -ny * sign * 90, life: 1 });
        onEvent('scrape');
      }
    } else {
      // Sliding along the wall: a little friction, not a full stop.
      car.vx *= 1 - 0.6 * dt;
      car.vy *= 1 - 0.6 * dt;
    }
    car.wasBeyond = true;
  } else {
    car.wasBeyond = false;
    if (car.offTrack) {
    // The dusty verge: drag the car down and kick up dust.
    car.vx *= 1 - p.vergeDrag * dt;
    car.vy *= 1 - p.vergeDrag * dt;
    if (Math.hypot(car.vx, car.vy) > 90) {
      addPuff(car, car.x - nfx * CAR_HALF, car.y - nfy * CAR_HALF, 'dust');
    }
    }
  }

  // Drifting: handbrake at speed, or a big sideways slide, leaves tyre
  // marks and smoke at the rear wheels.
  const slide = Math.hypot(car.vx - forward * nfx, car.vy - forward * nfy);
  car.sliding = (input.handbrake && speedAbs > 200) || slide > 120;
  if (car.sliding && speedAbs > 120) {
    const rx = Math.cos(car.angle + Math.PI / 2);
    const ry = Math.sin(car.angle + Math.PI / 2);
    addSkid(car, car.x - nfx * CAR_HALF + rx * 8, car.y - nfy * CAR_HALF + ry * 8, car.angle);
    addSkid(car, car.x - nfx * CAR_HALF - rx * 8, car.y - nfy * CAR_HALF - ry * 8, car.angle);
    if (input.handbrake) addPuff(car, car.x - nfx * CAR_HALF, car.y - nfy * CAR_HALF, 'smoke');
  }

  // Fade the marks, puffs and sparks.
  for (const s of car.skids) s.life -= dt * 0.12;
  car.skids = car.skids.filter((s) => s.life > 0);
  for (const pf of car.puffs) {
    pf.life -= dt * 1.4;
    pf.x += pf.vx * dt;
    pf.y += pf.vy * dt;
    pf.r += dt * 14;
  }
  car.puffs = car.puffs.filter((pf) => pf.life > 0);
  for (const sp of car.sparks) {
    sp.life -= dt * 4;
    sp.x += sp.vx * dt;
    sp.y += sp.vy * dt;
  }
  car.sparks = car.sparks.filter((sp) => sp.life > 0);

  // Lap and checkpoint bookkeeping, from the distance round the lap.
  const prevDist = car.trackDist;
  car.trackDist = near.dist;
  if (!car.finished) {
    const cp = CHECKPOINTS[car.nextCheckpoint];
    if (cp !== undefined && prevDist < cp && car.trackDist >= cp) {
      car.nextCheckpoint += 1;
      if (car.isPlayer) race.events.push('checkpoint');
    }
    // Crossing the line: the wrap from the end of the lap to the start.
    if (prevDist > TRACK_LENGTH * 0.9 && car.trackDist < TRACK_LENGTH * 0.1) {
      if (car.nextCheckpoint >= CHECKPOINTS.length) {
        car.lap += 1;
        car.nextCheckpoint = 0;
        const lapTime = race.time - car.lapStartTime;
        car.lastLap = lapTime;
        if (car.bestLap === null || lapTime < car.bestLap) car.bestLap = lapTime;
        car.lapStartTime = race.time;
        if (car.isPlayer) race.events.push('lap');
        if (car.lap >= RACE.laps) {
          car.finished = true;
          car.finishTime = race.time;
          if (car.isPlayer) race.events.push('finish');
        }
      } else {
        // Crossed the line without the checkpoints: no lap, and the
        // checkpoints stay unpassed — no shortcutting.
        car.nextCheckpoint = 0;
      }
    }
  }
  // Progress along the whole race, after the lap above has been counted:
  // a car that has just finished must rank on its finished lap, not the
  // one it just left. Before the first crossing the cars sit just behind
  // the line, so that stretch counts as negative distance: otherwise a
  // car that has just crossed would rank behind one that has not moved.
  const signedDist = car.lap === 0 && car.trackDist > TRACK_LENGTH - 600
    ? car.trackDist - TRACK_LENGTH
    : car.trackDist;
  car.progress = car.lap * TRACK_LENGTH + signedDist;
}

// Keep the cars from driving through each other: a soft push apart when
// their circles overlap.
function separateCars(cars) {
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = 44;
      if (d > 0.01 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}

/** Rank the cars by how far round the whole race they are. */
export function rankCars(cars) {
  return [...cars].sort((a, b) => b.progress - a.progress);
}

/** The player's place (1-based) and the gap, in metres, to the car ahead. */
export function playerStanding(race) {
  const ranked = rankCars(race.cars);
  const place = ranked.findIndex((c) => c.isPlayer) + 1;
  const ahead = ranked[place - 2];
  let gap = null;
  if (ahead) {
    const diff = ahead.progress - race.player.progress;
    gap = Math.max(0, diff);
  }
  return { place, gap, ranked };
}

/** One fixed step of the whole race. Returns the events raised this step. */
export function stepRace(race, keys, dt) {
  race.events = [];
  if (!race.started) {
    // The lights: one a second, then green. Beeps are raised as events.
    race.countdown -= dt;
    const lit = Math.min(3, Math.floor((RACE.countdownSeconds - race.countdown) / 0.9) + 1);
    if (lit > race.lights) {
      race.lights = lit;
      race.events.push('light');
    }
    if (race.countdown <= 0) {
      race.started = true;
      race.time = 0;
      race.events.push('green');
      for (const car of race.cars) car.lapStartTime = 0;
    }
    return race.events;
  }
  if (race.finished) return race.events;
  race.time += dt;
  for (const car of race.cars) {
    if (car.finished) continue;
    const input = driverInput(race, car, keys);
    stepCar(race, car, input, dt, (event) => {
      if (car.isPlayer) race.events.push(event);
    });
  }
  separateCars(race.cars);
  if (race.player.finished) {
    race.finished = true;
    race.events.push('race-finished');
  }
  return race.events;
}

export { STEP };
