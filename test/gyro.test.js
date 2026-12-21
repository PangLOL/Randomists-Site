import test from 'node:test';
import assert from 'node:assert/strict';
import { rollFromGravity, screenGravity, steerFromGravity } from '../src/gyro.js';

test('a level phone does not steer, and a right tilt steers right', () => {
  const level = screenGravity(60, 0, 0);
  assert.equal(steerFromGravity(level), 0);
  const right = screenGravity(60, 24, 0);
  assert.ok(steerFromGravity(right) > 0.3, `steer ${steerFromGravity(right)}`);
  const left = screenGravity(60, -24, 0);
  assert.ok(steerFromGravity(left) < -0.3, `steer ${steerFromGravity(left)}`);
});

test('turning the phone rolls the camera so the ground stays toward the bottom', () => {
  const upright = screenGravity(70, 0, 0);
  assert.ok(Math.abs(rollFromGravity(upright)) < 0.05, `roll ${rollFromGravity(upright)}`);
  const turned = screenGravity(0, 70, 0);
  assert.ok(Math.abs(rollFromGravity(turned)) > 1, `roll ${rollFromGravity(turned)}`);
});
