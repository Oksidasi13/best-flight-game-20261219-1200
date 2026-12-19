// render3d.js — Amberwing's software 3D renderer on a 2D canvas: camera and
// projection, the shaded island mesh with aerial fog, sea and sun glitter,
// runways with markings and lights, glowing course rings, the harbor town,
// pine trees, the lighthouse and boats. Painter's algorithm throughout.

import { WORLD, AIRSTRIPS, HARBOR, LIGHTHOUSE, heightAt, surfaceColorAt, scatterTrees, scatterTown } from './terrain.js';
import { rgb } from './sky.js';

/** Camera with heading/pitch/roll; project() maps world metres to pixels. */
export function makeCamera(w, h) {
  const cam = {
    pos: [0, 300, 1600],
    yaw: 0, pitch: 0, roll: 0,
    w, h,
    focal: (h / 2) / Math.tan((58 * Math.PI / 180) / 2),
    fwd: [0, 0, -1], right: [1, 0, 0], up: [0, 1, 0],
    update() {
      const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
      this.fwd = [sy * cp, sp, -cy * cp];
      let right = [cy, 0, sy];
      let up = [
        right[1] * this.fwd[2] - right[2] * this.fwd[1],
        right[2] * this.fwd[0] - right[0] * this.fwd[2],
        right[0] * this.fwd[1] - right[1] * this.fwd[0],
      ];
      const cr = Math.cos(this.roll), sr = Math.sin(this.roll);
      this.right = [
        right[0] * cr + up[0] * sr,
        right[1] * cr + up[1] * sr,
        right[2] * cr + up[2] * sr,
      ];
      this.up = [
        up[0] * cr - right[0] * sr,
        up[1] * cr - right[1] * sr,
        up[2] * cr - right[2] * sr,
      ];
    },
    toCam(x, y, z) {
      const dx = x - this.pos[0], dy = y - this.pos[1], dz = z - this.pos[2];
      return [
        dx * this.right[0] + dy * this.right[1] + dz * this.right[2],
        dx * this.up[0] + dy * this.up[1] + dz * this.up[2],
        dx * this.fwd[0] + dy * this.fwd[1] + dz * this.fwd[2],
      ];
    },
    project(x, y, z) {
      const c = this.toCam(x, y, z);
      if (c[2] < 1.2) return null;
      return {
        x: this.w / 2 + (c[0] / c[2]) * this.focal,
        y: this.h / 2 - (c[1] / c[2]) * this.focal,
        depth: c[2],
        scale: this.focal / c[2],
      };
    },
    projectDirection(dir) {
      const cz = dir[0] * this.fwd[0] + dir[1] * this.fwd[1] + dir[2] * this.fwd[2];
      const cx = dir[0] * this.right[0] + dir[1] * this.right[1] + dir[2] * this.right[2];
      const cyv = dir[0] * this.up[0] + dir[1] * this.up[1] + dir[2] * this.up[2];
      return {
        z: cz,
        xy: [this.w / 2 + (cx / Math.max(0.08, cz)) * this.focal,
             this.h / 2 - (cyv / Math.max(0.08, cz)) * this.focal],
      };
    },
  };
  cam.update();
  return cam;
}

function clipNear(points, near) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const aIn = a[2] >= near, bIn = b[2] >= near;
    if (aIn) out.push(a);
    if (aIn !== bIn) {
      const t = (near - a[2]) / (b[2] - a[2]);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
  }
  return out;
}

/** Draw a world-space polygon; returns its mean depth or -1 if clipped away. */
export function drawPoly(ctx, cam, pts, fill) {
  const camPts = pts.map((p) => cam.toCam(p[0], p[1], p[2]));
  const clipped = clipNear(camPts, 1.4);
  if (clipped.length < 3) return -1;
  ctx.beginPath();
  let depth = 0;
  clipped.forEach((c, i) => {
    const sx = cam.w / 2 + (c[0] / c[2]) * cam.focal;
    const sy = cam.h / 2 - (c[1] / c[2]) * cam.focal;
    depth += c[2];
    if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
  });
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  return depth / clipped.length;
}

