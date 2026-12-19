// audio.js — Amberwing's procedural sound: a piston engine that follows the
// throttle, wind over the airframe, ring chimes, touchdown thumps and the
// stall warner. No audio files; everything is synthesised in WebAudio.

export function createAudio() {
  let ctx = null;
  let engineOsc = null, engineOsc2 = null, engineGain = null, engineFilter = null;
  let windSource = null, windGain = null, windFilter = null;
  let muted = false;
  let stallBeepAt = 0;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();

    engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 620;
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 58;
    engineOsc2 = ctx.createOscillator();
    engineOsc2.type = 'square';
    engineOsc2.frequency.value = 29;
    const sub = ctx.createGain();
    sub.gain.value = 0.55;
    engineOsc.connect(engineFilter);
    engineOsc2.connect(sub).connect(engineFilter);
    engineFilter.connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    engineOsc2.start();

    const noiseLen = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, noiseLen, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 700;
    windFilter.Q.value = 0.6;
    windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSource.connect(windFilter).connect(windGain).connect(ctx.destination);
    windSource.start();
    return true;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (!ensure() || muted) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const now = ctx.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (engineGain) engineGain.gain.value = 0;
      if (windGain) windGain.gain.value = 0;
      return muted;
    },
    get muted() { return muted; },

    /** Continuous engine and wind, following throttle and airspeed. */
    update(plane, flying) {
      if (!ctx || muted) return;
      const now = ctx.currentTime;
      const rpm = plane.engineOn ? 0.32 + plane.throttle * 0.68 : 0;
      engineOsc.frequency.setTargetAtTime(46 + rpm * 88, now, 0.09);
      engineOsc2.frequency.setTargetAtTime(23 + rpm * 44, now, 0.09);
      engineFilter.frequency.setTargetAtTime(420 + rpm * 980, now, 0.12);
      engineGain.gain.setTargetAtTime(flying && plane.engineOn ? 0.028 + rpm * 0.05 : 0, now, 0.15);
      const wind = flying ? Math.min(0.11, Math.pow(plane.speed / 95, 2) * 0.11) : 0;
      windGain.gain.setTargetAtTime(wind, now, 0.2);
      windFilter.frequency.setTargetAtTime(480 + plane.speed * 9, now, 0.2);
      if (plane.stalled && flying && now > stallBeepAt) {
        stallBeepAt = now + 0.42;
        tone(1180, 0.16, 'square', 0.035);
      }
    },

    ringChime(deadCentre) {
      tone(deadCentre ? 1320 : 990, 0.34, 'sine', 0.09);
      setTimeout(() => tone(deadCentre ? 1760 : 1320, 0.42, 'sine', 0.07), 90);
    },
    touchdownThump(firmness) {
      tone(72, 0.28, 'sine', 0.16 + firmness * 0.1, 40);
    },
    gearClunk() { tone(180, 0.14, 'triangle', 0.08, 90); },
    flapWhirr() { tone(320, 0.3, 'triangle', 0.03, 210); },
    warning() { tone(880, 0.18, 'square', 0.04); },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) =>
        setTimeout(() => tone(f, 0.5, 'triangle', 0.09), i * 130));
    },
    crash() {
      tone(120, 0.7, 'sawtooth', 0.16, 34);
      tone(58, 0.9, 'sine', 0.2, 28);
    },
  };
}
