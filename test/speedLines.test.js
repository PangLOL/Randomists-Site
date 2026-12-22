import test from 'node:test';
import assert from 'node:assert/strict';
import { KART_HANDLING } from '../src/kart.js';
import {
  KART_SPEED_LINE_RATIO,
  SPEED_LINE_FRAME_COUNT,
  SPEED_LINE_FRAME_MS,
  kartSpeedLinesActive,
  speedLineFrameIndex,
  speedLineStrokes,
} from '../src/speedLines.js';

const top = KART_HANDLING.topSpeed;

test('kart speed strokes turn on at 90 percent of the kart top speed', () => {
  assert.equal(KART_SPEED_LINE_RATIO, 0.9);
  assert.equal(kartSpeedLinesActive({ mode: 'drive', vehicle: 'kart', speed: top * 0.9, topSpeed: top }), true);
  assert.equal(kartSpeedLinesActive({ mode: 'drive', vehicle: 'kart', speed: top * 0.899, topSpeed: top }), false);
  assert.equal(kartSpeedLinesActive({ mode: 'drive', vehicle: 'kart', speed: -top, topSpeed: top }), true);
});

test('walking and the garage car do not show the kart speed strokes', () => {
  assert.equal(kartSpeedLinesActive({ mode: 'foot', vehicle: 'kart', speed: top, topSpeed: top }), false);
  assert.equal(kartSpeedLinesActive({ mode: 'drive', vehicle: 'car', speed: top, topSpeed: top }), false);
  assert.equal(kartSpeedLinesActive({ mode: 'drive', vehicle: 'kart', speed: 0, topSpeed: top }), false);
});

test('the speed stroke loop is five frames', () => {
  assert.equal(SPEED_LINE_FRAME_COUNT, 5);
  assert.equal(speedLineFrameIndex(0), 0);
  assert.equal(speedLineFrameIndex(SPEED_LINE_FRAME_MS - 1), 0);
  assert.equal(speedLineFrameIndex(SPEED_LINE_FRAME_MS), 1);
  assert.equal(speedLineFrameIndex(SPEED_LINE_FRAME_MS * 4), 4);
  assert.equal(speedLineFrameIndex(SPEED_LINE_FRAME_MS * 5), 0);
});

test('every speed stroke converges toward the centre and stops short of it', () => {
  const width = 800;
  const height = 450;
  const cx = width / 2;
  const cy = height / 2;
  const frames = [];
  for (let frame = 0; frame < SPEED_LINE_FRAME_COUNT; frame += 1) {
    const strokes = speedLineStrokes(frame, width, height);
    assert.ok(strokes.length >= 24);
    frames.push(strokes.map((stroke) => `${stroke.x1.toFixed(2)},${stroke.y1.toFixed(2)}`).join('|'));
    for (const stroke of strokes) {
      const outer = Math.hypot(stroke.x1 - cx, stroke.y1 - cy);
      const inner = Math.hypot(stroke.x2 - cx, stroke.y2 - cy);
      assert.ok(inner < outer, `${inner} !< ${outer}`);
      assert.ok(inner > Math.min(width, height) * 0.12);
      const outward = (stroke.x1 - cx) * (stroke.x2 - cx) + (stroke.y1 - cy) * (stroke.y2 - cy);
      assert.ok(outward > 0);
    }
  }
  assert.equal(new Set(frames).size, SPEED_LINE_FRAME_COUNT);
});