function fogMix(color, sky, depth) {
  const f = Math.min(0.93, 1 - Math.exp(-depth / 6400));
  return [
    color[0] + (sky.fog[0] - color[0]) * f,
    color[1] + (sky.fog[1] - color[1]) * f,
    color[2] + (sky.fog[2] - color[2]) * f,
  ];
}

function shade(color, sky, normal) {
  const ndl = Math.max(0,
    normal[0] * sky.sunDir[0] + normal[1] * sky.sunDir[1] + normal[2] * sky.sunDir[2]);
  const light = sky.ambient + sky.sunStrength * ndl * 0.85;
  const warm = sky.sunStrength * ndl * 0.12;
  return [
    Math.min(255, color[0] * light * (1 + warm)),
    Math.min(255, color[1] * light),
    Math.min(255, color[2] * light * (1 - warm * 0.6)),
  ];
}

// ---- island mesh -----------------------------------------------------------

const GRID = 118;
let mesh = null;

function buildMesh() {
  const half = WORLD.size / 2;
  const step = WORLD.size / GRID;
  const heights = new Float32Array((GRID + 1) * (GRID + 1));
  const colors = new Float32Array((GRID + 1) * (GRID + 1) * 3);
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const x = -half + i * step, z = -half + j * step;
      const h = heightAt(x, z);
      const idx = j * (GRID + 1) + i;
      heights[idx] = h;
      const slope = Math.max(
        Math.abs(heightAt(x + step, z) - h),
        Math.abs(heightAt(x, z + step) - h),
      ) / step;
      const c = surfaceColorAt(x, z, h, slope);
      colors[idx * 3] = c[0]; colors[idx * 3 + 1] = c[1]; colors[idx * 3 + 2] = c[2];
    }
  }
  mesh = { half, step, heights, colors };
  return mesh;
}

/** The island: flat-shaded quads, sun-lit, dissolving into fog. */
export function drawTerrain(ctx, cam, sky) {
  if (!mesh) buildMesh();
  const { half, step, heights, colors } = mesh;
  const n = GRID + 1;
  const camX = new Float32Array(n * n);
  const camY = new Float32Array(n * n);
  const camZ = new Float32Array(n * n);
  for (let j = 0; j < n; j++) {
    const z = -half + j * step;
    for (let i = 0; i < n; i++) {
      const x = -half + i * step;
      const idx = j * n + i;
      const c = cam.toCam(x, heights[idx], z);
      camX[idx] = c[0]; camY[idx] = c[1]; camZ[idx] = c[2];
    }
  }
  const quadIds = [];
  const quadDepth = new Float32Array(GRID * GRID);
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
      const zMax = Math.max(camZ[a], camZ[b], camZ[c], camZ[d]);
      if (zMax < 2) continue;
      const depth = (camZ[a] + camZ[b] + camZ[c] + camZ[d]) / 4;
      if (depth > 9800) continue;
      // Far seabed hides under the sea plane; skip it.
      if (depth > 1500 && heights[a] < -1 && heights[b] < -1 && heights[c] < -1 && heights[d] < -1) continue;
      const id = j * GRID + i;
      quadDepth[id] = depth;
      quadIds.push(id);
    }
  }
  quadIds.sort((p, q) => quadDepth[q] - quadDepth[p]);
  const sun = sky.sunDir;
  for (const id of quadIds) {
    const depth = quadDepth[id];
    const i = id % GRID, j = (id / GRID) | 0;
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    const pts = clipNear(
      [[camX[a], camY[a], camZ[a]], [camX[b], camY[b], camZ[b]],
       [camX[d], camY[d], camZ[d]], [camX[c], camY[c], camZ[c]]], 1.4);
    if (pts.length < 3) continue;
    // Face normal from world heights (cheap: east and south gradients).
    const hx = heights[b] - heights[a];
    const hz = heights[c] - heights[a];
    let nx = -hx / step, ny = 1, nz = -hz / step;
    const nl = Math.hypot(nx, ny, nz);
    nx /= nl; ny /= nl; nz /= nl;
    const base = [
      (colors[a * 3] + colors[b * 3] + colors[c * 3] + colors[d * 3]) / 4,
      (colors[a * 3 + 1] + colors[b * 3 + 1] + colors[c * 3 + 1] + colors[d * 3 + 1]) / 4,
      (colors[a * 3 + 2] + colors[b * 3 + 2] + colors[c * 3 + 2] + colors[d * 3 + 2]) / 4,
    ];
    const ndl = Math.max(0, nx * sun[0] + ny * sun[1] + nz * sun[2]);
    const light = sky.ambient + sky.sunStrength * ndl * 0.85;
    const lit = [
      Math.min(255, base[0] * light * (1 + sky.sunStrength * ndl * 0.1)),
      Math.min(255, base[1] * light),
      Math.min(255, base[2] * light * (1 - sky.sunStrength * ndl * 0.05)),
    ];
    // Expand the quad a hair from its centroid so antialiasing seams
    // between neighbours never show the sky through the island.
    const screen = pts.map((p) => [
      cam.w / 2 + (p[0] / p[2]) * cam.focal,
      cam.h / 2 - (p[1] / p[2]) * cam.focal,
    ]);
    const cxq = screen.reduce((s, p) => s + p[0], 0) / screen.length;
    const cyq = screen.reduce((s, p) => s + p[1], 0) / screen.length;
    ctx.beginPath();
    screen.forEach(([sx, sy], i) => {
      const dx = sx - cxq, dy = sy - cyq;
      const len = Math.hypot(dx, dy) || 1;
      const ex = sx + (dx / len) * 0.7, ey = sy + (dy / len) * 0.7;
      if (i === 0) ctx.moveTo(ex, ey); else ctx.lineTo(ex, ey);
    });
    ctx.closePath();
    ctx.fillStyle = rgb(fogMix(lit, sky, Math.max(0, depth)));
    ctx.fill();
  }
}

