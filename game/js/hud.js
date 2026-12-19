// hud.js — Amberwing's flight instruments: the chase-view HUD (heading,
// speed and altitude tapes, pitch ladder, flight-path marker, objective
// diamond, warnings) and the cockpit panel with lit gauges.

import { heightAt } from './terrain.js';

const AMBER = '#ffb84d';
const GREEN = '#7dffb0';
const CYAN = '#8fe3ff';
const RED = '#ff5a4d';
const PANEL = 'rgba(10,16,24,0.55)';
const FONT = '"Segoe UI", system-ui, sans-serif';

function panel(ctx, x, y, w, h, r = 8) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align = 'center', weight = 700) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.55)';
  ctx.fillText(str, x + 1.5, y + 1.5);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function headingDeg(plane) {
  return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
}

function drawHeadingTape(ctx, w, plane) {
  const cx = w / 2, y = 34, halfW = 230;
  panel(ctx, cx - halfW - 8, y - 22, halfW * 2 + 16, 46, 10);
  const hdg = headingDeg(plane);
  const pxPerDeg = 4.4;
  ctx.save();
  ctx.beginPath();
  ctx.rect(cx - halfW, y - 20, halfW * 2, 42);
  ctx.clip();
  const cardinals = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    const deg = Math.round((hdg + d) / 5) * 5;
    const x = cx + (deg - hdg) * pxPerDeg;
    const norm = ((deg % 360) + 360) % 360;
    const major = norm % 45 === 0;
    ctx.strokeStyle = major ? AMBER : 'rgba(216,230,245,0.65)';
    ctx.lineWidth = major ? 2 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 12);
    ctx.lineTo(x, y + (major ? 0 : 6));
    ctx.stroke();
    if (cardinals[norm] !== undefined) {
      text(ctx, cardinals[norm], x, y - 9, 15, norm === 0 ? RED : '#e8f1fb');
    } else if (norm % 30 === 0) {
      text(ctx, String(norm / 10).padStart(2, '0'), x, y - 9, 12, 'rgba(200,218,238,0.8)');
    }
  }
  ctx.restore();
  // Current heading box and caret.
  ctx.beginPath();
  ctx.moveTo(cx - 9, y + 16); ctx.lineTo(cx + 9, y + 16); ctx.lineTo(cx, y + 25);
  ctx.closePath();
  ctx.fillStyle = AMBER;
  ctx.fill();
  panel(ctx, cx - 34, y + 24, 68, 26, 6);
  text(ctx, `${String(Math.round(hdg)).padStart(3, '0')}°`, cx, y + 38, 17, AMBER);
}

function drawTape(ctx, x, y, h, value, step, label, unit, opts = {}) {
  panel(ctx, x - 34, y - h / 2 - 8, 76, h + 16, 10);
  const pxPerUnit = h / (step * 6);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x - 32, y - h / 2, 72, h);
  ctx.clip();
  const base = Math.floor(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const yy = y - (v - value) * pxPerUnit;
    if (yy < y - h / 2 - 4 || yy > y + h / 2 + 4) continue;
    ctx.strokeStyle = 'rgba(216,230,245,0.7)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 14, yy); ctx.lineTo(x + 26, yy);
    ctx.stroke();
    text(ctx, String(Math.round(v)), x + 10, yy, 13, '#dbe7f5', 'right', 600);
  }
  if (opts.redBelow !== undefined) {
    const ry = y - (opts.redBelow - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(255,70,55,0.4)';
    ctx.fillRect(x + 27, Math.max(y - h / 2, ry), 5, y + h / 2 - Math.max(y - h / 2, ry));
  }
  ctx.restore();
  // Current value box.
  ctx.beginPath();
  ctx.roundRect(x - 30, y - 17, 72, 34, 6);
  ctx.fillStyle = 'rgba(8,14,22,0.88)';
  ctx.fill();
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  text(ctx, String(Math.round(value)), x + 4, y + 1, 21, '#ffffff');
  text(ctx, label, x + 2, y - h / 2 - 22, 12, AMBER);
  text(ctx, unit, x + 2, y + h / 2 + 22, 11, 'rgba(200,218,238,0.85)', 'center', 600);
}

