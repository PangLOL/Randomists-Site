// Phone tilt steers. While driving, the camera rolls so the ground stays
// level with the real ground. The camera does not yaw with the phone, and
// the page UI is never rotated. Desktop browsers and phones without a gyro
// leave this inactive, so the steering slider stays in charge.

const STEER_RANGE = 48 * Math.PI / 180;
const DEADZONE = 3 * Math.PI / 180;

let presentationAngle = null;
let heldScreenAngle = null;

// While driving, the page may hold a landscape presentation even when the
// phone viewport is still portrait. Steering then uses that presentation,
// not the raw portrait screen.
export function setGyroPresentationAngle(angle) {
  presentationAngle = Number.isFinite(angle) ? angle : null;
  heldScreenAngle = null;
}

function reportedAngle() {
  const angle = window.screen?.orientation?.angle;
  if (Number.isFinite(angle)) return angle;
  return Number.isFinite(window.orientation) ? window.orientation : 0;
}

function normalizeAngle(angle) {
  if (!Number.isFinite(angle)) return 0;
  const wrapped = ((angle % 360) + 360) % 360;
  if (wrapped === 270) return -90;
  if (wrapped === 180) return 180;
  if (wrapped === 90) return 90;
  return wrapped === 0 ? 0 : angle;
}

function isLandscapeAngle(angle) {
  const normalized = normalizeAngle(angle);
  return normalized === 90 || normalized === -90;
}

// Device-frame gravity tells which landscape the phone is actually held in.
// screen.orientation.angle can report the opposite landscape on some Android
// Chrome builds, and pairing that angle with an otherwise correct tilt rolls
// the driving camera 180 degrees and reverses steering.
export function landscapeAngleFromTilt(betaDeg, gammaDeg) {
  const device = screenGravity(betaDeg, gammaDeg, 0);
  if (Math.abs(device.x) <= Math.abs(device.y) + 0.05) return null;
  return device.x >= 0 ? 90 : -90;
}

export function resolveScreenAngle({
  presentation = presentationAngle,
  reported = 0,
  landscape = false,
  windowOrientation = 0,
  betaDeg = 0,
  gammaDeg = 0,
} = {}) {
  if (presentation != null) return presentation;
  const reportedNorm = normalizeAngle(reported);
  const reportedLandscape = isLandscapeAngle(reportedNorm);
  const implied = landscapeAngleFromTilt(betaDeg, gammaDeg);
  // iPhone can rotate the page before screen.orientation.angle catches up.
  // A portrait angle on a landscape page reads a sideways hold as full steer
  // and rolls the camera off the real ground.
  if (landscape && !reportedLandscape) {
    if (implied != null) return implied;
    if (windowOrientation === -90 || windowOrientation === 270) return -90;
    if (windowOrientation === 90) return 90;
    return gammaDeg < 0 ? -90 : 90;
  }
  if (!landscape && reportedLandscape) return 0;
  if (landscape && reportedLandscape && implied != null && implied !== reportedNorm) {
    return implied;
  }
  return reported;
}

// The landscape tilt correction above is for a screen angle that disagrees
// with gravity from the start. After that reference is chosen, keep it while
// the reported orientation stays put. Replacing +90 with -90 once the phone
// is rotated toward the opposite landscape jumps camera roll by about 180
// degrees and reverses steering, even though the screen itself did not turn.
export function holdLandscapeScreenAngle(previous, sample = {}) {
  const resolved = resolveScreenAngle(sample);
  if (sample.presentation != null) {
    return { angle: resolved, held: false, reported: null, landscape: false };
  }
  const reported = normalizeAngle(sample.reported);
  const landscape = Boolean(sample.landscape);
  if (
    previous?.held
    && previous.reported === reported
    && previous.landscape === landscape
  ) {
    return { angle: previous.angle, held: true, reported, landscape };
  }
  const implied = landscapeAngleFromTilt(sample.betaDeg, sample.gammaDeg);
  const held = landscape && implied != null && isLandscapeAngle(resolved);
  return { angle: resolved, held, reported, landscape };
}

