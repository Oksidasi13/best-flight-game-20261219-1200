// boot.js — Amberwing's game loop and state machine: menu attract flight,
// mission start, chase and cockpit cameras, the render pipeline (sky, sea,
// island, airfields, town, rings, aircraft, instruments), event banners and
// sound triggers, and the ?shot=1..4 photo setups.

import { makeCamera, drawTerrain, drawSea, drawAirfields, drawTown, drawTrees,
  drawLighthouse, drawBoats, drawRing, drawBlobShadow } from './render3d.js';
import { skyAt, makeCloudField, drawSkyDome, drawClouds } from './sky.js';
import { createPlane, placeOnRunway, placeInAir, stepFlight, drawAircraft, planeBasis } from './plane.js';
import { createMission, updateMission, loadBestScores, saveBestScore, MISSION_LIST } from './missions.js';
import { drawHud, drawCockpit, drawObjectiveMarker } from './hud.js';
import { drawMenu, drawHelp, drawPause, drawResults, drawBanner, missionCardRects } from './screens.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { buildDemoScene, attractState } from './scenes.js';
import { heightAt } from './terrain.js';

const W = 1280, H = 800;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();
const clouds = makeCloudField(46);
const cam = makeCamera(W, H);

const game = {
  mode: 'menu',           // menu | flying | paused | results | photo
  help: false,
  plane: createPlane(),
  mission: null,
  cameraMode: 'chase',
  hour: 17.55,
  time: 0,
  banner: null,
  best: loadBestScores(),
  hover: -1,
  resultIsBest: false,
  camPos: [0, 420, 2400],
  shakePhase: 0,
};