function drawPitchLadder(ctx, w, h, plane) {
  const cx = w / 2, cy = h / 2;
  const pxPerDeg = 9.5;
  const pitchDeg = plane.pitch * 180 / Math.PI;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll);
  ctx.strokeStyle = 'rgba(125,255,176,0.58)';
  ctx.fillStyle = 'rgba(125,255,176,0.9)';
  ctx.lineWidth = 2;
  for (let d = -30; d <= 30; d += 10) {
    if (d === 0) continue;
    const y = (pitchDeg - d) * pxPerDeg;
    if (Math.abs(y) > 210) continue;
    const len = d > 0 ? 44 : 34;
    ctx.setLineDash(d < 0 ? [9, 7] : []);
    ctx.beginPath();
    ctx.moveTo(-len - 34, y); ctx.lineTo(-34, y);
    ctx.moveTo(34, y); ctx.lineTo(len + 34, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.font = `600 12px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText(String(Math.abs(d)), -len - 42, y + 4);
    ctx.textAlign = 'left';
    ctx.fillText(String(Math.abs(d)), len + 42, y + 4);
  }
  // Horizon line with a gap for the flight-path marker.
  const hy = pitchDeg * pxPerDeg;
  if (Math.abs(hy) < 230) {
    ctx.strokeStyle = 'rgba(125,255,176,0.95)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-190, hy); ctx.lineTo(-46, hy);
    ctx.moveTo(46, hy); ctx.lineTo(190, hy);
    ctx.stroke();
  }
  ctx.restore();

  // Bank arc and pointer.
  ctx.save();
  ctx.translate(cx, cy - 168);
  ctx.strokeStyle = 'rgba(216,230,245,0.6)';
  ctx.lineWidth = 1.6;
  for (const deg of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
    const a = (deg - 90) * Math.PI / 180;
    const r1 = 128, r2 = deg % 30 === 0 ? 112 : 120;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.lineTo(Math.cos(a) * r2, Math.sin(a) * r2);
    ctx.stroke();
  }
  const rollDeg = plane.roll * 180 / Math.PI;
  const pa = (clamp(rollDeg, -65, 65) - 90) * Math.PI / 180;
  ctx.fillStyle = AMBER;
  ctx.beginPath();
  const px = Math.cos(pa) * 104, py = Math.sin(pa) * 104;
  ctx.moveTo(px, py);
  ctx.lineTo(px + Math.cos(pa + 2.6) * 15, py + Math.sin(pa + 2.6) * 15);
  ctx.lineTo(px + Math.cos(pa - 2.6) * 15, py + Math.sin(pa - 2.6) * 15);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Boresight and flight-path marker.
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + 9, cy); ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy - 7);
  ctx.stroke();
  const fpmY = cy + clamp(-plane.verticalSpeed * 2.4, -90, 110);
  ctx.strokeStyle = GREEN;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.arc(cx, fpmY, 11, 0, Math.PI * 2);
  ctx.moveTo(cx - 30, fpmY); ctx.lineTo(cx - 12, fpmY);
  ctx.moveTo(cx + 12, fpmY); ctx.lineTo(cx + 30, fpmY);
  ctx.moveTo(cx, fpmY - 11); ctx.lineTo(cx, fpmY - 20);
  ctx.stroke();
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/** Diamond marker over the current objective, clamped to the screen edge. */
export function drawObjectiveMarker(ctx, cam, target, label) {
  if (!target) return;
  const p = cam.project(target.x, target.y, target.z);
  const dist = Math.hypot(target.x - cam.pos[0], target.y - cam.pos[1], target.z - cam.pos[2]);
  let x, y, onScreen = false;
  if (p && p.x > 30 && p.x < cam.w - 30 && p.y > 90 && p.y < cam.h - 60) {
    x = p.x; y = p.y; onScreen = true;
  } else {
    const c = cam.toCam(target.x, target.y, target.z);
    const ang = Math.atan2(-c[1], c[0]);
    const rx = cam.w / 2 - 74, ry = cam.h / 2 - 96;
    x = cam.w / 2 + Math.cos(ang) * rx * (c[2] < 0 ? -1 : 1);
    y = cam.h / 2 + Math.sin(ang) * ry * (c[2] < 0 ? -1 : 1);
    x = clamp(x, 64, cam.w - 64);
    y = clamp(y, 110, cam.h - 80);
  }
  const s = onScreen ? 17 : 13;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2.6;
  ctx.strokeRect(-s / 1.6, -s / 1.6, s * 1.25, s * 1.25);
  ctx.restore();
  ctx.fillStyle = AMBER;
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
  const distLabel = dist >= 1000 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`;
  text(ctx, label ? `${label} · ${distLabel}` : distLabel, x, y + s + 15, 14, '#ffe2b0');
}

function drawWarnings(ctx, w, h, plane, time) {
  const warnings = [];
  if (plane.stalled) warnings.push({ t: 'STALL', c: RED, flash: true });
  const agl = plane.pos[1] - Math.max(heightAt(plane.pos[0], plane.pos[2]), 0);
  if (!plane.onGround && agl < 90 && plane.verticalSpeed < -9) {
    warnings.push({ t: 'PULL UP', c: RED, flash: true });
  }
  if (!plane.gearDown && agl < 130 && plane.speed < 46 && !plane.onGround) {
    warnings.push({ t: 'GEAR', c: AMBER });
  }
  if (plane.fuel < 14 && plane.engineOn) warnings.push({ t: 'FUEL LOW', c: AMBER });
  if (!plane.engineOn && !plane.onGround) warnings.push({ t: 'ENGINE OUT', c: RED });
  if (plane.damage > 55) warnings.push({ t: 'AIRFRAME DAMAGE', c: AMBER });
  warnings.forEach((warn, i) => {
    if (warn.flash && Math.sin(time * 9) < -0.15) return;
    const y = h * 0.3 + i * 40;
    panel(ctx, w / 2 - 104, y - 17, 208, 34, 7);
    text(ctx, warn.t, w / 2, y + 1, 19, warn.c);
  });
}

function drawGauges(ctx, w, h, plane) {
  const x = 26, y = h - 148;
  panel(ctx, x, y, 196, 122, 10);
  text(ctx, 'THROTTLE', x + 52, y + 20, 12, AMBER, 'center', 600);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 18, y + 32, 160, 14, 7); ctx.fill();
  const tGrad = ctx.createLinearGradient(x + 18, 0, x + 178, 0);
  tGrad.addColorStop(0, '#57d977'); tGrad.addColorStop(0.75, '#ffb84d'); tGrad.addColorStop(1, '#ff5a4d');
  ctx.fillStyle = tGrad;
  ctx.beginPath(); ctx.roundRect(x + 18, y + 32, 160 * plane.throttle, 14, 7); ctx.fill();
  text(ctx, `${Math.round(plane.throttle * 100)}%`, x + 98, y + 60, 14, '#ffffff');

  text(ctx, 'FUEL', x + 40, y + 84, 12, AMBER, 'center', 600);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 70, y + 77, 108, 12, 6); ctx.fill();
  ctx.fillStyle = plane.fuel < 14 ? RED : CYAN;
  ctx.beginPath(); ctx.roundRect(x + 70, y + 77, 108 * plane.fuel / 100, 12, 6); ctx.fill();

  text(ctx, 'HULL', x + 40, y + 106, 12, AMBER, 'center', 600);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 70, y + 99, 108, 12, 6); ctx.fill();
  ctx.fillStyle = plane.damage > 55 ? RED : GREEN;
  ctx.beginPath(); ctx.roundRect(x + 70, y + 99, 108 * (1 - plane.damage / 100), 12, 6); ctx.fill();
}

