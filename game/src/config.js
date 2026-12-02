// MERIDIAN DRIFT — Sunset Coast Rally
// config.js — every tunable number for the game lives here: the world, the
// circuit's shape, the cars and their drivers, and the arcade physics.

export const WORLD = { width: 4200, height: 3000 };

// The circuit of Cala Meridian, drawn as a closed loop of control points.
// The loop runs clockwise round the island: the start/finish line sits in
// the middle of the long seaside straight along the south coast, then a
// tight hairpin above the harbour on the east, a sweeping S-bend through
// the pine grove in the north, and a downhill run home down the west side.
export const TRACK_POINTS = [
  [1400, 2440], // start / finish, mid-way along the seaside straight
  [2300, 2460],
  [3050, 2400], // hairpin approach
  [3300, 2050], // hairpin turn-in
  [3500, 1900], // hairpin, climbing the outside
  [3600, 1750], // hairpin apex, above the harbour
  [3580, 1600], // hairpin, coming back down
  [3480, 1450], // hairpin exit
  [3300, 1330], // hairpin exit
  [2950, 1130], // north-east straight
  [2450, 950], // S-bend entry
  [2050, 720], // S-bend, first flick
  [1650, 950], // S-bend, second flick
  [1250, 720], // through the pine grove
  [850, 900], // north-west
  [640, 1350], // downhill, west side
  [590, 1850],
  [620, 2180],
  [640, 2400], // back onto the straight
];

export const TRACK = {
  width: 118,
  halfWidth: 59,
  // A lap only counts after every checkpoint is passed in order.
  checkpointFractions: [0.25, 0.5, 0.75],
  // How far a car may stray past the asphalt before the barrier stops it.
  verge: 26,
};

// One car per entry: the player's golden Aurelia GT first, then the rivals.
// skill scales the rival's target speed; lateralOffset is where each driver
// likes to sit across the track.
export const DRIVERS = [
  { name: 'You', car: 'Aurelia GT', color: '#f0b429', trim: '#8a5a12', skill: 1.0, lateralOffset: 0, player: true },
  { name: 'Mara Voss', car: 'Tide Runner', color: '#1fa8a0', trim: '#0d5f59', skill: 0.985, lateralOffset: -18, player: false },
  { name: 'Dario Kett', car: 'Scarlet Comet', color: '#d33a4b', trim: '#7c1d28', skill: 0.975, lateralOffset: 16, player: false },
  { name: 'Ines Marlowe', car: 'Violet Hour', color: '#7a5fd0', trim: '#43307e', skill: 0.965, lateralOffset: -10, player: false },
  { name: 'Sana Ito', car: 'White Gull', color: '#eef1f4', trim: '#7d8894', skill: 0.955, lateralOffset: 20, player: false },
  { name: 'Petr Halvorsen', car: 'Slate Gull', color: '#5a6b7d', trim: '#2e3a46', skill: 0.945, lateralOffset: -22, player: false },
];

export const RACE = {
  laps: 3,
  // Seconds of red lights before green. The lights go on one by one.
  countdownSeconds: 2.7,
  // World units a car travels per second at the speedometer's top end.
  topSpeed: 700,
  // km/h shown when the car runs at topSpeed.
  kmhAtTopSpeed: 210,
};

export const PHYSICS = {
  engineAccel: 300,
  brakeDecel: 780,
  reverseAccel: 220,
  reverseTopSpeed: 190,
  // Rolling drag, per second, as a fraction of speed.
  drag: 0.1,
  // Extra drag squared with speed, keeps the top end honest.
  quadDrag: 0.00012,
  // Steering: radians per second at full lock, scaled down with speed.
  steerRate: 2.9,
  steerSpeedFalloff: 0.0024,
  // How fast sideways slide is scrubbed off, per second. The handbrake
  // drops it so the tail steps out and the car drifts.
  grip: 7.5,
  handbrakeGrip: 1.35,
  // Handbrake also sharpens the steering a little, for the hairpin.
  handbrakeSteerBoost: 1.35,
  // Off the asphalt the verge drags the car down and kicks up dust.
  vergeDrag: 1.7,
  // A barrier hit keeps this much of the speed and bounces the car back.
  barrierKeep: 0.8,
  // Car size, in world units: a grand tourer, long and low.
  carLength: 42,
  carWidth: 20,
};

// The camera sits this far above the player and pulls back as speed rises.
export const CAMERA = {
  zoomSlow: 0.82,
  zoomFast: 0.62,
  zoomSpeed: 0.0011,
};

// Dusk palette. The sun is low over the sea to the south-west, so the water
// glows amber near the horizon and deepens to teal further out.
export const PALETTE = {
  seaDeep: '#0d4a56',
  seaShallow: '#17707c',
  seaGlitter: '#ffd98a',
  sand: '#e8c98f',
  sandWet: '#c9a86b',
  grass: '#5d7a44',
  grassDark: '#4a6336',
  pine: '#2f5230',
  pineLight: '#3c6b3a',
  cliff: '#8a6a4a',
  asphalt: '#3a3d44',
  asphaltEdge: '#2c2e34',
  centreLine: '#e8ddc0',
  kerbRed: '#c93a3a',
  kerbWhite: '#f2ede2',
  harbourWater: '#14606e',
};
