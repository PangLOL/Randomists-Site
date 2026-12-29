// Kart throttle and steering. Top speed is straight-only: steering lowers
// the reachable cap and the acceleration, and every steered frame also
// scrubs a little speed. Yaw stays lively when the kart is slow, then
// eases off as speed rises so a fast turn takes longer and a wider line.
// Above 55 km/h the centre of gravity shifts rearward, front tire grip
// falls, and the same steering input turns the kart less.

import { KART_HANDLING, KART_TIRE_GRIP } from './kart.js';
import {
  createVehicleCg,
  frontGripFromCg,
  KART_CG,
  rearAxleLateralGrip,
  stepVehicleCg,
} from './vehicleCg.js';

// Below this the wheel counts as straight. Keyboard and the slider both
// rest at 0, and a tiny gyro wobble should not break a straight run.
export const KART_STRAIGHT_STEER = 0.05;

// Full lock keeps this share of straight acceleration. 0.62 is slower
// than a straight, still quick enough that a corner exit does not bog.
export const KART_TURN_ACCEL_KEEP = 0.62;

// Full lock lowers the speed cap by this fraction of top speed.
// Half of the doubled 0.28 range, so more steering still costs more speed.
export const KART_TURN_SPEED_CAP = 0.14;

// Full lock multiplies speed by (1 - this * dt) each second.
// Half of the doubled 0.24 scrub, still tied to steering angle.
export const KART_TURN_DRAG = 0.12;

// At top speed the kart keeps this share of its low-speed yaw rate.
export const KART_HIGH_SPEED_YAW_KEEP = 0.66;

// High-speed understeer is off at or below 55 km/h and fully on by 65 km/h.
export const KART_UNDERSTEER_START_KMH = 55;
export const KART_UNDERSTEER_FULL_KMH = 65;
// Scales the front-grip loss into yaw. 1 would follow the grip ratio alone.
export const KART_UNDERSTEER_GAIN = 1.28;

export const KART_STATIC_FRONT_LOAD = 0.5;

// Steering stays fully available on asphalt. A curb keeps this share of
// the yaw so a corner cut is possible only if the driver commits.
export const KART_CURB_STEER_KEEP = 0.46;

// Rear slide starts only when the turn asks for more than the loaded
// rear tires can hold. A normal corner stays planted.
export const KART_REAR_GRIP_MARGIN = 1.02;
export const KART_SPIN_YAW = 3.4;
export const KART_SPIN_LATERAL = 0.42;

export function kartSpeedKmh(speed) {
  return Math.abs(Number(speed) || 0) * 3.6;
}

export function kartSteerAmount(steer) {
  const value = Math.abs(Number(steer) || 0);
  return value > 1 ? 1 : value;
}

export function kartIsStraight(steer) {
  return kartSteerAmount(steer) <= KART_STRAIGHT_STEER;
}

export function kartAccelRate(steer) {
  const amount = kartSteerAmount(steer);
  if (amount <= KART_STRAIGHT_STEER) return KART_HANDLING.accel;
  return KART_HANDLING.accel * (1 - (1 - KART_TURN_ACCEL_KEEP) * amount);
}

export function kartSpeedCap(steer, reverse = false) {
  const top = reverse ? KART_HANDLING.topSpeed * KART_HANDLING.reverse : KART_HANDLING.topSpeed;
  const amount = kartSteerAmount(steer);
  if (amount <= KART_STRAIGHT_STEER) return top;
  return top * (1 - KART_TURN_SPEED_CAP * amount);
}

export function kartUndersteerAmount(speed) {
  const kmh = kartSpeedKmh(speed);
  if (kmh <= KART_UNDERSTEER_START_KMH) return 0;
  if (kmh >= KART_UNDERSTEER_FULL_KMH) return 1;
  return (kmh - KART_UNDERSTEER_START_KMH) / (KART_UNDERSTEER_FULL_KMH - KART_UNDERSTEER_START_KMH);
}

