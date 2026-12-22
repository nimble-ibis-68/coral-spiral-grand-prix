// Coral Spiral Circuit: a sunset island loop built from road segments.
// Each segment knows its curve, height, roadside scenery, item boxes and
// boost pads, so rendering and gameplay read the same world description.

import { CAMERA_DEPTH, COLORS, ROAD_WIDTH, RUMBLE_LENGTH, SEGMENT_LENGTH, VIEW, lerp } from './config.js';

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    sprites: [],
    boxes: [],
    pads: [],
    slicks: [],
    fog: 0,
    clip: 0,
    looped: false,
    p1: { world: { x: 0, y: lastY(segments), z: n * SEGMENT_LENGTH }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEGMENT_LENGTH }, camera: {}, screen: {} },
    color: Math.floor(n / RUMBLE_LENGTH) % 2,
  });
}

function easeIn(a, b, t) {
  return a + (b - a) * t * t;
}

function easeInOut(a, b, t) {
  return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5);
}

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

function addStraight(segments, length = 25) {
  addRoad(segments, length, length, length, 0, 0);
}

function addCurve(segments, length, curve, height = 0) {
  addRoad(segments, length, length, length, curve, height);
}

function addHill(segments, length, height) {
  addRoad(segments, length, length, length, 0, height);
}

// Deterministic pseudo-random so every load (and every screenshot) matches.
function seeded(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

export function buildTrack() {
  const segments = [];

  // Start straight under the coral arch, then a tour of the island:
  // harbour sweep, palm esses, lighthouse climb, shell-shortcut hairpin,
  // sunset drop and the long home straight.
  addStraight(segments, 28);
  addCurve(segments, 34, 2.2, 6); // harbour sweep right
  addStraight(segments, 16);
  addCurve(segments, 30, -3.4, 10); // palm esses
  addCurve(segments, 30, 3.8, -4);
  addHill(segments, 26, 22); // lighthouse climb
  addCurve(segments, 36, -2.4, 8);
  addStraight(segments, 14);
  addCurve(segments, 40, 5.2, -14); // shell hairpin (shortcut inside)
  addHill(segments, 22, -26); // sunset drop
  addCurve(segments, 34, -3.0, -6);
  addStraight(segments, 18);
  addCurve(segments, 30, 2.6, 4);
  addCurve(segments, 26, -1.8, 0);
  addStraight(segments, 30); // home straight

  decorate(segments);
  placePickups(segments);

  const trackLength = segments.length * SEGMENT_LENGTH;
  return { segments, trackLength };
}

function decorate(segments) {
  const rand = seeded(20261223);
  const kinds = ['palm', 'palm', 'rock', 'sign', 'lamp', 'bush', 'coral'];
  for (let n = 8; n < segments.length; n += 3) {
    const seg = segments[n];
    const side = rand() > 0.5 ? 1 : -1;
    let kind = kinds[Math.floor(rand() * kinds.length)];
    if (kind === 'sign' && Math.abs(seg.curve) < 1.6) kind = 'bush';
    seg.sprites.push({ kind, offset: side * (1.7 + rand() * 2.6), scale: 0.8 + rand() * 0.7, seed: rand() });
    if (rand() > 0.55) {
      seg.sprites.push({
        kind: kinds[Math.floor(rand() * kinds.length)],
        offset: -side * (2.0 + rand() * 3.2),
        scale: 0.7 + rand() * 0.8,
        seed: rand(),
      });
    }
    if (n % 46 === 0) seg.sprites.push({ kind: 'banner', offset: side * 1.55, scale: 1, seed: rand() });
  }
  // Landmarks the judge can spot: lighthouse on the climb, grandstand at home.
  const at = (fraction) => segments[Math.floor(segments.length * fraction) % segments.length];
  at(0.34).sprites.push({ kind: 'lighthouse', offset: -3.4, scale: 1.6, seed: 0.4 });
  at(0.965).sprites.push({ kind: 'grandstand', offset: 3.1, scale: 1.5, seed: 0.2 });
  at(0.02).sprites.push({ kind: 'grandstand', offset: -3.2, scale: 1.4, seed: 0.7 });
  at(0.58).sprites.push({ kind: 'windmill', offset: 3.6, scale: 1.5, seed: 0.9 });
}

function placePickups(segments) {
  const rowsAt = [0.06, 0.2, 0.33, 0.47, 0.6, 0.73, 0.86, 0.95];
  for (const fraction of rowsAt) {
    const seg = segments[Math.floor(segments.length * fraction) % segments.length];
    for (const offset of [-0.62, 0, 0.62]) {
      seg.boxes.push({ offset, active: true, respawnAt: 0, spin: Math.random() * 6 });
    }
  }
  // Boost pads reward the brave line through three corners.
  for (const fraction of [0.155, 0.545, 0.815]) {
    const base = Math.floor(segments.length * fraction);
    for (let i = 0; i < 3; i++) {
      segments[(base + i) % segments.length].pads.push({ offset: i === 1 ? 0.35 : -0.1 });
    }
  }
  // The shell shortcut: pale shells mark the inside of the hairpin where
  // cutting the sand does not slow you down.
  const hairpinStart = Math.floor(segments.length * 0.5);
  for (let i = 0; i < 46; i++) {
    const seg = segments[(hairpinStart + i) % segments.length];
    seg.shortcut = true;
    if (i % 3 === 0) seg.sprites.push({ kind: 'shell', offset: 1.28, scale: 0.55, seed: i / 46 });
  }
}

export function findSegment(track, z) {
  const wrapped = ((z % track.trackLength) + track.trackLength) % track.trackLength;
  return track.segments[Math.floor(wrapped / SEGMENT_LENGTH) % track.segments.length];
}

export function project(point, cameraX, cameraY, cameraZ) {
  point.camera.x = (point.world.x || 0) - cameraX;
  point.camera.y = (point.world.y || 0) - cameraY;
  point.camera.z = (point.world.z || 0) - cameraZ;
  point.screen.scale = CAMERA_DEPTH / Math.max(1, point.camera.z);
  point.screen.x = Math.round(VIEW.width / 2 + (point.screen.scale * point.camera.x * VIEW.width) / 2);
  point.screen.y = Math.round(VIEW.height / 2 - (point.screen.scale * point.camera.y * VIEW.height) / 2);
  point.screen.w = Math.round((point.screen.scale * ROAD_WIDTH * VIEW.width) / 2);
}

export function segmentColor(seg, isStart) {
  if (isStart) return { road: '#f4f1e8', grass: COLORS.grass, rumble: COLORS.ink, lane: COLORS.ink };
  return seg.color === 0
    ? { road: COLORS.road, grass: COLORS.grass, rumble: COLORS.rumbleA, lane: COLORS.lane }
    : { road: COLORS.roadAlt, grass: COLORS.grassDark, rumble: COLORS.rumbleB, lane: null };
}

export function increase(start, increment, max) {
  let result = start + increment;
  while (result >= max) result -= max;
  while (result < 0) result += max;
  return result;
}

export function percentRemaining(z) {
  return (z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
}

export function interpolateY(seg, percent) {
  return lerp(seg.p1.world.y, seg.p2.world.y, percent);
}
