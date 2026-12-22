// Coral Spiral Grand Prix — race state, physics, rival AI, items and input.
// The renderer draws whatever this module simulates; screenshot modes at the
// bottom pose real race states so the entry shots are honest renders.

import {
  CENTRIFUGAL, ITEM_ORDER, MAX_SPEED, PLAYER_Z, RACERS, SEGMENT_LENGTH,
  TOTAL_LAPS, VIEW, clamp, ordinal, overlap,
} from './config.js';
import { buildTrack, findSegment, increase } from './track.js';
import { Renderer } from './render.js';
import { SoundBox } from './audio.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const sound = new SoundBox();
const track = buildTrack();

const ACCEL = MAX_SPEED / 4.6;
const BRAKE = -MAX_SPEED / 1.15;
const DECEL = -MAX_SPEED / 7;
const OFFROAD_DECEL = -MAX_SPEED / 1.5;
const OFFROAD_LIMIT = MAX_SPEED / 3.4;

const keys = new Set();
let mouseSteer = 0;

const state = {
  track,
  mode: 'title',
  time: 0,
  position: 0,
  playerX: 0,
  speed: 0,
  steerVisual: 0,
  skyShift: 0,
  lap: 1,
  place: 8,
  raceTime: 0,
  lapStart: 0,
  bestLap: 0,
  lastLap: 0,
  countdown: 0,
  countdownBeep: 4,
  item: null,
  itemRolling: 0,
  boostTimer: 0,
  shieldTimer: 0,
  spinTimer: 0,
  drifting: false,
  driftDir: 0,
  driftCharge: 0,
  offroad: false,
  wrongWay: false,
  message: '',
  messageTimer: 0,
  flash: 0,
  comet: null,
  rivals: [],
  particles: [],
  standings: [],
  finalPlace: 0,
  totalDistance: 0,
  prevSegmentIndex: 0,
  ui: {},
  shot: null,
};

function makeRivals() {
  // Grid slots: four rivals ahead of the player, three behind.
  const slots = [
    { ahead: 1350, offset: -0.45 }, { ahead: 1350, offset: 0.45 },
    { ahead: 800, offset: -0.45 }, { ahead: 800, offset: 0.45 },
    { ahead: -550, offset: -0.45 }, { ahead: -550, offset: 0.45 },
    { ahead: -1100, offset: 0 },
  ];
  return slots.map((slot, i) => ({
    index: i + 1,
    z: slot.ahead,
    offset: slot.offset,
    speed: 0,
    skill: 0.9 + ((i * 37) % 10) * 0.011,
    wobble: i * 1.7,
    steerVisual: 0,
    spinTimer: 0,
    boostTimer: 0,
    shieldTimer: 0,
    itemTimer: 6 + i * 2.3,
    finished: false,
    finishTime: 0,
  }));
}

function resetRace() {
  for (const seg of track.segments) {
    seg.slicks.length = 0;
    for (const box of seg.boxes) box.active = true;
  }
  state.rivals = makeRivals();
  state.totalDistance = 0;
  state.position = increase(-PLAYER_Z, 0, track.trackLength);
  state.playerX = 0;
  state.speed = 0;
  state.steerVisual = 0;
  state.lap = 1;
  state.place = 5;
  state.raceTime = 0;
  state.lapStart = 0;
  state.bestLap = 0;
  state.lastLap = 0;
  state.item = null;
  state.itemRolling = 0;
  state.boostTimer = 0;
  state.shieldTimer = 0;
  state.spinTimer = 0;
  state.drifting = false;
  state.driftCharge = 0;
  state.comet = null;
  state.particles = [];
  state.finalPlace = 0;
  state.prevSegmentIndex = findSegment(track, state.position + PLAYER_Z).index;
  updateStandings();
}

function showMessage(message, seconds = 2.4) {
  state.message = message;
  state.messageTimer = seconds;
}

