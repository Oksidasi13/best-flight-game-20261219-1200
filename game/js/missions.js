// missions.js — Amberwing's sorties: the eight-ring island circuit, the
// two-strip mail run judged on touchdown quality, the low canyon dash, and
// free flight. Each mission tracks its objective, score and par time.

import { AIRSTRIPS, heightAt } from './terrain.js';

export const MISSION_LIST = [
  {
    id: 'circuit',
    name: 'Island Circuit',
    blurb: 'Thread eight golden rings around the island, then bring her home.',
    detail: 'Airborne start · par 4:30 · landing bonus',
    hour: 17.6,
  },
  {
    id: 'mail',
    name: 'Mail Run',
    blurb: 'Take off from Amber Field, deliver to North Strip, and return.',
    detail: 'Two judged landings · fuel matters · par 6:00',
    hour: 9.4,
  },
  {
    id: 'canyon',
    name: 'Canyon Dash',
    blurb: 'Seven low gates down the river valley. Lower is faster, and richer.',
    detail: 'Tight gates · low-altitude bonus · par 2:10',
    hour: 18.35,
  },
  {
    id: 'free',
    name: 'Free Flight',
    blurb: 'The whole island, a full tank, and the evening to yourself.',
    detail: 'No clock · practise landings anywhere',
    hour: 16.8,
  },
];

