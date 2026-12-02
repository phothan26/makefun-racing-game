// track.js — the circuit itself. The control points from config.js are
// smoothed into a closed Catmull-Rom loop, resampled into evenly spaced
// points with a running distance, and that table answers every question the
// game asks: where is this car, how far round the lap is it, how sharp is
// the corner ahead, and where is the next checkpoint.

import { TRACK_POINTS, TRACK } from './config.js';

const SAMPLES_PER_SEGMENT = 48;

// One Catmull-Rom point between p1 and p2, pulled by p0 and p3.
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    2 * p1
    + (-p0 + p2) * t
    + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2
    + (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

function buildSamples() {
  const pts = TRACK_POINTS;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      const t = s / SAMPLES_PER_SEGMENT;
      raw.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), y: catmull(p0[1], p1[1], p2[1], p3[1], t) });
    }
  }
  // Walk the raw points, drop near-duplicates, and record the running
  // distance and the heading at every kept point.
  const samples = [];
  let dist = 0;
  for (let i = 0; i < raw.length; i += 1) {
    const prev = raw[(i - 1 + raw.length) % raw.length];
    const cur = raw[i];
    const step = Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (samples.length > 0 && step < 0.5) continue;
    dist += step;
    samples.push({ x: cur.x, y: cur.y, dist, angle: 0, curvature: 0 });
  }
  const total = dist;
  const count = samples.length;
  for (let i = 0; i < count; i += 1) {
    const a = samples[(i - 1 + count) % count];
    const b = samples[(i + 1) % count];
    const s = samples[i];
    s.angle = Math.atan2(b.y - a.y, b.x - a.x);
    // Curvature from the turn between the neighbours, per unit of track.
    const turn = Math.abs(angleDiff(Math.atan2(b.y - s.y, b.x - s.x), Math.atan2(s.y - a.y, s.x - a.x)));
    const span = Math.hypot(b.x - a.x, b.y - a.y);
    s.curvature = span > 0 ? turn / span : 0;
  }
  return { samples, total };
}

// Smallest signed difference between two angles, in (-PI, PI].
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

const built = buildSamples();

export const TRACK_SAMPLES = built.samples;
export const TRACK_LENGTH = built.total;

// Where the chequered line sits: the first sample, heading along the track.
export const START = {
  x: TRACK_SAMPLES[0].x,
  y: TRACK_SAMPLES[0].y,
  angle: TRACK_SAMPLES[0].angle,
};

// Distances round the lap at which each checkpoint waits.
export const CHECKPOINTS = TRACK.checkpointFractions.map((f) => f * TRACK_LENGTH);

/**
 * The nearest sample to (x, y), searching a window around `hint` (the last
 * known index) and falling back to a full scan when the hint is stale — a
 * car that spun or was placed by a screenshot stage may be far from it.
 * Returns { index, dist, lateral, angle }: dist is the distance round the
 * lap, lateral is the signed distance across the track (positive to the
 * left of the direction of travel), and angle is the track's heading there.
 */
export function nearestOnTrack(x, y, hint) {
  const samples = TRACK_SAMPLES;
  const count = samples.length;
  let best = -1;
  let bestD2 = Infinity;
  const scan = (from, to) => {
    for (let i = from; i < to; i += 1) {
      const s = samples[((i % count) + count) % count];
      const dx = s.x - x;
      const dy = s.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = ((i % count) + count) % count;
      }
    }
  };
  if (Number.isFinite(hint)) {
    scan(hint - 80, hint + 81);
    // If the window's best is suspiciously far away, the hint was wrong.
    if (bestD2 > 400 * 400) {
      best = -1;
      bestD2 = Infinity;
      scan(0, count);
    }
  } else {
    scan(0, count);
  }
  // A car that went NaN somewhere should never take the frame down with
  // it: fall back to the start line rather than crash.
  let s = samples[best];
  if (!s) {
    best = 0;
    s = samples[0];
  }
  const nx = Math.cos(s.angle + Math.PI / 2);
  const ny = Math.sin(s.angle + Math.PI / 2);
  const lateral = (x - s.x) * nx + (y - s.y) * ny;
  return { index: best, dist: s.dist, lateral, angle: s.angle };
}

// The sample at a distance round the lap, wrapping past the finish line.
export function sampleAt(dist) {
  const samples = TRACK_SAMPLES;
  const count = samples.length;
  let d = ((dist % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  // Binary search on the running distance.
  let lo = 0;
  let hi = count - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].dist < d) lo = mid + 1;
    else hi = mid;
  }
  const b = samples[lo];
  const a = samples[(lo - 1 + count) % count];
  const span = b.dist - a.dist;
  const t = span > 0 ? (d - a.dist) / span : 0;
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    angle: a.angle + angleDiff(b.angle, a.angle) * t,
    curvature: a.curvature + (b.curvature - a.curvature) * t,
    index: lo,
  };
}

// The sharpest bend in the stretch starting `ahead` units ahead of `dist`.
export function maxCurvatureAhead(dist, ahead) {
  let worst = 0;
  const step = 40;
  for (let d = 0; d <= ahead; d += step) {
    const c = sampleAt(dist + d).curvature;
    if (c > worst) worst = c;
  }
  return worst;
}

// Is this distance round the lap on a corner sharp enough for red-white
// kerbs? The hairpin and the S-bend are the ones that earn them.
export function isKerbZone(dist) {
  const c = sampleAt(dist).curvature;
  return c > 0.0016;
}
