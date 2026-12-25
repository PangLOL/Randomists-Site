import assert from 'node:assert/strict';
import test from 'node:test';
import { headingOffset, headingOnScreenEdge, peerRelativeHeading } from '../shared/peerHeading.js';

test('a player straight ahead sits at heading zero', () => {
  const heading = peerRelativeHeading({
    fromX: 0,
    fromZ: 0,
    toX: 0,
    toZ: -8,
    viewYaw: 0,
  });
  assert.ok(Math.abs(heading) < 1e-6);
  const offset = headingOffset(heading, 20);
  assert.ok(Math.abs(offset.x) < 1e-6);
  assert.ok(offset.y < 0);
});

test('heading follows the viewing angle, including behind and to the side', () => {
  const right = peerRelativeHeading({
    fromX: 0,
    fromZ: 0,
    toX: 8,
    toZ: 0,
    viewYaw: 0,
  });
  assert.ok(right > 1.4 && right < 1.8);
  const behind = peerRelativeHeading({
    fromX: 0,
    fromZ: 0,
    toX: 0,
    toZ: -8,
    viewYaw: Math.PI,
  });
  assert.ok(Math.abs(Math.abs(behind) - Math.PI) < 0.05);
});

test('screen-edge icons follow the viewport rectangle', () => {
  const ahead = headingOnScreenEdge(0, 800, 400, 20);
  assert.ok(Math.abs(ahead.x - 400) < 1);
  assert.ok(ahead.y < 30);
  const right = headingOnScreenEdge(Math.PI / 2, 800, 400, 20);
  assert.ok(right.x > 760);
  assert.ok(Math.abs(right.y - 200) < 1);
  const behind = headingOnScreenEdge(Math.PI, 800, 400, 20);
  assert.ok(Math.abs(behind.x - 400) < 1);
  assert.ok(behind.y > 370);
  const portrait = headingOnScreenEdge(Math.PI / 2, 400, 800, 20);
  assert.ok(portrait.x > 360);
  assert.ok(Math.abs(portrait.y - 400) < 1);
});
