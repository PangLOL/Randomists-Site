// Phone tilt steers. While driving, the camera rolls so the ground stays
// level with the real ground. The camera does not yaw with the phone, and
// the page UI is never rotated. Desktop browsers and phones without a gyro
// leave this inactive, so the steering slider stays in charge.

const STEER_RANGE = 48 * Math.PI / 180;
const DEADZONE = 3 * Math.PI / 180;
// The landscape hold rotates the stage 90 degrees clockwise.
const HOLD_STAGE_ROLL = Math.PI / 2;

let presentationAngle = null;

// While driving, the page may hold a landscape presentation even when the
// phone viewport is still portrait. Steering then uses that presentation,
// not the raw portrait screen.
export function setGyroPresentationAngle(angle) {
  presentationAngle = Number.isFinite(angle) ? angle : null;
}

function screenAngle() {
  if (presentationAngle != null) return presentationAngle;
  const angle = window.screen?.orientation?.angle;
  if (Number.isFinite(angle)) return angle;
  return Number.isFinite(window.orientation) ? window.orientation : 0;
}

function wrapAngle(radians) {
  let value = radians;
  while (value > Math.PI) value -= Math.PI * 2;
  while (value < -Math.PI) value += Math.PI * 2;
  return value;
}

// Gravity in screen space. x is positive toward the right edge of the
// current screen, y is positive toward the top of the current screen.
export function screenGravity(betaDeg, gammaDeg, angleDeg = 0) {
  const beta = betaDeg * Math.PI / 180;
  const gamma = gammaDeg * Math.PI / 180;
  const gx = Math.sin(gamma) * Math.cos(beta);
  const gy = -Math.sin(beta);
  const angle = angleDeg * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return {
    x: gx * cos + gy * sin,
    y: -gx * sin + gy * cos,
  };
}

export function steerFromTilt(tilt) {
  if (Math.abs(tilt) < DEADZONE) return 0;
  const scaled = (tilt - Math.sign(tilt) * DEADZONE) / (STEER_RANGE - DEADZONE);
  return Math.max(-1, Math.min(1, scaled));
}

export function steerFromGravity(gravity) {
  return steerFromTilt(Math.asin(Math.max(-1, Math.min(1, gravity.x))));
}

// The CSS hold rotates the stage 90 degrees. Portrait-upright, and either
// landscape the phone can be turned to, are level for steering. Tilt away
// from the nearest of those poses is the steering angle. Camera roll is
// separate: the page stays portrait, so roll follows the real ground and
// then removes the stage rotation. Otherwise the horizon stays glued to
// the rotated stage instead of the real ground.
export function landscapeHoldMotion(betaDeg, gammaDeg) {
  const beta = betaDeg * Math.PI / 180;
  const gamma = gammaDeg * Math.PI / 180;
  const gx = Math.sin(gamma) * Math.cos(beta);
  const gy = -Math.sin(beta);
  const theta = Math.atan2(gx, -gy);
  const nearest = Math.round(theta / (Math.PI / 2)) * (Math.PI / 2);
  const gravity = screenGravity(betaDeg, gammaDeg, 0);
  return {
    steer: steerFromTilt(wrapAngle(theta - nearest)),
    roll: wrapAngle(rollFromGravity(gravity) - HOLD_STAGE_ROLL),
  };
}

// Roll that keeps the rendered ground toward the physical bottom, even
// after the phone itself has been turned.
export function rollFromGravity(gravity) {
  return Math.atan2(gravity.x, -gravity.y);
}

export function createGyro(onChange) {
  const state = {
    active: false,
    steer: 0,
    yaw: 0,
    roll: 0,
    needsTap: false,
  };
  let baselineAlpha = null;
  let listening = false;

  const permissionApi = window.DeviceOrientationEvent;
  const touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  if (touchDevice && permissionApi && typeof permissionApi.requestPermission === 'function') {
    state.needsTap = true;
  }

  function onOrientation(event) {
    if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    if (presentationAngle != null) {
      const motion = landscapeHoldMotion(event.beta, event.gamma);
      state.steer = motion.steer;
      state.roll = motion.roll;
    } else {
      const gravity = screenGravity(event.beta, event.gamma, screenAngle());
      state.steer = steerFromGravity(gravity);
      state.roll = rollFromGravity(gravity);
    }
    if (Number.isFinite(event.alpha)) {
      const alpha = event.alpha * Math.PI / 180;
      if (baselineAlpha == null) baselineAlpha = alpha;
      state.yaw = wrapAngle(alpha - baselineAlpha);
    }
    state.active = true;
    state.needsTap = false;
    onChange?.();
  }

  function startListening() {
    if (listening) return;
    listening = true;
    window.addEventListener('deviceorientation', onOrientation);
  }

  async function requestFromTap() {
    if (state.active) return state.active;
    if (permissionApi && typeof permissionApi.requestPermission === 'function') {
      try {
        const result = await permissionApi.requestPermission();
        if (result !== 'granted') {
          state.needsTap = false;
          return false;
        }
      } catch {
        // A failed request can be retried from the next tap. Do not treat
        // that as a denial, or tilt steering never starts.
        return false;
      }
    }
    startListening();
    return true;
  }

  // Devices that do not gate motion behind a tap can start immediately.
  // A phone with no gyro simply never sends a usable orientation sample.
  if (!state.needsTap && 'DeviceOrientationEvent' in window) startListening();

  return {
    state,
    requestFromTap,
  };
}
