import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { KART_HANDLING } from '../src/kart.js';
import {
  KART_SPEED_LINE_HOLD_MS,
  KART_SPEED_LINE_RATIO,
  SPEED_LINE_FRAME_COUNT,
  SPEED_LINE_FRAME_MS,
  SPEED_LINE_OPACITY,
  kartAtStrokeSpeed,
  speedLineFrameIndex,
  speedLineHold,
  speedLineStrokes,
} from '../src/speedLines.js';

const top = KART_HANDLING.topSpeed;
const kart = { mode: 'drive', vehicle: 'kart', topSpeed: top, steer: 0, throttle: 1 };

test('kart speed strokes wait for straight-only acceleration', () => {
  assert.equal(KART_SPEED_LINE_RATIO, 0.95);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: 4 }), true);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: 0 }), false);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: top, throttle: 0 }), true);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: top * 0.95, throttle: 0 }), true);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: top * 0.949, throttle: 0 }), false);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: top * 0.9, throttle: 0 }), false);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: -top, throttle: 0 }), true);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: top, steer: 0.3 }), false);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: 4, steer: 1 }), false);
});

test('walking and the garage car do not count as kart stroke speed', () => {
  assert.equal(kartAtStrokeSpeed({ mode: 'foot', vehicle: 'kart', speed: top, topSpeed: top }), false);
  assert.equal(kartAtStrokeSpeed({ mode: 'drive', vehicle: 'car', speed: top, topSpeed: top }), false);
  assert.equal(kartAtStrokeSpeed({ ...kart, speed: 0 }), false);
});

test('strokes stay off until straight-only acceleration has lasted 2 seconds', () => {
  assert.equal(KART_SPEED_LINE_HOLD_MS, 2000);
  const started = speedLineHold(0, 1000, true);
  assert.equal(started.heldSince, 1000);
  assert.equal(started.active, false);
  assert.equal(speedLineHold(1000, 2999, true).active, false);
  assert.equal(speedLineHold(1000, 3000, true).active, true);
});

test('steering during the 2 second straight run resets the hold to zero', () => {
  const held = speedLineHold(1000, 2500, true);
  assert.equal(held.active, false);
  const broken = speedLineHold(held.heldSince, 2500, kartAtStrokeSpeed({ ...kart, speed: 12, steer: 0.4 }));
  assert.deepEqual(broken, { heldSince: 0, active: false });
  const restarted = speedLineHold(0, 2500, true);
  assert.equal(restarted.heldSince, 2500);
  assert.equal(restarted.active, false);
  assert.equal(speedLineHold(2500, 4500, true).active, true);
});

test('speed strokes are drawn at 25 percent opacity', () => {
  assert.equal(SPEED_LINE_OPACITY, 0.25);
  const source = fs.readFileSync(new URL('../src/speedLines.js', import.meta.url), 'utf8');
  assert.match(source, /SPEED_LINE_OPACITY = 0\.25/);
  assert.match(source, /rgba\(255, 255, 255, \$\{SPEED_LINE_OPACITY\}\)/);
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
      assert.ok(inner > Math.min(width, height) * 0.3);
      assert.ok(stroke.x1 < 0 || stroke.x1 > width || stroke.y1 < 0 || stroke.y1 > height);
      const outward = (stroke.x1 - cx) * (stroke.x2 - cx) + (stroke.y1 - cy) * (stroke.y2 - cy);
      assert.ok(outward > 0);
    }
  }
  assert.equal(new Set(frames).size, SPEED_LINE_FRAME_COUNT);
});

test('phone landscape strokes also leave the frame on every side', () => {
  const width = 844;
  const height = 390;
  for (let frame = 0; frame < SPEED_LINE_FRAME_COUNT; frame += 1) {
    for (const stroke of speedLineStrokes(frame, width, height)) {
      assert.ok(stroke.x1 < 0 || stroke.x1 > width || stroke.y1 < 0 || stroke.y1 > height);
    }
  }
});

test('the empty centre is about twice the earlier hole', () => {
  const width = 800;
  const height = 450;
  const strokes = speedLineStrokes(0, width, height);
  const nearest = Math.min(...strokes.map((stroke) => Math.hypot(stroke.x2 - width / 2, stroke.y2 - height / 2)));
  assert.ok(nearest > Math.min(width, height) * 0.32);
  assert.ok(nearest < Math.min(width, height) * 0.36);
});
