// scenes.js — Amberwing's staged demo scenes: the menu attract flight and
// the four photo setups (?shot=1..4) that show the game at its best —
// banking for a harbor ring, cockpit final approach, a low canyon gate,
// and high over the peaks. Each scene is a real mission state, frozen
// mid-sortie with its score, clock and banner intact.

import { createMission } from './missions.js';
import { placeInAir } from './plane.js';
import { heightAt } from './terrain.js';

/**
 * Build a frozen scene: mission, plane state, camera mode, hour, banner.
 * Returns everything boot.js needs to render one honest frame of the game.
 */
export function buildDemoScene(index) {
  const scenes = [
    {
      // Cover: banking left for ring 1 over the harbor at golden hour.
      missionId: 'circuit',
      ringsDone: 0, score: 0, time: 24,
      hour: 18.0, camera: 'chase',
      plane: {
        pos: [-1172, 296, 568], heading: -0.82, pitch: 0.01, roll: -0.42,
        speed: 63, throttle: 0.7, fuel: 96, gearDown: false, flaps: 0,
      },
      banner: null,
    },
    {
      // Cockpit on final to Amber Field, gear down, lights coming on.
      missionId: 'mail',
      phase: 3, score: 650, time: 312,
      hour: 18.2, camera: 'cockpit',
      plane: {
        pos: [-1609, 82, 1823], heading: 0.62, pitch: -0.055, roll: 0.02,
        speed: 36, throttle: 0.32, fuel: 41, gearDown: true, flaps: 2,
      },
      banner: null,
    },
    {
      // Low through the canyon gates as the sun drops.
      missionId: 'canyon',
      ringsDone: 2, score: 1740, time: 47,
      hour: 18.4, camera: 'chase',
      plane: {
        pos: [606, 0, 108], heading: 2.84, pitch: -0.05, roll: 0.4,
        speed: 69, throttle: 0.78, fuel: 88, gearDown: false, flaps: 0,
      },
      banner: 'Gate low and fast! +860',
    },
    {
      // High over the main peak, ring 5 ahead, clouds below the wing.
      missionId: 'circuit',
      ringsDone: 4, score: 2650, time: 138,
      hour: 17.2, camera: 'chase',
      plane: {
        pos: [612, 566, -872], heading: 1.02, pitch: -0.02, roll: 0.34,
        speed: 66, throttle: 0.74, fuel: 79, gearDown: false, flaps: 0,
      },
      banner: 'Dead centre! +650',
    },
  ];
  const scene = scenes[Math.max(0, Math.min(scenes.length - 1, index))];
  const mission = createMission(scene.missionId);
  mission.score = scene.score;
  mission.time = scene.time;
  if (scene.phase !== undefined) mission.phase = scene.phase;
  mission.rings.forEach((ring, i) => { ring.done = i < (scene.ringsDone || 0); });
  // Re-derive objective text for the staged progress.
  const done = mission.rings.filter((r) => r.done).length;
  if (mission.rings.length && done < mission.rings.length) {
    mission.objective = mission.id === 'canyon'
      ? `Gate ${done + 1} of ${mission.rings.length} — stay low`
      : `Ring ${done + 1} of ${mission.rings.length}`;
    mission.progress = `${done} / ${mission.rings.length} rings`;
    const next = mission.rings[done];
    mission.target = { x: next.x, y: next.y, z: next.z, label: `RING ${done + 1}/${mission.rings.length}` };
  }
  if (mission.id === 'mail') {
    mission.objective = 'Land back at Amber Field';
    mission.progress = 'Leg 4 / 4';
    mission.target = { x: -1150, y: 44, z: 1180, label: 'AMBER FIELD' };
  }
  if (scene.missionId === 'canyon') {
    // Sit the plane on the valley centreline, just above gate height.
    scene.plane.pos[1] = heightAt(scene.plane.pos[0], scene.plane.pos[2]) + 92;
  }
  const plane = placeInAir({
    pos: [0, 0, 0], heading: 0, pitch: 0, roll: 0, speed: 58, throttle: 0.66,
    fuel: 100, damage: 0, gearDown: false, flaps: 0, onGround: false,
    crashed: false, ditched: false, stalled: false, engineOn: true,
    propAngle: 0.7, shake: 0, verticalSpeed: 0, gForce: 1.2, lastTouchdown: null,
  }, scene.plane);
  plane.verticalSpeed = Math.sin(plane.pitch) * plane.speed;
  return { mission, plane, hour: scene.hour, camera: scene.camera, banner: scene.banner };
}

/** Menu attract flight: a lazy circuit of the island at golden hour. */
export function attractState(time) {
  const angle = time * 0.045 + 2.2;
  const radius = 2050;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  const heading = Math.atan2(-Math.sin(angle), -Math.cos(angle));
  return {
    pos: [x, 430 + Math.sin(time * 0.23) * 46, z],
    heading,
    pitch: Math.sin(time * 0.23 + 0.6) * 0.045,
    roll: -0.34 + Math.sin(time * 0.4) * 0.08,
    speed: 60,
    throttle: 0.66,
  };
}
