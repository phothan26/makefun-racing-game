// random.js — a small seeded random generator (mulberry32) so the game can
// stage the same scene, the same way, every time a screenshot is taken.
// Nothing in the game uses Math.random; every shuffle, scatter and wobble
// comes from an instance of this.

export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// A number in [min, max) from the generator.
export function range(rng, min, max) {
  return min + rng() * (max - min);
}

// One of the entries of `list`, picked by the generator.
export function pick(rng, list) {
  return list[Math.floor(rng() * list.length)];
}