function ringAt(x, y, z, radius, next) {
  const axis = next
    ? norm([next[0] - x, (next[1] - y) * 0.55, next[2] - z])
    : [0, 0, -1];
  return { x, y, z, radius, axis, done: false, prevSide: null };
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

const CIRCUIT_POINTS = [
  [-1520, 270, 240], [-1960, 350, -560], [-920, 450, -1460], [240, 540, -1960],
  [1340, 440, -1320], [1960, 330, -80], [1420, 270, 1140], [160, 230, 1780],
];

const CANYON_Z = [-380, -40, 320, 680, 1040, 1400, 1720];

function canyonGate(z, index) {
  const x = 420 + Math.sin((z + 420) / 620) * 260;
  const floor = heightAt(x, z);
  return [x, floor + 74 - index * 3, z];
}

export function createMission(id) {
  const def = MISSION_LIST.find((m) => m.id === id) || MISSION_LIST[0];
  const mission = {
    id: def.id,
    title: def.name,
    hour: def.hour,
    time: 0,
    score: 0,
    rings: [],
    phase: 0,
    objective: '',
    progress: '',
    target: null,
    finished: false,
    result: null,
    log: [],
  };
  if (id === 'circuit') {
    mission.rings = CIRCUIT_POINTS.map((p, i) =>
      ringAt(p[0], p[1], p[2], 42, CIRCUIT_POINTS[i + 1] || [-1150, 120, 1180]));
    mission.objective = 'Fly through the golden ring';
    mission.start = { pos: [-900, 300, 1560], heading: -0.72, speed: 60, throttle: 0.68 };
    mission.par = 270;
  } else if (id === 'canyon') {
    const pts = CANYON_Z.map((z, i) => canyonGate(z, i));
    mission.rings = pts.map((p, i) => ringAt(p[0], p[1], p[2], 27, pts[i + 1] || [p[0], p[1], p[2] + 500]));
    mission.objective = 'Dive through the first gate';
    mission.start = { pos: [canyonGate(-760, 0)[0], 330, -820], heading: Math.PI, speed: 64, throttle: 0.72 };
    mission.par = 130;
  } else if (id === 'mail') {
    mission.objective = 'Take off from Amber Field';
    mission.start = null; // runway start
    mission.par = 360;
    mission.phase = 0;
  } else {
    mission.objective = 'Explore the island — land anywhere you like';
    mission.start = { pos: [-1900, 420, 1900], heading: 0.5, speed: 58, throttle: 0.64 };
    mission.par = 0;
  }
  refreshTarget(mission);
  return mission;
}

function refreshTarget(mission) {
  if (mission.id === 'circuit' || mission.id === 'canyon') {
    const next = mission.rings.find((r) => !r.done);
    if (next) {
      const done = mission.rings.filter((r) => r.done).length;
      mission.target = { x: next.x, y: next.y, z: next.z, label: `RING ${done + 1}/${mission.rings.length}` };
      mission.progress = `${done} / ${mission.rings.length} rings`;
      mission.objective = mission.id === 'canyon'
        ? `Gate ${done + 1} of ${mission.rings.length} — stay low`
        : `Ring ${done + 1} of ${mission.rings.length}`;
    } else if (mission.id === 'circuit' && !mission.finished) {
      const strip = AIRSTRIPS[0];
      mission.target = { x: strip.x, y: strip.elev + 30, z: strip.z, label: 'AMBER FIELD' };
      mission.objective = 'Land at Amber Field for the bonus';
      mission.progress = 'Circuit complete';
    }
  } else if (mission.id === 'mail') {
    const phases = [
      { objective: 'Take off from Amber Field', target: null },
      { objective: 'Land at North Strip', strip: 1, label: 'NORTH STRIP' },
      { objective: 'Take off again, mail aboard', target: null },
      { objective: 'Land back at Amber Field', strip: 0, label: 'AMBER FIELD' },
    ];
    const phase = phases[Math.min(mission.phase, phases.length - 1)];
    mission.objective = phase.objective;
    mission.progress = `Leg ${Math.min(mission.phase + 1, 4)} / 4`;
    mission.target = phase.strip !== undefined
      ? { x: AIRSTRIPS[phase.strip].x, y: AIRSTRIPS[phase.strip].elev + 30, z: AIRSTRIPS[phase.strip].z, label: phase.label }
      : null;
  } else {
    mission.target = null;
    mission.progress = '';
  }
}

const LANDING_POINTS = { greased: 900, smooth: 650, firm: 380, hard: 150 };

/**
 * Advance a mission. `events` are flight-model events from this frame.
 * Returns mission events: {type:'ring'|'message'|'complete', text, points}.
 */
export function updateMission(mission, plane, flightEvents, dt) {
  const out = [];
  if (mission.finished) return out;
  if (!plane.onGround || mission.time > 0) mission.time += dt;

  // Ring crossings: sign change along the ring axis within its radius.
  if (mission.id === 'circuit' || mission.id === 'canyon') {
    const ring = mission.rings.find((r) => !r.done);
    if (ring && !plane.onGround) {
      const rel = [plane.pos[0] - ring.x, plane.pos[1] - ring.y, plane.pos[2] - ring.z];
      const side = rel[0] * ring.axis[0] + rel[1] * ring.axis[1] + rel[2] * ring.axis[2];
      if (ring.prevSide !== null && ring.prevSide < 0 && side >= 0) {
        const radial = Math.hypot(
          rel[0] - ring.axis[0] * side,
          rel[1] - ring.axis[1] * side,
          rel[2] - ring.axis[2] * side,
        );
        if (radial <= ring.radius) {
          ring.done = true;
          let points = 500;
          let text = `Ring clean! +${points}`;
          if (mission.id === 'canyon') {
            const agl = plane.pos[1] - Math.max(heightAt(plane.pos[0], plane.pos[2]), 0);
            const lowBonus = Math.round(Math.max(0, 130 - agl) * 4);
            points += lowBonus;
            text = lowBonus > 120 ? `Gate low and fast! +${points}` : `Gate! +${points}`;
          }
          if (radial < ring.radius * 0.35) { points += 150; text = `Dead centre! +${points}`; }
          mission.score += points;
          out.push({ type: 'ring', text, points });
          const remaining = mission.rings.filter((r) => !r.done).length;
          if (remaining === 0 && mission.id === 'canyon') {
            finishMission(mission, plane, out, 'Valley cleared');
          }
          refreshTarget(mission);
        } else if (radial <= ring.radius * 1.7) {
          out.push({ type: 'message', text: 'So close — circle back through the ring' });
        }
      }
      ring.prevSide = side;
    }
  }

  for (const ev of flightEvents) {
    if (ev === 'takeoff' && mission.id === 'mail') {
      if (mission.phase === 0) { mission.phase = 1; out.push({ type: 'message', text: 'Airborne — North Strip is waiting' }); }
      else if (mission.phase === 2) { mission.phase = 3; out.push({ type: 'message', text: 'Mail aboard — home to Amber Field' }); }
      refreshTarget(mission);
    }
    if (ev === 'touchdown') {
      const td = plane.lastTouchdown;
      const qualityPoints = LANDING_POINTS[td.quality] || 150;
      if (mission.id === 'circuit' && mission.rings.every((r) => r.done)) {
        if (td.strip === 'Amber Field') {
          mission.score += qualityPoints + 600;
          out.push({ type: 'message', text: `${cap(td.quality)} landing at Amber Field +${qualityPoints + 600}` });
          finishMission(mission, plane, out, 'Circuit and home');
        } else {
          out.push({ type: 'message', text: 'Down safe — Amber Field earns the bonus' });
        }
      } else if (mission.id === 'mail') {
        const want = mission.phase === 1 ? 'North Strip' : mission.phase === 3 ? 'Amber Field' : null;
        if (want && td.strip === want) {
          mission.score += qualityPoints;
          out.push({ type: 'message', text: `${cap(td.quality)} touchdown at ${want} +${qualityPoints}` });
          if (mission.phase === 1) { mission.phase = 2; refreshTarget(mission); }
          else finishMission(mission, plane, out, 'Mail delivered');
        } else if (td.strip) {
          out.push({ type: 'message', text: `Down at ${td.strip} — the mail goes ${want || 'onward'}` });
        } else {
          out.push({ type: 'message', text: 'Off-strip landing — mind the airframe' });
        }
      } else if (mission.id === 'free') {
        mission.score += qualityPoints;
        out.push({ type: 'message', text: `${cap(td.quality)} landing +${qualityPoints}` });
      }
    }
    if (ev === 'crash') {
      mission.finished = true;
      mission.result = { title: 'Aircraft lost', medal: null, reason: 'The airframe could not take that arrival.' };
      out.push({ type: 'complete', text: 'Aircraft lost' });
    }
    if (ev === 'ditch') {
      mission.finished = true;
      mission.result = { title: 'Ditched', medal: null, reason: 'She floats, mostly. The mail is damp.' };
      out.push({ type: 'complete', text: 'Ditched' });
    }
    if (ev === 'fuel-empty') out.push({ type: 'message', text: 'Engine silent — glide her home' });
    if (ev === 'stall-start') out.push({ type: 'message', text: 'Stall — nose down, power on' });
  }
  return out;
}

function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function finishMission(mission, plane, out, title) {
  mission.finished = true;
  const par = mission.par || 0;
  let timeBonus = 0;
  if (par > 0) timeBonus = Math.max(0, Math.round((par - mission.time) * 6));
  const fuelBonus = Math.round(plane.fuel * 4);
  const hullBonus = Math.round((100 - plane.damage) * 3);
  mission.score += timeBonus + fuelBonus + hullBonus;
  const medal = mission.score >= 5200 ? 'Gold' : mission.score >= 3800 ? 'Silver'
    : mission.score >= 2400 ? 'Bronze' : 'Complete';
  mission.result = {
    title,
    medal,
    timeBonus, fuelBonus, hullBonus,
    reason: medal === 'Gold' ? 'The island is yours, pilot.'
      : medal === 'Silver' ? 'A fine sortie, crisply flown.'
      : medal === 'Bronze' ? 'Home safe with the job done.'
      : 'Done — there is a faster line out there.',
  };
  out.push({ type: 'complete', text: title });
}

/** Best score per mission, kept between visits when storage allows. */
export function loadBestScores() {
  try {
    return JSON.parse(localStorage.getItem('amberwing-best') || '{}');
  } catch {
    return {};
  }
}

export function saveBestScore(id, score) {
  try {
    const best = loadBestScores();
    if (!best[id] || score > best[id]) {
      best[id] = score;
      localStorage.setItem('amberwing-best', JSON.stringify(best));
      return true;
    }
  } catch { /* storage unavailable: fly on */ }
  return false;
}
