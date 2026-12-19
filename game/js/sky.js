// sky.js — time of day for Amberwing: sun path, sky and fog palettes,
// a seeded cloud field, and the gradient dome with sun glow and stars.

const KEYFRAMES = [
  // hour, zenith, horizon, fog, sun tint, ambient, sun strength
  { h: 5.6, zen: [38, 52, 96], hor: [240, 160, 110], fog: [214, 168, 138], sun: [255, 170, 105], amb: 0.42, str: 0.55 },
  { h: 7.5, zen: [74, 128, 196], hor: [196, 222, 240], fog: [186, 210, 226], sun: [255, 226, 178], amb: 0.62, str: 0.9 },
  { h: 12.5, zen: [52, 116, 205], hor: [178, 220, 244], fog: [176, 208, 230], sun: [255, 244, 214], amb: 0.78, str: 1.0 },
  { h: 16.5, zen: [66, 112, 190], hor: [232, 216, 196], fog: [206, 198, 188], sun: [255, 224, 168], amb: 0.68, str: 0.95 },
  { h: 17.9, zen: [72, 90, 164], hor: [252, 190, 116], fog: [222, 180, 146], sun: [255, 174, 92], amb: 0.54, str: 0.88 },
  { h: 19.4, zen: [40, 48, 104], hor: [238, 128, 92], fog: [196, 138, 122], sun: [255, 138, 84], amb: 0.38, str: 0.5 },
  { h: 20.6, zen: [14, 20, 48], hor: [84, 72, 104], fog: [62, 64, 88], sun: [255, 120, 80], amb: 0.24, str: 0.18 },
  { h: 24.0, zen: [10, 16, 40], hor: [52, 58, 88], fog: [44, 50, 72], sun: [255, 120, 80], amb: 0.2, str: 0.08 },
];

function mix3(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** Palette and sun direction for a time of day (hours, 0-24). */
export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24;
  let a = KEYFRAMES[KEYFRAMES.length - 1], b = KEYFRAMES[0];
  for (let i = 0; i < KEYFRAMES.length; i++) {
    const cur = KEYFRAMES[i];
    const next = KEYFRAMES[(i + 1) % KEYFRAMES.length];
    const span = (next.h - cur.h + 24) % 24 || 24;
    const into = (h - cur.h + 24) % 24;
    if (into <= span) { a = cur; b = next; var t = span === 0 ? 0 : into / span; break; }
  }
  const tt = typeof t === 'number' ? t : 0;
  // Sun sweeps east to west; elevation peaks near 13:00.
  const dayT = (h - 6) / 13;                       // 0 sunrise, 1 sunset-ish
  const azimuth = Math.PI * (0.08 + dayT * 0.95);  // measured from north, clockwise
  const elevation = Math.sin(Math.max(0, Math.min(1, dayT)) * Math.PI) * 1.05 - 0.06;
  const sunDir = [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  ];
  return {
    hour: h,
    zenith: mix3(a.zen, b.zen, tt),
    horizon: mix3(a.hor, b.hor, tt),
    fog: mix3(a.fog, b.fog, tt),
    sunTint: mix3(a.sun, b.sun, tt),
    ambient: a.amb + (b.amb - a.amb) * tt,
    sunStrength: a.str + (b.str - a.str) * tt,
    sunDir,
    dusk: Math.max(0, 1 - Math.abs(h - 19.2) / 1.6),
    night: h > 20.2 || h < 5.2 ? 1 : 0,
  };
}

export function rgb(c, alpha) {
  const r = Math.round(c[0]), g = Math.round(c[1]), b = Math.round(c[2]);
  return alpha === undefined ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
}

/** Seeded cumulus field: soft billboard puffs drifting slowly east. */
export function makeCloudField(count) {
  const clouds = [];
  let seed = 424242;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) % 100000) / 100000;
  };
  for (let i = 0; i < count; i++) {
    const puffs = [];
    const n = 8 + Math.floor(rand() * 7);
    for (let j = 0; j < n; j++) {
      puffs.push({
        dx: (rand() - 0.5) * 620,
        dy: (rand() - 0.5) * 70,
        dz: (rand() - 0.5) * 260,
        r: 64 + rand() * 138,
      });
    }
    clouds.push({
      x: (rand() * 2 - 1) * 5200,
      z: (rand() * 2 - 1) * 5200,
      y: 780 + rand() * 620,
      puffs,
      shade: 0.82 + rand() * 0.18,
    });
  }
  return clouds;
}

