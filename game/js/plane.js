// plane.js — the Amberwing trainer: a flight model that rewards throttle and
// turn discipline (lift, stall, coordinated turns, fuel burn, damage, gear
// and flap drag, ground roll, landing and ditching judgement) and the
// shaded low-wing aircraft mesh with spinning prop and navigation lights.

import { heightAt, onRunway, AIRSTRIPS } from './terrain.js';
import { drawPoly } from './render3d.js';
import { rgb } from './sky.js';

export const PLANE_LIMITS = {
  stallSpeed: 27,       // m/s, clean
  rotateSpeed: 31,
  cruiseSpeed: 62,
  neverExceed: 98,
  maxThrottleAccel: 8.6,
  gearHeight: 1.55,
};

export function createPlane() {
  return {
    pos: [0, 300, 1600],
    heading: 0, pitch: 0, roll: 0,
    speed: 55, throttle: 0.62,
    fuel: 100, damage: 0,
    gearDown: true, flaps: 0,
    onGround: false, crashed: false, ditched: false,
    stalled: false, propAngle: 0, shake: 0,
    verticalSpeed: 0, gForce: 1,
    lastTouchdown: null, engineOn: true,
  };
}

/** Park the plane on a strip threshold, ready for takeoff. */
export function placeOnRunway(plane, stripIndex = 0) {
  const strip = AIRSTRIPS[stripIndex];
  const back = strip.length / 2 - 60;
  plane.pos = [
    strip.x - Math.sin(strip.heading) * back,
    strip.elev + PLANE_LIMITS.gearHeight,
    strip.z + Math.cos(strip.heading) * back,
  ];
  plane.heading = strip.heading;
  plane.pitch = 0; plane.roll = 0;
  plane.speed = 0; plane.throttle = 0;
  plane.fuel = 100; plane.damage = 0;
  plane.gearDown = true; plane.flaps = 1;
  plane.onGround = true; plane.crashed = false; plane.ditched = false;
  plane.stalled = false; plane.engineOn = true; plane.lastTouchdown = null;
  return plane;
}

/** Put the plane in the air at a given state (mission starts, demo scenes). */
export function placeInAir(plane, state) {
  Object.assign(plane, {
    pitch: 0, roll: 0, speed: 58, throttle: 0.66,
    fuel: 100, damage: 0, gearDown: false, flaps: 0,
    onGround: false, crashed: false, ditched: false,
    stalled: false, engineOn: true, lastTouchdown: null,
  }, state);
  return plane;
}

