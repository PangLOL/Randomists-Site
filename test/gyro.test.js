import test from 'node:test';
import assert from 'node:assert/strict';
import { landscapeHoldMotion, rollFromGravity, screenGravity, steerFromGravity } from '../src/gyro.js';

test('a level phone does not steer, and a right tilt steers right', () => {
  const level = screenGravity(60, 0, 0);
  assert.equal(steerFromGravity(level), 0);
  const right = screenGravity(0, 32, 0);
  assert.ok(steerFromGravity(right) > 0.3, `steer ${steerFromGravity(right)}`);
  const left = screenGravity(0, -32, 0);
  assert.ok(steerFromGravity(left) < -0.3, `steer ${steerFromGravity(left)}`);
});

test('tilt steering reaches full lock only after a larger tilt', () => {
  const modest = screenGravity(0, 28, 0);
  assert.ok(Math.abs(steerFromGravity(modest)) < 1, `steer ${steerFromGravity(modest)}`);
  const full = screenGravity(0, 48, 0);
  assert.equal(steerFromGravity(full), 1);
});

test('a portrait-upright phone steers level and rolls against the held stage', () => {
  const upright = landscapeHoldMotion(90, 0);
  assert.equal(upright.steer, 0);
  assert.ok(Math.abs(Math.abs(upright.roll) - Math.PI / 2) < 0.05, `roll ${upright.roll}`);
  const tilted = landscapeHoldMotion(62, 28);
  assert.ok(Math.abs(tilted.steer) > 0.15, `steer ${tilted.steer}`);
  assert.ok(Math.abs(tilted.roll - upright.roll) > 0.1, `roll ${tilted.roll}`);
});

test('both landscape poses stay level and steer from a small tilt', () => {
  const rightSideDown = landscapeHoldMotion(0, 90);
  const leftSideDown = landscapeHoldMotion(0, -90);
  assert.equal(rightSideDown.steer, 0);
  assert.equal(leftSideDown.steer, 0);
  assert.ok(Math.abs(rightSideDown.roll) < 0.05, `roll ${rightSideDown.roll}`);
  assert.ok(Math.abs(Math.abs(leftSideDown.roll) - Math.PI) < 0.05, `roll ${leftSideDown.roll}`);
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