function drawMissionCard(ctx, w, h, mission) {
  if (!mission) return;
  const bw = 330, x = w - bw - 26, y = h - 148;
  panel(ctx, x, y, bw, 122, 10);
  text(ctx, mission.title.toUpperCase(), x + bw / 2, y + 22, 15, AMBER);
  text(ctx, mission.objective, x + bw / 2, y + 48, 15, '#eef4fc', 'center', 600);
  const mins = Math.floor(mission.time / 60);
  const secs = Math.floor(mission.time % 60);
  text(ctx, `${mins}:${String(secs).padStart(2, '0')}`, x + 62, y + 88, 24, '#ffffff');
  text(ctx, 'TIME', x + 62, y + 108, 10, 'rgba(200,218,238,0.8)', 'center', 600);
  text(ctx, String(mission.score), x + bw - 72, y + 88, 24, GREEN);
  text(ctx, 'SCORE', x + bw - 72, y + 108, 10, 'rgba(200,218,238,0.8)', 'center', 600);
  if (mission.progress) {
    text(ctx, mission.progress, x + bw / 2, y + 92, 17, CYAN);
  }
}

/** Full chase-view HUD. */
export function drawHud(ctx, w, h, plane, mission, time) {
  const knots = plane.speed * 1.944;
  const feet = plane.pos[1] * 3.281;
  const aglFt = Math.max(0, (plane.pos[1] - Math.max(heightAt(plane.pos[0], plane.pos[2]), 0)) * 3.281);
  drawHeadingTape(ctx, w, plane);
  drawTape(ctx, 84, h / 2, 300, knots, 20, 'SPEED', 'KNOTS', { redBelow: 52 });
  drawTape(ctx, w - 84, h / 2, 300, feet, 200, 'ALTITUDE', 'FEET');
  text(ctx, `AGL ${Math.round(aglFt)} ft`, w - 82, h / 2 + 196, 14, aglFt < 300 ? AMBER : '#cfe0f2');
  const vsi = Math.round(plane.verticalSpeed * 196.85);
  text(ctx, `${vsi >= 0 ? '+' : ''}${vsi} fpm`, w - 82, h / 2 + 220, 13, 'rgba(200,218,238,0.9)', 'center', 600);
  drawPitchLadder(ctx, w, h, plane);
  drawWarnings(ctx, w, h, plane, time);
  drawGauges(ctx, w, h, plane);
  drawMissionCard(ctx, w, h, mission);
  // Gear and flap state, bottom centre.
  const bits = [
    plane.gearDown ? 'GEAR DOWN' : 'GEAR UP',
    plane.flaps ? `FLAPS ${plane.flaps}` : 'FLAPS UP',
    plane.onGround ? 'ON GROUND' : `${plane.gForce.toFixed(1)} G`,
  ];
  panel(ctx, w / 2 - 170, h - 52, 340, 34, 9);
  text(ctx, bits.join('   ·   '), w / 2, h - 34, 14, '#dbe7f5', 'center', 600);
}

