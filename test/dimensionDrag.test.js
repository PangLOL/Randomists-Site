import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DIMENSION_AXES,
  METERS_PER_PIXEL,
  dimensionFromScreenDelta,
  scaleWithAxis,
} from '../src/dimensionDrag.js';

test('screen delta uses a fixed meter-per-pixel scale', () => {
  assert.equal(METERS_PER_PIXEL, 0.01);
  assert.equal(dimensionFromScreenDelta(1, 0), 1);
  assert.equal(dimensionFromScreenDelta(1, 140), 2.4);
  assert.equal(dimensionFromScreenDelta(1, -40), 0.6);
});

test('release rounds to the nearest whole meter', () => {
  assert.equal(dimensionFromScreenDelta(1, 140, { release: true }), 2);
  assert.equal(dimensionFromScreenDelta(1, 149, { release: true }), 2);
  assert.equal(dimensionFromScreenDelta(1, 150, { release: true }), 3);
  assert.equal(dimensionFromScreenDelta(2.4, 0, { release: true }), 2);
});

test('release never rounds a primitive away to nothing', () => {
  assert.equal(dimensionFromScreenDelta(1, -400, { release: true }), 1);
  assert.equal(dimensionFromScreenDelta(0.2, 0, { release: true }), 1);
});

test('each axis changes only its own scale component', () => {
  const start = { x: 2, y: 3, z: 4 };
  assert.deepEqual(scaleWithAxis(start, 'width', 8), { x: 8, y: 3, z: 4 });
  assert.deepEqual(scaleWithAxis(start, 'length', 8), { x: 2, y: 3, z: 8 });
  assert.deepEqual(scaleWithAxis(start, 'height', 8), { x: 2, y: 8, z: 4 });
  assert.deepEqual(DIMENSION_AXES.map((axis) => axis.key), ['width', 'length', 'height']);
  assert.deepEqual(start, { x: 2, y: 3, z: 4 });
});
