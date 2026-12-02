// render.js — everything the eye sees. The world is drawn top-down in warm
// dusk light: teal sea with sun glitter, a sandy island with a pine grove
// and a little harbour, dark asphalt with red-white kerbs, and six smooth
// grand tourers with headlight glow. The HUD is drawn in screen space on
// top: lap, position, timer, speed and a minimap of the whole circuit.

import { CAMERA, PALETTE, RACE, TRACK } from './config.js';
import { TRACK_SAMPLES, TRACK_LENGTH, CHECKPOINTS, nearestOnTrack, sampleAt } from './track.js';
import { makeRng, range } from './random.js';
import { rankCars } from './physics.js';

// ---- static scenery, built once per seed ---------------------------------

function buildKerbSegments() {
  const segs = [];
  const step = 5;
  for (let i = 0; i < TRACK_SAMPLES.length; i += step) {
    const s = TRACK_SAMPLES[i];
    const c = sampleAt(s.dist).curvature;
    if (c <= 0.0016) continue;
    for (const side of [-1, 1]) {
      const nx = Math.cos(s.angle + Math.PI / 2) * side;
      const ny = Math.sin(s.angle + Math.PI / 2) * side;
      segs.push({
        x: s.x + nx * (TRACK.halfWidth + 4),
        y: s.y + ny * (TRACK.halfWidth + 4),
        angle: s.angle,
        color: (Math.floor(s.dist / 34) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite,
      });
    }
  }
  return segs;
}

const KERB_SEGMENTS = buildKerbSegments();

// The minimap's track, scaled once into a 190x110 box.
const MINIMAP = (() => {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of TRACK_SAMPLES) {
    if (s.x < minX) minX = s.x;
    if (s.x > maxX) maxX = s.x;
    if (s.y < minY) minY = s.y;
    if (s.y > maxY) maxY = s.y;
  }
  const scale = Math.min(190 / (maxX - minX), 110 / (maxY - minY));
  return {
    scale,
    ox: minX,
    oy: minY,
    points: TRACK_SAMPLES.filter((_, i) => i % 4 === 0),
  };
})();

export function buildDecor(seed) {
  const rng = makeRng(seed);
  const pines = [];
  let tries = 0;
  while (pines.length < 230 && tries < 4000) {
    tries += 1;
    const x = range(rng, 400, 4000);
    const y = range(rng, 300, 2750);
    // Inside the island, roughly.
    const ex = (x - 2085) / 1950;
    const ey = (y - 1580) / 1150;
    if (ex * ex + ey * ey > 0.9) continue;
    const near = nearestOnTrack(x, y, null);
    if (Math.abs(near.lateral) < 155) continue;
    // Not in the harbour bay.
    if (Math.hypot(x - 3880, y - 2000) < 280) continue;
    pines.push({ x, y, r: range(rng, 13, 25), shade: rng() });
  }
  // Sun glitter on the open sea, south and west of the island.
  const sparkles = [];
  for (let i = 0; i < 260; i += 1) {
    const x = range(rng, 80, 4120);
    const y = range(rng, 2250, 2960);
    const ex = (x - 2085) / 1950;
    const ey = (y - 1580) / 1150;
    if (ex * ex + ey * ey < 1.02) continue;
    sparkles.push({ x, y, r: range(rng, 1.5, 4), phase: rng() * Math.PI * 2 });
  }
  // Three little boats at anchor in the harbour below the hairpin.
  const boats = [
    { x: 3830, y: 1850, a: 0.4 },
    { x: 3930, y: 2060, a: -0.3 },
    { x: 3790, y: 2160, a: 1.2 },
  ];
  // Palms along the south beach.
  const palms = [];
  for (let i = 0; i < 14; i += 1) {
    palms.push({ x: range(rng, 800, 3300), y: range(rng, 2620, 2780) });
  }
  return { pines, sparkles, boats, palms };
}

// ---- small drawing helpers ------------------------------------------------

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, font, color, align) {
  ctx.font = font;
  ctx.textAlign = align || 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

function checkerRow(ctx, x, y, w, h, cols, rows) {
  const cw = w / cols;
  const ch = h / rows;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#f5f2ea';
      ctx.fillRect(x + c * cw, y + r * ch, cw, ch);
    }
  }
}

// ---- the world ------------------------------------------------------------