// ---- cockpit ---------------------------------------------------------------

function gaugeFace(ctx, x, y, r) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.2, x, y, r);
  g.addColorStop(0, '#2c3542');
  g.addColorStop(1, '#12171f');
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1;
  ctx.beginPath(); ctx.arc(x, y, r - 4, 0, Math.PI * 2); ctx.stroke();
}

function needle(ctx, x, y, r, angle, color = '#ffb84d', width = 3.4) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(-width / 2, r * 0.22);
  ctx.lineTo(0, -r * 0.82);
  ctx.lineTo(width / 2, r * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = '#d7dee8'; ctx.fill();
}

function gaugeLabel(ctx, x, y, str) {
  text(ctx, str, x, y, 11, 'rgba(216,230,245,0.85)', 'center', 600);
}

function drawArtificialHorizon(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r - 5, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch * 57.3, -38, 38) * (r / 46);
  const skyGrad = ctx.createLinearGradient(0, -r, 0, pitchPx);
  skyGrad.addColorStop(0, '#3d7dc4');
  skyGrad.addColorStop(1, '#9fd0ee');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-r * 1.6, -r * 1.8, r * 3.2, r * 1.8 + pitchPx);
  const gndGrad = ctx.createLinearGradient(0, pitchPx, 0, r);
  gndGrad.addColorStop(0, '#9a6b42');
  gndGrad.addColorStop(1, '#5f4026');
  ctx.fillStyle = gndGrad;
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.8);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-20, -10, 10, 20]) {
    const yy = pitchPx - d * (r / 46);
    const len = Math.abs(d) === 10 ? r * 0.34 : r * 0.22;
    ctx.beginPath(); ctx.moveTo(-len, yy); ctx.lineTo(len, yy); ctx.stroke();
  }
  ctx.restore();
  // Fixed aircraft symbol and bank pointer.
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath(); ctx.arc(x, y, 3.6, 0, Math.PI * 2); ctx.fill();
  const bankA = (-90 + clamp(plane.roll * 57.3, -60, 60)) * Math.PI / 180;
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(bankA) * (r - 8), y + Math.sin(bankA) * (r - 8));
  ctx.lineTo(x + Math.cos(bankA + 0.16) * (r - 20), y + Math.sin(bankA + 0.16) * (r - 20));
  ctx.lineTo(x + Math.cos(bankA - 0.16) * (r - 20), y + Math.sin(bankA - 0.16) * (r - 20));
  ctx.closePath(); ctx.fill();
}

