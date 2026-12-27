import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrackCurve, inPit, trackWorldPoints } from '../src/layout.js';
import { SHAJING_CENTER, SHAJING_LAP_M, SHAJING_OUTER, SHAJING_WIDTH_M } from '../src/shajingTrack.js';

test('the Shajing centerline replaces the placeholder and keeps the drawing scale', () => {
  const curve = createTrackCurve();
  const length = curve.getLength();
  assert.ok(SHAJING_LAP_M > 900 && SHAJING_LAP_M < 1300, `traced lap ${SHAJING_LAP_M}`);
  assert.ok(Math.abs(length - SHAJING_LAP_M) < 120, `curve ${length.toFixed(1)} vs ${SHAJING_LAP_M}`);
  assert.equal(SHAJING_WIDTH_M, 10);
  assert.ok(SHAJING_CENTER.length > 200);
  assert.ok(SHAJING_OUTER.length > 200);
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

test('the pit paddock is the only place kart customisation opens', () => {
  assert.equal(inPit(207.5, 174.3), true);
  assert.equal(inPit(207.5, 178.8), true);
  assert.equal(inPit(167.5, 187), false);
  assert.equal(inPit(3.2, 4.4), false);
});
