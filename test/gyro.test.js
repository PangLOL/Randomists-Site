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

test('a landscape hold still steers when the page itself is portrait', () => {
  // Phone on its side, screen facing the driver. A portrait page reads this
  // as no left-right tilt. The landscape presentation maps it onto steering.
  const portraitPage = screenGravity(80, 18, 0);
  const landscapeHold = screenGravity(80, 18, 90);
  assert.ok(Math.abs(steerFromGravity(portraitPage)) < 0.2, `portrait page ${steerFromGravity(portraitPage)}`);
  assert.ok(Math.abs(steerFromGravity(landscapeHold)) > 0.3, `landscape hold ${steerFromGravity(landscapeHold)}`);
});

test('turning the phone rolls the camera so the ground stays toward the bottom', () => {
  const upright = screenGravity(70, 0, 0);
  assert.ok(Math.abs(rollFromGravity(upright)) < 0.05, `roll ${rollFromGravity(upright)}`);
  const turned = screenGravity(0, 70, 0);
  assert.ok(Math.abs(rollFromGravity(turned)) > 1, `roll ${rollFromGravity(turned)}`);
});
