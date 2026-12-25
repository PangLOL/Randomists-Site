import test from 'node:test';
import assert from 'node:assert/strict';
import { START_LINE, startLineCenter } from '../src/startLine.js';

test('the start/finish line sits on Pang\'s mark across the main straight only', () => {
  assert.equal(START_LINE.x, 167.5);
  assert.ok(START_LINE.z0 >= 182.7, `z0 ${START_LINE.z0}`);
  assert.ok(START_LINE.z1 <= 191.65, `z1 ${START_LINE.z1}`);
  assert.ok(START_LINE.z0 > 181.6, 'line stays off the grass strip');
  assert.ok(START_LINE.z1 - START_LINE.z0 > 8, 'line spans the main straight');
  const center = startLineCenter();
  assert.equal(center.x, 167.5);
  assert.ok(center.z > 186 && center.z < 188.5, `center z ${center.z}`);
});