function fitCanvas() {
  const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
  canvas.style.width = `${Math.floor(W * scale)}px`;
  canvas.style.height = `${Math.floor(H * scale)}px`;
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

canvas.addEventListener('mousemove', (e) => {
  if (game.mode !== 'menu') { game.hover = -1; return; }
  const rects = missionCardRects(W, H);
  game.hover = rects.findIndex((r) =>
    e.offsetX >= r.x && e.offsetX <= r.x + r.w && e.offsetY >= r.y && e.offsetY <= r.y + r.h);
});

function startMission(id) {
  audio.unlock();
  game.mission = createMission(id);
  game.plane = createPlane();
  if (game.mission.start) placeInAir(game.plane, game.mission.start);
  else placeOnRunway(game.plane, 0);
  game.hour = game.mission.hour;
  game.cameraMode = 'chase';
  game.mode = 'flying';
  game.banner = { text: game.mission.title, at: game.time };
  game.camPos = chaseTargetPos(1);
}

function showBanner(text) {
  game.banner = { text, at: game.time };
}

function handleActions() {
  for (const action of input.drainActions()) {
    if (game.help) {
      if (action === 'help' || action === 'menu' || action === 'confirm') game.help = false;
      continue;
    }
    if (action === 'help') { game.help = true; continue; }
    if (action === 'mute') {
      showBanner(audio.toggleMute() ? 'Sound off' : 'Sound on');
      continue;
    }
    if (game.mode === 'menu') {
      const pick = { mission1: 0, mission2: 1, mission3: 2, mission4: 3 }[action];
      if (pick !== undefined) startMission(MISSION_LIST[pick].id);
    } else if (game.mode === 'flying') {
      if (action === 'gear') {
        game.plane.gearDown = !game.plane.gearDown;
        audio.gearClunk();
        showBanner(game.plane.gearDown ? 'Gear down' : 'Gear up');
      } else if (action === 'flaps') {
        game.plane.flaps = (game.plane.flaps + 1) % 3;
        audio.flapWhirr();
        showBanner(game.plane.flaps ? `Flaps ${game.plane.flaps}` : 'Flaps up');
      } else if (action === 'camera') {
        game.cameraMode = game.cameraMode === 'chase' ? 'cockpit' : 'chase';
      } else if (action === 'pause') game.mode = 'paused';
      else if (action === 'restart') startMission(game.mission.id);
      else if (action === 'menu') game.mode = 'menu';
    } else if (game.mode === 'paused') {
      if (action === 'pause' || action === 'confirm') game.mode = 'flying';
      else if (action === 'restart') startMission(game.mission.id);
      else if (action === 'menu') game.mode = 'menu';
    } else if (game.mode === 'results') {
      if (action === 'confirm' || action === 'restart') startMission(game.mission.id);
      else if (action === 'menu') game.mode = 'menu';
    }
  }
  for (const click of input.drainClicks()) {
    audio.unlock();
    if (game.mode === 'menu' && !game.help) {
      const rects = missionCardRects(W, H);
      const idx = rects.findIndex((r) =>
        click.x >= r.x && click.x <= r.x + r.w && click.y >= r.y && click.y <= r.y + r.h);
      if (idx >= 0) startMission(MISSION_LIST[idx].id);
    }
  }
}

function chaseTargetPos(snap = 0) {
  const plane = game.plane;
  const back = 17.5, up = 5.4;
  const fx = Math.sin(plane.heading), fz = -Math.cos(plane.heading);
  const desired = [
    plane.pos[0] - fx * back,
    plane.pos[1] + up - Math.sin(plane.pitch) * 6,
    plane.pos[2] - fz * back,
  ];
  const ground = Math.max(heightAt(desired[0], desired[2]), 0) + 2.2;
  desired[1] = Math.max(desired[1], ground);
  if (snap) return desired;
  return desired;
}

function updateCamera(dt) {
  const plane = game.plane;
  if (game.cameraMode === 'cockpit' && game.mode !== 'menu') {
    const { up, fwd } = planeBasis(plane);
    cam.pos = [
      plane.pos[0] + up[0] * 1.28 - fwd[0] * 0.1,
      plane.pos[1] + up[1] * 1.28 - fwd[1] * 0.1,
      plane.pos[2] + up[2] * 1.28 - fwd[2] * 0.1,
    ];
    cam.yaw = plane.heading;
    cam.pitch = plane.pitch - 0.035;
    cam.roll = plane.roll;
  } else {
    const desired = chaseTargetPos();
    const k = game.mode === 'photo' ? 1 : 1 - Math.exp(-dt * 3.6);
    game.camPos = [
      game.camPos[0] + (desired[0] - game.camPos[0]) * k,
      game.camPos[1] + (desired[1] - game.camPos[1]) * k,
      game.camPos[2] + (desired[2] - game.camPos[2]) * k,
    ];
    cam.pos = [...game.camPos];
    const look = [
      plane.pos[0] + Math.sin(plane.heading) * 34,
      plane.pos[1] + Math.sin(plane.pitch) * 26 + 1.5,
      plane.pos[2] - Math.cos(plane.heading) * 34,
    ];
    const dx = look[0] - cam.pos[0], dy = look[1] - cam.pos[1], dz = look[2] - cam.pos[2];
    cam.yaw = Math.atan2(dx, -dz);
    cam.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    cam.roll = plane.roll * 0.3;
  }
  // Stall and overspeed shake.
  if (plane.shake > 0.02) {
    game.shakePhase += dt * 47;
    const amp = plane.shake * 0.011;
    cam.pitch += Math.sin(game.shakePhase) * amp;
    cam.yaw += Math.cos(game.shakePhase * 1.31) * amp;
  }
  cam.update();
}

function stepGame(dt) {
  game.time += dt;
  handleActions();
  if (game.help) return;

  if (game.mode === 'menu') {
    const s = attractState(game.time);
    Object.assign(game.plane, s, {
      fuel: 100, damage: 0, gearDown: false, flaps: 0,
      onGround: false, crashed: false, ditched: false, stalled: false,
      engineOn: true, shake: 0, verticalSpeed: 0, gForce: 1.1,
    });
    game.plane.propAngle += dt * 38;
    game.hour = 17.55;
    game.cameraMode = 'chase';
    updateCamera(dt);
    return;
  }
  if (game.mode === 'photo') {
    game.plane.propAngle += dt * 30;
    updateCamera(0);
    return;
  }
  if (game.mode !== 'flying') return;

  const controls = input.sample();
  const sub = 2;
  let flightEvents = [];
  for (let i = 0; i < sub; i++) {
    flightEvents = flightEvents.concat(
      stepFlight(game.plane, controls, dt / sub, game.time));
  }
  const missionEvents = updateMission(game.mission, game.plane, flightEvents, dt);
  for (const ev of missionEvents) {
    if (ev.type === 'ring') {
      audio.ringChime(ev.text.startsWith('Dead'));
      showBanner(ev.text);
    } else if (ev.type === 'message') {
      showBanner(ev.text);
      if (ev.text.includes('touchdown') || ev.text.includes('landing')) {
        audio.touchdownThump(0.3);
      }
    } else if (ev.type === 'complete') {
      if (game.mission.result && game.mission.result.medal) {
        audio.fanfare();
        game.resultIsBest = saveBestScore(game.mission.id, game.mission.score);
        game.best = loadBestScores();
      } else {
        audio.crash();
        game.resultIsBest = false;
      }
      game.mode = 'results';
    }
  }
  if (flightEvents.includes('touchdown')) audio.touchdownThump(0.45);
  if (flightEvents.includes('takeoff')) showBanner('Airborne');
  audio.update(game.plane, true);
  updateCamera(dt);
}

function render() {
  const sky = skyAt(game.hour);
  drawSkyDome(ctx, W, H, cam, sky, game.time);
  drawSea(ctx, cam, sky, game.time);
  drawTerrain(ctx, cam, sky);
  drawAirfields(ctx, cam, sky, game.time);
  drawTown(ctx, cam, sky);
  drawLighthouse(ctx, cam, sky, game.time);
  drawBoats(ctx, cam, sky, game.time);
  drawTrees(ctx, cam, sky);

  if (game.mission && game.mode !== 'menu') {
    const nextIndex = game.mission.rings.findIndex((r) => !r.done);
    const sorted = game.mission.rings
      .map((ring, i) => ({ ring, i, depth: cam.toCam(ring.x, ring.y, ring.z)[2] }))
      .filter((item) => item.depth > 4)
      .sort((a, b) => b.depth - a.depth);
    for (const { ring, i } of sorted) {
      drawRing(ctx, cam, sky, ring, ring.done ? 'done' : i === nextIndex ? 'next' : 'todo', game.time);
    }
  }

  const plane = game.plane;
  const agl = plane.pos[1] - Math.max(heightAt(plane.pos[0], plane.pos[2]), 0);
  if (!plane.onGround) drawBlobShadow(ctx, cam, plane.pos[0], plane.pos[2], agl, plane.heading);
  drawClouds(ctx, cam, sky, clouds, game.time);
  if (game.cameraMode !== 'cockpit' || game.mode === 'menu') {
    drawAircraft(ctx, cam, sky, plane, game.time);
  }

  if (game.mode === 'menu') {
    drawMenu(ctx, W, H, game.best, game.hover, game.time);
  } else if (game.mode === 'flying' || game.mode === 'photo' || game.mode === 'paused' || game.mode === 'results') {
    if (game.cameraMode === 'cockpit') {
      drawCockpit(ctx, W, H, plane, game.mission, game.time);
      if (game.mission && game.mission.target) {
        drawObjectiveMarker(ctx, cam, game.mission.target, game.mission.target.label);
      }
    } else {
      drawHud(ctx, W, H, plane, game.mission, game.time);
      if (game.mission && game.mission.target) {
        drawObjectiveMarker(ctx, cam, game.mission.target, game.mission.target.label);
      }
    }
    drawBanner(ctx, W, H, game.banner, game.time);
    if (game.mode === 'paused') drawPause(ctx, W, H);
    if (game.mode === 'results') drawResults(ctx, W, H, game.mission, game.resultIsBest);
  }
  if (game.help) drawHelp(ctx, W, H);
}

// Photo setups for screenshots: ?shot=1..4 freezes a staged sortie.
const params = new URLSearchParams(window.location.search);
const shot = parseInt(params.get('shot') || '0', 10);
if (shot >= 1 && shot <= 4) {
  const scene = buildDemoScene(shot - 1);
  game.mission = scene.mission;
  game.plane = scene.plane;
  game.hour = scene.hour;
  game.cameraMode = scene.camera;
  game.mode = 'photo';
  game.time = 40;
  if (scene.banner) game.banner = { text: scene.banner, at: game.time - 0.55 };
  game.camPos = chaseTargetPos(1);
  updateCamera(0);
} else {
  const s = attractState(0);
  Object.assign(game.plane, s);
  game.camPos = chaseTargetPos(1);
  updateCamera(0);
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  last = now;
  stepGame(dt);
  render();
  requestAnimationFrame(frame);
}
// Draw one frame synchronously so the page is never blank, then animate.
stepGame(1 / 60);
render();
requestAnimationFrame(frame);