export function kartFrontAxleLoad(cg) {
  return cg?.frontLoad ?? KART_STATIC_FRONT_LOAD;
}

// Front grip follows the tire values and the load on the front axle.
// Weather can later change KART_TIRE_GRIP without retuning this curve.
export function kartFrontGrip(cg, tires = KART_TIRE_GRIP) {
  return frontGripFromCg(cg || createVehicleCg(KART_CG), tires);
}

export function kartSteerGripScale(speed, tires = KART_TIRE_GRIP, cg = null) {
  const band = kartUndersteerAmount(speed);
  if (band <= 0) return 1;
  const rest = frontGripFromCg(createVehicleCg(KART_CG), tires);
  if (!(rest > 0)) return 0;
  const loaded = kartFrontGrip(cg, tires) / rest;
  // Extra front load from braking restores grip; it does not add yaw
  // beyond the asphalt baseline. The gain makes the high-speed front
  // grip loss readable now that steering no longer scrubs the speed
  // back under the understeer band.
  const loss = Math.max(0, 1 - loaded) * band * KART_UNDERSTEER_GAIN;
  return Math.min(1, Math.max(0.55, 1 - loss));
}

export function kartCurbSteerScale(curbContacts) {
  return curbContacts > 0 ? KART_CURB_STEER_KEEP : 1;
}

export function kartYawRate(speed) {
  const absSpeed = Math.abs(speed);
  if (absSpeed <= 0.05) return 0;
  const steerScale = Math.min(1, absSpeed / 6);
  const pace = Math.min(1, absSpeed / KART_HANDLING.topSpeed);
  const yawKeep = 1 - (1 - KART_HIGH_SPEED_YAW_KEEP) * pace * pace;
  return KART_HANDLING.steer * steerScale * yawKeep;
}

export function kartEffectiveYawRate(speed, steer = 1, tires = KART_TIRE_GRIP, cg = null, curbContacts = 0) {
  return kartYawRate(speed) * kartSteerAmount(steer) * kartSteerGripScale(speed, tires, cg) * kartCurbSteerScale(curbContacts);
}

export function kartTurnRadius(speed, steer = 1, tires = KART_TIRE_GRIP, cg = null, curbContacts = 0) {
  const yaw = kartEffectiveYawRate(speed, steer, tires, cg, curbContacts);
  if (yaw < 1e-6) return Infinity;
  return Math.abs(speed) / yaw;
}

export function kartTurnDemand(speed, steer) {
  const amount = kartSteerAmount(steer);
  if (amount <= KART_STRAIGHT_STEER) return 0;
  const pace = Math.min(1, Math.abs(speed) / 16);
  return amount * pace * 0.24;
}

export function kartRearGripState(speed, steer, cg, tires = KART_TIRE_GRIP) {
  const grip = rearAxleLateralGrip(cg, tires);
  const demand = kartTurnDemand(speed, steer);
  const limit = grip * KART_REAR_GRIP_MARGIN;
  return {
    grip,
    demand,
    excess: Math.max(0, demand - limit),
    sliding: demand > limit && kartSteerAmount(steer) > 0.2 && Math.abs(speed) > 6,
  };
}

export function applyKartTurnLoss(speed, steer, dt) {
  const amount = kartSteerAmount(steer);
  if (amount <= KART_STRAIGHT_STEER || !(dt > 0) || !Number.isFinite(speed)) return speed;
  return speed * Math.max(0, 1 - KART_TURN_DRAG * amount * dt);
}

