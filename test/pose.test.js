import assert from 'node:assert/strict';
import test from 'node:test';
import { INTERP_DELAY_MS, POSE_HZ, lerpAngle, samplePoses } from '../shared/pose.js';
import { buildPoseFrame, poseFrameKeys } from '../shared/protocol.js';

test('pose updates sit between 10 and 20 times a second', () => {
  assert.ok(POSE_HZ >= 10 && POSE_HZ <= 20);
  assert.equal(INTERP_DELAY_MS, 100);
});

test('interpolation holds the last pose when updates stop', () => {
  const samples = [
    { t: 1000, x: 0, y: 1, z: 0, yaw: 0, speed: 2, sitting: false },
    { t: 1100, x: 10, y: 1, z: 4, yaw: 1, speed: 2, sitting: false },
  ];
  const mid = samplePoses(samples, 1150, 100);
  assert.equal(mid.x, 5);
  assert.equal(mid.z, 2);
  const held = samplePoses(samples, 9000, 100);
  assert.equal(held.x, 10);
  assert.equal(held.z, 4);
  assert.equal(samplePoses([], 0), null);
});

test('yaw takes the short turn', () => {
  const turned = lerpAngle(-3, 3, 0.5);
  assert.ok(Math.abs(Math.abs(turned) - Math.PI) < 0.2);
});

test('a pose frame carries the hash and never the paint', () => {
  const frame = buildPoseFrame('player-1', {
    x: 1,
    y: 2,
    z: 3,
    yaw: 0.2,
    speed: 4,
    sitting: false,
    paint: 'data:image/png;base64,should-not-ride-along',
    config: { hat: 'crown' },
  }, 'abc123', 7);
  assert.deepEqual(Object.keys(frame), poseFrameKeys());
  assert.equal(frame.hash, 'abc123');
  assert.equal(frame.paint, undefined);
  assert.equal(frame.config, undefined);
  assert.equal(JSON.stringify(frame).includes('should-not-ride-along'), false);
});