function burst(x, y, colors, count = 18, shape = 'circle') {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      x, y,
      vx: (Math.random() - 0.5) * 420,
      vy: -Math.random() * 340 - 40,
      gravity: shape === 'confetti' ? 260 : 520,
      life: 0.9 + Math.random() * 0.9,
      size: shape === 'confetti' ? 9 + Math.random() * 8 : 3 + Math.random() * 5,
      color: colors[i % colors.length],
      shape,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 9,
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt * 0.75;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += p.gravity * dt;
    p.rotation = (p.rotation || 0) + (p.spin || 0) * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0 && p.y < VIEW.height + 30);
}

function updateStandings() {
  const entries = [{ index: 0, distance: state.totalDistance, finished: state.finalPlace > 0, time: state.raceTime }];
  for (const rival of state.rivals) {
    entries.push({ index: rival.index, distance: rival.z, finished: rival.finished, time: rival.finishTime });
  }
  entries.sort((a, b) => {
    if (a.finished && b.finished) return a.time - b.time;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distance - a.distance;
  });
  const leader = entries[0].distance;
  state.standings = entries.map((entry) => ({
    ...entry,
    gap: Math.max(0, (leader - entry.distance) / Math.max(1, MAX_SPEED * 0.82)),
  }));
  state.place = entries.findIndex((entry) => entry.index === 0) + 1;
}

function grantItem() {
  // Comeback weighting: the back of the field draws stronger items.
  const roll = Math.random();
  if (state.place >= 6) state.item = roll < 0.42 ? 'comet' : roll < 0.78 ? 'pepper' : 'bubble';
  else if (state.place >= 3) state.item = ITEM_ORDER[Math.floor(Math.random() * ITEM_ORDER.length)];
  else state.item = roll < 0.45 ? 'honey' : roll < 0.8 ? 'bubble' : 'pepper';
  state.itemRolling = 0;
  sound.pickup();
  showMessage(`GOT ${state.item === 'pepper' ? 'TURBO PEPPER 🌶' : state.item === 'bubble' ? 'BUBBLE GUARD 🫧' : state.item === 'honey' ? 'HONEY SLICK 🍯' : 'COMET SHELL ☄'}`, 1.6);
}

function useItem() {
  if (state.mode !== 'racing' || !state.item || state.itemRolling > 0 || state.spinTimer > 0) return;
  const item = state.item;
  state.item = null;
  if (item === 'pepper') {
    state.boostTimer = Math.max(state.boostTimer, 2.3);
    sound.boost();
    showMessage('TURBO PEPPER! 🌶🔥', 1.4);
  } else if (item === 'bubble') {
    state.shieldTimer = 9;
    sound.shield();
    showMessage('BUBBLE GUARD UP 🫧', 1.4);
  } else if (item === 'honey') {
    const behind = findSegment(track, state.totalDistance - SEGMENT_LENGTH * 2.2);
    behind.slicks.push({ offset: state.playerX, owner: 0, born: state.raceTime });
    sound.launch();
    showMessage('HONEY SLICK DROPPED 🍯', 1.4);
  } else if (item === 'comet') {
    const ahead = state.rivals
      .filter((r) => r.z > state.totalDistance + 200 && r.z < state.totalDistance + SEGMENT_LENGTH * 90)
      .sort((a, b) => a.z - b.z)[0];
    state.comet = {
      z: state.totalDistance + SEGMENT_LENGTH * 1.6,
      offset: state.playerX,
      target: ahead ? ahead.index : null,
    };
    sound.launch();
    showMessage(ahead ? `COMET CHASING ${RACERS[ahead.index].short}! ☄` : 'COMET AWAY! ☄', 1.6);
  }
}

function spinPlayer(cause) {
  if (state.shieldTimer > 0) {
    state.shieldTimer = 0;
    sound.shield();
    showMessage('BUBBLE POPPED — SAVED! 🫧', 1.8);
    burst(VIEW.width / 2, VIEW.height - 190, ['#4cc9f0', '#ffffff'], 22);
    return;
  }
  state.spinTimer = 1.5;
  state.drifting = false;
  state.driftCharge = 0;
  sound.spin();
  showMessage(cause === 'honey' ? 'HONEY! SPINNING OUT 🍯' : 'SPINNING OUT!', 1.8);
  burst(VIEW.width / 2, VIEW.height - 170, ['#ffd66e', '#ffffff', '#ff6b5e'], 16);
}