/** Sea to the horizon with a glitter path under the sun. */
export function drawSea(ctx, cam, sky, time) {
  const R = 60000;
  const corners = [
    [cam.pos[0] - R, -0.4, cam.pos[2] - R], [cam.pos[0] + R, -0.4, cam.pos[2] - R],
    [cam.pos[0] + R, -0.4, cam.pos[2] + R], [cam.pos[0] - R, -0.4, cam.pos[2] + R],
  ];
  const deep = [13, 66, 92], shallow = [30, 112, 128];
  const horizonY = cam.h / 2 - (Math.tan(cam.pitch) * cam.focal) ;
  const grad = ctx.createLinearGradient(0, Math.max(0, horizonY - 24), 0, cam.h);
  const near = shade(shallow, sky, [0, 1, 0]);
  const far = mixArr(sky.fog, deep, 0.38);
  grad.addColorStop(0, rgb(far));
  grad.addColorStop(0.07, rgb(mixArr(far, deep, 0.55)));
  grad.addColorStop(0.3, rgb(mixArr(deep, shallow, 0.45).map((v) => v * (0.35 + sky.ambient * 0.8))));
  grad.addColorStop(1, rgb(near));
  drawPoly(ctx, cam, corners, grad);

  // Sun glitter: a bright broken path on the water toward the sun.
  if (sky.sunStrength > 0.15 && sky.sunDir[1] > -0.02) {
    const az = Math.atan2(sky.sunDir[0], -sky.sunDir[2]);
    const dir = [Math.sin(az), -Math.cos(az)];
    const perp = [dir[1], -dir[0]];
    for (let i = 0; i < 46; i++) {
      const t = i / 46;
      const dist = 260 + Math.pow(t, 1.7) * 9000;
      const cx = cam.pos[0] + dir[0] * dist;
      const cz = cam.pos[2] + dir[1] * dist;
      const wdt = 30 + dist * 0.09;
      const wob = Math.sin(time * 1.7 + i * 2.39) * wdt * 0.35;
      const p = cam.project(cx + perp[0] * wob, 0, cz + perp[1] * wob);
      if (!p) continue;
      const rw = wdt * p.scale * (0.5 + 0.5 * Math.abs(Math.sin(i * 12.9 + time * 2.2)));
      if (rw < 1) continue;
      ctx.fillStyle = rgb(sky.sunTint, 0.16 * sky.sunStrength * (1 - t * 0.55));
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, rw, Math.max(1, rw * 0.14), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function mixArr(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

// ---- airfields -------------------------------------------------------------

function stripFrame(strip) {
  const along = [Math.sin(strip.heading), -Math.cos(strip.heading)];
  const across = [Math.cos(strip.heading), Math.sin(strip.heading)];
  return {
    point(a, b, lift = 0) {
      return [
        strip.x + along[0] * a + across[0] * b,
        strip.elev + lift,
        strip.z + along[1] * a + across[1] * b,
      ];
    },
  };
}

/** Runway slab, markings, threshold bars, edge lights, PAPI, hangars. */
export function drawAirfields(ctx, cam, sky, time) {
  for (const strip of AIRSTRIPS) {
    const f = stripFrame(strip);
    const L = strip.length / 2, W = strip.width / 2;
    // Apron and slab.
    drawPoly(ctx, cam, [f.point(-L - 26, -W - 20, 0.1), f.point(L + 26, -W - 20, 0.1),
      f.point(L + 26, W + 20, 0.1), f.point(-L - 26, W + 20, 0.1)],
      rgb(fogMix(shade([96, 98, 100], sky, [0, 1, 0]), sky, 900)));
    drawPoly(ctx, cam, [f.point(-L, -W, 0.22), f.point(L, -W, 0.22),
      f.point(L, W, 0.22), f.point(-L, W, 0.22)],
      rgb(fogMix(shade([52, 54, 60], sky, [0, 1, 0]), sky, 700)));
    const paint = rgb(fogMix(shade([238, 240, 242], sky, [0, 1, 0]), sky, 600));
    // Edge lines.
    for (const side of [-1, 1]) {
      drawPoly(ctx, cam, [f.point(-L, side * (W - 1.6), 0.3), f.point(L, side * (W - 1.6), 0.3),
        f.point(L, side * (W - 0.4), 0.3), f.point(-L, side * (W - 0.4), 0.3)], paint);
    }
    // Centreline dashes.
    for (let a = -L + 30; a < L - 24; a += 44) {
      drawPoly(ctx, cam, [f.point(a, -0.9, 0.3), f.point(a + 24, -0.9, 0.3),
        f.point(a + 24, 0.9, 0.3), f.point(a, 0.9, 0.3)], paint);
    }
    // Threshold piano keys at both ends.
    for (const end of [-1, 1]) {
      for (let k = -3; k <= 3; k++) {
        if (k === 0) continue;
        const a0 = end * (L - 34), a1 = end * (L - 8);
        drawPoly(ctx, cam, [f.point(a0, k * W * 0.24 - 1.7, 0.3), f.point(a1, k * W * 0.24 - 1.7, 0.3),
          f.point(a1, k * W * 0.24 + 1.7, 0.3), f.point(a0, k * W * 0.24 + 1.7, 0.3)], paint);
      }
      // Touchdown zone bars.
      for (const off of [70, 120]) {
        for (const side of [-1, 1]) {
          const a0 = end * (L - off - 16), a1 = end * (L - off);
          drawPoly(ctx, cam, [f.point(a0, side * W * 0.42 - 2, 0.3), f.point(a1, side * W * 0.42 - 2, 0.3),
            f.point(a1, side * W * 0.42 + 2, 0.3), f.point(a0, side * W * 0.42 + 2, 0.3)], paint);
        }
      }
    }
    // Edge lights, brighter as the light fades.
    const glow = 0.25 + sky.dusk * 0.75 + sky.night * 0.5;
    for (let a = -L; a <= L; a += 52) {
      for (const side of [-1, 1]) {
        const p3 = f.point(a, side * (W + 3), 0.8);
        const p = cam.project(p3[0], p3[1], p3[2]);
        if (!p || p.depth > 5200) continue;
        const r = Math.max(1.1, 2.6 * p.scale * 8);
        ctx.fillStyle = `rgba(255,214,140,${Math.min(1, glow)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(4.5, r), 0, Math.PI * 2); ctx.fill();
        if (glow > 0.55) {
          ctx.fillStyle = `rgba(255,190,110,${0.16 * glow})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(13, r * 3.4), 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    drawHangars(ctx, cam, sky, strip, f);
  }
}

function drawBox(ctx, cam, sky, cx, baseY, cz, w, hgt, d, rot, wall, roof) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const corner = (lx, ly, lz) => [
    cx + lx * cos - lz * sin, baseY + ly, cz + lx * sin + lz * cos,
  ];
  const faces = [
    { pts: [corner(-w, 0, -d), corner(w, 0, -d), corner(w, hgt, -d), corner(-w, hgt, -d)], n: [-sin, 0, -cos], c: wall },
    { pts: [corner(w, 0, d), corner(-w, 0, d), corner(-w, hgt, d), corner(w, hgt, d)], n: [sin, 0, cos], c: wall },
    { pts: [corner(-w, 0, d), corner(-w, 0, -d), corner(-w, hgt, -d), corner(-w, hgt, d)], n: [-cos, 0, -sin], c: wall },
    { pts: [corner(w, 0, -d), corner(w, 0, d), corner(w, hgt, d), corner(w, hgt, -d)], n: [cos, 0, sin], c: wall },
    { pts: [corner(-w, hgt, -d), corner(w, hgt, -d), corner(w, hgt, d), corner(-w, hgt, d)], n: [0, 1, 0], c: roof },
  ];
  const withDepth = faces.map((face) => {
    const mid = face.pts.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4, s[2] + p[2] / 4], [0, 0, 0]);
    return { ...face, depth: cam.toCam(mid[0], mid[1], mid[2])[2] };
  }).filter((face) => face.depth > 2);
  withDepth.sort((a, b) => b.depth - a.depth);
  for (const face of withDepth) {
    drawPoly(ctx, cam, face.pts, rgb(fogMix(shade(face.c, sky, face.n), sky, face.depth)));
  }
}

function drawHangars(ctx, cam, sky, strip, f) {
  const spots = [
    { a: -strip.length * 0.32, b: strip.width * 1.9, w: 26, h: 13, d: 20 },
    { a: -strip.length * 0.32 + 64, b: strip.width * 1.9, w: 20, h: 10, d: 16 },
    { a: strip.length * 0.3, b: -strip.width * 1.8, w: 15, h: 8, d: 12 },
  ];
  for (const s of spots) {
    const p = f.point(s.a, s.b, 0);
    drawBox(ctx, cam, sky, p[0], strip.elev, p[2], s.w, s.h, s.d,
      strip.heading + Math.PI / 2, [168, 150, 128], [112, 74, 58]);
  }
  // Control tower at Amber Field.
  if (strip.name === 'Amber Field') {
    const p = f.point(30, strip.width * 2.1, 0);
    drawBox(ctx, cam, sky, p[0], strip.elev, p[2], 7, 34, 7, strip.heading, [196, 188, 172], [70, 78, 92]);
    drawBox(ctx, cam, sky, p[0], strip.elev + 34, p[2], 10, 6, 10, strip.heading,
      sky.dusk > 0.2 ? [255, 196, 110] : [88, 128, 150], [52, 58, 70]);
  }
}

// ---- rings, town, trees, lighthouse, boats --------------------------------

const RING_SEGMENTS = 30;

/** One glowing course ring; state: 'next' gold, 'todo' cyan, 'done' green. */
export function drawRing(ctx, cam, sky, ring, state, time) {
  const axis = ring.axis; // unit vector the pilot flies along
  const side = Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : norm(cross([0, 1, 0], axis));
  const upv = cross(axis, side);
  const pulse = state === 'next' ? 1 + Math.sin(time * 3.2) * 0.035 : 1;
  const R = ring.radius * pulse;
  const outer = [], inner = [];
  for (let i = 0; i <= RING_SEGMENTS; i++) {
    const a = (i / RING_SEGMENTS) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const dir = [
      side[0] * ca + upv[0] * sa,
      side[1] * ca + upv[1] * sa,
      side[2] * ca + upv[2] * sa,
    ];
    outer.push([ring.x + dir[0] * (R + 2.6), ring.y + dir[1] * (R + 2.6), ring.z + dir[2] * (R + 2.6)]);
    inner.push([ring.x + dir[0] * (R - 2.6), ring.y + dir[1] * (R - 2.6), ring.z + dir[2] * (R - 2.6)]);
  }
  const palette = {
    next: { core: 'rgba(255,196,64,0.96)', glow: 'rgba(255,170,40,0.30)' },
    todo: { core: 'rgba(96,220,255,0.55)', glow: 'rgba(70,190,255,0.16)' },
    done: { core: 'rgba(110,255,160,0.4)', glow: 'rgba(80,255,150,0.10)' },
  }[state];
  // Glow band then core band, as quad strips.
  for (const [grow, fill] of [[5.2, palette.glow], [0, palette.core]]) {
    ctx.fillStyle = fill;
    for (let i = 0; i < RING_SEGMENTS; i++) {
      const o1 = growPoint(ring, outer[i], grow), o2 = growPoint(ring, outer[i + 1], grow);
      const i1 = growPoint(ring, inner[i], -grow), i2 = growPoint(ring, inner[i + 1], -grow);
      drawPoly(ctx, cam, [o1, o2, i2, i1], fill);
    }
  }
  // Chevrons pointing through the ring on the next gate.
  if (state === 'next') {
    const c = cam.project(ring.x, ring.y, ring.z);
    if (c) {
      const s = Math.max(7, Math.min(30, ring.radius * c.scale * 0.34));
      const bob = Math.sin(time * 3.2) * s * 0.16;
      ctx.strokeStyle = 'rgba(255,226,150,0.95)';
      ctx.lineWidth = Math.max(2, s * 0.16);
      ctx.lineCap = 'round';
      for (const off of [-0.5, 0.35]) {
        ctx.beginPath();
        ctx.moveTo(c.x - s * 0.8, c.y + bob + off * s);
        ctx.lineTo(c.x, c.y + bob + off * s + s * 0.55);
        ctx.lineTo(c.x + s * 0.8, c.y + bob + off * s);
        ctx.stroke();
      }
    }
  }
}

function growPoint(ring, p, grow) {
  if (grow === 0) return p;
  const dx = p[0] - ring.x, dy = p[1] - ring.y, dz = p[2] - ring.z;
  const len = Math.hypot(dx, dy, dz) || 1;
  const k = (len + grow) / len;
  return [ring.x + dx * k, ring.y + dy * k, ring.z + dz * k];
}

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

let townBlocks = null;
let treeField = null;

/** Harbor town: seeded blocks, terracotta roofs, lit windows at dusk. */
export function drawTown(ctx, cam, sky) {
  if (!townBlocks) townBlocks = scatterTown();
  const items = [];
  for (const b of townBlocks) {
    const depth = cam.toCam(b.x, b.h + b.tall, b.z)[2];
    if (depth < 4 || depth > 7000) continue;
    items.push({ b, depth });
  }
  items.sort((p, q) => q.depth - p.depth);
  const walls = [[232, 220, 196], [222, 196, 168], [204, 178, 156], [238, 228, 210], [214, 186, 170]];
  const roofs = [[168, 84, 62], [150, 72, 56], [182, 96, 66], [128, 78, 64]];
  for (const { b, depth } of items) {
    const wall = walls[Math.floor(b.tone * walls.length) % walls.length];
    const roof = roofs[Math.floor(b.lit * roofs.length) % roofs.length];
    drawBox(ctx, cam, sky, b.x, b.h - 1, b.z, b.w / 2, b.tall, b.d / 2, b.rot, wall, roof);
    if ((sky.dusk > 0.12 || sky.night) && depth < 2600) {
      const p = cam.project(b.x, b.h + b.tall * 0.55, b.z);
      if (p) {
        const n = 2 + Math.floor(b.lit * 5);
        ctx.fillStyle = `rgba(255,206,120,${0.5 + sky.dusk * 0.5})`;
        for (let i = 0; i < n; i++) {
          const ox = Math.sin(b.x * 12.9 + i * 78.2) * b.w * 0.32 * p.scale;
          const oy = Math.cos(b.z * 9.1 + i * 39.7) * b.tall * 0.3 * p.scale;
          ctx.fillRect(p.x + ox, p.y + oy, Math.max(1.2, 2.2 * p.scale), Math.max(1.2, 2.8 * p.scale));
        }
      }
    }
  }
  // Harbor pier and moored boats.
  drawPoly(ctx, cam, [
    [HARBOR.x - 330, 2.5, HARBOR.z - 26], [HARBOR.x + 60, 2.5, HARBOR.z - 26],
    [HARBOR.x + 60, 2.5, HARBOR.z + 26], [HARBOR.x - 330, 2.5, HARBOR.z + 26],
  ], rgb(fogMix(shade([120, 96, 74], sky, [0, 1, 0]), sky, 800)));
}

/** Pine forest: two-tone cones, nearest first culling by distance. */
export function drawTrees(ctx, cam, sky) {
  if (!treeField) treeField = scatterTrees(2600);
  const items = [];
  for (const t of treeField) {
    const dx = t.x - cam.pos[0], dz = t.z - cam.pos[2];
    const dist2 = dx * dx + dz * dz;
    if (dist2 > 1900 * 1900) continue;
    const depth = cam.toCam(t.x, t.h + 12 * t.s, t.z)[2];
    if (depth < 6) continue;
    items.push({ t, depth });
  }
  items.sort((p, q) => q.depth - p.depth);
  const capped = items.slice(0, 850);
  const dark = fogMix(shade([34, 84, 48], sky, [0.3, 0.9, 0.2]), sky, 500);
  const light = fogMix(shade([58, 122, 64], sky, [0.3, 0.9, 0.2]), sky, 500);
  for (const { t, depth } of capped) {
    const top = cam.project(t.x, t.h + 17 * t.s, t.z);
    const base = cam.project(t.x, t.h - 1, t.z);
    if (!top || !base) continue;
    const halfW = Math.max(1, 5.2 * t.s * base.scale);
    const fogged = fogMix(t.tone > 0.5 ? light : dark, sky, Math.max(0, depth - 500));
    ctx.fillStyle = rgb(fogged);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x + halfW, base.y);
    ctx.lineTo(base.x - halfW, base.y);
    ctx.closePath();
    ctx.fill();
    // Sunlit flank.
    ctx.fillStyle = rgb(fogMix(shade([86, 148, 78], sky, [0.6, 0.7, 0.2]), sky, Math.max(0, depth - 500)), 0.55);
    ctx.beginPath();
    ctx.moveTo(top.x, top.y);
    ctx.lineTo(base.x + halfW, base.y);
    ctx.lineTo(base.x, base.y);
    ctx.closePath();
    ctx.fill();
  }
}

/** Striped lighthouse with a rotating beam once the light fades. */
export function drawLighthouse(ctx, cam, sky, time) {
  const baseH = Math.max(4, heightAt(LIGHTHOUSE.x, LIGHTHOUSE.z));
  const H = 46;
  const bands = 5;
  for (let i = 0; i < bands; i++) {
    const y0 = baseH + (H / bands) * i;
    const y1 = baseH + (H / bands) * (i + 1);
    const r0 = 7.5 - i * 0.55, r1 = 7.5 - (i + 1) * 0.55;
    const color = i % 2 === 0 ? [238, 236, 230] : [196, 62, 52];
    const segs = 10;
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2, a1 = ((s + 1) / segs) * Math.PI * 2;
      const mid = (a0 + a1) / 2;
      const n = [Math.cos(mid), 0, Math.sin(mid)];
      const depth = cam.toCam(LIGHTHOUSE.x, y0, LIGHTHOUSE.z)[2];
      if (depth < 4) continue;
      drawPoly(ctx, cam, [
        [LIGHTHOUSE.x + Math.cos(a0) * r0, y0, LIGHTHOUSE.z + Math.sin(a0) * r0],
        [LIGHTHOUSE.x + Math.cos(a1) * r0, y0, LIGHTHOUSE.z + Math.sin(a1) * r0],
        [LIGHTHOUSE.x + Math.cos(a1) * r1, y1, LIGHTHOUSE.z + Math.sin(a1) * r1],
        [LIGHTHOUSE.x + Math.cos(a0) * r1, y1, LIGHTHOUSE.z + Math.sin(a0) * r1],
      ], rgb(fogMix(shade(color, sky, n), sky, depth)));
    }
  }
  const lampY = baseH + H + 4;
  drawBox(ctx, cam, sky, LIGHTHOUSE.x, baseH + H, LIGHTHOUSE.z, 4.6, 7, 4.6, 0.4,
    sky.dusk > 0.1 ? [255, 214, 130] : [70, 84, 100], [40, 44, 54]);
  if (sky.dusk > 0.08 || sky.night) {
    const ang = time * 0.55;
    for (const dirSign of [1, -1]) {
      const dx = Math.sin(ang) * dirSign, dz = Math.cos(ang) * dirSign;
      const reach = 1500;
      const spread = 130;
      const tip = [LIGHTHOUSE.x + dx * reach, lampY - 60, LIGHTHOUSE.z + dz * reach];
      const side = [dz, 0, -dx];
      drawPoly(ctx, cam, [
        [LIGHTHOUSE.x, lampY, LIGHTHOUSE.z],
        [tip[0] + side[0] * spread, tip[1], tip[2] + side[2] * spread],
        [tip[0] - side[0] * spread, tip[1], tip[2] - side[2] * spread],
      ], `rgba(255,226,160,${0.10 + sky.dusk * 0.10})`);
    }
    const p = cam.project(LIGHTHOUSE.x, lampY, LIGHTHOUSE.z);
    if (p) {
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, 46);
      g.addColorStop(0, 'rgba(255,230,170,0.85)');
      g.addColorStop(1, 'rgba(255,230,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, 46, 0, Math.PI * 2); ctx.fill();
    }
  }
}

/** Sailboats riding at anchor in the harbor and off the south beach. */
export function drawBoats(ctx, cam, sky, time) {
  const boats = [
    { x: HARBOR.x - 420, z: HARBOR.z - 190, rot: 0.7 },
    { x: HARBOR.x - 520, z: HARBOR.z + 150, rot: -0.4 },
    { x: -620, z: 2150, rot: 1.9 },
    { x: 1480, z: 1780, rot: 2.6 },
    { x: 2150, z: -520, rot: 0.2 },
  ];
  for (const [i, b] of boats.entries()) {
    const bob = Math.sin(time * 0.9 + i * 1.7) * 0.5;
    const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    const pt = (lx, ly, lz) => [b.x + lx * cos - lz * sin, ly + bob, b.z + lx * sin + lz * cos];
    const depth = cam.toCam(b.x, 6, b.z)[2];
    if (depth < 6 || depth > 8000) continue;
    drawPoly(ctx, cam, [pt(-3, 0.4, -11), pt(3, 0.4, -11), pt(2.2, 2.2, 8), pt(0, 2.6, 13), pt(-2.2, 2.2, 8)],
      rgb(fogMix(shade([226, 230, 234], sky, [0, 1, 0]), sky, depth)));
    drawPoly(ctx, cam, [pt(0, 2.4, -2), pt(0, 21, -2), pt(0, 3, 9.5)],
      rgb(fogMix(shade([248, 246, 240], sky, [1, 0.2, 0]), sky, depth)));
    drawPoly(ctx, cam, [pt(0, 2.4, -3), pt(0, 18, -3), pt(0, 3, -10)],
      rgb(fogMix(shade([240, 196, 120], sky, [-1, 0.2, 0]), sky, depth)));
  }
}

/** Soft blob shadow that grounds the aircraft over the terrain. */
export function drawBlobShadow(ctx, cam, x, z, altitudeAgl, heading) {
  const groundY = Math.max(0.3, heightAt(x, z) + 0.3);
  const p = cam.project(x, groundY, z);
  if (!p) return;
  const fade = Math.max(0, 1 - altitudeAgl / 260);
  if (fade <= 0) return;
  const rx = Math.max(2, 9 * p.scale * (1 + altitudeAgl / 300));
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(-heading + cam.yaw);
  ctx.fillStyle = `rgba(10,16,20,${0.34 * fade})`;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.42, rx, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
