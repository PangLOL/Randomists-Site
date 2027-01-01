import test from 'node:test';
import assert from 'node:assert/strict';
import { KART_HANDLING, KART_TIRE_GRIP } from '../src/kart.js';
import {
  KART_STRAIGHT_STEER,
  KART_TURN_DRAG,
  KART_TURN_SPEED_CAP,
  KART_UNDERSTEER_FULL_KMH,
  KART_UNDERSTEER_START_KMH,
  applyKartTurnLoss,
  kartAccelRate,
  kartEffectiveYawRate,
  kartFrontGrip,
  kartIsStraight,
  kartSpeedCap,
  kartSpeedKmh,
  kartSteerGripScale,
  kartTurnRadius,
  kartUndersteerAmount,
  kartYawRate,
  simulateKartDrive,
} from '../src/kartDrive.js';
import { createVehicleCg, KART_CG } from '../src/vehicleCg.js';

function createRestCg() {
  return createVehicleCg(KART_CG);
}

test('straight acceleration is faster than acceleration with steering', () => {
  assert.equal(kartIsStraight(0), true);
  assert.equal(kartIsStraight(KART_STRAIGHT_STEER), true);
  assert.equal(kartIsStraight(0.3), false);
  assert.ok(kartAccelRate(0) > kartAccelRate(0.3));
  assert.ok(kartAccelRate(0.3) > kartAccelRate(1));
  assert.equal(kartAccelRate(0), KART_HANDLING.accel);
});

test('top speed is reachable only on a straight', () => {
  assert.equal(kartSpeedCap(0), KART_HANDLING.topSpeed);
  assert.ok(kartSpeedCap(0.3) < KART_HANDLING.topSpeed);
  assert.ok(kartSpeedCap(1) < kartSpeedCap(0.3));
});

test('a straight run reaches a higher speed than the same time with steering held', () => {
  const straight = simulateKartDrive({ seconds: 2, steer: 0 });
  const slight = simulateKartDrive({ seconds: 2, steer: 0.3 });
  const sharp = simulateKartDrive({ seconds: 2, steer: 1 });
  assert.ok(straight.speed > slight.speed, `straight ${straight.speed} slight ${slight.speed}`);
  assert.ok(slight.speed > sharp.speed, `slight ${slight.speed} sharp ${sharp.speed}`);
  assert.ok(straight.speed > KART_HANDLING.topSpeed * 0.98);
  assert.ok(sharp.speed > 12, `sharp turn stayed lively at ${sharp.speed}`);
});

test('turning always subtracts speed, and a sharper turn subtracts more', () => {
  const start = KART_HANDLING.topSpeed;
  const held = simulateKartDrive({ seconds: 1, steer: 0, startSpeed: start });
  const slight = simulateKartDrive({ seconds: 1, steer: 0.3, startSpeed: start });
  const sharp = simulateKartDrive({ seconds: 1, steer: 1, startSpeed: start });
  assert.ok(held.speed > slight.speed);
  assert.ok(slight.speed > sharp.speed);
  assert.ok(sharp.speed > start * 0.55, `sharp loss left ${sharp.speed}`);
  const afterSlight = applyKartTurnLoss(start, 0.3, 1);
  const afterSharp = applyKartTurnLoss(start, 1, 1);
  assert.ok(afterSlight < start);
  assert.ok(afterSharp < afterSlight);
});

test('steering speed loss is half the doubled range and still grows with steer', () => {
  assert.equal(KART_TURN_SPEED_CAP, 0.14);
  assert.equal(KART_TURN_DRAG, 0.12);
  const straight = simulateKartDrive({ seconds: 2, steer: 0 });
  const slight = simulateKartDrive({ seconds: 2, steer: 0.3 });
  const sharp = simulateKartDrive({ seconds: 2, steer: 1 });
  const slightLoss = straight.speed - slight.speed;
  const sharpLoss = straight.speed - sharp.speed;
  assert.ok(slightLoss > 0.4, `slight loss ${slightLoss}`);
  assert.ok(sharpLoss > slightLoss, `sharp loss ${sharpLoss} slight ${slightLoss}`);
  assert.ok(slightLoss < 1.4, `slight loss stayed near the pre-doubling range, got ${slightLoss}`);
  assert.ok(sharpLoss < 4.2, `sharp loss stayed near the pre-doubling range, got ${sharpLoss}`);
});