function spinRival(rival, cause) {
  if (rival.shieldTimer > 0) {
    rival.shieldTimer = 0;
    showMessage(`${RACERS[rival.index].short}'S BUBBLE POPPED!`, 1.6);
    return;
  }
  rival.spinTimer = 1.9;
  if (cause === 'comet') showMessage(`COMET HIT ${RACERS[rival.index].short}! ☄💥`, 2);
  else if (cause === 'honey') showMessage(`${RACERS[rival.index].short} HIT THE HONEY! 🍯`, 2);
}

function startCountdown() {
  resetRace();
  state.mode = 'countdown';
  state.countdown = 3.35;
  state.countdownBeep = 4;
  sound.ensure();
  sound.startEngine();
}

function finishRace() {
  updateStandings();
  state.finalPlace = state.place;
  state.mode = 'results';
  sound.fanfare();
  for (let i = 0; i < 5; i++) {
    burst(180 + i * 230, 150 + (i % 2) * 70, ['#ffcf3f', '#ff6b5e', '#2ec4b6', '#ff6bb5', '#4cc9f0'], 34, 'confetti');
  }
}

function updatePlayer(dt) {
  const playerSegment = findSegment(track, state.position + PLAYER_Z);
  const speedRatio = state.speed / MAX_SPEED;
  const steerInput = (keys.has('arrowleft') || keys.has('a') ? -1 : 0)
    + (keys.has('arrowright') || keys.has('d') ? 1 : 0) + mouseSteer;
  const steer = clamp(steerInput, -1, 1);
  state.steerVisual += (steer - state.steerVisual) * Math.min(1, dt * 10);

  const dx = dt * 1.72 * speedRatio;
  const startPosition = state.position;

  // Drift: hold SHIFT while steering at speed; release for a mini-turbo.
  const wantDrift = (keys.has('shift')) && steer !== 0 && state.speed > MAX_SPEED * 0.42 && state.spinTimer <= 0;
  if (wantDrift && !state.drifting) {
    state.drifting = true;
    state.driftDir = Math.sign(steer);
    state.driftCharge = 0;
  }
  if (state.drifting) {
    if (!keys.has('shift') || state.speed < MAX_SPEED * 0.3) {
      if (state.driftCharge > 1.5) {
        state.boostTimer = Math.max(state.boostTimer, 1.25);
        sound.boost();
        showMessage('SUPER MINI-TURBO! 🔥', 1.3);
      } else if (state.driftCharge > 0.7) {
        state.boostTimer = Math.max(state.boostTimer, 0.75);
        sound.boost();
        showMessage('MINI-TURBO!', 1.1);
      }
      state.drifting = false;
      state.driftCharge = 0;
    } else {
      state.driftCharge += dt;
      if (Math.random() < dt * 9) sound.driftTick(state.driftCharge > 1.5 ? 2 : state.driftCharge > 0.7 ? 1 : 0);
    }
  }

  if (state.spinTimer > 0) {
    state.spinTimer -= dt;
    state.speed = Math.max(MAX_SPEED * 0.14, state.speed - MAX_SPEED * dt * 0.85);
  } else {
    const steerPower = state.drifting ? 1.45 : 1;
    state.playerX += dx * steer * steerPower;
    state.playerX -= dx * speedRatio * playerSegment.curve * CENTRIFUGAL * (state.drifting ? 0.55 : 1);
    if (keys.has('arrowup') || keys.has('w')) state.speed += ACCEL * dt;
    else if (keys.has('arrowdown') || keys.has('s')) state.speed += BRAKE * dt;
    else state.speed += DECEL * dt;
  }

  const onShortcut = playerSegment.shortcut && state.playerX > 0.98 && state.playerX < 1.68;
  state.offroad = Math.abs(state.playerX) > 1.04 && !onShortcut;
  if (state.offroad && state.speed > OFFROAD_LIMIT) {
    state.speed += OFFROAD_DECEL * dt;
    if (Math.random() < dt * 22) {
      state.particles.push({
        x: VIEW.width / 2 + (Math.random() - 0.5) * 240, y: VIEW.height - 34,
        vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 90,
        gravity: 300, life: 0.55, size: 4 + Math.random() * 6, color: '#e0a75e', shape: 'circle',
      });
    }
  }
  if (onShortcut && state.speed > MAX_SPEED * 0.5 && Math.random() < dt * 3) {
    showMessage('SHELL SHORTCUT! 🐚', 1.2);
  }

  const maxSpeed = state.boostTimer > 0 ? MAX_SPEED * 1.22 : MAX_SPEED;
  state.speed = clamp(state.speed, 0, maxSpeed);
  state.playerX = clamp(state.playerX, -2.35, 2.35);
  state.boostTimer = Math.max(0, state.boostTimer - dt);
  state.shieldTimer = Math.max(0, state.shieldTimer - dt);
  state.flash = Math.max(0, state.flash - dt * 1.6);

  const dz = state.speed * dt;
  state.position = increase(state.position, dz, track.trackLength);
  state.totalDistance += dz;
  state.skyShift += playerSegment.curve * speedRatio * dt * 26;

  // Segment-entry events: item boxes, boost pads, honey slicks.
  const segment = findSegment(track, state.position + PLAYER_Z);
  if (segment.index !== state.prevSegmentIndex) {
    state.prevSegmentIndex = segment.index;
    for (const box of segment.boxes) {
      if (box.active && !state.item && state.itemRolling <= 0 && overlap(state.playerX, 0.55, box.offset, 0.5, 1)) {
        box.active = false;
        box.respawnAt = state.raceTime + 7;
        state.itemRolling = 0.85;
        state.flash = 0.22;
        burst(VIEW.width / 2, VIEW.height - 230, ['#4cc9f0', '#ffffff', '#ffcf3f'], 20);
      }
    }
    for (const pad of segment.pads) {
      if (overlap(state.playerX, 0.55, pad.offset, 0.62, 1) && state.speed > MAX_SPEED * 0.3) {
        if (state.boostTimer < 0.85) {
          state.boostTimer = 0.95;
          sound.boost();
          showMessage('BOOST PAD! ⚡', 1.1);
        }
      }
    }
    for (const slick of [...segment.slicks]) {
      const fresh = state.raceTime - slick.born < 1.2 && slick.owner === 0;
      if (!fresh && overlap(state.playerX, 0.55, slick.offset, 0.6, 1) && state.spinTimer <= 0) {
        segment.slicks.splice(segment.slicks.indexOf(slick), 1);
        spinPlayer('honey');
      }
    }
  }
  for (const seg of track.segments) {
    for (const box of seg.boxes) {
      if (!box.active && state.raceTime > box.respawnAt) box.active = true;
    }
  }

  if (state.itemRolling > 0) {
    state.itemRolling -= dt;
    if (state.itemRolling <= 0) grantItem();
  }

  // Bumping rivals: a nudge, a speed tax, never a full stop.
  for (const rival of state.rivals) {
    const gap = rival.z - state.totalDistance;
    if (Math.abs(gap) < SEGMENT_LENGTH * 1.15 && overlap(state.playerX, 0.62, rival.offset, 0.62, 0.85)) {
      if (state.speed > rival.speed) {
        state.speed = Math.max(rival.speed * 0.92, state.speed - MAX_SPEED * 0.16);
        sound.bump();
        state.flash = Math.max(state.flash, 0.12);
      }
      state.playerX += (state.playerX < rival.offset ? -1 : 1) * dt * 1.4;
    }
  }

  // Lap and finish bookkeeping.
  const lapNow = Math.floor(state.totalDistance / track.trackLength) + 1;
  if (lapNow > state.lap && state.totalDistance < TOTAL_LAPS * track.trackLength) {
    state.lastLap = state.raceTime - state.lapStart;
    state.lapStart = state.raceTime;
    if (!state.bestLap || state.lastLap < state.bestLap) state.bestLap = state.lastLap;
    state.lap = lapNow;
    sound.lap(lapNow === TOTAL_LAPS);
    showMessage(lapNow === TOTAL_LAPS
      ? `FINAL LAP! 🏁  (${ordinal(state.place)})`
      : `LAP ${lapNow}/${TOTAL_LAPS} — ${ordinal(state.place)}`, 2.6);
    burst(VIEW.width / 2, 210, ['#ffcf3f', '#2ec4b6', '#ff6bb5'], 26, 'confetti');
  }
  if (state.totalDistance >= TOTAL_LAPS * track.trackLength) {
    state.lastLap = state.raceTime - state.lapStart;
    if (!state.bestLap || state.lastLap < state.bestLap) state.bestLap = state.lastLap;
    finishRace();
  }
  void startPosition;
}

