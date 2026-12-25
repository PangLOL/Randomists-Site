import test from 'node:test';
import assert from 'node:assert/strict';
import { KART_HANDLING } from '../src/kart.js';
import {
  KART_STRAIGHT_STEER,
  applyKartTurnLoss,
  kartAccelRate,
  kartIsStraight,
  kartSpeedCap,
  kartTurnRadius,
  kartYawRate,
  simulateKartDrive,
} from '../src/kartDrive.js';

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
  assert.ok(sharp.speed > 14, `sharp turn stayed lively at ${sharp.speed}`);
});

test('turning always subtracts speed, and a sharper turn subtracts more', () => {
  const start = KART_HANDLING.topSpeed;
  const held = simulateKartDrive({ seconds: 1, steer: 0, startSpeed: start });
  const slight = simulateKartDrive({ seconds: 1, steer: 0.3, startSpeed: start });
  const sharp = simulateKartDrive({ seconds: 1, steer: 1, startSpeed: start });
  assert.ok(held.speed > slight.speed);
  assert.ok(slight.speed > sharp.speed);
  assert.ok(sharp.speed > start * 0.7, `sharp loss left ${sharp.speed}`);
  const afterSlight = applyKartTurnLoss(start, 0.3, 1);
  const afterSharp = applyKartTurnLoss(start, 1, 1);
  assert.ok(afterSlight < start);
  assert.ok(afterSharp < afterSlight);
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