test('lifting the throttle coasts instead of stopping the kart', () => {
  const launched = simulateKartDrive({ seconds: 2, steer: 0 });
  const straight = simulateKartDrive({ seconds: 1.5, steer: 0, startSpeed: launched.speed, throttle: 0 });
  const steered = simulateKartDrive({ seconds: 1.5, steer: 1, startSpeed: launched.speed, throttle: 0 });
  assert.ok(kartSpeedKmh(straight.speed) > 40, `straight coast left ${kartSpeedKmh(straight.speed)}`);
  assert.ok(straight.speed < launched.speed, `straight coast ${straight.speed} from ${launched.speed}`);
  assert.ok(steered.speed < straight.speed, `steer coast ${steered.speed} straight ${straight.speed}`);
  const stopped = simulateKartDrive({ seconds: 12, steer: 0, startSpeed: launched.speed, throttle: 0 });
  assert.ok(stopped.speed < 1.2, `coast eventually stopped at ${stopped.speed}`);
});

test('low speed turns tighter than high speed', () => {
  const lowYaw = kartYawRate(6);
  const highYaw = kartYawRate(KART_HANDLING.topSpeed);
  const lowRadius = kartTurnRadius(6, 1);
  const highRadius = kartTurnRadius(KART_HANDLING.topSpeed, 1);
  assert.ok(lowYaw > highYaw, `low yaw ${lowYaw} high yaw ${highYaw}`);
  assert.ok(lowRadius < highRadius, `low radius ${lowRadius} high radius ${highRadius}`);
  const lowTurn = simulateKartDrive({ seconds: 0.5, steer: 1, startSpeed: 6 });
  const highTurn = simulateKartDrive({ seconds: 0.5, steer: 1, startSpeed: KART_HANDLING.topSpeed });
  assert.ok(Math.abs(lowTurn.yaw) > Math.abs(highTurn.yaw) * 0.9);
});

test('each tire has its own grip value for later weather changes', () => {
  assert.equal(KART_TIRE_GRIP.frontLeft, 0.94);
  assert.equal(KART_TIRE_GRIP.frontRight, 0.94);
  assert.equal(KART_TIRE_GRIP.rearLeft, 0.94);
  assert.equal(KART_TIRE_GRIP.rearRight, 0.94);
  assert.equal(KART_HANDLING.grip, 0.94);
});

test('front grip understeer stays off at or below 55 km/h and is full by 65 km/h', () => {
  assert.equal(KART_UNDERSTEER_START_KMH, 55);
  assert.equal(KART_UNDERSTEER_FULL_KMH, 65);
  const below = 50 / 3.6;
  const start = 55 / 3.6;
  const mid = 60 / 3.6;
  const full = 65 / 3.6;
  assert.equal(kartUndersteerAmount(below), 0);
  assert.equal(kartUndersteerAmount(start), 0);
  assert.ok(kartUndersteerAmount(mid) > 0.4 && kartUndersteerAmount(mid) < 0.6);
  assert.equal(kartUndersteerAmount(full), 1);
  assert.equal(kartSteerGripScale(start), 1);
  const slowRun = simulateKartDrive({ seconds: 0.2, steer: 0, startSpeed: below, throttle: 1 });
  const fastRun = simulateKartDrive({ seconds: 0.2, steer: 0, startSpeed: full, throttle: 1 });
  assert.equal(kartSteerGripScale(start, undefined, slowRun.cg), 1);
  assert.ok(kartFrontGrip(fastRun.cg) < kartFrontGrip(createRestCg()));
  assert.ok(fastRun.cg.long < 0, `fast long ${fastRun.cg.long}`);
  assert.ok(kartSteerGripScale(full, undefined, fastRun.cg) < 0.72);
});

