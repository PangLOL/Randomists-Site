import test from 'node:test';
import assert from 'node:assert/strict';
import { landscapeHoldMotion, rollFromGravity, screenGravity, steerFromGravity } from '../src/gyro.js';

test('a level phone does not steer, and a right tilt steers right', () => {
  const level = screenGravity(60, 0, 0);
  assert.equal(steerFromGravity(level), 0);
  const right = screenGravity(60, 24, 0);
  assert.ok(steerFromGravity(right) > 0.3, `steer ${steerFromGravity(right)}`);
  const left = screenGravity(60, -24, 0);
  assert.ok(steerFromGravity(left) < -0.3, `steer ${steerFromGravity(left)}`);
});

test('a portrait-upright phone is level during the landscape hold', () => {
  const upright = landscapeHoldMotion(90, 0);
  assert.equal(upright.steer, 0);
  assert.equal(upright.roll, 0);
  const tilted = landscapeHoldMotion(70, 24);
  assert.ok(Math.abs(tilted.steer) > 0.2, `steer ${tilted.steer}`);
});

test('both landscape poses stay level and steer from a small tilt', () => {
  const rightSideDown = landscapeHoldMotion(0, 90);
  const leftSideDown = landscapeHoldMotion(0, -90);
  assert.equal(rightSideDown.steer, 0);
  assert.equal(leftSideDown.steer, 0);
  assert.equal(rightSideDown.roll, 0);
  assert.equal(leftSideDown.roll, 0);
  const fromRight = landscapeHoldMotion(18, 90);
  const fromLeft = landscapeHoldMotion(18, -90);
  assert.ok(Math.abs(fromRight.steer) > 0.2, `right ${fromRight.steer}`);
  assert.ok(Math.abs(fromLeft.steer) > 0.2, `left ${fromLeft.steer}`);
  assert.ok(fromRight.steer * fromLeft.steer < 0);
});

test('turning the phone rolls the camera so the ground stays toward the bottom', () => {
  const upright = screenGravity(70, 0, 0);
  assert.ok(Math.abs(rollFromGravity(upright)) < 0.05, `roll ${rollFromGravity(upright)}`);
  const turned = screenGravity(0, 70, 0);
  assert.ok(Math.abs(rollFromGravity(turned)) > 1, `roll ${rollFromGravity(turned)}`);
});
