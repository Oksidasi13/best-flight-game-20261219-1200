// terrain.js — the island of Amberwing: a seeded heightfield with a coast,
// ridged mountains, a harbor flat, two airstrips flattened into the ground,
// and the surface colour of every point (sand, grass, forest, rock, snow).

export const WORLD = {
  size: 7600,            // metres across the playable square
  seaLevel: 0,
  islandRadius: 2650,
  peakHeight: 430,
};

// Airstrips: centre, heading (radians, 0 = north/-z), length and width in metres.
export const AIRSTRIPS = [
  { name: 'Amber Field', x: -1150, z: 1180, heading: 0.62, length: 620, width: 46, elev: 14 },
  { name: 'North Strip', x: 980, z: -1620, heading: -0.34, length: 480, width: 38, elev: 26 },
];

export const HARBOR = { x: -1720, z: 420, radius: 520 };
export const LIGHTHOUSE = { x: -2050, z: 980 };
export const TOWN = { x: -1520, z: 560, radius: 430 };

// Deterministic value noise so the island is identical on every load.
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x, z, cell) {
  const gx = x / cell, gz = z / cell;
  const ix = Math.floor(gx), iz = Math.floor(gz);
  const fx = gx - ix, fz = gz - iz;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function fbm(x, z) {
  return (
    smoothNoise(x, z, 1500) * 0.52 +
    smoothNoise(x + 900, z - 400, 720) * 0.27 +
    smoothNoise(x - 300, z + 1200, 340) * 0.14 +
    smoothNoise(x + 2000, z + 700, 150) * 0.07
  );
}

// Mountain massifs: gaussian peaks the ridge noise sharpens.
const PEAKS = [
  { x: 420, z: -420, h: 430, r: 1050 },
  { x: -520, z: -980, h: 340, r: 900 },
  { x: 1180, z: 260, h: 300, r: 820 },
  { x: -240, z: 420, h: 210, r: 760 },
  { x: 1560, z: -980, h: 250, r: 700 },
  { x: -1380, z: -420, h: 190, r: 680 },
];

function rawHeight(x, z) {
  const dist = Math.hypot(x, z * 1.08);
  const coast = Math.max(0, 1 - dist / WORLD.islandRadius);
  const shelf = Math.pow(coast, 1.35);
  let h = shelf * 150 + (fbm(x, z) - 0.46) * 190 * shelf;
  for (const p of PEAKS) {
    const d = Math.hypot(x - p.x, z - p.z) / p.r;
    if (d < 2.2) {
      const ridge = 1 - Math.abs(smoothNoise(x, z, 620) * 2 - 1);
      h += p.h * Math.exp(-d * d * 1.6) * (0.55 + 0.45 * ridge);
    }
  }
  // A carved valley running south from the main peak: the canyon dash course.
  const valleyX = 420 + Math.sin((z + 420) / 620) * 260;
  const valleyDist = Math.abs(x - valleyX);
  if (z > -500 && z < 1900 && valleyDist < 420) {
    const t = 1 - valleyDist / 420;
    const floor = 46 + (z + 500) * 0.012;
    h = h * (1 - t * t * 0.82) + floor * t * t * 0.82;
  }
  // Harbor flat and town bench on the west coast.
  const hd = Math.hypot(x - HARBOR.x, z - HARBOR.z);
  if (hd < HARBOR.radius) {
    const t = 1 - hd / HARBOR.radius;
    h = h * (1 - t * t * 0.9) + 7 * t * t * 0.9;
  }
  // Seabed falls away beyond the coast.
  if (dist > WORLD.islandRadius) h = Math.min(h, -6 - (dist - WORLD.islandRadius) * 0.05);
  return h;
}

function stripBlend(x, z, strip) {
  const dx = x - strip.x, dz = z - strip.z;
  const along = dx * Math.sin(strip.heading) - dz * Math.cos(strip.heading);
  const across = dx * Math.cos(strip.heading) + dz * Math.sin(strip.heading);
  const la = Math.abs(along) / (strip.length / 2 + 130);
  const lb = Math.abs(across) / (strip.width / 2 + 120);
  const d = Math.max(la, lb);
  if (d >= 1) return 0;
  const t = 1 - d;
  return t * t * (3 - 2 * t);
}

/** Ground height in metres at world (x, z); sea level is 0. */
export function heightAt(x, z) {
  let h = rawHeight(x, z);
  for (const strip of AIRSTRIPS) {
    const t = stripBlend(x, z, strip);
    if (t > 0) h = h * (1 - t) + strip.elev * t;
  }
  return h;
}

/** True when (x, z) is on an airstrip's paved surface. */
export function onRunway(x, z) {
  for (const strip of AIRSTRIPS) {
    const dx = x - strip.x, dz = z - strip.z;
    const along = dx * Math.sin(strip.heading) - dz * Math.cos(strip.heading);
    const across = dx * Math.cos(strip.heading) + dz * Math.sin(strip.heading);
    if (Math.abs(along) <= strip.length / 2 && Math.abs(across) <= strip.width / 2) return strip;
  }
  return null;
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const PALETTE = {
  deepSand: [172, 148, 102],
  sand: [226, 196, 138],
  grassLow: [92, 152, 70],
  grassHigh: [66, 124, 60],
  forest: [38, 90, 52],
  scrub: [124, 128, 74],
  rock: [110, 98, 88],
  rockDark: [78, 70, 66],
  snow: [242, 246, 250],
  seabed: [26, 84, 96],
};

/**
 * Surface colour at (x, z) as [r, g, b], from height, slope and moisture
 * noise. `slope` is rise over run (0 flat, 1 = 45 degrees).
 */
export function surfaceColorAt(x, z, h, slope) {
  const moisture = fbm(x * 1.7 + 4000, z * 1.7 - 2000);
  let c;
  if (h < 1.2) c = mix(PALETTE.seabed, PALETTE.deepSand, Math.max(0, Math.min(1, (h + 3.5) / 4.7)));
  else if (h < 5) c = mix(PALETTE.sand, PALETTE.grassLow, (h - 1.2) / 3.8);
  else if (h < 90) c = mix(PALETTE.grassLow, PALETTE.grassHigh, h / 90);
  else if (h < 190) c = mix(PALETTE.grassHigh, PALETTE.scrub, (h - 90) / 100);
  else if (h < 300) c = mix(PALETTE.scrub, PALETTE.rock, (h - 190) / 110);
  else c = mix(PALETTE.rock, PALETTE.snow, Math.min(1, (h - 300) / 90));
  if (moisture > 0.56 && h > 6 && h < 210 && slope < 0.55) {
    c = mix(c, PALETTE.forest, Math.min(0.85, (moisture - 0.56) * 3.2));
  }
  if (slope > 0.5) c = mix(c, PALETTE.rockDark, Math.min(0.9, (slope - 0.5) * 1.7));
  const grain = 0.965 + hash2(Math.round(x / 61), Math.round(z / 61)) * 0.07;
  return [c[0] * grain, c[1] * grain, c[2] * grain];
}

/** Scattered tree positions on forested slopes, seeded and stable. */
export function scatterTrees(count) {
  const trees = [];
  let seed = 1234567;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) % 100000) / 100000;
  };
  let guard = 0;
  while (trees.length < count && guard++ < count * 30) {
    const x = (rand() * 2 - 1) * 2500;
    const z = (rand() * 2 - 1) * 2500;
    const h = heightAt(x, z);
    if (h < 7 || h > 215) continue;
    if (onRunway(x, z)) continue;
    if (Math.hypot(x - TOWN.x, z - TOWN.z) < TOWN.radius * 0.8) continue;
    const slope = Math.abs(heightAt(x + 24, z) - h) / 24;
    if (slope > 0.6) continue;
    trees.push({ x, z, h, s: 0.75 + rand() * 0.9, tone: rand() });
  }
  return trees;
}

/** Harbor town buildings: seeded blocks with warm window light. */
export function scatterTown() {
  const blocks = [];
  let seed = 987654;
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) | 0;
    return ((seed >>> 0) % 100000) / 100000;
  };
  for (let i = 0; i < 130; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.pow(rand(), 0.6) * TOWN.radius;
    const x = TOWN.x + Math.cos(a) * r;
    const z = TOWN.z + Math.sin(a) * r * 0.82;
    const h = heightAt(x, z);
    if (h < 2.5 || h > 60) continue;
    blocks.push({
      x, z, h,
      w: 11 + rand() * 17,
      d: 11 + rand() * 17,
      tall: 7 + rand() * rand() * 26,
      rot: Math.floor(rand() * 4) * (Math.PI / 2) + (rand() - 0.5) * 0.2,
      tone: rand(),
      lit: rand(),
    });
  }
  return blocks;
}