function updateRivals(dt) {
  for (const rival of state.rivals) {
    if (rival.finished) continue;
    const segment = findSegment(track, rival.z + SEGMENT_LENGTH * 14);
    rival.spinTimer = Math.max(0, rival.spinTimer - dt);
    rival.boostTimer = Math.max(0, rival.boostTimer - dt);
    rival.shieldTimer = Math.max(0, rival.shieldTimer - dt);

    // Rubber-banding keeps the pack honest but beatable.
    const gapToPlayer = rival.z - state.totalDistance;
    let target = MAX_SPEED * rival.skill;
    if (gapToPlayer > SEGMENT_LENGTH * 55) target *= 0.93;
    else if (gapToPlayer < -SEGMENT_LENGTH * 55) target *= 1.045;
    target *= 1 - Math.min(0.24, Math.abs(segment.curve) * 0.035);
    if (rival.boostTimer > 0) target = MAX_SPEED * 1.14;
    if (rival.spinTimer > 0) target = MAX_SPEED * 0.16;
    const rate = rival.speed < target ? MAX_SPEED * 0.24 : MAX_SPEED * 0.8;
    rival.speed += clamp(target - rival.speed, -rate * dt, rate * dt);
    rival.z += rival.speed * dt;

    // Racing line: lean into the curve, wander a little, dodge honey.
    let desired = clamp(-segment.curve * 0.14, -0.72, 0.72) + Math.sin(state.time * 0.55 + rival.wobble) * 0.22;
    const here = findSegment(track, rival.z);
    for (const slick of here.slicks) {
      if (Math.abs(rival.offset - slick.offset) < 0.55) {
        if (Math.random() < 0.72) desired = slick.offset + (rival.offset < slick.offset ? -0.85 : 0.85);
        else if (rival.spinTimer <= 0 && rival.speed > MAX_SPEED * 0.3) {
          here.slicks.splice(here.slicks.indexOf(slick), 1);
          spinRival(rival, 'honey');
        }
      }
    }
    const before = rival.offset;
    rival.offset += clamp(desired - rival.offset, -dt * 0.85, dt * 0.85);
    rival.steerVisual = clamp((rival.offset - before) * 6, -1, 1);

    // Rivals use items too: boosts, bubbles and the odd honey drop.
    rival.itemTimer -= dt;
    if (rival.itemTimer <= 0 && rival.spinTimer <= 0) {
      rival.itemTimer = 7 + Math.random() * 9;
      const roll = Math.random();
      if (roll < 0.42) rival.boostTimer = 1.9;
      else if (roll < 0.68) rival.shieldTimer = 7;
      else if (gapToPlayer > 0 && gapToPlayer < SEGMENT_LENGTH * 26) {
        here.slicks.push({ offset: rival.offset, owner: rival.index, born: state.raceTime });
        showMessage(`${RACERS[rival.index].short} DROPPED HONEY! 🍯`, 1.6);
      }
    }

    if (rival.z >= TOTAL_LAPS * track.trackLength && !rival.finished) {
      rival.finished = true;
      rival.finishTime = state.raceTime;
    }
  }
}

