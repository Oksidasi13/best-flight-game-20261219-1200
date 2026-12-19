// screens.js — Amberwing's menu, briefing, pause, help and results panels,
// drawn over the live island scene, plus the transient message banner.

import { MISSION_LIST } from './missions.js';

const AMBER = '#ffb84d';
const FONT = '"Segoe UI", system-ui, sans-serif';
const TITLE_FONT = 'Georgia, "Times New Roman", serif';

function text(ctx, str, x, y, size, color, align = 'center', weight = 700, font = FONT) {
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0,0,0,0.5)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, r = 14, alpha = 0.72) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = `rgba(9,14,22,${alpha})`;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,184,77,0.4)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight) {
  ctx.font = `600 ${size}px ${FONT}`;
  const words = str.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else line = trial;
  }
  if (line) lines.push(line);
  lines.forEach((l, i) => text(ctx, l, x, y + i * lineHeight, size, color, 'center', 600));
  return lines.length;
}

/** Mission card rectangles, shared by drawing and click handling. */
export function missionCardRects(w, h) {
  const cardW = Math.min(272, (w - 150) / 4);
  const total = cardW * 4 + 18 * 3;
  const x0 = (w - total) / 2;
  const y = h - 292;
  return MISSION_LIST.map((_, i) => ({ x: x0 + i * (cardW + 18), y, w: cardW, h: 196 }));
}

export function drawMenu(ctx, w, h, best, hoverIndex, time) {
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, 'rgba(8,12,20,0.42)');
  shade.addColorStop(0.45, 'rgba(8,12,20,0.08)');
  shade.addColorStop(1, 'rgba(8,12,20,0.62)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  text(ctx, 'A M B E R W I N G', w / 2, 104, 84, '#fff3dc', 'center', 700, TITLE_FONT);
  ctx.strokeStyle = AMBER;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 300, 152); ctx.lineTo(w / 2 - 60, 152);
  ctx.moveTo(w / 2 + 60, 152); ctx.lineTo(w / 2 + 300, 152);
  ctx.stroke();
  // Little winged diamond between the rules.
  ctx.save();
  ctx.translate(w / 2, 152);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = AMBER;
  ctx.strokeRect(-11, -11, 22, 22);
  ctx.restore();
  text(ctx, 'I S L A N D   C I R C U I T', w / 2, 184, 21, AMBER, 'center', 600);
  text(ctx, 'One trainer, one island, four ways to fly her.', w / 2, 220, 17,
    'rgba(232,241,251,0.92)', 'center', 500);

  const rects = missionCardRects(w, h);
  MISSION_LIST.forEach((mission, i) => {
    const r = rects[i];
    const hover = i === hoverIndex;
    panel(ctx, r.x, r.y - (hover ? 7 : 0), r.w, r.h, 14, hover ? 0.86 : 0.72);
    if (hover) {
      ctx.strokeStyle = AMBER;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.roundRect(r.x, r.y - 7, r.w, r.h, 14);
      ctx.stroke();
    }
    const top = r.y - (hover ? 7 : 0);
    text(ctx, String(i + 1), r.x + r.w / 2, top + 30, 15, AMBER);
    text(ctx, mission.name, r.x + r.w / 2, top + 62, 23, '#ffffff', 'center', 700, TITLE_FONT);
    wrapText(ctx, mission.blurb, r.x + r.w / 2, top + 96, r.w - 34, 14.5,
      'rgba(219,231,245,0.95)', 20);
    text(ctx, mission.detail, r.x + r.w / 2, top + r.h - 44, 12,
      'rgba(255,210,150,0.9)', 'center', 600);
    if (best[mission.id]) {
      text(ctx, `BEST ${best[mission.id]}`, r.x + r.w / 2, top + r.h - 20, 12.5,
        '#7dffb0', 'center', 700);
    }
  });

  const pulse = 0.72 + Math.sin(time * 2.4) * 0.28;
  text(ctx, 'Press 1–4 or click a sortie to fly', w / 2, h - 58, 17,
    `rgba(255,226,176,${pulse})`, 'center', 600);
  text(ctx, 'Stick: WASD / arrows / drag mouse · Throttle: Shift/Ctrl or wheel · G gear · F flaps · C camera · H help',
    w / 2, h - 28, 13.5, 'rgba(200,218,238,0.85)', 'center', 500);
}