/** Orthonormal basis of the airframe: right, up, forward. */
export function planeBasis(plane) {
  const cy = Math.cos(plane.heading), sy = Math.sin(plane.heading);
  const cp = Math.cos(plane.pitch), sp = Math.sin(plane.pitch);
  const fwd = [sy * cp, sp, -cy * cp];
  const right0 = [cy, 0, sy];
  const up0 = [
    right0[1] * fwd[2] - right0[2] * fwd[1],
    right0[2] * fwd[0] - right0[0] * fwd[2],
    right0[0] * fwd[1] - right0[1] * fwd[0],
  ];
  const cr = Math.cos(plane.roll), sr = Math.sin(plane.roll);
  const right = [
    right0[0] * cr + up0[0] * sr,
    right0[1] * cr + up0[1] * sr,
    right0[2] * cr + up0[2] * sr,
  ];
  const up = [
    up0[0] * cr - right0[0] * sr,
    up0[1] * cr - right0[1] * sr,
    up0[2] * cr - right0[2] * sr,
  ];
  return { right, up, fwd };
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

/**
 * Advance the flight model. `input` carries pitchIn/rollIn/rudderIn in
 * -1..1, throttleDelta, brake. Returns event strings for the game layer:
 * 'takeoff', 'touchdown', 'crash', 'ditch', 'stall-start', 'fuel-empty'.
 */
export function stepFlight(plane, input, dt, time) {
  const events = [];
  if (plane.crashed || plane.ditched) return events;
  dt = Math.min(dt, 0.05);

  // Throttle and fuel.
  plane.throttle = clamp(plane.throttle + (input.throttleDelta || 0) * dt, 0, 1);
  if (input.throttleSet !== undefined) plane.throttle = clamp(input.throttleSet, 0, 1);
  if (plane.engineOn && plane.fuel > 0) {
    plane.fuel = Math.max(0, plane.fuel - dt * (0.16 + plane.throttle * 0.62));
    if (plane.fuel === 0) { plane.engineOn = false; events.push('fuel-empty'); }
  }
  const thrust = plane.engineOn ? plane.throttle : 0;
  plane.propAngle += dt * (plane.engineOn ? 14 + thrust * 46 : Math.max(0, 6 - plane.speed * 0.04));

  const stall = PLANE_LIMITS.stallSpeed - plane.flaps * 3.2;
  const authority = clamp(plane.speed / 46, 0.18, 1.15);
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < stall;
  if (plane.stalled && !wasStalled) events.push('stall-start');
  plane.shake = plane.stalled ? Math.min(1, plane.shake + dt * 3)
    : Math.max(0, plane.shake - dt * 2.4);

  if (plane.onGround) {
    // Ground roll: steering with rudder, friction, brakes, rotation.
    const steer = (input.rudderIn || 0) + (input.rollIn || 0) * 0.55;
    plane.heading += steer * dt * clamp(plane.speed / 16, 0, 1) * 0.5;
    plane.roll += (0 - plane.roll) * Math.min(1, dt * 6);
    const drag = 0.012 * plane.speed * plane.speed * 0.06 + plane.speed * 0.012;
    let accel = thrust * PLANE_LIMITS.maxThrottleAccel - drag - 0.55;
    if (input.brake) accel -= 7.5;
    plane.speed = Math.max(0, plane.speed + accel * dt);
    const groundY = Math.max(heightAt(plane.pos[0], plane.pos[2]), 0) + PLANE_LIMITS.gearHeight;
    plane.pos[0] += Math.sin(plane.heading) * plane.speed * dt;
    plane.pos[2] += -Math.cos(plane.heading) * plane.speed * dt;
    plane.pos[1] = groundY;
    plane.verticalSpeed = 0;
    const wantPitch = (input.pitchIn || 0) * 0.16;
    plane.pitch += (wantPitch - plane.pitch) * Math.min(1, dt * 3.2);
    if (plane.speed > PLANE_LIMITS.rotateSpeed - plane.flaps * 2.4 && (input.pitchIn || 0) > 0.25) {
      plane.onGround = false;
      plane.pitch = Math.max(plane.pitch, 0.1);
      events.push('takeoff');
    }
    // Rolling into the sea or a hillside at speed still hurts.
    if (heightAt(plane.pos[0], plane.pos[2]) < -1 && plane.speed > 4) {
      plane.ditched = true; events.push('ditch');
    }
    return events;
  }

  // Airborne: controls.
  const pitchRate = (input.pitchIn || 0) * 0.85 * authority;
  const rollRate = (input.rollIn || 0) * 2.15 * authority;
  plane.pitch = clamp(plane.pitch + pitchRate * dt, -1.15, 1.05);
  plane.roll += rollRate * dt;
  if (!input.rollIn) plane.roll += (0 - plane.roll) * Math.min(1, dt * 0.55) * authority;
  plane.roll = clamp(plane.roll, -2.4, 2.4);
  if (plane.stalled) {
    plane.pitch = clamp(plane.pitch - dt * 0.55, -0.7, 1.05);
    plane.roll += Math.sin(time * 7.3) * dt * 0.5;
  }
  // Coordinated turn from bank, plus a touch of rudder.
  const turnRate = (9.81 * Math.tan(clamp(plane.roll, -1.25, 1.25))) /
    Math.max(24, plane.speed);
  plane.heading += (turnRate + (input.rudderIn || 0) * 0.16 * authority) * dt;
  plane.gForce = 1 / Math.max(0.32, Math.cos(clamp(plane.roll, -1.35, 1.35)));

  // Speed: thrust against parasite + induced drag and the gravity component.
  const configDrag = (plane.gearDown ? 0.55 : 0) + plane.flaps * 0.5;
  const drag = 0.00042 * plane.speed * plane.speed + configDrag * 0.012 * plane.speed
    + (plane.stalled ? 2.6 : 0);
  const gravityAlongPath = -9.81 * Math.sin(plane.pitch) * 0.92;
  plane.speed = clamp(
    plane.speed + (thrust * PLANE_LIMITS.maxThrottleAccel - drag + gravityAlongPath) * dt,
    6, 118);

  // Overspeed flutter chews the airframe.
  if (plane.speed > PLANE_LIMITS.neverExceed) {
    plane.damage = Math.min(100, plane.damage + dt * (plane.speed - PLANE_LIMITS.neverExceed) * 0.55);
    plane.shake = Math.min(1, plane.shake + dt * 2);
    if (plane.damage >= 100) { plane.crashed = true; events.push('crash'); return events; }
  }

  // Integrate position; sink when slow, ground effect when low and slow.
  const sink = plane.stalled ? (stall - plane.speed) * 0.55 : 0;
  const fwd = planeBasis(plane).fwd;
  const groundHere = heightAt(plane.pos[0], plane.pos[2]);
  const agl = plane.pos[1] - Math.max(groundHere, 0);
  const groundEffect = agl < 14 && plane.speed > stall ? (14 - agl) * 0.045 : 0;
  const gust = Math.sin(time * 0.9 + plane.pos[0] * 0.004) * 0.35;
  plane.verticalSpeed = fwd[1] * plane.speed - sink + groundEffect + gust * 0.3;
  plane.pos[0] += (fwd[0] * plane.speed + gust) * dt;
  plane.pos[1] += plane.verticalSpeed * dt;
  plane.pos[2] += fwd[2] * plane.speed * dt;

  // Terrain, water and touchdown judgement.
  const terrainY = heightAt(plane.pos[0], plane.pos[2]);
  const floorY = Math.max(terrainY, 0);
  const gearY = floorY + PLANE_LIMITS.gearHeight;
  if (plane.pos[1] <= gearY) {
    const sinkRate = -plane.verticalSpeed;
    const strip = onRunway(plane.pos[0], plane.pos[2]);
    const overWater = terrainY < -0.5;
    const bankDeg = Math.abs(plane.roll) * 57.3;
    if (overWater) {
      plane.pos[1] = PLANE_LIMITS.gearHeight * 0.55;
      plane.ditched = true;
      events.push(sinkRate > 7 || bankDeg > 30 ? 'crash' : 'ditch');
      if (sinkRate > 7 || bankDeg > 30) plane.crashed = true;
      return events;
    }
    if (!plane.gearDown || sinkRate > 8.5 || bankDeg > 32 || plane.pitch < -0.16) {
      plane.pos[1] = gearY;
      plane.crashed = true;
      plane.damage = 100;
      events.push('crash');
      return events;
    }
    // A landing: grade it, charge damage for firm arrivals off-strip.
    plane.pos[1] = gearY;
    plane.onGround = true;
    plane.pitch = Math.min(plane.pitch, 0.05);
    plane.roll *= 0.3;
    const firmness = clamp((sinkRate - 2.2) / 5, 0, 1);
    const rough = strip ? 0 : clamp(plane.speed / 90, 0, 0.5);
    plane.damage = Math.min(100, plane.damage + firmness * 26 + rough * 18);
    plane.lastTouchdown = {
      strip: strip ? strip.name : null,
      sinkRate, speed: plane.speed,
      quality: sinkRate < 1.6 ? 'greased' : sinkRate < 3.4 ? 'smooth' : sinkRate < 5.5 ? 'firm' : 'hard',
      time,
    };
    events.push('touchdown');
    if (plane.damage >= 100) { plane.crashed = true; events.push('crash'); }
  }
  return events;
}

// ---- aircraft mesh ---------------------------------------------------------
// Local axes: x right wing, y up, z toward the tail (nose at z = -3.6).

const LIVERY = {
  cream: [246, 238, 222],
  creamShade: [232, 220, 198],
  red: [196, 52, 44],
  redDark: [158, 40, 36],
  navy: [34, 48, 74],
  glass: [150, 205, 235],
  tyre: [28, 28, 32],
  metal: [150, 154, 160],
  prop: [44, 40, 42],
};

function fuselageSection(z, w, h, yOff) {
  // Six-sided ring: top, upper sides, lower sides, belly.
  return [
    [0, yOff + h, z], [w, yOff + h * 0.42, z], [w * 0.92, yOff - h * 0.55, z],
    [0, yOff - h, z], [-w * 0.92, yOff - h * 0.55, z], [-w, yOff + h * 0.42, z],
  ];
}

function buildAircraftFaces(plane, time) {
  const faces = [];
  const add = (pts, color, opts = {}) => faces.push({ pts, color, ...opts });

  // Fuselage loft from spinner backplate to tail cone.
  const sections = [
    fuselageSection(-3.55, 0.52, 0.58, 0.06),
    fuselageSection(-2.9, 0.66, 0.74, 0.1),
    fuselageSection(-1.7, 0.74, 0.86, 0.16),
    fuselageSection(-0.2, 0.76, 0.9, 0.2),
    fuselageSection(1.3, 0.62, 0.74, 0.3),
    fuselageSection(2.7, 0.4, 0.52, 0.44),
    fuselageSection(3.9, 0.16, 0.3, 0.56),
  ];
  for (let s = 0; s < sections.length - 1; s++) {
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const cheatline = i === 1 || i === 4;
      add([sections[s][i], sections[s][j], sections[s + 1][j], sections[s + 1][i]],
        cheatline && s > 0 && s < 5 ? LIVERY.red : (i >= 2 && i <= 3 ? LIVERY.creamShade : LIVERY.cream));
    }
  }
  // Anti-glare panel ahead of the windscreen.
  add([[-0.5, 0.86, -2.85], [0.5, 0.86, -2.85], [0.62, 1.02, -1.55], [-0.62, 1.02, -1.55]], LIVERY.navy);
  // Canopy glasshouse.
  add([[-0.62, 1.0, -1.55], [0.62, 1.0, -1.55], [0.5, 1.42, -0.7], [-0.5, 1.42, -0.7]], LIVERY.glass, { glass: true });
  add([[-0.5, 1.42, -0.7], [0.5, 1.42, -0.7], [0.44, 1.3, 0.55], [-0.44, 1.3, 0.55]], LIVERY.glass, { glass: true });
  add([[0.62, 1.0, -1.55], [0.66, 0.72, -0.9], [0.58, 0.78, 0.5], [0.44, 1.3, 0.55], [0.5, 1.42, -0.7]], LIVERY.glass, { glass: true });
  add([[-0.66, 0.72, -0.9], [-0.62, 1.0, -1.55], [-0.5, 1.42, -0.7], [-0.44, 1.3, 0.55], [-0.58, 0.78, 0.5]], LIVERY.glass, { glass: true });

  // Wings with dihedral, red tips, flap and aileron shading.
  for (const side of [1, -1]) {
    const rootY = -0.28, tipY = 0.34;
    const rootLE = -1.15, rootTE = 0.85, tipLE = -0.78, tipTE = 0.42, span = 5.6;
    add([[side * 0.4, rootY, rootLE], [side * span, tipY, tipLE],
         [side * span, tipY, tipTE], [side * 0.4, rootY, rootTE]], LIVERY.cream);
    add([[side * 0.4, rootY - 0.13, rootLE], [side * 0.4, rootY - 0.13, rootTE],
         [side * span, tipY - 0.1, tipTE], [side * span, tipY - 0.1, tipLE]], LIVERY.creamShade);
    add([[side * (span - 1.15), tipY + 0.015, tipLE + 0.1], [side * span, tipY + 0.015, tipLE],
         [side * span, tipY + 0.015, tipTE], [side * (span - 1.15), tipY + 0.015, tipTE - 0.06]], LIVERY.red);
    const flapDrop = plane.flaps * 0.09;
    add([[side * 0.7, rootY - 0.02, rootTE], [side * 2.5, 0.02, 0.66],
         [side * 2.5, 0.02 - flapDrop, 1.02], [side * 0.7, rootY - 0.02 - flapDrop, 1.24]],
      LIVERY.creamShade);
    add([[side * 2.6, 0.03, 0.64], [side * 5.45, tipY - 0.01, 0.4],
         [side * 5.45, tipY - 0.01, 0.66], [side * 2.6, 0.03, 0.94]], LIVERY.creamShade);
  }
  // Tailplane and fin with red flash.
  for (const side of [1, -1]) {
    add([[side * 0.1, 0.62, 3.15], [side * 1.95, 0.78, 3.45],
         [side * 1.95, 0.78, 4.05], [side * 0.1, 0.62, 4.15]], LIVERY.cream);
  }
  add([[0, 0.7, 2.95], [0, 1.95, 3.55], [0, 1.9, 4.15], [0, 0.66, 4.2]], LIVERY.red);
  add([[0.02, 1.28, 3.32], [0.02, 1.86, 3.6], [0.02, 1.84, 4.08], [0.02, 1.2, 4.12]], LIVERY.cream);
  add([[-0.02, 1.86, 3.6], [-0.02, 1.28, 3.32], [-0.02, 1.2, 4.12], [-0.02, 1.84, 4.08]], LIVERY.cream);

  // Spinner and prop disc with blurred blades.
  const propZ = -3.72;
  add([[0, 0.42, propZ], [0.3, 0.06, propZ], [0, -0.3, propZ], [-0.3, 0.06, propZ]], LIVERY.redDark);
  const disc = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    disc.push([Math.cos(a) * 1.62, 0.06 + Math.sin(a) * 1.62, propZ - 0.04]);
  }
  add(disc, LIVERY.prop, { alpha: plane.engineOn ? 0.16 : 0.05 });
  for (let b = 0; b < 3; b++) {
    const a = plane.propAngle + b * (Math.PI * 2 / 3);
    const tip = [Math.cos(a) * 1.58, 0.06 + Math.sin(a) * 1.58, propZ - 0.06];
    const px = -Math.sin(a) * 0.09, py = Math.cos(a) * 0.09;
    add([[px, 0.06 + py, propZ - 0.06], [tip[0] + px * 0.5, tip[1] + py * 0.5, propZ - 0.06],
         [tip[0] - px * 0.5, tip[1] - py * 0.5, propZ - 0.06], [-px, 0.06 - py, propZ - 0.06]],
      LIVERY.prop, { alpha: plane.engineOn ? 0.5 : 0.92 });
  }

  // Landing gear: legs, spats and wheels.
  if (plane.gearDown) {
    for (const side of [1, -1]) {
      add([[side * 1.15, -0.42, -0.5], [side * 1.32, -0.42, -0.18],
           [side * 1.42, -1.42, -0.2], [side * 1.28, -1.42, -0.52]], LIVERY.metal);
      add([[side * 1.2, -1.72, -0.62], [side * 1.52, -1.72, -0.62],
           [side * 1.52, -1.08, -0.1], [side * 1.2, -1.08, -0.1]], LIVERY.red);
    }
    add([[-0.12, -0.6, -2.5], [0.12, -0.6, -2.5], [0.12, -1.5, -2.42], [-0.12, -1.5, -2.42]], LIVERY.metal);
    add([[-0.17, -1.74, -2.72], [0.17, -1.74, -2.72], [0.17, -1.2, -2.2], [-0.17, -1.2, -2.2]], LIVERY.tyre);
  }
  return faces;
}