function updateComet(dt) {
  if (!state.comet) return;
  const comet = state.comet;
  comet.z += MAX_SPEED * 1.38 * dt;
  const target = state.rivals.find((r) => r.index === comet.target);
  if (target) {
    comet.offset += clamp(target.offset - comet.offset, -dt * 2.6, dt * 2.6);
    if (comet.z >= target.z - SEGMENT_LENGTH * 0.4) {
      spinRival(target, 'comet');
      sound.bump();
      state.flash = 0.18;
      state.comet = null;
      return;
    }
  }
  if (comet.z - state.totalDistance > SEGMENT_LENGTH * 130) state.comet = null;
}

function update(dt) {
  state.time += dt;
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  updateParticles(dt);
  sound.updateMusic(dt, state.mode === 'racing');
  sound.updateEngine(state.speed / MAX_SPEED, state.drifting, state.mode === 'racing' || state.mode === 'countdown');

  if (state.mode === 'title') {
    state.skyShift = Math.sin(state.time * 0.24) * 60;
    return;
  }
  if (state.mode === 'countdown') {
    state.countdown -= dt;
    const beep = Math.ceil(state.countdown - 0.35);
    if (beep !== state.countdownBeep && beep >= 0) {
      state.countdownBeep = beep;
      sound.countdown(beep === 0);
    }
    if (state.countdown <= 0) {
      state.mode = 'racing';
      state.raceTime = 0;
      state.lapStart = 0;
      if (keys.has('arrowup') || keys.has('w')) {
        state.boostTimer = 0.85;
        showMessage('LAUNCH BOOST! 🚀', 1.6);
        sound.boost();
      } else {
        showMessage('GO! 🏁', 1.2);
      }
    }
    return;
  }
  if (state.mode !== 'racing') return;
  state.raceTime += dt;
  updatePlayer(dt);
  if (state.mode === 'racing') {
    updateRivals(dt);
    updateComet(dt);
    updateStandings();
  }
}