// One drive tick of kart speed and yaw. Surface drag, collision, and the
// shared grip slide stay in the main loop.
export function stepKartDrive(drive, input, dt) {
  const throttle = Number(input.throttle) || 0;
  const steer = Number(input.steer) || 0;
  const braking = Boolean(input.braking);
  const coasting = Boolean(input.coasting);
  const curbContacts = Number(input.curbContacts) || 0;
  const prevSpeed = drive.speed;
  const reverse = throttle < 0;
  const cap = kartSpeedCap(steer, reverse);
  if (coasting) {
    // Closed throttle is not a brake. The kart keeps its speed and the
    // coast drag, scaled by the light kart mass, slows it gradually.
    const coast = KART_HANDLING.coast / Math.max(0.2, KART_HANDLING.mass);
    drive.speed *= Math.max(0, 1 - coast * dt);
  } else {
    const target = throttle >= 0 ? throttle * cap : throttle * cap;
    const rate = braking ? KART_HANDLING.brake : kartAccelRate(steer);
    const step = Math.min(rate * dt, Math.max(-rate * dt, target - drive.speed));
    drive.speed += step;
  }
  drive.speed = applyKartTurnLoss(drive.speed, steer, dt);
  if (!drive.cg) drive.cg = createVehicleCg(KART_CG);
  const yawGuess = Math.abs(drive.speed) > 0.05
    ? -steer * kartEffectiveYawRate(drive.speed, 1, KART_TIRE_GRIP, drive.cg, curbContacts) * Math.sign(drive.speed)
    : 0;
  stepVehicleCg(drive.cg, {
    speed: drive.speed,
    prevSpeed,
    yawRate: yawGuess,
    throttle,
    braking,
    coasting,
    speedShift: kartUndersteerAmount(drive.speed),
    dt,
  }, KART_CG);
  if (Math.abs(drive.speed) > 0.05) {
    drive.yaw -= steer * kartEffectiveYawRate(drive.speed, 1, KART_TIRE_GRIP, drive.cg, curbContacts) * dt * Math.sign(drive.speed);
  }
  const rear = kartRearGripState(drive.speed, steer, drive.cg, KART_TIRE_GRIP);
  const slip = Number(drive.rearSlip) || 0;
  if (rear.sliding) {
    drive.rearSlip = Math.min(1, slip + (3.2 + rear.excess * 14) * dt);
  } else {
    drive.rearSlip = Math.max(0, slip - 1.8 * dt);
  }
  drive.spinning = drive.rearSlip > 0.16;
  drive.rearGrip = rear.grip;
  drive.turnDemand = rear.demand;
  if (drive.rearSlip > 0 && Math.abs(drive.speed) > 0.05) {
    // The rear steps out past the steered line. Countersteer and a
    // released brake let the slip wash off.
    drive.yaw -= Math.sign(steer || 1) * drive.rearSlip * KART_SPIN_YAW * dt * Math.sign(drive.speed);
    drive.lateralKick = Math.sign(steer || 1) * drive.rearSlip * Math.abs(drive.speed) * KART_SPIN_LATERAL * dt;
  } else {
    drive.lateralKick = 0;
  }
  return drive;
}

export function simulateKartDrive({
  seconds = 2,
  dt = 1 / 60,
  throttle = 1,
  steer = 0,
  startSpeed = 0,
  startYaw = 0,
  braking = false,
  curbContacts = 0,
} = {}) {
  const drive = { speed: startSpeed, yaw: startYaw, cg: createVehicleCg(KART_CG), rearSlip: 0 };
  const steps = Math.max(0, Math.round(seconds / dt));
  const coasting = Math.abs(throttle) < 0.04 && !braking;
  for (let i = 0; i < steps; i += 1) {
    stepKartDrive(drive, { throttle, steer, braking, coasting, curbContacts }, dt);
  }
  return {
    speed: drive.speed,
    yaw: drive.yaw,
    yawRate: kartEffectiveYawRate(drive.speed, steer, KART_TIRE_GRIP, drive.cg, curbContacts),
    radius: kartTurnRadius(drive.speed, steer, KART_TIRE_GRIP, drive.cg, curbContacts),
    frontGrip: kartFrontGrip(drive.cg),
    cg: drive.cg,
    rearSlip: drive.rearSlip || 0,
    spinning: Boolean(drive.spinning),
    rearGrip: drive.rearGrip,
    turnDemand: drive.turnDemand,
    seconds: steps * dt,
  };
}
