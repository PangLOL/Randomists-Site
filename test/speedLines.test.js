import test from 'node:test';
import assert from 'node:assert/strict';
import { KART_HANDLING } from '../src/kart.js';
import {
  KART_SPEED_LINE_HOLD_MS,
  SPEED_LINE_FRAME_COUNT,
  SPEED_LINE_FRAME_MS,
  kartAtFullSpeed,
  speedLineFrameIndex,
  speedLineHold,
  speedLineStrokes,
} from '../src/speedLines.js';

const top = KART_HANDLING.topSpeed;
const kart = { mode: 'drive', vehicle: 'kart', topSpeed: top };

test('kart speed strokes wait for full speed, not 90 percent', () => {
  assert.equal(kartAtFullSpeed({ ...kart, speed: top }), true);
  assert.equal(kartAtFullSpeed({ ...kart, speed: top * 0.99 }), false);
  assert.equal(kartAtFullSpeed({ ...kart, speed: top * 0.9 }), false);
  assert.equal(kartAtFullSpeed({ ...kart, speed: -top }), true);
});

test('walking and the garage car do not count as kart full speed', () => {
  assert.equal(kartAtFullSpeed({ mode: 'foot', vehicle: 'kart', speed: top, topSpeed: top }), false);
  assert.equal(kartAtFullSpeed({ mode: 'drive', vehicle: 'car', speed: top, topSpeed: top }), false);
  assert.equal(kartAtFullSpeed({ ...kart, speed: 0 }), false);
});

test('strokes stay off until full speed has lasted more than 3 seconds', () => {
  assert.equal(KART_SPEED_LINE_HOLD_MS, 3000);
  const started = speedLineHold(0, 1000, true);
  assert.equal(started.heldSince, 1000);
  assert.equal(started.active, false);
  assert.equal(speedLineHold(1000, 4000, true).active, false);
  assert.equal(speedLineHold(1000, 4001, true).active, true);
});

test('dropping below full speed hides the strokes and starts the hold over', () => {
  const dropped = speedLineHold(1000, 5000, false);
  assert.deepEqual(dropped, { heldSince: 0, active: false });
  const restarted = speedLineHold(0, 5000, true);
  assert.equal(restarted.heldSince, 5000);
  assert.equal(restarted.active, false);
  assert.equal(speedLineHold(5000, 8001, true).active, true);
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
    assert.ok(strokes.length >= 40);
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