/** Gradient dome, sun disc with halo, and early stars at dusk. */
export function drawSkyDome(ctx, w, h, cam, sky, time) {
  // Align the gradient's horizon stop with the geometric horizon so the
  // sea and fogged terrain melt into the sky without a hard band.
  const horizonY = h / 2 - Math.tan(cam.pitch) * cam.focal;
  ctx.fillStyle = rgb(mix3(sky.fog, [13, 66, 92], 0.38));
  ctx.fillRect(0, 0, w, h);
  const top = horizonY - h * 0.78;
  const grad = ctx.createLinearGradient(0, top, 0, horizonY + h * 0.05);
  grad.addColorStop(0, rgb(sky.zenith));
  grad.addColorStop(0.55, rgb(mix3(sky.zenith, sky.horizon, 0.5)));
  grad.addColorStop(0.88, rgb(mix3(sky.horizon, sky.fog, 0.35)));
  grad.addColorStop(1, rgb(mix3(sky.fog, [13, 66, 92], 0.38)));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, Math.min(h, horizonY + h * 0.05));

  if (sky.dusk > 0.15 || sky.night) {
    ctx.save();
    for (let i = 0; i < 130; i++) {
      const sx = ((i * 7919) % 1280) / 1280 * w;
      const sy = ((i * 104729) % 500) / 500 * h * 0.55;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i * 1.7));
      ctx.fillStyle = `rgba(235,242,255,${(0.16 + sky.dusk * 0.5) * tw})`;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }
    ctx.restore();
  }

  const sunPos = cam.projectDirection(sky.sunDir);
  if (sunPos && sunPos.z > 0) {
    const [sx, sy] = sunPos.xy;
    const glow = ctx.createRadialGradient(sx, sy, 0, sx, sy, h * 0.55);
    glow.addColorStop(0, rgb(sky.sunTint, 0.85 * sky.sunStrength));
    glow.addColorStop(0.12, rgb(sky.sunTint, 0.38 * sky.sunStrength));
    glow.addColorStop(0.45, rgb(sky.sunTint, 0.10 * sky.sunStrength));
    glow.addColorStop(1, rgb(sky.sunTint, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(16, h * 0.032), 0, Math.PI * 2);
    ctx.fillStyle = rgb(mix3(sky.sunTint, [255, 255, 250], 0.55), 0.95);
    ctx.fill();
  }
}

/** Cloud billboards, far to near, tinted by the hour. */
export function drawClouds(ctx, cam, sky, clouds, time) {
  const drift = (time * 6) % 10400;
  const items = [];
  for (const cloud of clouds) {
    let cx = cloud.x + drift;
    if (cx > 5600) cx -= 11200;
    const dx = cx - cam.pos[0], dz = cloud.z - cam.pos[2];
    const dist = Math.hypot(dx, dz);
    if (dist > 9000) continue;
    items.push({ cloud, cx, dist });
  }
  items.sort((a, b) => b.dist - a.dist);
  const lit = mix3([255, 255, 255], sky.sunTint, 0.45);
  const base = mix3(sky.fog, [120, 128, 150], 0.35);
  for (const { cloud, cx, dist } of items) {
    const fade = Math.min(1, Math.max(0.12, 1.15 - dist / 8200));
    for (const puff of cloud.puffs) {
      const p = cam.project(cx + puff.dx, cloud.y + puff.dy, cloud.z + puff.dz);
      if (!p) continue;
      const r = puff.r * p.scale;
      if (r < 3 || r > 430) continue;
      const g = ctx.createRadialGradient(p.x, p.y - r * 0.25, r * 0.1, p.x, p.y, r);
      const top = mix3(lit, base, 1 - cloud.shade);
      g.addColorStop(0, rgb(top, 0.26 * fade));
      g.addColorStop(0.65, rgb(mix3(top, base, 0.45), 0.22 * fade));
      g.addColorStop(1, rgb(base, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, r * 1.35, r * 0.62, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