function drawDial(ctx, x, y, r, value, min, max, label, ticks, format) {
  gaugeFace(ctx, x, y, r);
  const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
  for (let i = 0; i <= ticks; i++) {
    const v = min + (max - min) * i / ticks;
    const a = start + sweep * i / ticks;
    const major = i % 2 === 0;
    ctx.strokeStyle = 'rgba(230,240,250,0.9)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - (major ? 13 : 9)), y + Math.sin(a) * (r - (major ? 13 : 9)));
    ctx.lineTo(x + Math.cos(a) * (r - 5), y + Math.sin(a) * (r - 5));
    ctx.stroke();
    if (major && format) {
      text(ctx, format(v), x + Math.cos(a) * (r - 25), y + Math.sin(a) * (r - 25), 12, '#e8f1fb', 'center', 600);
    }
  }
  const t = clamp((value - min) / (max - min), 0, 1);
  needle(ctx, x, y, r, start + sweep * t + Math.PI / 2);
  gaugeLabel(ctx, x, y + r * 0.52, label);
}

function drawHeadingIndicator(ctx, x, y, r, plane) {
  gaugeFace(ctx, x, y, r);
  const hdg = headingDeg(plane);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r - 5, 0, Math.PI * 2); ctx.clip();
  const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  for (let d = 0; d < 360; d += 15) {
    const a = (d - hdg - 90) * Math.PI / 180;
    const major = d % 45 === 0;
    ctx.strokeStyle = 'rgba(230,240,250,0.9)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - (major ? 14 : 9)), y + Math.sin(a) * (r - (major ? 14 : 9)));
    ctx.lineTo(x + Math.cos(a) * (r - 5), y + Math.sin(a) * (r - 5));
    ctx.stroke();
    if (cardinals[d]) {
      text(ctx, cardinals[d], x + Math.cos(a) * (r - 27), y + Math.sin(a) * (r - 27),
        15, d === 0 ? RED : '#e8f1fb');
    }
  }
  ctx.restore();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd34d';
  ctx.lineWidth = 3.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.52); ctx.lineTo(x, y + r * 0.4);
  ctx.moveTo(x - r * 0.44, y - r * 0.05); ctx.lineTo(x + r * 0.44, y - r * 0.05);
  ctx.moveTo(x - r * 0.24, y + r * 0.42); ctx.lineTo(x + r * 0.24, y + r * 0.42);
  ctx.stroke();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath();
  ctx.moveTo(x, y - r + 3); ctx.lineTo(x - 7, y - r + 15); ctx.lineTo(x + 7, y - r + 15);
  ctx.closePath(); ctx.fill();
  gaugeLabel(ctx, x, y + r * 0.72, `${String(Math.round(hdg)).padStart(3, '0')}°`);
}

