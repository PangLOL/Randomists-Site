import assert from 'node:assert/strict';
import test from 'node:test';
import {
  COMPASS_ORBIT,
  compassOrbitPoints,
  headingOffset,
  headingOnOrbit,
  headingOnScreenEdge,
  peerRelativeHeading,
} from '../shared/peerHeading.js';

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

test('the teammate orbit is a bulging diamond around the timer', () => {
  const width = 1280;
  const height = 800;
  const ahead = headingOnOrbit(0, width, height);
  const right = headingOnOrbit(Math.PI / 2, width, height);
  const behind = headingOnOrbit(Math.PI, width, height);
  const left = headingOnOrbit(-Math.PI / 2, width, height);
  assert.ok(Math.abs(ahead.x - width / 2) < 8);
  assert.ok(ahead.y < 40);
  assert.ok(right.x > width - 40);
  assert.ok(Math.abs(behind.x - width / 2) < 8);
  assert.ok(behind.y > height - 40);
  assert.ok(left.x < 40);

  const timer = { left: width / 2 - 70, right: width / 2 + 70, top: 78, bottom: 148 };
  assert.ok(ahead.y < timer.top);
  assert.ok(behind.y > timer.bottom);
  assert.ok(left.x < timer.left);
  assert.ok(right.x > timer.right);

  const points = compassOrbitPoints(width, height, COMPASS_ORBIT);
  const corners = [
    COMPASS_ORBIT.cornerTopLeft,
    { ...COMPASS_ORBIT.cornerTopRight, right: true },
    { ...COMPASS_ORBIT.cornerBottomLeft, bottom: true },
    { ...COMPASS_ORBIT.cornerBottomRight, right: true, bottom: true },
  ];
  for (const point of points) {
    for (const corner of corners) {
      const x0 = corner.right ? width - corner.width : 0;
      const y0 = corner.bottom ? height - corner.height : 0;
      const inside = point.x >= x0 && point.x <= x0 + corner.width && point.y >= y0 && point.y <= y0 + corner.height;
      assert.equal(inside, false, `${point.x},${point.y}`);
    }
  }
});