function drawSeaAndIsland(ctx, decor, time) {
  const sea = ctx.createLinearGradient(0, 0, 0, 3000);
  sea.addColorStop(0, PALETTE.seaDeep);
  sea.addColorStop(0.62, PALETTE.seaShallow);
  sea.addColorStop(1, '#c98a4e');
  ctx.fillStyle = sea;
  ctx.fillRect(-400, -400, 5000, 3800);

  // Warm glow where the sun sits low over the sea, south-west.
  const glow = ctx.createRadialGradient(700, 2950, 60, 700, 2950, 1500);
  glow.addColorStop(0, 'rgba(255, 190, 110, 0.55)');
  glow.addColorStop(1, 'rgba(255, 190, 110, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-400, 1400, 5000, 1600);

  // Sun glitter: each sparkle breathes with the time.
  ctx.fillStyle = PALETTE.seaGlitter;
  for (const sp of decor.sparkles) {
    const a = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 1.7 + sp.phase));
    ctx.globalAlpha = a;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // The island: a sand ring, then grass inside.
  ctx.fillStyle = PALETTE.sand;
  ctx.beginPath();
  ctx.ellipse(2085, 1580, 1990, 1180, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = PALETTE.grass;
  ctx.beginPath();
  ctx.ellipse(2085, 1580, 1910, 1100, 0, 0, Math.PI * 2);
  ctx.fill();
  // A darker mown patch through the pine grove, for depth.
  ctx.fillStyle = PALETTE.grassDark;
  ctx.beginPath();
  ctx.ellipse(1350, 850, 620, 300, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // The harbour: a bay cut into the island's east edge, below the hairpin.
  ctx.fillStyle = PALETTE.harbourWater;
  ctx.beginPath();
  ctx.ellipse(3900, 2000, 260, 210, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PALETTE.sandWet;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.ellipse(3900, 2000, 260, 210, 0.3, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  // A short wooden pier.
  ctx.strokeStyle = '#7a5c38';
  ctx.lineWidth = 12;
  ctx.beginPath();
  ctx.moveTo(3720, 1980);
  ctx.lineTo(3840, 2010);
  ctx.stroke();
  // The boats.
  for (const b of decor.boats) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.a);
    ctx.fillStyle = '#f2ede2';
    ctx.beginPath();
    ctx.ellipse(0, 0, 26, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#5a4632';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -26);
    ctx.stroke();
    ctx.fillStyle = '#e8e0cc';
    ctx.beginPath();
    ctx.moveTo(0, -26);
    ctx.lineTo(14, -4);
    ctx.lineTo(0, -4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Pines, each with a soft shadow and two tones of green.
  for (const p of decor.pines) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(p.x + 6, p.y + 8, p.r, p.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.shade > 0.5 ? PALETTE.pineLight : PALETTE.pine;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.arc(p.x - p.r * 0.25, p.y - p.r * 0.25, p.r * 0.55, 0, Math.PI * 2);
    ctx.fill();
  }

  // Palms on the south beach.
  for (const palm of decor.palms) {
    ctx.strokeStyle = '#7a5c38';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(palm.x, palm.y);
    ctx.lineTo(palm.x + 4, palm.y - 20);
    ctx.stroke();
    ctx.strokeStyle = '#3c6b3a';
    ctx.lineWidth = 3;
    for (let f = 0; f < 5; f += 1) {
      const a = -Math.PI / 2 + (f - 2) * 0.55;
      ctx.beginPath();
      ctx.moveTo(palm.x + 4, palm.y - 20);
      ctx.lineTo(palm.x + 4 + Math.cos(a) * 16, palm.y - 20 + Math.sin(a) * 16);
      ctx.stroke();
    }
  }
}

function drawTrack(ctx) {
  // Asphalt: a wide edge-coloured stroke, then the road itself.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  TRACK_SAMPLES.forEach((s, i) => {
    if (i === 0) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  });
  ctx.closePath();
  ctx.strokeStyle = PALETTE.asphaltEdge;
  ctx.lineWidth = TRACK.width + 10;
  ctx.stroke();
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = TRACK.width;
  ctx.stroke();
  // Pale centre line, dashed.
  ctx.setLineDash([26, 34]);
  ctx.strokeStyle = PALETTE.centreLine;
  ctx.lineWidth = 3;
  ctx.globalAlpha = 0.75;
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;
  // Red-white kerbs on the sharp corners.
  for (const k of KERB_SEGMENTS) {
    ctx.save();
    ctx.translate(k.x, k.y);
    ctx.rotate(k.angle);
    ctx.fillStyle = k.color;
    ctx.fillRect(-11, -4, 22, 8);
    ctx.restore();
  }
  // The chequered start/finish line across the road at distance zero.
  const s0 = sampleAt(0);
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  checkerRow(ctx, -6, -TRACK.halfWidth, 12, TRACK.width, 2, 10);
  ctx.restore();
}

function drawCar(ctx, car, place) {
  const p = car.driver;
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Long soft shadow, thrown toward the north-east by the low sun.
  ctx.fillStyle = 'rgba(0,0,0,0.30)';
  ctx.beginPath();
  ctx.ellipse(6, 8, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Headlight glow, ahead of the car, stronger as dusk deepens.
  const glow = ctx.createRadialGradient(26, 0, 2, 26, 0, 46);
  glow.addColorStop(0, 'rgba(255, 240, 190, 0.5)');
  glow.addColorStop(1, 'rgba(255, 240, 190, 0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(26, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  // Body: a smooth rounded grand tourer shape, colour into trim.
  const body = ctx.createLinearGradient(0, -11, 0, 11);
  body.addColorStop(0, p.color);
  body.addColorStop(1, p.trim);
  ctx.fillStyle = body;
  roundRect(ctx, -22, -10, 44, 20, 9);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Cabin and windscreen.
  ctx.fillStyle = 'rgba(20, 26, 34, 0.85)';
  roundRect(ctx, -7, -8, 15, 16, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(150, 200, 220, 0.5)';
  roundRect(ctx, 5, -7, 5, 14, 2);
  ctx.fill();
  // A centre stripe in the trim colour.
  ctx.fillStyle = p.trim;
  ctx.fillRect(-22, -1.5, 44, 3);
  // Headlights and tail lights.
  ctx.fillStyle = '#fff6c8';
  ctx.fillRect(20, -8, 3, 4);
  ctx.fillRect(20, 4, 3, 4);
  ctx.fillStyle = '#ff5a4a';
  ctx.fillRect(-23, -8, 2, 4);
  ctx.fillRect(-23, 4, 2, 4);
  // The running place, on the roof.
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(-2, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#222';
  ctx.font = 'bold 8px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(place), -2, 0.5);
  ctx.restore();
}

// ---- the HUD ----------------------------------------------------------------

function drawHud(ctx, state) {
  const W = state.viewW;
  const H = state.viewH;
  const race = state.race;
  const player = race.player;
  const standing = state.standing;
  const speedKmh = Math.round(Math.hypot(player.vx, player.vy) * (RACE.kmhAtTopSpeed / RACE.topSpeed));
  const lapShown = Math.min(player.lap + 1, RACE.laps);

  // Top-left: the lap, with checkpoint dots beneath it.
  text(ctx, `LAP ${lapShown}/${RACE.laps}`, 24, 52, 'bold 34px system-ui, sans-serif', '#fff');
  for (let i = 0; i < CHECKPOINTS.length; i += 1) {
    ctx.beginPath();
    ctx.arc(32 + i * 22, 70, 6, 0, Math.PI * 2);
    ctx.fillStyle = i < player.nextCheckpoint ? '#ffd166' : 'rgba(255,255,255,0.35)';
    ctx.fill();
  }
  text(ctx, 'MERIDIAN DRIFT', 24, 92, '600 13px system-ui, sans-serif', 'rgba(255,255,255,0.75)');

  // Top-centre: the place, and the gap to the car ahead.
  const placeText = `P${standing.place}/6`;
  text(ctx, placeText, W / 2, 52, 'bold 34px system-ui, sans-serif', '#fff', 'center');
  if (standing.gap !== null && !race.finished) {
    const gapSeconds = standing.gap / Math.max(120, Math.hypot(player.vx, player.vy));
    text(ctx, `Gap +${gapSeconds.toFixed(1)}s`, W / 2, 78, '600 14px system-ui, sans-serif', 'rgba(255,255,255,0.8)', 'center');
  } else if (race.finished) {
    text(ctx, 'FINISH', W / 2, 78, '600 14px system-ui, sans-serif', '#ffd166', 'center');
  }

  // Top-right: the race clock, the best lap, and the small buttons.
  text(ctx, formatTime(race.time), W - 24, 52, 'bold 30px system-ui, sans-serif', '#fff', 'right');
  text(ctx, `BEST ${formatTime(player.bestLap)}`, W - 24, 76, '600 14px system-ui, sans-serif', 'rgba(255,255,255,0.8)', 'right');
  state.buttons = drawButtons(ctx, state);

  // Bottom-right: the speed, big, with a bar under it.
  text(ctx, String(speedKmh), W - 88, H - 26, 'bold 56px system-ui, sans-serif', '#fff', 'right');
  text(ctx, 'km/h', W - 24, H - 26, '600 16px system-ui, sans-serif', 'rgba(255,255,255,0.85)', 'right');
  const barW = 190;
  const barX = W - 24 - barW;
  const barY = H - 16;
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, barX, barY, barW, 8, 4);
  ctx.fill();
  ctx.fillStyle = speedKmh > 180 ? '#ff5a4a' : '#ffd166';
  const fillW = Math.max(6, (barW * Math.hypot(player.vx, player.vy)) / RACE.topSpeed);
  roundRect(ctx, barX, barY, fillW, 8, 4);
  ctx.fill();

  // Bottom-left: the minimap.
  const mapX = 24;
  const mapY = H - 158;
  ctx.fillStyle = 'rgba(10, 16, 24, 0.55)';
  roundRect(ctx, mapX - 10, mapY - 10, 214, 134, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  MINIMAP.points.forEach((s, i) => {
    const x = mapX + (s.x - MINIMAP.ox) * MINIMAP.scale;
    const y = mapY + (s.y - MINIMAP.oy) * MINIMAP.scale;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = '#e8ddc0';
  ctx.lineWidth = 5;
  ctx.stroke();
  // The finish line tick on the minimap.
  const s0 = sampleAt(0);
  const fx = mapX + (s0.x - MINIMAP.ox) * MINIMAP.scale;
  const fy = mapY + (s0.y - MINIMAP.oy) * MINIMAP.scale;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(fx - 6, fy);
  ctx.lineTo(fx + 6, fy);
  ctx.stroke();
  for (const car of race.cars) {
    const cx = mapX + (car.x - MINIMAP.ox) * MINIMAP.scale;
    const cy = mapY + (car.y - MINIMAP.oy) * MINIMAP.scale;
    ctx.beginPath();
    ctx.arc(cx, cy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fillStyle = car.driver.color;
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }

  // The driving hint, while the lights are still up.
  if (!race.started) {
    text(ctx, '↑ / W accelerate · ← → steer · SPACE handbrake drift · P pause · M mute', W / 2, H - 24, '600 14px system-ui, sans-serif', 'rgba(255,255,255,0.85)', 'center');
  }
}

function drawButtons(ctx, state) {
  const W = state.viewW;
  const buttons = [];
  const labels = [
    { id: 'pause', label: state.phase === 'paused' ? '▶' : 'II' },
    { id: 'restart', label: '↻' },
    { id: 'mute', label: state.muted ? '✕' : '♪' },
  ];
  let x = W - 24 - 3 * 40 + 8;
  const y = 92;
  for (const b of labels) {
    ctx.fillStyle = 'rgba(10, 16, 24, 0.55)';
    roundRect(ctx, x, y, 32, 32, 8);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();
    text(ctx, b.label, x + 16, y + 22, 'bold 15px system-ui, sans-serif', '#fff', 'center');
    buttons.push({ id: b.id, x, y, w: 32, h: 32 });
    x += 40;
  }
  return buttons;
}

// ---- overlays ---------------------------------------------------------------

function drawCountdown(ctx, state) {
  const W = state.viewW;
  const race = state.race;
  const cy = 128;
  for (let i = 0; i < 3; i += 1) {
    const cx = W / 2 + (i - 1) * 54;
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fillStyle = i < race.lights ? '#ff3b30' : 'rgba(0,0,0,0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.stroke();
    if (i < race.lights) {
      const glow = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
      glow.addColorStop(0, 'rgba(255, 60, 50, 0.5)');
      glow.addColorStop(1, 'rgba(255, 60, 50, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (race.started && state.goUntil > state.now) {
    text(ctx, 'GO!', W / 2, 250, 'bold 72px system-ui, sans-serif', '#7dff8a', 'center');
  }
}

function drawResults(ctx, state) {
  const W = state.viewW;
  const H = state.viewH;
  const race = state.race;
  const player = race.player;
  const standing = state.standing;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.55)';
  ctx.fillRect(0, 0, W, H);
  const pw = 520;
  const ph = 380;
  const px = (W - pw) / 2;
  const py = (H - ph) / 2;
  ctx.fillStyle = 'rgba(12, 18, 28, 0.94)';
  roundRect(ctx, px, py, pw, ph, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.stroke();
  checkerRow(ctx, px, py, pw, 22, 26, 1);
  text(ctx, 'RACE COMPLETE', W / 2, py + 74, 'bold 36px system-ui, sans-serif', '#fff', 'center');
  const placeWord = ['1st', '2nd', '3rd', '4th', '5th', '6th'][standing.place - 1];
  text(ctx, `You finished ${placeWord} of 6`, W / 2, py + 122, '600 22px system-ui, sans-serif', '#ffd166', 'center');
  const rows = [
    ['Total time', formatTime(player.finishTime)],
    ['Best lap', formatTime(player.bestLap)],
    ['Last lap', formatTime(player.lastLap)],
  ];
  rows.forEach((row, i) => {
    const y = py + 172 + i * 40;
    text(ctx, row[0], px + 60, y, '600 18px system-ui, sans-serif', 'rgba(255,255,255,0.75)');
    text(ctx, row[1], px + pw - 60, y, 'bold 20px system-ui, sans-serif', '#fff', 'right');
  });
  // The race-again button, centred at the foot of the panel.
  const bw = 260;
  const bh = 48;
  const bx = (W - bw) / 2;
  const by = py + ph - 76;
  ctx.fillStyle = '#f0b429';
  roundRect(ctx, bx, by, bw, bh, 10);
  ctx.fill();
  text(ctx, 'RACE AGAIN  (R)', W / 2, by + 32, 'bold 20px system-ui, sans-serif', '#20180a', 'center');
  state.resultsButton = { id: 'restart', x: bx, y: by, w: bw, h: bh };
  text(ctx, 'Press R to race again', W / 2, py + ph + 34, '600 15px system-ui, sans-serif', 'rgba(255,255,255,0.85)', 'center');
}

function drawPaused(ctx, state) {
  const W = state.viewW;
  const H = state.viewH;
  ctx.fillStyle = 'rgba(8, 12, 20, 0.6)';
  ctx.fillRect(0, 0, W, H);
  text(ctx, 'PAUSED', W / 2, H / 2 - 10, 'bold 48px system-ui, sans-serif', '#fff', 'center');
  text(ctx, 'Press P to resume · R to restart', W / 2, H / 2 + 34, '600 17px system-ui, sans-serif', 'rgba(255,255,255,0.85)', 'center');
}

// ---- the frame --------------------------------------------------------------

/**
 * Draw one frame. `state` carries the race, the phase ('countdown',
 * 'racing', 'paused', 'finished'), the camera target, the wall-clock time
 * for the glitter, and the viewport size. The camera follows the player
 * and pulls back a little as the speed rises.
 */
export function drawFrame(ctx, state) {
  const W = state.viewW;
  const H = state.viewH;
  const race = state.race;
  const player = race.player;
  const speed = Math.hypot(player.vx, player.vy);
  const zoom = CAMERA.zoomSlow - Math.min(1, speed / RACE.topSpeed) * (CAMERA.zoomSlow - CAMERA.zoomFast);
  // Look a little way ahead of the car, down the road.
  const lookX = player.x + Math.cos(player.angle) * 60;
  const lookY = player.y + Math.sin(player.angle) * 60;

  ctx.save();
  ctx.clearRect(0, 0, W, H);
  ctx.translate(W / 2, H / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-lookX, -lookY);
  drawSeaAndIsland(ctx, state.decor, state.now);
  drawTrack(ctx);
  // Skid marks, then dust and smoke, then sparks, then the cars.
  for (const car of race.cars) {
    for (const s of car.skids) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.angle);
      ctx.fillStyle = `rgba(20, 18, 16, ${0.5 * s.life})`;
      ctx.fillRect(-9, -2, 18, 4);
      ctx.restore();
    }
    for (const pf of car.puffs) {
      ctx.globalAlpha = 0.32 * pf.life;
      ctx.fillStyle = pf.kind === 'smoke' ? '#d5d8dc' : '#cbb287';
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const sp of car.sparks) {
      ctx.globalAlpha = sp.life;
      ctx.fillStyle = '#ffd166';
      ctx.fillRect(sp.x - 2, sp.y - 2, 4, 4);
    }
    ctx.globalAlpha = 1;
  }
  const ranked = rankCars(race.cars);
  for (let i = ranked.length - 1; i >= 0; i -= 1) {
    const car = ranked[i];
    drawCar(ctx, car, ranked.indexOf(car) + 1);
  }
  ctx.restore();

  drawHud(ctx, state);
  if (!race.started) drawCountdown(ctx, state);
  else if (state.phase === 'finished' || race.finished) drawResults(ctx, state);
  else if (state.phase === 'paused') drawPaused(ctx, state);
  else if (state.goUntil > state.now) {
    text(ctx, 'GO!', W / 2, 250, 'bold 72px system-ui, sans-serif', '#7dff8a', 'center');
  }
}