test('the same steer turns less above 65 km/h than below 55 km/h', () => {
  const slow = 50 / 3.6;
  const fast = 70 / 3.6;
  const slowTurn = simulateKartDrive({ seconds: 0.4, steer: 1, startSpeed: slow, throttle: 0.4 });
  const fastTurn = simulateKartDrive({ seconds: 0.4, steer: 1, startSpeed: fast, throttle: 1 });
  assert.equal(kartSteerGripScale(slow), 1);
  assert.ok(fastTurn.yawRate < kartYawRate(fastTurn.speed), `fast yaw ${fastTurn.yawRate} base ${kartYawRate(fastTurn.speed)}`);
  assert.ok(Math.abs(slowTurn.yaw) > Math.abs(fastTurn.yaw));
  assert.ok(fastTurn.radius > slowTurn.radius, `slow radius ${slowTurn.radius} fast radius ${fastTurn.radius}`);
});

test('lifting or braking from high speed restores front grip', () => {
  const fast = 70 / 3.6;
  const held = simulateKartDrive({ seconds: 0.12, steer: 0.3, startSpeed: fast, throttle: 1 });
  const lifted = simulateKartDrive({ seconds: 0.4, steer: 0.3, startSpeed: fast, throttle: 0 });
  const braked = simulateKartDrive({ seconds: 0.4, steer: 0.3, startSpeed: fast, throttle: 0, braking: true });
  assert.ok(kartSpeedKmh(held.speed) > 65, `held ${kartSpeedKmh(held.speed)}`);
  assert.ok(kartSpeedKmh(lifted.speed) > 55, `lifted coast kept ${kartSpeedKmh(lifted.speed)}`);
  assert.ok(kartSpeedKmh(braked.speed) < kartSpeedKmh(lifted.speed));
  assert.ok(held.frontGrip < lifted.frontGrip);
  assert.ok(held.cg.long < lifted.cg.long, `held long ${held.cg.long} lifted ${lifted.cg.long}`);
  assert.ok(kartEffectiveYawRate(lifted.speed, 1, undefined, lifted.cg) > kartEffectiveYawRate(held.speed, 1, undefined, held.cg));
});

test('a normal corner stays planted, and braking into the turn spins the rear', () => {
  const normal = simulateKartDrive({ seconds: 0.5, steer: 1, startSpeed: 48 / 3.6, throttle: 0.75 });
  const braked = simulateKartDrive({ seconds: 0.18, steer: 1, startSpeed: 54 / 3.6, throttle: 0, braking: true });
  assert.equal(normal.spinning, false);
  assert.equal(normal.rearSlip, 0);
  assert.ok(braked.spinning, `brake slip ${braked.rearSlip}`);
  assert.ok(braked.cg.long > 0.2, `brake cg long ${braked.cg.long}`);
  assert.ok(Math.abs(braked.cg.lat) > 0.1, `brake cg lat ${braked.cg.lat}`);
  assert.ok(Math.abs(braked.yaw) > 0.2);
});

test('curb contact cuts steering response without blocking the turn', () => {
  const asphalt = simulateKartDrive({ seconds: 0.4, steer: 1, startSpeed: 12, throttle: 0.6 });
  const curb = simulateKartDrive({ seconds: 0.4, steer: 1, startSpeed: 12, throttle: 0.6, curbContacts: 2 });
  assert.ok(Math.abs(curb.yaw) < Math.abs(asphalt.yaw) * 0.6, `curb yaw ${curb.yaw} asphalt ${asphalt.yaw}`);
  assert.ok(Math.abs(curb.yaw) > Math.abs(asphalt.yaw) * 0.3);
});
