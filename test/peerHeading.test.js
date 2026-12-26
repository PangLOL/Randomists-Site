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

function assertOrbitClearsHud(width, height) {
  const points = compassOrbitPoints(width, height, COMPASS_ORBIT);
  const timer = {
    left: width / 2 - COMPASS_ORBIT.timerWidth / 2,
    right: width / 2 + COMPASS_ORBIT.timerWidth / 2,
    top: COMPASS_ORBIT.timerTop,
    bottom: COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight,
  };
  const corners = [
    COMPASS_ORBIT.cornerTopLeft,
    { ...COMPASS_ORBIT.cornerTopRight, right: true },
    { ...COMPASS_ORBIT.cornerBottomLeft, bottom: true },
    { ...COMPASS_ORBIT.cornerBottomRight, right: true, bottom: true },
  ];
  let maxY = 0;
  for (const point of points) {
    maxY = Math.max(maxY, point.y);
    const inTimer = point.x > timer.left && point.x < timer.right && point.y > timer.top && point.y < timer.bottom;
    assert.equal(inTimer, false, `${point.x},${point.y}`);
    for (const corner of corners) {
      const x0 = corner.right ? width - corner.width : 0;
      const y0 = corner.bottom ? height - corner.height : 0;
      const inside = point.x >= x0 && point.x <= x0 + corner.width && point.y >= y0 && point.y <= y0 + corner.height;
      assert.equal(inside, false, `${point.x},${point.y}`);
    }
  }
  const buttonTop = height - Math.max(COMPASS_ORBIT.cornerBottomLeft.height, COMPASS_ORBIT.cornerBottomRight.height);
  assert.ok(maxY < buttonTop, `orbit bottom ${maxY} reaches the bottom buttons`);
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    assert.ok(turn < 1.15, `sharp orbit corner ${turn}`);
  }
}

test('the teammate orbit is a bulging diamond around the timer', () => {
  const width = 1280;
  const height = 800;
  const ahead = headingOnOrbit(0, width, height);
  const right = headingOnOrbit(Math.PI / 2, width, height);
  const behind = headingOnOrbit(Math.PI, width, height);
  const left = headingOnOrbit(-Math.PI / 2, width, height);
  assert.ok(Math.abs(ahead.x - width / 2) < 8);
  assert.ok(ahead.y < 40);
  assert.ok(right.x > width - 48);
  assert.ok(Math.abs(behind.x - width / 2) < 8);
  assert.ok(behind.y > COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight);
  assert.ok(left.x < 48);

  const timer = { left: width / 2 - 70, right: width / 2 + 70, top: 78, bottom: 148 };
  assert.ok(ahead.y < timer.top);
  assert.ok(behind.y > timer.bottom);
  assert.ok(left.x < timer.left);
  assert.ok(right.x > timer.right);
  assertOrbitClearsHud(width, height);
});

test('the portrait orbit circles the timer and stays above the bottom buttons', () => {
  const width = 390;
  const height = 844;
  const ahead = headingOnOrbit(0, width, height);
  const behind = headingOnOrbit(Math.PI, width, height);
  assert.ok(ahead.y < COMPASS_ORBIT.timerTop);
  assert.ok(behind.y > COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight);
  assertOrbitClearsHud(width, height);
});