function screenAngle(betaDeg = 0, gammaDeg = 0) {
  heldScreenAngle = holdLandscapeScreenAngle(heldScreenAngle, {
    presentation: presentationAngle,
    reported: reportedAngle(),
    landscape: window.innerWidth > window.innerHeight,
    windowOrientation: window.orientation,
    betaDeg,
    gammaDeg,
  });
  return heldScreenAngle.angle;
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

function nearestHoldNeutral(theta) {
  return Math.round(theta / (Math.PI / 2)) * (Math.PI / 2);
}

// The CSS hold rotates the stage 90 degrees. Portrait-upright, and either
// landscape the phone can be turned to, are level for steering: small tilts
// stay near zero so the landscape view stays with the stage. The nearest 90
// degree pose becomes the steering pose only once the phone is actually held
// there. Switching at the halfway angle reversed steering as soon as an
// upright player tilted past full lock. Camera roll stays on the pose from
// the start of the hold, so turning past 90 degrees keeps rolling with the
// phone instead of jumping back to level. Subtracting the stage rotation
// here turns an upright phone into a portrait view and reads the next
// sideways turn as a second correction.
export function landscapeHoldMotion(betaDeg, gammaDeg, previousNeutral = null, previousRollNeutral = null) {
  const beta = betaDeg * Math.PI / 180;
  const gamma = gammaDeg * Math.PI / 180;
  const gx = Math.sin(gamma) * Math.cos(beta);
  const gy = -Math.sin(beta);
  const theta = Math.atan2(gx, -gy);
  const nearest = nearestHoldNeutral(theta);
  const nearNeutral = Math.abs(wrapAngle(theta - nearest)) <= DEADZONE;
  const neutral = previousNeutral == null || nearNeutral ? nearest : previousNeutral;
  const rollNeutral = previousRollNeutral == null
    ? (previousNeutral == null ? nearest : previousNeutral)
    : previousRollNeutral;
  const tilt = wrapAngle(theta - neutral);
  const rollTilt = wrapAngle(theta - rollNeutral);
  return {
    steer: steerFromTilt(tilt),
    // camera.rotateZ turns the view opposite the phone roll only when this
    // sign is flipped. The unflipped tilt rolled the horizon away from the
    // real ground.
    roll: -rollTilt || 0,
    neutral,
    rollNeutral,
  };
}

// Roll that keeps the rendered ground toward the physical bottom, even
// after the phone itself has been turned. The sign is opposite the raw
// gravity angle because a positive camera.rotateZ drops the left horizon.
export function rollFromGravity(gravity) {
  return -Math.atan2(gravity.x, -gravity.y) || 0;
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
  let holdNeutral = null;
  let holdRollNeutral = null;
  let listening = false;
  let enabled = true;

  const permissionApi = window.DeviceOrientationEvent;
  const touchDevice = navigator.maxTouchPoints > 0 || window.matchMedia('(pointer: coarse)').matches;
  if (touchDevice && permissionApi && typeof permissionApi.requestPermission === 'function') {
    state.needsTap = true;
  }

  function onOrientation(event) {
    if (!enabled) return;
    if (!Number.isFinite(event.beta) || !Number.isFinite(event.gamma)) return;
    if (presentationAngle != null) {
      const motion = landscapeHoldMotion(event.beta, event.gamma, holdNeutral, holdRollNeutral);
      holdNeutral = motion.neutral;
      holdRollNeutral = motion.rollNeutral;
      state.steer = motion.steer;
      state.roll = motion.roll;
    } else {
      holdNeutral = null;
      holdRollNeutral = null;
      const gravity = screenGravity(event.beta, event.gamma, screenAngle(event.beta, event.gamma));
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

  function disable() {
    enabled = false;
    state.active = false;
    state.steer = 0;
    state.yaw = 0;
    state.roll = 0;
    baselineAlpha = null;
    holdNeutral = null;
    holdRollNeutral = null;
    heldScreenAngle = null;
    onChange?.();
    return false;
  }

  async function requestFromTap() {
    enabled = true;
    heldScreenAngle = null;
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
    disable,
  };
}