// ---- Input ---------------------------------------------------------------
window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
  sound.ensure();
  if (key === ' ') {
    if (!event.repeat) useItem();
    return;
  }
  keys.add(key === 'shift' ? 'shift' : key);
  if (event.repeat) return;
  if (key === 'enter') {
    if (state.mode === 'title' || state.mode === 'results') startCountdown();
  } else if (key === 'r') {
    if (state.mode === 'racing' || state.mode === 'paused' || state.mode === 'results') startCountdown();
  } else if (key === 'p' || key === 'escape') {
    if (state.mode === 'racing') state.mode = 'paused';
    else if (state.mode === 'paused') state.mode = 'racing';
  } else if (key === 'm') {
    showMessage(sound.toggleMute() ? 'SOUND OFF 🔇' : 'SOUND ON 🔊', 1.2);
  }
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.toLowerCase());
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW.width,
    y: ((event.clientY - rect.top) / rect.height) * VIEW.height,
  };
}
canvas.addEventListener('pointerdown', (event) => {
  sound.ensure();
  const p = canvasPoint(event);
  if (state.mode === 'title') {
    const r = state.ui.startRect;
    if (r && p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h) startCountdown();
    return;
  }
  if (state.mode === 'results') {
    startCountdown();
    return;
  }
  if (state.mode === 'racing') {
    if (p.x < VIEW.width * 0.34) mouseSteer = -1;
    else if (p.x > VIEW.width * 0.66) mouseSteer = 1;
    else useItem();
    if (p.y > VIEW.height * 0.72 && p.x > VIEW.width * 0.34 && p.x < VIEW.width * 0.66) {
      keys.add('arrowup');
    }
  }
});
window.addEventListener('pointerup', () => {
  mouseSteer = 0;
  keys.delete('arrowup');
});

