// Centre of gravity for the kart and the coupe. Longitudinal load moves
// with throttle, braking, and measured acceleration. Lateral load moves
// with cornering. Front-tire grip used for high-speed understeer comes
// from the front axle load and the per-tire grip values.

export const CG_GRAVITY = 9.81;

export const KART_CG = {
  wheelBase: 1.04,
  track: 0.92,
  height: 0.27,
  staticLong: 0,
  throttleRear: 0.16,
  speedRear: 0.28,
  brakeFront: 0.18,
  coastFront: 0.06,
};

export const CAR_CG = {
  wheelBase: 1.25,
  track: 1.52,
  height: 0.48,
  staticLong: 0.04,
  throttleRear: 0.12,
  speedRear: 0.1,
  brakeFront: 0.16,
  coastFront: 0.05,
};

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createVehicleCg(spec = KART_CG) {
  return {
    long: spec.staticLong || 0,
    lat: 0,
    frontLoad: 0.5 - (spec.staticLong || 0) * 0.5,
    rearLoad: 0.5 + (spec.staticLong || 0) * 0.5,
    wheels: { frontLeft: 0.25, frontRight: 0.25, rearLeft: 0.25, rearRight: 0.25 },
  };
}

function writeLoads(cg) {
  // long +1 is the nose. A rearward CG is negative and unloads the front.
  const front = clamp(0.5 + cg.long * 0.5, 0.18, 0.82);
  const rear = 1 - front;
  const right = clamp(0.5 + cg.lat * 0.5, 0.18, 0.82);
  const left = 1 - right;
  cg.frontLoad = front;
  cg.rearLoad = rear;
  cg.wheels = {
    frontLeft: front * left,
    frontRight: front * right,
    rearLeft: rear * left,
    rearRight: rear * right,
  };
  return cg;
}

export function stepVehicleCg(cg, input, spec = KART_CG) {
  const dt = Number(input.dt) || 0;
  const speed = Number(input.speed) || 0;
  const prevSpeed = Number(input.prevSpeed);
  const yawRate = Number(input.yawRate) || 0;
  const throttle = Number(input.throttle) || 0;
  const braking = Boolean(input.braking);
  const coasting = Boolean(input.coasting);
  const speedShift = clamp(Number(input.speedShift) || 0, 0, 1);
  const measured = dt > 0 && Number.isFinite(prevSpeed) ? (speed - prevSpeed) / dt : 0;

  let long = spec.staticLong || 0;
  if (throttle > 0.04) {
    long -= spec.throttleRear * throttle;
    long -= (spec.speedRear || 0) * throttle * speedShift;
  }
  if (braking || throttle < -0.04) long += spec.brakeFront;
  else if (coasting) long += spec.coastFront;
  // Extra squat from the actual speed change, so a sudden lift or stab
  // of brake still shows up on the gauge.
  long -= (measured * spec.height) / (CG_GRAVITY * spec.wheelBase) * 0.35;
  cg.long = clamp(long, -0.46, 0.46);

  const latAccel = speed * yawRate;
  // Keep the sideways shift readable on the gauge without unloading the
  // inside tires so far that a normal corner breaks the rear loose.
  cg.lat = clamp(((latAccel * spec.height) / (CG_GRAVITY * spec.track)) * 0.34, -0.38, 0.38);
  return writeLoads(cg);
}

export function frontGripFromCg(cg, tires) {
  const left = Number(tires?.frontLeft) || 0;
  const right = Number(tires?.frontRight) || 0;
  const tireGrip = (left + right) / 2;
  const restFront = 0.5;
  return tireGrip * ((cg?.frontLoad ?? restFront) / restFront);
}

export const TIRE_REST_LOAD = 0.25;
// Load sensitivity: a tire gains less grip than it gains load, so an
// unloaded rear tire loses more than the loaded one recovers.
export const TIRE_LOAD_SENSITIVITY = 0.62;

export function tireLateralGrip(tireGrip, load) {
  const mu = Number(tireGrip) || 0;
  const share = Math.max(0.02, Number(load) || 0) / TIRE_REST_LOAD;
  return mu * TIRE_REST_LOAD * (share ** TIRE_LOAD_SENSITIVITY);
}

export function rearAxleLateralGrip(cg, tires) {
  const wheels = cg?.wheels || {};
  return (
    tireLateralGrip(tires?.rearLeft, wheels.rearLeft ?? TIRE_REST_LOAD)
    + tireLateralGrip(tires?.rearRight, wheels.rearRight ?? TIRE_REST_LOAD)
  ) / 2;
}

export function frontAxleLateralGrip(cg, tires) {
  const wheels = cg?.wheels || {};
  return (
    tireLateralGrip(tires?.frontLeft, wheels.frontLeft ?? TIRE_REST_LOAD)
    + tireLateralGrip(tires?.frontRight, wheels.frontRight ?? TIRE_REST_LOAD)
  ) / 2;
}

writeLoads(createVehicleCg());
