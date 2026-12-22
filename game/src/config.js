// Coral Spiral Grand Prix — shared constants, palette and roster.
// Everything visual is drawn from these values; there are no image assets.

export const VIEW = { width: 1280, height: 720 };
export const SEGMENT_LENGTH = 200;
export const RUMBLE_LENGTH = 3;
export const ROAD_WIDTH = 2150;
export const LANES = 3;
export const CAMERA_HEIGHT = 1180;
export const CAMERA_DEPTH = 0.86;
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
export const DRAW_DISTANCE = 150;
export const FOG_DENSITY = 4.6;
export const MAX_SPEED = SEGMENT_LENGTH * 62;
export const TOTAL_LAPS = 3;
export const CENTRIFUGAL = 0.31;

export const COLORS = {
  skyTop: '#2b1b5e',
  skyMid: '#7c2d7e',
  skyLow: '#ff7e47',
  sun: '#ffd66e',
  sea: '#1d6f8e',
  seaLight: '#35a3b8',
  sand: '#f2c078',
  sandDark: '#e0a75e',
  grass: '#3f9e63',
  grassDark: '#358a54',
  road: '#4a4a58',
  roadAlt: '#51515f',
  rumbleA: '#f4f1e8',
  rumbleB: '#e64545',
  lane: '#f7f3df',
  ink: '#241433',
  paper: '#fff6e3',
  gold: '#ffc93c',
  coral: '#ff6b5e',
  teal: '#2ec4b6',
};

export const RACERS = [
  { name: 'YOU · PIP', short: 'PIP', body: '#ffcf3f', trim: '#e64545', helmet: '#fff6e3', skin: '#f2b183' },
  { name: 'MANGO', short: 'MANGO', body: '#ff8c42', trim: '#7c2d7e', helmet: '#ffcf3f', skin: '#8d5524' },
  { name: 'LULU', short: 'LULU', body: '#ff6bb5', trim: '#ffffff', helmet: '#7c2d7e', skin: '#ffdbac' },
  { name: 'ZED', short: 'ZED', body: '#3a86ff', trim: '#ffd66e', helmet: '#241433', skin: '#c68642' },
  { name: 'BRIO', short: 'BRIO', body: '#2ec4b6', trim: '#241433', helmet: '#ff6b5e', skin: '#f2b183' },
  { name: 'NOX', short: 'NOX', body: '#5e35b1', trim: '#2ec4b6', helmet: '#e0e0e0', skin: '#8d5524' },
  { name: 'FERN', short: 'FERN', body: '#43aa3f', trim: '#fff6e3', helmet: '#ff8c42', skin: '#ffdbac' },
  { name: 'TAKO', short: 'TAKO', body: '#e64545', trim: '#241433', helmet: '#3a86ff', skin: '#c68642' },
];

export const ITEMS = {
  pepper: {
    id: 'pepper',
    name: 'TURBO PEPPER',
    hint: 'SPACE — fiery boost',
    color: '#e64545',
    glyph: '🌶',
  },
  bubble: {
    id: 'bubble',
    name: 'BUBBLE GUARD',
    hint: 'SPACE — shield bubble',
    color: '#4cc9f0',
    glyph: '🫧',
  },
  honey: {
    id: 'honey',
    name: 'HONEY SLICK',
    hint: 'SPACE — drop behind',
    color: '#ffb703',
    glyph: '🍯',
  },
  comet: {
    id: 'comet',
    name: 'COMET SHELL',
    hint: 'SPACE — chase leader ahead',
    color: '#9b5de5',
    glyph: '☄',
  },
};

export const ITEM_ORDER = ['pepper', 'bubble', 'honey', 'comet'];

export function clamp(value, low, high) {
  return Math.max(low, Math.min(high, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function overlap(x1, w1, x2, w2, percent = 1) {
  const half1 = (w1 * percent) / 2;
  const half2 = (w2 * percent) / 2;
  return !(x1 + half1 < x2 - half2 || x1 - half1 > x2 + half2);
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '--:--.-';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

export function ordinal(place) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][place - 1] || `${place}th`;
}