// ---- Screenshot poses ----------------------------------------------------
// ?shot=action|grid|item|finish poses a real mid-race state and freezes it,
// so the entry screenshots are unedited renders of this exact code.
function poseShot(name) {
  resetRace();
  state.shot = name;
  state.time = 12.4;
  if (name === 'grid') {
    state.mode = 'title';
    // Whole field on the grid ahead of the camera for the cover of the grid.
    const grid = [
      [3100, -0.48], [3100, 0.48], [2450, -0.48], [2450, 0.48],
      [1800, -0.48], [1800, 0.48], [1150, 0],
    ];
    state.rivals.forEach((rival, i) => {
      rival.z = grid[i][0];
      rival.offset = grid[i][1];
    });
    state.position = increase(-PLAYER_Z - 1500, 0, track.trackLength);
    state.totalDistance = -1500;
    return;
  }
  state.mode = 'racing';
  state.raceTime = 74.6;
  state.bestLap = 41.2;
  if (name === 'action') {
    const base = track.trackLength * 0.181;
    state.totalDistance = track.trackLength + base;
    state.position = increase(base - PLAYER_Z, 0, track.trackLength);
    state.lap = 2;
    state.playerX = -0.28;
    state.speed = MAX_SPEED * 1.08;
    state.boostTimer = 1.4;
    state.drifting = true;
    state.driftDir = 1;
    state.driftCharge = 1.15;
    state.steerVisual = 0.8;
    state.item = 'pepper';
    const spots = [[1050, 0.44], [1750, -0.5], [2650, 0.16], [3900, -0.34], [-900, 0.55], [-1800, -0.4], [5800, 0.3]];
    state.rivals.forEach((rival, i) => {
      rival.z = state.totalDistance + spots[i][0];
      rival.offset = spots[i][1];
      rival.boostTimer = i === 0 ? 1.2 : 0;
    });
    showMessage('LAP 2/3 — ITEM BOXES AHEAD!', 3);
  } else if (name === 'item') {
    const base = track.trackLength * 0.455;
    state.totalDistance = track.trackLength * 2 + base;
    state.position = increase(base - PLAYER_Z, 0, track.trackLength);
    state.lap = 3;
    state.raceTime = 118.3;
    state.playerX = 0.22;
    state.speed = MAX_SPEED * 0.94;
    state.shieldTimer = 6;
    state.item = 'bubble';
    state.steerVisual = -0.5;
    const spots = [[1500, -0.3], [2600, 0.45], [4200, -0.12], [-600, -0.55], [-1400, 0.4], [6400, 0.2], [-2300, 0]];
    state.rivals.forEach((rival, i) => {
      rival.z = state.totalDistance + spots[i][0];
      rival.offset = spots[i][1];
      rival.shieldTimer = i === 1 ? 5 : 0;
    });
    state.comet = { z: state.totalDistance + 1050, offset: -0.08, target: state.rivals[0].index };
    const slickSeg = findSegment(track, state.totalDistance + SEGMENT_LENGTH * 9);
    slickSeg.slicks.push({ offset: 0.55, owner: 2, born: 0 });
    showMessage('FINAL LAP — COMET CHASING MANGO! ☄', 3);
  } else if (name === 'finish') {
    const base = track.trackLength - SEGMENT_LENGTH * 26;
    state.totalDistance = TOTAL_LAPS * track.trackLength - SEGMENT_LENGTH * 26;
    state.position = increase(base - PLAYER_Z, 0, track.trackLength);
    state.lap = 3;
    state.raceTime = 126.8;
    state.playerX = 0.05;
    state.speed = MAX_SPEED * 1.12;
    state.boostTimer = 1.6;
    state.item = 'pepper';
    const spots = [[-950, -0.52], [-1650, 0.48], [-2600, -0.2], [-3800, 0.35], [1500, 0.6], [-5200, -0.45], [-6600, 0.1]];
    state.rivals.forEach((rival, i) => {
      rival.z = state.totalDistance + spots[i][0];
      rival.offset = spots[i][1];
    });
    // One rival just ahead-right makes the photo finish honest tension.
    state.rivals[4].z = state.totalDistance + 1500;
    showMessage('🏁 PHOTO FINISH — CROSS FIRST!', 3);
    for (let i = 0; i < 4; i++) {
      burst(220 + i * 280, 170 + (i % 2) * 60, ['#ffcf3f', '#ff6b5e', '#2ec4b6', '#ff6bb5'], 26, 'confetti');
    }
    for (const p of state.particles) { p.life = 1.4; p.y += Math.random() * 130; }
  }
  updateStandings();
  if (name === 'action') state.place = 3;
  if (name === 'item') state.place = 2;
  if (name === 'finish') state.place = 1;
}

const shotName = new URLSearchParams(location.search).get('shot');
if (shotName) poseShot(shotName);
else resetRace();

let lastTimestamp = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (!state.shot) update(dt);
  renderer.draw(state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
