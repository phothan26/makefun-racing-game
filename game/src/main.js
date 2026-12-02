// main.js — MERIDIAN DRIFT, the entry point. It boots the race, runs the
// fixed-step loop, wires the keys and the on-screen buttons to the game,
// plays the sounds, and stages the four screenshot scenes when the page is
// opened with ?shot=<name>&seed=<n>. A debug hook, window.__meridianState,
// reports the race for automated play-testing.

import { RACE } from './config.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRace, playerStanding, stepRace } from './physics.js';
import { buildDecor, drawFrame } from './render.js';
import { stageShot } from './shots.js';

const STEP = 1 / 60;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const seed = Number.isFinite(seedParam) ? seedParam : 1 + (Date.now() % 99991);
const shotName = params.get('shot');
const autodrive = params.get('autodrive') === '1';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const decor = buildDecor(1);

function resize() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

const game = {
  race: null,
  decor,
  seed,
  phase: 'countdown',
  // Wall-clock seconds for the sea glitter; frozen in shot mode so a
  // screenshot is the same every time it is taken.
  now: shotName ? 12 : 0,
  goUntil: 0,
  muted: false,
  standing: { place: 1, gap: null },
  buttons: [],
  resultsButton: null,
  viewW: canvas.width,
  viewH: canvas.height,
};

function newRace() {
  const race = createRace(seed);
  race.autodrive = autodrive;
  game.race = race;
  game.phase = 'countdown';
  game.goUntil = 0;
  game.standing = { place: 1, gap: null };
}

function handleEvents(events) {
  for (const event of events) {
    if (event === 'light') audio.countdownBeep(false);
    else if (event === 'green') {
      audio.countdownBeep(true);
      game.goUntil = game.now + 1.2;
    } else if (event === 'checkpoint' || event === 'lap') audio.checkpoint();
    else if (event === 'scrape') audio.scrape();
    else if (event === 'finish' || event === 'race-finished') audio.fanfare();
  }
}

function clickButton(click) {
  if (!click) return false;
  const hit = (b) => b && click.x >= b.x && click.x <= b.x + b.w && click.y >= b.y && click.y <= b.y + b.h;
  if (game.resultsButton && hit(game.resultsButton)) {
    newRace();
    return true;
  }
  for (const b of game.buttons) {
    if (!hit(b)) continue;
    if (b.id === 'pause') togglePause();
    else if (b.id === 'restart') newRace();
    else if (b.id === 'mute') game.muted = audio.toggleMute();
    return true;
  }
  return false;
}

function togglePause() {
  if (game.phase === 'racing') {
    game.phase = 'paused';
    audio.silence();
  } else if (game.phase === 'paused') {
    game.phase = 'racing';
  }
}

function frame(nowMs) {
  if (!shotName) game.now = nowMs / 1000;
  game.viewW = canvas.width;
  game.viewH = canvas.height;
  const race = game.race;

  if (input.wasPressed('mute')) game.muted = audio.toggleMute();
  if (input.wasPressed('pause')) togglePause();
  if (input.wasPressed('restart')) newRace();
  clickButton(input.takeClick());

  if (game.phase === 'racing' || game.phase === 'countdown') {
    const keys = input.drive();
    if (keys.up || keys.down || keys.left || keys.right || keys.handbrake) audio.unlock();
    const events = stepRace(race, keys, STEP);
    handleEvents(events);
    if (race.started && game.phase === 'countdown') game.phase = 'racing';
    if (race.finished) game.phase = 'finished';
    const speed = Math.hypot(race.player.vx, race.player.vy);
    audio.engine(speed / RACE.topSpeed, race.player.sliding);
  } else {
    audio.silence();
  }

  game.standing = playerStanding(race);
  drawFrame(ctx, game);
  input.endFrame();
  if (!shotName) window.requestAnimationFrame(frame);
}

// The debug hook for play-testing: the race, as numbers.
window.__meridianState = () => {
  const race = game.race;
  const p = race.player;
  return {
    phase: game.phase,
    started: race.started,
    finished: race.finished,
    lap: p.lap + 1,
    lapsDone: p.lap,
    position: game.standing.place,
    gap: game.standing.gap,
    speedKmh: Math.round(Math.hypot(p.vx, p.vy) * (RACE.kmhAtTopSpeed / RACE.topSpeed)),
    raceTime: race.time,
    bestLap: p.bestLap,
    lastLap: p.lastLap,
    checkpoints: p.nextCheckpoint,
    muted: game.muted,
    trackDist: p.trackDist,
  };
};

newRace();
if (shotName) {
  stageShot(shotName, game);
  game.standing = playerStanding(game.race);
  drawFrame(ctx, game);
  window.__shotReady = true;
} else {
  window.requestAnimationFrame(frame);
}