/** Cockpit overlay: glareshield, six-pack, throttle quadrant, lamp row. */
export function drawCockpit(ctx, w, h, plane, mission, time) {
  const panelTop = h * 0.70;
  // Windscreen pillars.
  ctx.fillStyle = 'rgba(16,20,28,0.92)';
  ctx.beginPath();
  ctx.moveTo(0, 0); ctx.lineTo(w * 0.075, 0); ctx.lineTo(w * 0.028, panelTop + 30); ctx.lineTo(0, panelTop + 60);
  ctx.closePath(); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(w, 0); ctx.lineTo(w * 0.925, 0); ctx.lineTo(w * 0.972, panelTop + 30); ctx.lineTo(w, panelTop + 60);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(w / 2 - 5, 0, 10, panelTop * 0.32);

  // Nose cowling and prop blur ahead of the panel.
  const noseGrad = ctx.createLinearGradient(0, panelTop - 92, 0, panelTop + 26);
  noseGrad.addColorStop(0, '#c8402f');
  noseGrad.addColorStop(0.4, '#a83226');
  noseGrad.addColorStop(1, '#6e2018');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 132, panelTop + 30);
  ctx.quadraticCurveTo(w / 2 - 92, panelTop - 56, w / 2 - 28, panelTop - 64);
  ctx.lineTo(w / 2 + 28, panelTop - 64);
  ctx.quadraticCurveTo(w / 2 + 92, panelTop - 56, w / 2 + 132, panelTop + 30);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(30,34,44,0.85)';
  ctx.beginPath();
  ctx.ellipse(w / 2, panelTop - 60, 46, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  if (plane.engineOn) {
    ctx.strokeStyle = 'rgba(40,36,38,0.10)';
    ctx.lineWidth = 15;
    ctx.beginPath();
    ctx.ellipse(w / 2, panelTop - 72, 168, 124, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  }

  // Panel body with a padded glareshield lip.
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, h);
  panelGrad.addColorStop(0, '#39424f');
  panelGrad.addColorStop(0.1, '#232a35');
  panelGrad.addColorStop(1, '#141a23');
  ctx.fillStyle = panelGrad;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w / 2, panelTop - 34, w, panelTop + 26);
  ctx.lineTo(w, h); ctx.lineTo(0, h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, panelTop + 26);
  ctx.quadraticCurveTo(w / 2, panelTop - 34, w, panelTop + 26);
  ctx.stroke();

  const cy = panelTop + (h - panelTop) * 0.42;
  const r = Math.min(60, (h - panelTop) * 0.255);
  const cx = w / 2;
  const knots = plane.speed * 1.944;
  const feet = plane.pos[1] * 3.281;
  drawDial(ctx, cx - r * 2.28, cy, r, knots, 0, 200, 'KNOTS', 10, (v) => String(Math.round(v)));
  drawArtificialHorizon(ctx, cx, cy, r * 1.06, plane);
  drawDial(ctx, cx + r * 2.28, cy, r, (feet % 1000) / 1000 * 10, 0, 10, 'ALT ×100 FT', 10,
    (v) => String(Math.round(v)));
  text(ctx, `${Math.round(feet)} ft`, cx + r * 2.28, cy + r * 0.78, 13, AMBER);
  drawHeadingIndicator(ctx, cx - r * 2.28, cy + r * 1.62, r * 0.78, plane);
  drawDial(ctx, cx, cy + r * 1.62, r * 0.78, clamp(plane.verticalSpeed * 196.85, -2000, 2000),
    -2000, 2000, 'CLIMB FPM', 8, (v) => String(Math.abs(v) / 10));
  drawDial(ctx, cx + r * 2.28, cy + r * 1.62, r * 0.78, plane.fuel, 0, 100, 'FUEL %', 10,
    (v) => String(Math.round(v)));

  // Throttle quadrant on the right.
  const qx = w - 196, qy = panelTop + 34, qh = h - panelTop - 76;
  panel(ctx, qx, qy, 150, qh, 12);
  text(ctx, 'THROTTLE', qx + 75, qy + 22, 13, AMBER, 'center', 600);
  const slotX = qx + 52, slotY = qy + 46, slotH = qh - 96;
  ctx.fillStyle = '#0c1017';
  ctx.beginPath(); ctx.roundRect(slotX - 7, slotY, 14, slotH, 7); ctx.fill();
  for (let i = 0; i <= 4; i++) {
    const yy = slotY + slotH * i / 4;
    ctx.strokeStyle = 'rgba(216,230,245,0.5)';
    ctx.beginPath(); ctx.moveTo(slotX + 16, yy); ctx.lineTo(slotX + 30, yy); ctx.stroke();
  }
  const leverY = slotY + slotH * (1 - plane.throttle);
  ctx.strokeStyle = '#c8d2de';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(slotX, slotY + slotH); ctx.lineTo(slotX, leverY); ctx.stroke();
  const knob = ctx.createRadialGradient(slotX - 4, leverY - 5, 2, slotX, leverY, 17);
  knob.addColorStop(0, '#ff8a70');
  knob.addColorStop(1, '#b02a1e');
  ctx.fillStyle = knob;
  ctx.beginPath(); ctx.arc(slotX, leverY, 16, 0, Math.PI * 2); ctx.fill();
  text(ctx, `${Math.round(plane.throttle * 100)}%`, qx + 108, leverY, 16, '#ffffff');
  text(ctx, plane.gearDown ? 'GEAR ▼' : 'GEAR ▲', qx + 75, qy + qh - 34, 14,
    plane.gearDown ? GREEN : AMBER);
  text(ctx, `FLAPS ${plane.flaps}`, qx + 75, qy + qh - 14, 13, '#dbe7f5', 'center', 600);

  // Warning lamp row on the left.
  const lamps = [
    { label: 'STALL', on: plane.stalled, color: RED },
    { label: 'FUEL', on: plane.fuel < 14, color: AMBER },
    { label: 'GEAR', on: !plane.gearDown && plane.pos[1] - Math.max(heightAt(plane.pos[0], plane.pos[2]), 0) < 130, color: AMBER },
    { label: 'HULL', on: plane.damage > 55, color: RED },
  ];
  const lx = 52, ly = panelTop + 40;
  panel(ctx, lx - 16, ly - 18, 168, lamps.length * 44 + 22, 12);
  lamps.forEach((lamp, i) => {
    const yy = ly + 12 + i * 44;
    const lit = lamp.on && !(lamp.label === 'STALL' && Math.sin(time * 9) < -0.2);
    ctx.beginPath(); ctx.arc(lx + 16, yy, 11, 0, Math.PI * 2);
    ctx.fillStyle = lit ? lamp.color : '#2a323e';
    ctx.fill();
    ctx.strokeStyle = '#4a5568'; ctx.lineWidth = 2; ctx.stroke();
    if (lit) {
      ctx.fillStyle = lamp.color.replace(')', ',0.25)').replace('#', 'rgba(') === lamp.color
        ? 'rgba(255,120,90,0.25)' : 'rgba(255,120,90,0.25)';
      ctx.beginPath(); ctx.arc(lx + 16, yy, 20, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, lamp.label, lx + 42, yy, 14, lit ? '#ffffff' : 'rgba(190,205,224,0.65)', 'left', 700);
  });

  if (mission) {
    panel(ctx, w / 2 - 250, 18, 500, 44, 10);
    text(ctx, `${mission.title} — ${mission.objective}`, w / 2, 41, 16, '#ffe2b0', 'center', 600);
  }
  drawWarnings(ctx, w, h, plane, time);
}
