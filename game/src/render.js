// Canvas renderer: sunset sky, pseudo-3D road, vector karts and scenery,
// HUD, title grid and results podium. No images — every pixel is drawn.

import {
  CAMERA_HEIGHT, COLORS, DRAW_DISTANCE, FOG_DENSITY, ITEMS, PLAYER_Z,
  RACERS, ROAD_WIDTH, SEGMENT_LENGTH, TOTAL_LAPS, VIEW, clamp, formatTime, ordinal,
} from './config.js';
import { findSegment, increase, percentRemaining, project, segmentColor } from './track.js';

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r, fill, stroke = null, lineWidth = 3) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth; ctx.stroke(); }
}

function text(ctx, value, x, y, size, color = COLORS.paper, align = 'left', weight = 900) {
  ctx.font = `${weight} ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(36,20,51,0.55)';
  ctx.fillText(value, x + 3, y + 3);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    canvas.width = VIEW.width;
    canvas.height = VIEW.height;
  }

  draw(state) {
    const ctx = this.ctx;
    this.drawSky(state);
    this.drawRoad(state);
    this.drawPlayerKart(state);
    this.drawEffects(state);
    if (state.mode === 'title') this.drawTitle(state);
    else if (state.mode === 'results') this.drawResults(state);
    else this.drawHud(state);
    if (state.mode === 'countdown') this.drawCountdown(state);
    if (state.mode === 'paused') this.drawPaused(state);
    if (state.flash > 0) {
      ctx.fillStyle = `rgba(255,214,110,${Math.min(0.35, state.flash)})`;
      ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    }
  }

  drawSky(state) {
    const ctx = this.ctx;
    const horizon = VIEW.height * 0.52;
    const grad = ctx.createLinearGradient(0, 0, 0, horizon + 60);
    grad.addColorStop(0, COLORS.skyTop);
    grad.addColorStop(0.45, COLORS.skyMid);
    grad.addColorStop(0.8, COLORS.skyLow);
    grad.addColorStop(1, '#ffb26e');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);

    // Sun with a soft halo, drifting slowly against the steering.
    const sunX = VIEW.width * 0.72 - state.skyShift * 0.4;
    const sunY = horizon - 128;
    const halo = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, 190);
    halo.addColorStop(0, 'rgba(255,214,110,0.85)');
    halo.addColorStop(1, 'rgba(255,126,71,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,126,71,0.35)';
    ctx.fillRect(sunX - 52, sunY + 16, 104, 7);
    ctx.fillRect(sunX - 52, sunY + 30, 104, 5);

    // Stars up top, clouds as layered ellipses.
    ctx.fillStyle = 'rgba(255,246,227,0.8)';
    for (let i = 0; i < 46; i++) {
      const x = ((i * 173 + 41) % VIEW.width) - state.skyShift * 0.12;
      const y = (i * 67) % 170;
      ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
      ctx.fillRect(((x % VIEW.width) + VIEW.width) % VIEW.width, y, 2.4, 2.4);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 7; i++) {
      const cx = (((i * 263 + 90 - state.skyShift * (0.25 + i * 0.05)) % (VIEW.width + 320)) + VIEW.width + 320) % (VIEW.width + 320) - 160;
      const cy = 58 + (i % 4) * 44;
      ctx.fillStyle = i % 2 ? 'rgba(255,183,165,0.75)' : 'rgba(124,45,126,0.55)';
      for (const [dx, dy, r] of [[0, 0, 34], [38, 6, 26], [-38, 8, 24], [12, -14, 24]]) {
        ctx.beginPath();
        ctx.ellipse(cx + dx, cy + dy, r * 1.7, r * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Hot-air balloons and distant island silhouettes over the sea.
    this.balloon(352 - state.skyShift * 0.2, 96, 24, COLORS.coral, COLORS.gold);
    this.balloon(902 - state.skyShift * 0.3, 66, 17, COLORS.teal, COLORS.paper);
    ctx.fillStyle = '#4a2566';
    ctx.beginPath();
    ctx.moveTo(0, horizon);
    ctx.lineTo(120, horizon - 58);
    ctx.lineTo(300, horizon - 18);
    ctx.lineTo(470, horizon - 74);
    ctx.lineTo(660, horizon - 22);
    ctx.lineTo(880, horizon - 64);
    ctx.lineTo(1080, horizon - 16);
    ctx.lineTo(VIEW.width, horizon - 48);
    ctx.lineTo(VIEW.width, horizon);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.sea;
    ctx.fillRect(0, horizon, VIEW.width, VIEW.height - horizon);
    ctx.fillStyle = 'rgba(53,163,184,0.5)';
    for (let i = 0; i < 26; i++) {
      const y = horizon + 8 + ((i * 29) % 120);
      const x = ((i * 211 + Math.sin(state.time * 0.7 + i) * 14) % VIEW.width + VIEW.width) % VIEW.width;
      ctx.fillRect(x, y, 34 + (i % 4) * 12, 3);
    }
  }

  balloon(x, y, r, colorA, colorB) {
    const ctx = this.ctx;
    for (let i = -2; i <= 2; i++) {
      ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
      ctx.beginPath();
      ctx.ellipse(x + i * r * 0.34, y, r * 0.36, r, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(36,20,51,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - r * 0.5, y + r * 0.8);
    ctx.lineTo(x - 9, y + r + 20);
    ctx.moveTo(x + r * 0.5, y + r * 0.8);
    ctx.lineTo(x + 9, y + r + 20);
    ctx.stroke();
    ctx.fillStyle = '#8a5a33';
    ctx.fillRect(x - 11, y + r + 20, 22, 15);
  }

  drawRoad(state) {
    const ctx = this.ctx;
    // Ground base so the near edge never shows the sea strip below the road.
    ctx.fillStyle = COLORS.grassDark;
    ctx.fillRect(0, VIEW.height * 0.52, VIEW.width, VIEW.height * 0.48);
    const track = state.track;
    const baseSegment = findSegment(track, state.position);
    const basePercent = percentRemaining(state.position);
    const playerSegment = findSegment(track, state.position + PLAYER_Z);
    const playerPercent = percentRemaining(state.position + PLAYER_Z);
    const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;
    let maxY = VIEW.height;
    let x = 0;
    let dx = -(baseSegment.curve * basePercent);

    for (let n = 0; n < DRAW_DISTANCE; n++) {
      const seg = track.segments[(baseSegment.index + n) % track.segments.length];
      seg.looped = seg.index < baseSegment.index;
      seg.fog = Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DISTANCE, 2) * 3.2);
      seg.clip = maxY;
      const cameraZ = state.position - (seg.looped ? track.trackLength : 0);
      project(seg.p1, state.playerX * ROAD_WIDTH - x, playerY + CAMERA_HEIGHT, cameraZ);
      project(seg.p2, state.playerX * ROAD_WIDTH - x - dx, playerY + CAMERA_HEIGHT, cameraZ);
      x += dx;
      dx += seg.curve;
      seg.p1.camera.z = Math.max(1, seg.p1.camera.z);
      if (seg.p1.camera.z <= CAMERA_HEIGHT || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
      const isStart = seg.index < 3;
      const c = segmentColor(seg, isStart);
      const sandBand = seg.color === 0 ? COLORS.sand : COLORS.sandDark;
      // Ground: sand shoulder fading to grass, then road with rumble strips.
      ctx.fillStyle = c.grass;
      ctx.fillRect(0, seg.p2.screen.y, VIEW.width, seg.p1.screen.y - seg.p2.screen.y);
      polygon(ctx, 0, seg.p1.screen.y, VIEW.width, seg.p1.screen.y, VIEW.width, seg.p2.screen.y, 0, seg.p2.screen.y, c.grass);
      const r1 = seg.p1.screen.w / 5.2;
      const r2 = seg.p2.screen.w / 5.2;
      const s1 = seg.p1.screen.w * 1.45;
      const s2 = seg.p2.screen.w * 1.45;
      polygon(ctx, seg.p1.screen.x - s1, seg.p1.screen.y, seg.p1.screen.x + s1, seg.p1.screen.y,
        seg.p2.screen.x + s2, seg.p2.screen.y, seg.p2.screen.x - s2, seg.p2.screen.y, sandBand);
      polygon(ctx, seg.p1.screen.x - seg.p1.screen.w - r1, seg.p1.screen.y, seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.y,
        seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.y, seg.p2.screen.x - seg.p2.screen.w - r2, seg.p2.screen.y, c.rumble);
      polygon(ctx, seg.p1.screen.x + seg.p1.screen.w + r1, seg.p1.screen.y, seg.p1.screen.x + seg.p1.screen.w, seg.p1.screen.y,
        seg.p2.screen.x + seg.p2.screen.w, seg.p2.screen.y, seg.p2.screen.x + seg.p2.screen.w + r2, seg.p2.screen.y, c.rumble);
      polygon(ctx, seg.p1.screen.x - seg.p1.screen.w, seg.p1.screen.y, seg.p1.screen.x + seg.p1.screen.w, seg.p1.screen.y,
        seg.p2.screen.x + seg.p2.screen.w, seg.p2.screen.y, seg.p2.screen.x - seg.p2.screen.w, seg.p2.screen.y, c.road);
      if (seg.shortcut) {
        // Pale shell path on the inside of the hairpin.
        polygon(ctx, seg.p1.screen.x + seg.p1.screen.w * 0.98, seg.p1.screen.y,
          seg.p1.screen.x + seg.p1.screen.w * 1.62, seg.p1.screen.y,
          seg.p2.screen.x + seg.p2.screen.w * 1.62, seg.p2.screen.y,
          seg.p2.screen.x + seg.p2.screen.w * 0.98, seg.p2.screen.y, '#ffe8c9');
      }
      for (const pad of seg.pads) this.drawPad(seg, pad);
      if (c.lane && !isStart) {
        const laneW1 = Math.max(1, seg.p1.screen.w / 34);
        const laneW2 = Math.max(1, seg.p2.screen.w / 34);
        for (const laneX of [-1 / 3, 1 / 3]) {
          polygon(ctx,
            seg.p1.screen.x + seg.p1.screen.w * laneX - laneW1, seg.p1.screen.y,
            seg.p1.screen.x + seg.p1.screen.w * laneX + laneW1, seg.p1.screen.y,
            seg.p2.screen.x + seg.p2.screen.w * laneX + laneW2, seg.p2.screen.y,
            seg.p2.screen.x + seg.p2.screen.w * laneX - laneW2, seg.p2.screen.y, c.lane);
        }
      }
      if (isStart) this.drawStartLine(seg);
      maxY = seg.p1.screen.y;
    }

    // Back-to-front: scenery, pickups, slicks, rival karts, comet.
    for (let n = DRAW_DISTANCE - 1; n > 0; n--) {
      const seg = track.segments[(baseSegment.index + n) % track.segments.length];
      if (seg.p1.screen.y <= 0 || seg.p1.screen.y > VIEW.height + 80) continue;
      for (const sprite of seg.sprites) this.drawSprite(state, seg, sprite);
      for (const box of seg.boxes) if (box.active) this.drawItemBox(state, seg, box);
      for (const slick of seg.slicks) this.drawSlick(seg, slick);
      for (const rival of state.rivals) {
        if (findSegment(track, rival.z).index === seg.index) this.drawRival(state, seg, rival);
      }
      if (state.comet && findSegment(track, state.comet.z).index === seg.index) {
        this.drawComet(state, seg);
      }
      if (seg.fog < 0.985) {
        ctx.fillStyle = `rgba(255,150,110,${(1 - seg.fog) * 0.55})`;
        ctx.fillRect(0, seg.p2.screen.y, VIEW.width, Math.max(0, seg.p1.screen.y - seg.p2.screen.y));
      }
    }
    // Start arch over the home straight.
    const archSeg = track.segments[4];
    const archRel = ((archSeg.index - baseSegment.index) % track.segments.length + track.segments.length) % track.segments.length;
    if (archRel > 20 && archRel < DRAW_DISTANCE) this.drawArch(archSeg);
  }

  screenPoint(seg, offset) {
    const scale = seg.p1.screen.scale;
    return {
      x: seg.p1.screen.x + (scale * offset * ROAD_WIDTH * VIEW.width) / 2,
      y: seg.p1.screen.y,
      scale,
      roadHalf: seg.p1.screen.w,
    };
  }

  drawStartLine(seg) {
    const ctx = this.ctx;
    const cols = 10;
    for (let i = 0; i < cols; i++) {
      const x1 = seg.p1.screen.x - seg.p1.screen.w + (2 * seg.p1.screen.w * i) / cols;
      const x2 = seg.p1.screen.x - seg.p1.screen.w + (2 * seg.p1.screen.w * (i + 1)) / cols;
      const x3 = seg.p2.screen.x - seg.p2.screen.w + (2 * seg.p2.screen.w * (i + 1)) / cols;
      const x4 = seg.p2.screen.x - seg.p2.screen.w + (2 * seg.p2.screen.w * i) / cols;
      polygon(ctx, x1, seg.p1.screen.y, x2, seg.p1.screen.y, x3, seg.p2.screen.y, x4, seg.p2.screen.y,
        (i + seg.index) % 2 ? COLORS.ink : COLORS.paper);
    }
  }

  drawPad(seg, pad) {
    const ctx = this.ctx;
    const cx1 = seg.p1.screen.x + seg.p1.screen.w * pad.offset;
    const cx2 = seg.p2.screen.x + seg.p2.screen.w * pad.offset;
    const w1 = seg.p1.screen.w * 0.34;
    const w2 = seg.p2.screen.w * 0.34;
    polygon(ctx, cx1 - w1, seg.p1.screen.y, cx1 + w1, seg.p1.screen.y, cx2 + w2, seg.p2.screen.y, cx2 - w2, seg.p2.screen.y, '#ffcf3f');
    polygon(ctx, cx1 - w1 * 0.55, seg.p1.screen.y, cx1 + w1 * 0.55, seg.p1.screen.y, cx2 + w2 * 0.55, seg.p2.screen.y, cx2 - w2 * 0.55, seg.p2.screen.y, '#ff6b5e');
    void ctx;
  }

  drawArch(seg) {
    const ctx = this.ctx;
    const left = this.screenPoint(seg, -1.25);
    const right = this.screenPoint(seg, 1.25);
    const h = seg.p1.screen.w * 1.15;
    if (h < 24) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip);
    ctx.clip();
    for (const p of [left, right]) {
      ctx.fillStyle = '#ff6b5e';
      ctx.fillRect(p.x - h * 0.045, p.y - h, h * 0.09, h);
      ctx.fillStyle = COLORS.paper;
      for (let i = 0; i < 5; i++) ctx.fillRect(p.x - h * 0.045, p.y - h + i * h * 0.2, h * 0.09, h * 0.09);
    }
    roundRect(ctx, left.x, left.y - h - h * 0.24, right.x - left.x, h * 0.27, h * 0.08, COLORS.ink, COLORS.gold, Math.max(2, h * 0.02));
    text(ctx, 'CORAL SPIRAL GP', (left.x + right.x) / 2, left.y - h - h * 0.1, Math.max(11, h * 0.15), COLORS.gold, 'center');
    ctx.restore();
  }

  drawSprite(state, seg, sprite) {
    const ctx = this.ctx;
    const p = this.screenPoint(seg, sprite.offset);
    const size = Math.min(320, seg.p1.screen.w * 0.62 * sprite.scale);
    if (size < 3 || p.y < -80 || p.y > VIEW.height + 120) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip + 2);
    ctx.clip();
    const sway = Math.sin(state.time * 1.4 + sprite.seed * 9) * size * 0.02;
    switch (sprite.kind) {
      case 'palm': this.palm(p.x, p.y, size, sway); break;
      case 'rock': this.rock(p.x, p.y, size, sprite.seed); break;
      case 'sign': this.sign(p.x, p.y, size, seg.curve); break;
      case 'lamp': this.lamp(p.x, p.y, size); break;
      case 'bush': this.bush(p.x, p.y, size, sprite.seed); break;
      case 'coral': this.coral(p.x, p.y, size, sprite.seed); break;
      case 'banner': this.banner(p.x, p.y, size, sprite.seed, state.time); break;
      case 'shell': this.shell(p.x, p.y, size); break;
      case 'lighthouse': this.lighthouse(p.x, p.y, size * 1.9, state.time); break;
      case 'grandstand': this.grandstand(p.x, p.y, size * 1.45, sprite.seed); break;
      case 'windmill': this.windmill(p.x, p.y, size * 1.55, state.time); break;
      default: break;
    }
    ctx.restore();
  }

  palm(x, y, s, sway) {
    const ctx = this.ctx;
    ctx.strokeStyle = '#8a5a33';
    ctx.lineWidth = Math.max(2, s * 0.09);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + s * 0.12, y - s * 0.55, x + s * 0.3 + sway, y - s * 1.05);
    ctx.stroke();
    const tx = x + s * 0.3 + sway;
    const ty = y - s * 1.05;
    ctx.strokeStyle = '#2f9e5f';
    ctx.lineWidth = Math.max(2, s * 0.07);
    for (let i = 0; i < 7; i++) {
      const angle = Math.PI * (0.08 + i * 0.14);
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.quadraticCurveTo(
        tx + Math.cos(angle) * s * 0.55, ty - Math.sin(angle) * s * 0.42,
        tx + Math.cos(angle) * s * 0.85, ty - Math.sin(angle) * s * 0.28 + s * 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = '#6b4423';
    ctx.beginPath();
    ctx.arc(tx - s * 0.07, ty + s * 0.08, s * 0.08, 0, Math.PI * 2);
    ctx.arc(tx + s * 0.09, ty + s * 0.1, s * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }

  rock(x, y, s, seed) {
    const ctx = this.ctx;
    ctx.fillStyle = '#7a6a8a';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.55, y);
    ctx.lineTo(x - s * 0.3, y - s * (0.45 + seed * 0.3));
    ctx.lineTo(x + s * 0.12, y - s * 0.72);
    ctx.lineTo(x + s * 0.55, y - s * 0.3);
    ctx.lineTo(x + s * 0.62, y);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,227,0.35)';
    ctx.beginPath();
    ctx.moveTo(x - s * 0.3, y - s * 0.5);
    ctx.lineTo(x + s * 0.12, y - s * 0.72);
    ctx.lineTo(x + s * 0.2, y - s * 0.34);
    ctx.lineTo(x - s * 0.08, y - s * 0.3);
    ctx.closePath();
    ctx.fill();
  }

  sign(x, y, s, curve) {
    const ctx = this.ctx;
    ctx.fillStyle = '#6b4423';
    ctx.fillRect(x - s * 0.04, y - s * 0.62, s * 0.08, s * 0.62);
    roundRect(ctx, x - s * 0.42, y - s * 1.02, s * 0.84, s * 0.44, s * 0.08, COLORS.gold, COLORS.ink, Math.max(2, s * 0.04));
    ctx.fillStyle = COLORS.ink;
    const dir = curve >= 0 ? 1 : -1;
    ctx.beginPath();
    ctx.moveTo(x - dir * s * 0.26, y - s * 0.9);
    ctx.lineTo(x + dir * s * 0.1, y - s * 0.9);
    ctx.lineTo(x + dir * s * 0.1, y - s * 1.0);
    ctx.lineTo(x + dir * s * 0.3, y - s * 0.8);
    ctx.lineTo(x + dir * s * 0.1, y - s * 0.6);
    ctx.lineTo(x + dir * s * 0.1, y - s * 0.7);
    ctx.lineTo(x - dir * s * 0.26, y - s * 0.7);
    ctx.closePath();
    ctx.fill();
  }

  lamp(x, y, s) {
    const ctx = this.ctx;
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = Math.max(2, s * 0.05);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x, y - s * 1.25);
    ctx.stroke();
    const glow = ctx.createRadialGradient(x, y - s * 1.32, 2, x, y - s * 1.32, s * 0.42);
    glow.addColorStop(0, 'rgba(255,214,110,0.95)');
    glow.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(x - s * 0.45, y - s * 1.78, s * 0.9, s * 0.9);
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(x, y - s * 1.32, s * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  bush(x, y, s, seed) {
    const ctx = this.ctx;
    ctx.fillStyle = seed > 0.5 ? '#2f9e5f' : '#35b06a';
    for (const [dx, dy, r] of [[-0.3, -0.18, 0.34], [0.05, -0.34, 0.42], [0.36, -0.16, 0.3]]) {
      ctx.beginPath();
      ctx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ff6bb5';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(x + Math.sin(seed * 20 + i * 2.4) * s * 0.4, y - s * (0.25 + (i % 3) * 0.16), s * 0.055, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  coral(x, y, s, seed) {
    const ctx = this.ctx;
    ctx.strokeStyle = seed > 0.5 ? '#ff6b5e' : '#ff8fab';
    ctx.lineWidth = Math.max(2, s * 0.11);
    ctx.lineCap = 'round';
    for (const lean of [-0.4, -0.14, 0.14, 0.42]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + lean * s * 0.5, y - s * 0.45, x + lean * s, y - s * (0.72 - Math.abs(lean) * 0.3));
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + lean * s * 0.55, y - s * 0.42);
      ctx.lineTo(x + lean * s * 0.55 + s * 0.18, y - s * 0.62);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  banner(x, y, s, seed, time) {
    const ctx = this.ctx;
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(x - s * 0.03, y - s * 1.5, s * 0.06, s * 1.5);
    const wave = Math.sin(time * 5 + seed * 8) * s * 0.06;
    const colors = ['#ff6b5e', '#ffcf3f', '#2ec4b6', '#ff6bb5'];
    ctx.fillStyle = colors[Math.floor(seed * 4) % 4];
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.5);
    ctx.quadraticCurveTo(x + s * 0.45, y - s * 1.42 + wave, x + s * 0.82, y - s * 1.34 + wave);
    ctx.quadraticCurveTo(x + s * 0.45, y - s * 1.2 + wave, x, y - s * 1.14);
    ctx.closePath();
    ctx.fill();
  }

  shell(x, y, s) {
    const ctx = this.ctx;
    ctx.fillStyle = '#fff1d6';
    ctx.beginPath();
    ctx.arc(x, y - s * 0.16, s * 0.34, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ff9e7d';
    ctx.lineWidth = Math.max(1.5, s * 0.05);
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7]) {
      ctx.beginPath();
      ctx.moveTo(x, y - s * 0.16);
      ctx.lineTo(x + Math.sin(a) * s * 0.32, y - s * 0.16 - Math.cos(a) * s * 0.32);
      ctx.stroke();
    }
  }

  lighthouse(x, y, s, time) {
    const ctx = this.ctx;
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? '#e64545' : COLORS.paper;
      const wBottom = s * (0.34 - i * 0.035);
      const wTop = s * (0.305 - i * 0.035);
      polygon(ctx, x - wBottom, y - i * s * 0.34, x + wBottom, y - i * s * 0.34,
        x + wTop, y - (i + 1) * s * 0.34, x - wTop, y - (i + 1) * s * 0.34, ctx.fillStyle);
    }
    ctx.fillStyle = COLORS.ink;
    ctx.fillRect(x - s * 0.2, y - s * 1.92, s * 0.4, s * 0.22);
    const beamAngle = Math.sin(time * 0.5) * 0.5;
    ctx.fillStyle = 'rgba(255,214,110,0.28)';
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.82);
    ctx.lineTo(x + Math.cos(beamAngle) * s * 2.4, y - s * 1.82 + Math.sin(beamAngle) * s * 0.9 - s * 0.3);
    ctx.lineTo(x + Math.cos(beamAngle) * s * 2.4, y - s * 1.82 + Math.sin(beamAngle) * s * 0.9 + s * 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = COLORS.sun;
    ctx.beginPath();
    ctx.arc(x, y - s * 1.82, s * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  grandstand(x, y, s, seed) {
    const ctx = this.ctx;
    ctx.fillStyle = '#5e35b1';
    ctx.fillRect(x - s * 0.85, y - s * 0.72, s * 1.7, s * 0.72);
    ctx.fillStyle = '#ff6b5e';
    polygon(ctx, x - s * 0.98, y - s * 0.72, x + s * 0.98, y - s * 0.72, x + s * 0.8, y - s * 1.02, x - s * 0.8, y - s * 1.02, '#ff6b5e');
    const crowd = ['#ffcf3f', '#2ec4b6', '#ff6bb5', '#fff6e3', '#3a86ff'];
    for (let row = 0; row < 4; row++) {
      for (let i = 0; i < 14; i++) {
        ctx.fillStyle = crowd[(i + row * 3 + Math.floor(seed * 10)) % crowd.length];
        ctx.beginPath();
        ctx.arc(x - s * 0.74 + i * s * 0.114, y - s * (0.14 + row * 0.15), s * 0.042, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    text(ctx, 'GO!', x, y - s * 0.87, Math.max(9, s * 0.17), COLORS.paper, 'center');
  }

  windmill(x, y, s, time) {
    const ctx = this.ctx;
    polygon(ctx, x - s * 0.3, y, x + s * 0.3, y, x + s * 0.17, y - s * 1.15, x - s * 0.17, y - s * 1.15, '#fff6e3');
    ctx.fillStyle = '#ff6b5e';
    polygon(ctx, x - s * 0.24, y - s * 1.15, x + s * 0.24, y - s * 1.15, x, y - s * 1.48, x, y - s * 1.48, '#ff6b5e');
    ctx.save();
    ctx.translate(x, y - s * 1.28);
    ctx.rotate(time * 0.7);
    ctx.fillStyle = 'rgba(255,246,227,0.92)';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.13, -s * 0.62);
      ctx.lineTo(-s * 0.05, -s * 0.66);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  drawItemBox(state, seg, box) {
    const ctx = this.ctx;
    const p = this.screenPoint(seg, box.offset);
    const size = seg.p1.screen.w * 0.27;
    if (size < 4) return;
    const bob = Math.sin(state.time * 3 + box.spin) * size * 0.09;
    const cx = p.x;
    const cy = p.y - size * 0.72 + bob;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip + 2);
    ctx.clip();
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, size * 1.15);
    glow.addColorStop(0, 'rgba(76,201,240,0.55)');
    glow.addColorStop(1, 'rgba(76,201,240,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - size * 1.2, cy - size * 1.2, size * 2.4, size * 2.4);
    const squash = 0.72 + Math.abs(Math.sin(state.time * 2.6 + box.spin)) * 0.28;
    ctx.translate(cx, cy);
    ctx.scale(squash, 1);
    const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
    grad.addColorStop(0, '#7bf1ff');
    grad.addColorStop(0.5, '#4cc9f0');
    grad.addColorStop(1, '#4361ee');
    roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18, grad, COLORS.paper, Math.max(2, size * 0.06));
    text(ctx, '?', 0, size * 0.03, size * 0.72, COLORS.paper, 'center');
    ctx.restore();
  }

  drawSlick(seg, slick) {
    const ctx = this.ctx;
    const p = this.screenPoint(seg, slick.offset);
    const w = seg.p1.screen.w * 0.3;
    if (w < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip + 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,183,3,0.92)';
    ctx.beginPath();
    ctx.ellipse(p.x, p.y - w * 0.05, w, w * 0.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,246,227,0.75)';
    ctx.beginPath();
    ctx.ellipse(p.x - w * 0.3, p.y - w * 0.1, w * 0.34, w * 0.09, -0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawComet(state, seg) {
    const p = this.screenPoint(seg, state.comet.offset);
    const size = Math.max(5, seg.p1.screen.w * 0.19);
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip + 2);
    ctx.clip();
    for (let i = 1; i <= 4; i++) {
      ctx.fillStyle = `rgba(155,93,229,${0.34 - i * 0.06})`;
      ctx.beginPath();
      ctx.arc(p.x - i * size * 0.34, p.y - size * 0.75 + Math.sin(state.time * 18 + i) * size * 0.07,
        size * (0.42 - i * 0.06), 0, Math.PI * 2);
      ctx.fill();
    }
    const grad = ctx.createRadialGradient(p.x - size * 0.2, p.y - size * 0.95, 2, p.x, p.y - size * 0.75, size * 0.62);
    grad.addColorStop(0, '#e0aaff');
    grad.addColorStop(1, '#5e35b1');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x, p.y - size * 0.75, size * 0.52, 0, Math.PI * 2);
    ctx.fill();
    text(ctx, '★', p.x, p.y - size * 0.74, size * 0.62, COLORS.paper, 'center');
    ctx.restore();
  }

  drawRival(state, seg, rival) {
    const percent = percentRemaining(rival.z);
    const scale = seg.p1.screen.scale;
    const destX = seg.p1.screen.x + (scale * rival.offset * ROAD_WIDTH * VIEW.width) / 2;
    const destY = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * percent;
    const width = Math.min(300, seg.p1.screen.w * 0.37);
    if (width < 5 || destY < 0) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW.width, seg.clip + 3);
    ctx.clip();
    const spin = rival.spinTimer > 0 ? Math.sin(state.time * 16) * 0.9 : 0;
    this.kart(destX, destY, width, RACERS[rival.index], {
      steer: rival.steerVisual || 0,
      spin,
      shield: rival.shieldTimer > 0,
      boost: rival.boostTimer > 0,
      bounce: Math.abs(Math.sin(state.time * 11 + rival.index * 2)) * width * 0.018,
      label: width > 52 ? RACERS[rival.index].short : null,
    });
    ctx.restore();
  }

  drawPlayerKart(state) {
    if (state.mode === 'results') return;
    const speedRatio = clamp(state.speed / (SEGMENT_LENGTH * 62), 0, 1.25);
    const bounce = state.offroad && state.speed > 500
      ? Math.sin(state.time * 46) * 5
      : Math.sin(state.time * 13) * 1.6 * speedRatio;
    const x = VIEW.width / 2 + state.steerVisual * 46 + (state.drifting ? state.driftDir * 26 : 0);
    const y = VIEW.height - 26 + bounce;
    const width = 330;
    const spin = state.spinTimer > 0 ? Math.sin(state.time * 15) * 1.0 : 0;
    this.kart(x, y, width, RACERS[0], {
      steer: state.steerVisual,
      drift: state.drifting ? state.driftDir : 0,
      spin,
      shield: state.shieldTimer > 0,
      boost: state.boostTimer > 0,
      player: true,
      bounce: 0,
    });
    // Drift sparks at the rear wheels, colour = charge tier.
    if (state.drifting && state.speed > 2500) {
      const tier = state.driftCharge > 1.5 ? '#ff9f1c' : state.driftCharge > 0.7 ? '#4cc9f0' : '#fff6e3';
      const ctx = this.ctx;
      for (let i = 0; i < 14; i++) {
        const side = i % 2 ? 1 : -1;
        const px = x + side * width * 0.34 + Math.sin(state.time * 40 + i * 2.7) * 16;
        const py = y - 8 - Math.abs(Math.sin(state.time * 31 + i)) * 26;
        ctx.fillStyle = tier;
        ctx.beginPath();
        ctx.arc(px, py, 2.5 + (i % 3), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // Rear-view vector kart: fat wheels, rounded body, spoiler, driver.
  kart(x, y, w, racer, opts = {}) {
    const ctx = this.ctx;
    const h = w * 0.62;
    ctx.save();
    ctx.translate(x, y);
    if (opts.spin) ctx.rotate(opts.spin * 0.35);
    if (opts.drift) ctx.rotate(opts.drift * 0.07);
    ctx.translate(0, -(opts.bounce || 0));

    // Shadow
    ctx.fillStyle = 'rgba(20,10,35,0.38)';
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();

    // Boost flames
    if (opts.boost) {
      for (const side of [-1, 1]) {
        const flame = h * (0.34 + Math.sin(performance.now() * 0.05 + side) * 0.08);
        const grad = ctx.createLinearGradient(0, -h * 0.16, 0, -h * 0.16 + flame);
        grad.addColorStop(0, '#fff3b0');
        grad.addColorStop(0.45, '#ff9f1c');
        grad.addColorStop(1, 'rgba(230,69,69,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(side * w * 0.2 - w * 0.055, -h * 0.17);
        ctx.lineTo(side * w * 0.2 + w * 0.055, -h * 0.17);
        ctx.lineTo(side * w * 0.2, -h * 0.17 + flame);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Wheels
    for (const side of [-1, 1]) {
      const wx = side * w * 0.4;
      roundRect(ctx, wx - w * 0.11, -h * 0.34, w * 0.22, h * 0.34, w * 0.07, '#241433');
      roundRect(ctx, wx - w * 0.065, -h * 0.27, w * 0.13, h * 0.2, w * 0.05, '#4a4a58');
      ctx.fillStyle = racer.trim;
      ctx.beginPath();
      ctx.arc(wx, -h * 0.17, w * 0.045, 0, Math.PI * 2);
      ctx.fill();
      // Front wheels peeking out, turned with the steering.
      const fx = side * w * 0.34 + (opts.steer || 0) * w * 0.03;
      roundRect(ctx, fx - w * 0.07, -h * 0.52, w * 0.14, h * 0.24, w * 0.05, '#2e2138');
    }

    // Body shell
    const bodyGrad = ctx.createLinearGradient(0, -h * 0.72, 0, -h * 0.1);
    bodyGrad.addColorStop(0, racer.body);
    bodyGrad.addColorStop(0.62, racer.body);
    bodyGrad.addColorStop(1, racer.trim);
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, -h * 0.14);
    ctx.quadraticCurveTo(-w * 0.46, -h * 0.5, -w * 0.3, -h * 0.58);
    ctx.lineTo(w * 0.3, -h * 0.58);
    ctx.quadraticCurveTo(w * 0.46, -h * 0.5, w * 0.42, -h * 0.14);
    ctx.quadraticCurveTo(0, -h * 0.02, -w * 0.42, -h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(36,20,51,0.65)';
    ctx.lineWidth = Math.max(1.5, w * 0.012);
    ctx.stroke();
    // Racing stripe + exhausts
    ctx.fillStyle = 'rgba(255,246,227,0.85)';
    ctx.fillRect(-w * 0.055, -h * 0.58, w * 0.11, h * 0.44);
    for (const side of [-1, 1]) {
      roundRect(ctx, side * w * 0.2 - w * 0.06, -h * 0.24, w * 0.12, h * 0.1, w * 0.03, '#8d99ae', COLORS.ink, Math.max(1, w * 0.008));
    }

    // Spoiler
    ctx.fillStyle = racer.trim;
    ctx.fillRect(-w * 0.3, -h * 0.72, w * 0.07, h * 0.2);
    ctx.fillRect(w * 0.23, -h * 0.72, w * 0.07, h * 0.2);
    roundRect(ctx, -w * 0.44, -h * 0.82, w * 0.88, h * 0.13, w * 0.05, racer.trim, 'rgba(36,20,51,0.6)', Math.max(1.5, w * 0.01));
    if (w > 90) text(ctx, racer.short, 0, -h * 0.755, w * 0.085, COLORS.paper, 'center');

    // Driver: shoulders, arms to the wheel, helmet with visor stripe.
    const lean = (opts.steer || 0) * w * 0.035 + (opts.drift || 0) * w * 0.03;
    ctx.fillStyle = racer.trim;
    ctx.beginPath();
    ctx.ellipse(lean, -h * 0.66, w * 0.17, h * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = racer.skin;
    ctx.lineWidth = Math.max(2, w * 0.045);
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(lean + side * w * 0.14, -h * 0.68);
      ctx.lineTo(lean + side * w * 0.2, -h * 0.52);
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
    const helmetGrad = ctx.createRadialGradient(lean - w * 0.05, -h * 0.98, w * 0.03, lean, -h * 0.88, w * 0.17);
    helmetGrad.addColorStop(0, '#ffffff');
    helmetGrad.addColorStop(0.35, racer.helmet);
    helmetGrad.addColorStop(1, racer.body);
    ctx.fillStyle = helmetGrad;
    ctx.beginPath();
    ctx.arc(lean, -h * 0.88, w * 0.155, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(36,20,51,0.55)';
    ctx.lineWidth = Math.max(1.5, w * 0.01);
    ctx.stroke();
    ctx.fillStyle = racer.trim;
    ctx.beginPath();
    ctx.ellipse(lean, -h * 0.97, w * 0.15, h * 0.07, 0, Math.PI, Math.PI * 2);
    ctx.fill();
    // Little scarf fluttering behind the helmet.
    ctx.strokeStyle = racer.body;
    ctx.lineWidth = Math.max(2, w * 0.04);
    ctx.beginPath();
    ctx.moveTo(lean + w * 0.1, -h * 0.82);
    ctx.quadraticCurveTo(lean + w * 0.3, -h * 0.78 + Math.sin(performance.now() * 0.02) * h * 0.03,
      lean + w * 0.42, -h * 0.7);
    ctx.stroke();

    if (opts.shield) {
      ctx.strokeStyle = 'rgba(76,201,240,0.9)';
      ctx.fillStyle = 'rgba(76,201,240,0.16)';
      ctx.lineWidth = Math.max(2, w * 0.018);
      ctx.beginPath();
      ctx.arc(0, -h * 0.52, w * 0.58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath();
      ctx.ellipse(-w * 0.3, -h * 0.92, w * 0.1, h * 0.05, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    if (opts.label) {
      const ctx2 = this.ctx;
      ctx2.save();
      roundRect(ctx2, x - w * 0.34, y - h * 1.34, w * 0.68, Math.max(18, w * 0.17), 8, 'rgba(36,20,51,0.72)');
      text(ctx2, opts.label, x, y - h * 1.34 + Math.max(18, w * 0.17) / 2, Math.max(12, w * 0.11), COLORS.paper, 'center');
      ctx2.restore();
    }
  }

  drawEffects(state) {
    const ctx = this.ctx;
    for (const p of state.particles) {
      ctx.globalAlpha = clamp(p.life, 0, 1);
      ctx.fillStyle = p.color;
      if (p.shape === 'confetti') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation || 0);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // Speed lines when boosting.
    if (state.boostTimer > 0 && state.mode === 'racing') {
      ctx.strokeStyle = 'rgba(255,246,227,0.5)';
      ctx.lineWidth = 3;
      for (let i = 0; i < 12; i++) {
        const y = (i * 97 + state.time * 900) % VIEW.height;
        const side = i % 2 ? VIEW.width - 30 - (i % 4) * 26 : 30 + (i % 4) * 26;
        ctx.beginPath();
        ctx.moveTo(side, y);
        ctx.lineTo(side, y + 64);
        ctx.stroke();
      }
    }
  }

  drawHud(state) {
    const ctx = this.ctx;
    // Lap + position, top left.
    roundRect(ctx, 22, 20, 252, 104, 18, 'rgba(36,20,51,0.72)', 'rgba(255,246,227,0.35)', 2);
    text(ctx, `LAP ${Math.min(state.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 44, 52, 40, COLORS.paper);
    text(ctx, ordinal(state.place), 44, 96, 34, COLORS.gold);
    text(ctx, `of 8`, 128, 98, 22, 'rgba(255,246,227,0.8)');
    // Race clock, top right.
    roundRect(ctx, VIEW.width - 274, 20, 252, 104, 18, 'rgba(36,20,51,0.72)', 'rgba(255,246,227,0.35)', 2);
    text(ctx, formatTime(state.raceTime), VIEW.width - 48, 52, 40, COLORS.paper, 'right');
    text(ctx, `BEST ${formatTime(state.bestLap)}`, VIEW.width - 48, 96, 23, COLORS.teal, 'right');
    this.drawMinimap(state);
    this.drawItemSlot(state);
    // Speedometer, bottom right.
    const kmh = Math.round((state.speed / (SEGMENT_LENGTH * 62)) * 148);
    roundRect(ctx, VIEW.width - 236, VIEW.height - 128, 214, 106, 18, 'rgba(36,20,51,0.72)', 'rgba(255,246,227,0.35)', 2);
    text(ctx, `${kmh}`, VIEW.width - 104, VIEW.height - 88, 54, state.boostTimer > 0 ? COLORS.gold : COLORS.paper, 'right');
    text(ctx, 'km/h', VIEW.width - 96, VIEW.height - 76, 21, 'rgba(255,246,227,0.85)', 'left');
    // Drift charge bar.
    const charge = clamp(state.driftCharge / 1.6, 0, 1);
    roundRect(ctx, VIEW.width - 216, VIEW.height - 48, 174, 14, 7, 'rgba(255,246,227,0.22)');
    if (charge > 0) {
      const color = state.driftCharge > 1.5 ? '#ff9f1c' : state.driftCharge > 0.7 ? '#4cc9f0' : COLORS.paper;
      roundRect(ctx, VIEW.width - 216, VIEW.height - 48, 174 * charge, 14, 7, color);
    }
    text(ctx, 'DRIFT', VIEW.width - 216, VIEW.height - 60, 15, 'rgba(255,246,227,0.85)');
    if (state.message && state.messageTimer > 0) {
      const alpha = clamp(state.messageTimer, 0, 1);
      ctx.globalAlpha = alpha;
      roundRect(ctx, VIEW.width / 2 - 350, 128, 700, 64, 20, 'rgba(36,20,51,0.78)', COLORS.gold, 3);
      text(ctx, state.message, VIEW.width / 2, 161, 32, COLORS.gold, 'center');
      ctx.globalAlpha = 1;
    }
    if (state.wrongWay) {
      text(ctx, '⚠ WRONG WAY ⚠', VIEW.width / 2, 230, 40, '#ff6b5e', 'center');
    }
  }

  drawMinimap(state) {
    const ctx = this.ctx;
    const cx = VIEW.width / 2;
    const cy = 78;
    const rx = 118;
    const ry = 52;
    roundRect(ctx, cx - rx - 18, 14, (rx + 18) * 2, 128, 18, 'rgba(36,20,51,0.6)', 'rgba(255,246,227,0.3)', 2);
    const pointAt = (fraction) => {
      const a = fraction * Math.PI * 2 - Math.PI / 2;
      const wobble = 1 + Math.sin(a * 3) * 0.13;
      return { x: cx + Math.cos(a) * rx * wobble, y: cy + Math.sin(a) * ry * wobble };
    };
    ctx.strokeStyle = 'rgba(255,246,227,0.85)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const p = pointAt(i / 72);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    const start = pointAt(0);
    ctx.fillStyle = COLORS.gold;
    ctx.fillRect(start.x - 3, start.y - 9, 6, 18);
    for (const rival of state.rivals) {
      const p = pointAt(((rival.z % state.track.trackLength) + state.track.trackLength) % state.track.trackLength / state.track.trackLength);
      ctx.fillStyle = RACERS[rival.index].body;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    const me = pointAt(((state.position % state.track.trackLength) + state.track.trackLength) % state.track.trackLength / state.track.trackLength);
    ctx.fillStyle = COLORS.paper;
    ctx.beginPath();
    ctx.arc(me.x, me.y, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = COLORS.coral;
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  drawItemSlot(state) {
    const ctx = this.ctx;
    const x = 22;
    const y = VIEW.height - 150;
    roundRect(ctx, x, y, 292, 128, 18, 'rgba(36,20,51,0.78)', state.item ? COLORS.gold : 'rgba(255,246,227,0.35)', 3);
    if (state.itemRolling > 0) {
      const ids = Object.keys(ITEMS);
      const shown = ITEMS[ids[Math.floor(state.time * 14) % ids.length]];
      text(ctx, shown.glyph, x + 58, y + 58, 58, COLORS.paper, 'center');
      text(ctx, 'ROLLING…', x + 126, y + 58, 26, COLORS.paper);
    } else if (state.item) {
      const item = ITEMS[state.item];
      const pulse = 1 + Math.sin(state.time * 6) * 0.05;
      ctx.save();
      ctx.translate(x + 58, y + 56);
      ctx.scale(pulse, pulse);
      text(ctx, item.glyph, 0, 0, 60, COLORS.paper, 'center');
      ctx.restore();
      text(ctx, item.name, x + 104, y + 42, 23, item.color);
      text(ctx, item.hint, x + 104, y + 74, 16, 'rgba(255,246,227,0.9)', 'left', 700);
    } else {
      text(ctx, '?', x + 58, y + 56, 58, 'rgba(255,246,227,0.45)', 'center');
      text(ctx, 'NO ITEM', x + 104, y + 42, 24, 'rgba(255,246,227,0.65)');
      text(ctx, 'hit a glowing box', x + 104, y + 74, 16, 'rgba(255,246,227,0.75)', 'left', 700);
    }
    text(ctx, 'ITEM', x + 20, y + 108, 15, 'rgba(255,246,227,0.7)');
  }

  drawTitle(state) {
    const ctx = this.ctx;
    const grad = ctx.createLinearGradient(0, 0, VIEW.width * 0.62, 0);
    grad.addColorStop(0, 'rgba(36,20,51,0.88)');
    grad.addColorStop(0.75, 'rgba(36,20,51,0.55)');
    grad.addColorStop(1, 'rgba(36,20,51,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    text(ctx, 'CORAL SPIRAL', 56, 108, 82, COLORS.paper);
    text(ctx, 'GRAND PRIX', 56, 182, 82, COLORS.gold);
    text(ctx, '8 karts · 3 laps · one sunset island', 60, 238, 27, COLORS.teal, 'left', 700);
    text(ctx, 'Drift the hairpin, grab a glowing box,', 60, 292, 24, COLORS.paper, 'left', 700);
    text(ctx, 'and cross the arch first.', 60, 326, 24, COLORS.paper, 'left', 700);
    const controls = [
      ['↑ / W', 'accelerate      ↓ / S  brake'],
      ['← → / A D', 'steer  (or hold mouse sides)'],
      ['SHIFT', 'drift — release for mini-turbo'],
      ['SPACE', 'use item      P pause · M mute'],
    ];
    controls.forEach(([key, action], i) => {
      const y = 386 + i * 40;
      roundRect(ctx, 60, y - 17, 150, 34, 9, 'rgba(255,246,227,0.14)', 'rgba(255,246,227,0.4)', 1.5);
      text(ctx, key, 135, y + 1, 19, COLORS.gold, 'center');
      text(ctx, action, 228, y + 1, 20, COLORS.paper, 'left', 700);
    });
    // Starting-grid roster chips.
    RACERS.forEach((racer, i) => {
      const x = 60 + (i % 4) * 132;
      const y = 566 + Math.floor(i / 4) * 44;
      roundRect(ctx, x, y, 120, 34, 17, racer.body, 'rgba(36,20,51,0.6)', 2);
      text(ctx, racer.short, x + 60, y + 18, 17, COLORS.ink, 'center');
    });
    const pulse = 1 + Math.sin(state.time * 4) * 0.03;
    ctx.save();
    ctx.translate(VIEW.width - 250, VIEW.height - 92);
    ctx.scale(pulse, pulse);
    roundRect(ctx, -190, -42, 380, 84, 24, COLORS.coral, COLORS.paper, 4);
    text(ctx, '▶  START RACE', 0, 2, 38, COLORS.paper, 'center');
    ctx.restore();
    state.ui.startRect = { x: VIEW.width - 440, y: VIEW.height - 134, w: 380, h: 84 };
    text(ctx, 'ENTER or click', VIEW.width - 250, VIEW.height - 30, 19, COLORS.paper, 'center', 700);
  }

  drawCountdown(state) {
    const ctx = this.ctx;
    this.drawHud(state);
    const label = state.countdown > 0.35 ? String(Math.ceil(state.countdown - 0.35)) : 'GO!';
    const scale = 1 + Math.max(0, (state.countdown % 1) - 0.7) * 1.4;
    ctx.save();
    ctx.translate(VIEW.width / 2, 300);
    ctx.scale(scale, scale);
    text(ctx, label, 0, 0, label === 'GO!' ? 120 : 150, label === 'GO!' ? '#7bf1a8' : COLORS.gold, 'center');
    ctx.restore();
    text(ctx, 'hold ↑ to rev — release on GO for a launch boost', VIEW.width / 2, 410, 24, COLORS.paper, 'center', 700);
  }

  drawPaused(state) {
    const ctx = this.ctx;
    this.drawHud(state);
    ctx.fillStyle = 'rgba(36,20,51,0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    text(ctx, 'PAUSED', VIEW.width / 2, 300, 76, COLORS.paper, 'center');
    text(ctx, 'P / ESC resume · R restart race', VIEW.width / 2, 368, 26, COLORS.teal, 'center', 700);
  }

  drawResults(state) {
    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(36,20,51,0.45)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    roundRect(ctx, VIEW.width / 2 - 340, 64, 680, 592, 28, 'rgba(36,20,51,0.92)', COLORS.gold, 4);
    const place = state.finalPlace || state.place;
    text(ctx, place === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(place)}`, VIEW.width / 2, 124, 58, COLORS.gold, 'center');
    text(ctx, `Coral Spiral GP · ${formatTime(state.raceTime)} · best lap ${formatTime(state.bestLap)}`,
      VIEW.width / 2, 172, 23, COLORS.teal, 'center', 700);
    state.standings.forEach((entry, i) => {
      const y = 222 + i * 46;
      const racer = RACERS[entry.index];
      const isPlayer = entry.index === 0;
      roundRect(ctx, VIEW.width / 2 - 292, y - 20, 584, 40, 12,
        isPlayer ? 'rgba(255,201,60,0.9)' : 'rgba(255,246,227,0.1)');
      text(ctx, ordinal(i + 1), VIEW.width / 2 - 262, y + 1, 25, isPlayer ? COLORS.ink : COLORS.paper);
      ctx.fillStyle = racer.body;
      ctx.beginPath();
      ctx.arc(VIEW.width / 2 - 196, y, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = COLORS.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      text(ctx, racer.name, VIEW.width / 2 - 168, y + 1, 25, isPlayer ? COLORS.ink : COLORS.paper);
      text(ctx, entry.finished ? formatTime(entry.time) : `+${entry.gap.toFixed(1)}s`,
        VIEW.width / 2 + 262, y + 1, 24, isPlayer ? COLORS.ink : 'rgba(255,246,227,0.85)', 'right');
    });
    text(ctx, 'ENTER / R — race again', VIEW.width / 2, 618, 26, COLORS.paper, 'center', 700);
  }
}

export { increase };
