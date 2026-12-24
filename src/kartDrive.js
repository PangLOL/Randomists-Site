// Kart throttle and steering. Top speed is straight-only: steering lowers
// the reachable cap and the acceleration, and every steered frame also
// scrubs a little speed. Yaw stays lively when the kart is slow, then
// eases off as speed rises so a fast turn takes longer and a wider line.
// Grip itself is unchanged; this is only the turn-radius and speed cost.

import { KART_HANDLING } from './kart.js';

// Below this the wheel counts as straight. Keyboard and the slider both
// rest at 0, and a tiny gyro wobble should not break a straight run.
export const KART_STRAIGHT_STEER = 0.05;

// Full lock keeps this share of straight acceleration. 0.62 is slower
// than a straight, still quick enough that a corner exit does not bog.
export const KART_TURN_ACCEL_KEEP = 0.62;

// Full lock lowers the speed cap by this fraction of top speed.
export const KART_TURN_SPEED_CAP = 0.14;

// Full lock multiplies speed by (1 - this * dt) each second. About 11%
// lost per second at full lock, 3% at a slight 0.3 steer.
export const KART_TURN_DRAG = 0.12;

// At top speed the kart keeps this share of its low-speed yaw rate.
export const KART_HIGH_SPEED_YAW_KEEP = 0.66;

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

export function kartYawRate(speed) {
  const absSpeed = Math.abs(speed);
  if (absSpeed <= 0.05) return 0;
  const steerScale = Math.min(1, absSpeed / 6);
  const pace = Math.min(1, absSpeed / KART_HANDLING.topSpeed);
  const yawKeep = 1 - (1 - KART_HIGH_SPEED_YAW_KEEP) * pace * pace;
  return KART_HANDLING.steer * steerScale * yawKeep;
}

export function kartTurnRadius(speed, steer = 1) {
  const yaw = kartYawRate(speed) * kartSteerAmount(steer);
  if (yaw < 1e-6) return Infinity;
  return Math.abs(speed) / yaw;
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
  const reverse = throttle < 0;
  const cap = kartSpeedCap(steer, reverse);
  const target = throttle >= 0 ? throttle * cap : throttle * cap;
  const rate = braking ? KART_HANDLING.brake : kartAccelRate(steer);
  const step = Math.min(rate * dt, Math.max(-rate * dt, target - drive.speed));
  drive.speed += step;
  if (coasting) {
    drive.speed *= Math.max(0, 1 - KART_HANDLING.coast * dt);
  }
  drive.speed = applyKartTurnLoss(drive.speed, steer, dt);
  if (Math.abs(drive.speed) > 0.05) {
    drive.yaw -= steer * kartYawRate(drive.speed) * dt * Math.sign(drive.speed);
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
} = {}) {
  const drive = { speed: startSpeed, yaw: startYaw };
  const steps = Math.max(0, Math.round(seconds / dt));
  const coasting = Math.abs(throttle) < 0.04;
  for (let i = 0; i < steps; i += 1) {
    stepKartDrive(drive, { throttle, steer, braking: false, coasting }, dt);
  }
  return {
    speed: drive.speed,
    yaw: drive.yaw,
    yawRate: kartYawRate(drive.speed) * kartSteerAmount(steer),
    radius: kartTurnRadius(drive.speed, steer),
    seconds: steps * dt,
  };
}