/** Draw the aircraft mesh, sun-shaded, with nav lights and strobe. */
export function drawAircraft(ctx, cam, sky, plane, time) {
  const { right, up, fwd } = planeBasis(plane);
  const toWorld = (p) => [
    plane.pos[0] + right[0] * p[0] + up[0] * p[1] - fwd[0] * p[2],
    plane.pos[1] + right[1] * p[0] + up[1] * p[1] - fwd[1] * p[2],
    plane.pos[2] + right[2] * p[0] + up[2] * p[1] - fwd[2] * p[2],
  ];
  const faces = buildAircraftFaces(plane, time).map((face) => {
    const world = face.pts.map(toWorld);
    const mid = world.reduce((s, p) => [s[0] + p[0] / world.length, s[1] + p[1] / world.length, s[2] + p[2] / world.length], [0, 0, 0]);
    return { ...face, world, depth: cam.toCam(mid[0], mid[1], mid[2])[2] };
  }).filter((face) => face.depth > 0.4);
  faces.sort((a, b) => b.depth - a.depth);
  for (const face of faces) {
    // Face normal in world space for sun shading.
    const [p0, p1, p2] = face.world;
    const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
    const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    n = [n[0] / nl, n[1] / nl, n[2] / nl];
    const ndl = Math.abs(n[0] * sky.sunDir[0] + n[1] * sky.sunDir[1] + n[2] * sky.sunDir[2]);
    const light = sky.ambient + sky.sunStrength * ndl * 0.8;
    let color = face.color.map((c) => Math.min(255, c * light));
    if (face.glass) {
      color = color.map((c, i) => c * 0.55 + [190, 225, 250][i] * 0.45);
    }
    drawPoly(ctx, cam, face.world, rgb(color, face.alpha !== undefined ? face.alpha : face.glass ? 0.88 : 1));
  }
  // Navigation lights: red port, green starboard, white tail, strobe flash.
  const lights = [
    { p: [-5.6, 0.36, -0.2], c: '255,70,60' },
    { p: [5.6, 0.36, -0.2], c: '80,255,140' },
    { p: [0, 0.62, 4.2], c: '255,250,235' },
  ];
  const strobe = (time % 1.15) < 0.07;
  for (const light of lights) {
    const w = toWorld(light.p);
    const p = cam.project(w[0], w[1], w[2]);
    if (!p) continue;
    const r = Math.max(1.4, 0.16 * p.scale * 6);
    ctx.fillStyle = `rgba(${light.c},0.95)`;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(4, r), 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${light.c},${strobe ? 0.4 : 0.16})`;
    ctx.beginPath(); ctx.arc(p.x, p.y, Math.min(11, r * 3), 0, Math.PI * 2); ctx.fill();
  }
}