export function drawHelp(ctx, w, h) {
  panel(ctx, w / 2 - 330, 92, 660, h - 184, 16, 0.88);
  text(ctx, 'Flying the Amberwing', w / 2, 140, 30, '#fff3dc', 'center', 700, TITLE_FONT);
  const rows = [
    ['S / ↓  pull', 'nose up — climb, flare for landing'],
    ['W / ↑  push', 'nose down — descend, gain speed'],
    ['A D / ← →', 'bank left and right (the turn follows the bank)'],
    ['Q / E', 'rudder — taxi steering and slip correction'],
    ['Shift / Ctrl, wheel', 'throttle up and down; watch the fuel'],
    ['Mouse drag', 'fly the stick with the mouse'],
    ['G / F / B', 'landing gear · flaps · wheel brakes'],
    ['C', 'chase view ⇄ cockpit view'],
    ['R / P / M / Esc', 'restart sortie · pause · mute · menu'],
  ];
  rows.forEach(([key, what], i) => {
    const y = 196 + i * 40;
    text(ctx, key, w / 2 - 44, y, 16.5, AMBER, 'right', 700);
    text(ctx, what, w / 2 - 24, y, 16, '#e8f1fb', 'left', 500);
  });
  text(ctx, 'Slow flight stalls: below the red band she drops a wing. Land gently, gear down,',
    w / 2, h - 148, 14.5, 'rgba(219,231,245,0.9)', 'center', 500);
  text(ctx, 'into wind where you can — and keep an eye on the fuel gauge.',
    w / 2, h - 124, 14.5, 'rgba(219,231,245,0.9)', 'center', 500);
  text(ctx, 'Press H or Esc to return', w / 2, h - 92, 14, AMBER, 'center', 600);
}

export function drawPause(ctx, w, h) {
  ctx.fillStyle = 'rgba(8,12,20,0.45)';
  ctx.fillRect(0, 0, w, h);
  panel(ctx, w / 2 - 230, h / 2 - 110, 460, 220, 16, 0.88);
  text(ctx, 'Paused', w / 2, h / 2 - 58, 36, '#fff3dc', 'center', 700, TITLE_FONT);
  text(ctx, 'P resume · R restart sortie · Esc menu', w / 2, h / 2 + 6, 16, '#e8f1fb', 'center', 500);
  text(ctx, 'The island will wait. The fuel will not burn.', w / 2, h / 2 + 44, 14,
    'rgba(200,218,238,0.8)', 'center', 500);
}

export function drawResults(ctx, w, h, mission, isBest) {
  ctx.fillStyle = 'rgba(8,12,20,0.38)';
  ctx.fillRect(0, 0, w, h);
  const result = mission.result || { title: 'Sortie complete', reason: '' };
  const bw = 560, bh = 430, x = w / 2 - bw / 2, y = h / 2 - bh / 2;
  panel(ctx, x, y, bw, bh, 18, 0.9);
  text(ctx, mission.title.toUpperCase(), w / 2, y + 48, 15, AMBER, 'center', 700);
  text(ctx, result.title, w / 2, y + 92, 40, '#fff3dc', 'center', 700, TITLE_FONT);
  if (result.medal) {
    const medalColor = result.medal === 'Gold' ? '#ffd34d'
      : result.medal === 'Silver' ? '#dfe7ef'
      : result.medal === 'Bronze' ? '#e0a06a' : '#9fb4c8';
    ctx.beginPath();
    ctx.arc(w / 2, y + 158, 30, 0, Math.PI * 2);
    ctx.fillStyle = medalColor;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(w / 2, y + 158, 21, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(90,60,20,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, '✈', w / 2, y + 160, 26, 'rgba(70,45,15,0.85)');
    text(ctx, `${result.medal.toUpperCase()} MEDAL`, w / 2, y + 212, 16, medalColor);
  }
  wrapText(ctx, result.reason || '', w / 2, y + (result.medal ? 246 : 150), bw - 110, 16,
    'rgba(232,241,251,0.95)', 22);
  const mins = Math.floor(mission.time / 60);
  const secs = Math.floor(mission.time % 60);
  const lines = [
    ['Time', `${mins}:${String(secs).padStart(2, '0')}`],
    ['Time bonus', `+${result.timeBonus || 0}`],
    ['Fuel remaining bonus', `+${result.fuelBonus || 0}`],
    ['Airframe bonus', `+${result.hullBonus || 0}`],
  ];
  lines.forEach(([label, value], i) => {
    const yy = y + bh - 168 + i * 27;
    text(ctx, label, x + 92, yy, 15, 'rgba(200,218,238,0.9)', 'left', 500);
    text(ctx, value, x + bw - 92, yy, 15, '#e8f1fb', 'right', 700);
  });
  ctx.strokeStyle = 'rgba(255,184,77,0.4)';
  ctx.beginPath();
  ctx.moveTo(x + 80, y + bh - 66); ctx.lineTo(x + bw - 80, y + bh - 66);
  ctx.stroke();
  text(ctx, `SCORE ${mission.score}${isBest ? '  ·  NEW BEST' : ''}`, w / 2, y + bh - 42, 24,
    isBest ? '#7dffb0' : '#ffffff');
  text(ctx, 'Enter fly again · Esc menu', w / 2, y + bh + 34, 15, AMBER, 'center', 600);
}

/** Transient centre banner for ring calls and mission messages. */
export function drawBanner(ctx, w, h, banner, time) {
  if (!banner) return;
  const age = time - banner.at;
  if (age > 2.6) return;
  const alpha = age < 0.18 ? age / 0.18 : age > 2.1 ? (2.6 - age) / 0.5 : 1;
  const rise = Math.min(1, age / 0.3) * 8;
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  text(ctx, banner.text, w / 2, h * 0.235 - rise, 27, '#ffe9bf', 'center', 700, TITLE_FONT);
  ctx.restore();
}
