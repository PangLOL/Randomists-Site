import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrackCurve, trackWorldPoints } from '../src/layout.js';
import { SHAJING_CENTER, SHAJING_WIDTH_M } from '../src/shajingTrack.js';

test('the Shajing centerline replaces the placeholder and stays near 1200 m', () => {
  const curve = createTrackCurve();
  const length = curve.getLength();
  assert.ok(length > 1120 && length < 1280, `lap ${length.toFixed(1)} m`);
  assert.equal(SHAJING_WIDTH_M, 10);
  assert.ok(SHAJING_CENTER.length > 200);
  const points = trackWorldPoints();
  for (const [x, z] of points) {
    assert.ok(x > 80 && x < 460, `x ${x}`);
    assert.ok(z > 50 && z < 400, `z ${z}`);
  }
  const [x0, z0] = points[0];
  const [x1, z1] = points[1];
  assert.ok(x1 > x0, 'start travels east along the pit straight');
  assert.ok(Math.abs(z1 - z0) < 2);
});
