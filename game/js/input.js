// input.js — keyboard and mouse for Amberwing: stick and rudder keys,
// throttle keys and wheel, drag-to-steer mouse, and one-shot action keys
// (gear, flaps, camera, pause) delivered as a queue to the game loop.

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const mouse = { down: false, x: 0, y: 0, dx: 0, dy: 0, wheel: 0 };
  const clicks = [];

  const ACTION_KEYS = {
    KeyG: 'gear', KeyF: 'flaps', KeyC: 'camera', KeyM: 'mute',
    KeyP: 'pause', KeyR: 'restart', Enter: 'confirm', Escape: 'menu',
    Digit1: 'mission1', Digit2: 'mission2', Digit3: 'mission3', Digit4: 'mission4',
    KeyH: 'help',
  };

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    keys.add(e.code);
    const action = ACTION_KEYS[e.code];
    if (action) actions.push(action);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousedown', (e) => {
    mouse.down = true;
    mouse.x = e.offsetX; mouse.y = e.offsetY;
    mouse.dx = 0; mouse.dy = 0;
    clicks.push({ x: e.offsetX, y: e.offsetY });
  });
  window.addEventListener('mouseup', () => { mouse.down = false; mouse.dx = 0; mouse.dy = 0; });
  canvas.addEventListener('mousemove', (e) => {
    if (!mouse.down) return;
    mouse.dx = clamp((e.offsetX - mouse.x) / 130, -1, 1);
    mouse.dy = clamp((e.offsetY - mouse.y) / 130, -1, 1);
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    mouse.wheel += e.deltaY < 0 ? 1 : -1;
  }, { passive: false });

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  const held = (...codes) => codes.some((c) => keys.has(c)) ? 1 : 0;

  return {
    /** Stick, rudder, throttle and brake for this frame. */
    sample() {
      // Pull back (S / Down) raises the nose, as in a real stick.
      let pitchIn = held('KeyS', 'ArrowDown') - held('KeyW', 'ArrowUp');
      let rollIn = held('KeyD', 'ArrowRight') - held('KeyA', 'ArrowLeft');
      const rudderIn = held('KeyE') - held('KeyQ');
      if (mouse.down) {
        rollIn = clamp(rollIn + mouse.dx * 1.15, -1, 1);
        pitchIn = clamp(pitchIn + mouse.dy * 1.15, -1, 1);
      }
      let throttleDelta = (held('ShiftLeft', 'ShiftRight', 'Equal') -
        held('ControlLeft', 'ControlRight', 'Minus')) * 0.55;
      if (mouse.wheel !== 0) {
        throttleDelta += mouse.wheel * 2.4;
        mouse.wheel = 0;
      }
      return {
        pitchIn, rollIn, rudderIn, throttleDelta,
        brake: held('KeyB', 'Space') === 1,
      };
    },
    /** Drain one-shot actions queued since the last frame. */
    drainActions() {
      return actions.splice(0, actions.length);
    },
    /** Drain menu clicks (canvas pixel coordinates). */
    drainClicks() {
      return clicks.splice(0, clicks.length);
    },
  };
}
