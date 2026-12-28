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
  const buttonTop = height - COMPASS_ORBIT.bottomBand;
  assert.ok(maxY < buttonTop, `orbit bottom ${maxY} reaches the bottom buttons`);
  assert.ok(maxY > COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight + 36, `orbit stays crushed at ${maxY}`);
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    assert.ok(turn < 0.7, `sharp orbit corner ${turn}`);
  }
  assertTipRounded(points, 'x');
  assertTipRounded(points, 'y');
}

function assertTipRounded(points, axis) {
  const other = axis === 'x' ? 'y' : 'x';
  let min = Infinity;
  let max = -Infinity;
  for (const point of points) {
    min = Math.min(min, point[axis]);
    max = Math.max(max, point[axis]);
  }
  for (const edge of [min, max]) {
    const near = points.filter((point) => Math.abs(point[axis] - edge) < 10);
    const span = Math.max(...near.map((point) => point[other])) - Math.min(...near.map((point) => point[other]));
    assert.ok(span > 22, `${axis} tip span ${span}`);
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
  assert.ok(right.x > width - 140);
  assert.ok(Math.abs(behind.x - width / 2) < 8);
  assert.ok(behind.y > COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight);
  assert.ok(left.x < 140);

  const timer = {
    left: width / 2 - COMPASS_ORBIT.timerWidth / 2,
    right: width / 2 + COMPASS_ORBIT.timerWidth / 2,
    top: COMPASS_ORBIT.timerTop,
    bottom: COMPASS_ORBIT.timerTop + COMPASS_ORBIT.timerHeight,
  };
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

test('live corner widgets keep a rounded diamond in landscape and portrait hold', () => {
  const landscape = {
    ...COMPASS_ORBIT,
    timerWidth: 144,
    timerHeight: 61,
    timerTop: 78,
    bottomBand: 136,
    obstacles: [
      { left: 12, top: 12, right: 64, bottom: 64 },
      { left: 16, top: 614, right: 134, bottom: 704 },
      { left: 1126, top: 576, right: 1264, bottom: 676 },
      { left: 1196, top: 684, right: 1264, bottom: 752 },
      { left: 1114, top: 716, right: 1182, bottom: 784 },
    ],
  };
  const hold = {
    ...COMPASS_ORBIT,
    timerWidth: 144,
    timerHeight: 61,
    timerTop: 78,
    bottomBand: 136,
    obstacles: [
      { left: 12, top: 12, right: 56, bottom: 56 },
      { left: 16, top: 204, right: 134, bottom: 294 },
      { left: 690, top: 166, right: 828, bottom: 266 },
      { left: 760, top: 274, right: 828, bottom: 342 },
      { left: 678, top: 306, right: 746, bottom: 374 },
    ],
  };
  for (const [width, height, orbit] of [[1280, 800, landscape], [844, 390, hold]]) {
    const points = compassOrbitPoints(width, height, orbit);
    const timer = {
      left: width / 2 - orbit.timerWidth / 2,
      right: width / 2 + orbit.timerWidth / 2,
      top: orbit.timerTop,
      bottom: orbit.timerTop + orbit.timerHeight,
    };
    for (const point of points) {
      const inTimer = point.x > timer.left && point.x < timer.right && point.y > timer.top && point.y < timer.bottom;
      assert.equal(inTimer, false, `${width}x${height} ${point.x},${point.y}`);
      for (const box of orbit.obstacles) {
        const inside = point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom;
        assert.equal(inside, false, `${width}x${height} hits ${point.x},${point.y}`);
      }
    }
    const ahead = headingOnOrbit(0, width, height, orbit);
    const behind = headingOnOrbit(Math.PI, width, height, orbit);
    assert.ok(ahead.y < timer.top, `${width}x${height} crosses the timer at ${ahead.y}`);
    assert.ok(behind.y > timer.bottom, `${width}x${height} misses the lower diamond at ${behind.y}`);
    assertTipRounded(points, 'x');
    assertTipRounded(points, 'y');
    for (let i = 0; i < points.length; i += 1) {
      const prev = points[(i + points.length - 1) % points.length];
      const current = points[i];
      const next = points[(i + 1) % points.length];
      const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
      const a2 = Math.atan2(next.y - current.y, next.x - current.x);
      let turn = Math.abs(a2 - a1);
      if (turn > Math.PI) turn = Math.PI * 2 - turn;
      assert.ok(turn < 0.7, `${width}x${height} sharp orbit corner ${turn}`);
    }
  }
});

test('the landscape orbit drops toward the bottom and still clears the driving controls', () => {
  const width = 1280;
  const height = 800;
  const obstacles = [
    { left: 12, top: 12, right: 64, bottom: 64 },
    { left: 16, top: 614, right: 134, bottom: 704 },
    { left: 1126, top: 576, right: 1264, bottom: 676 },
    { left: 1196, top: 684, right: 1264, bottom: 752 },
    { left: 1114, top: 716, right: 1182, bottom: 784 },
    { left: 16, top: 712, right: 296, bottom: 784 },
  ];
  const held = {
    ...COMPASS_ORBIT,
    timerWidth: 144,
    timerHeight: 61,
    timerTop: 78,
    bottomBand: 136,
    obstacles,
  };
  const lowered = { ...held, lowerLandscape: true };
  const before = compassOrbitPoints(width, height, held);
  const after = compassOrbitPoints(width, height, lowered);
  const beforeBottom = Math.max(...before.map((point) => point.y));
  const afterBottom = Math.max(...after.map((point) => point.y));
  assert.ok(beforeBottom < 670, `landscape orbit already low at ${beforeBottom}`);
  assert.ok(afterBottom > beforeBottom + 80, `landscape orbit only dropped to ${afterBottom}`);
  assert.ok(afterBottom > height - 48, `landscape orbit stayed ${height - afterBottom}px above the bottom`);
  assert.ok(afterBottom < height - 8, `landscape orbit reached the screen edge at ${afterBottom}`);
  const topBefore = Math.min(...before.map((point) => point.y));
  const topAfter = Math.min(...after.map((point) => point.y));
  assert.ok(Math.abs(topAfter - topBefore) < 1, `landscape top moved from ${topBefore} to ${topAfter}`);
  for (const point of after) {
    for (const box of obstacles) {
      const inside = point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom;
      assert.equal(inside, false, `lowered orbit hits ${point.x},${point.y}`);
    }
  }
  const behind = headingOnOrbit(Math.PI, width, height, lowered);
  assert.ok(behind.y > beforeBottom + 60, `behind icon stayed high at ${behind.y}`);
  assertTipRounded(after, 'x');
  assertTipRounded(after, 'y');
  for (let i = 0; i < after.length; i += 1) {
    const prev = after[(i + after.length - 1) % after.length];
    const current = after[i];
    const next = after[(i + 1) % after.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    assert.ok(turn < 0.7, `sharp lowered orbit corner ${turn}`);
  }
});

test('the portrait orbit stays put when the landscape bottom drops', () => {
  const hold = {
    ...COMPASS_ORBIT,
    timerWidth: 144,
    timerHeight: 61,
    timerTop: 78,
    bottomBand: 136,
    obstacles: [
      { left: 12, top: 12, right: 56, bottom: 56 },
      { left: 16, top: 204, right: 134, bottom: 294 },
      { left: 690, top: 166, right: 828, bottom: 266 },
      { left: 760, top: 274, right: 828, bottom: 342 },
      { left: 678, top: 306, right: 746, bottom: 374 },
    ],
  };
  const portrait = compassOrbitPoints(390, 844, COMPASS_ORBIT);
  const held = compassOrbitPoints(844, 390, hold);
  const portraitAgain = compassOrbitPoints(390, 844, { ...COMPASS_ORBIT, lowerLandscape: false });
  const heldAgain = compassOrbitPoints(844, 390, { ...hold, lowerLandscape: false });
  assert.deepEqual(portraitAgain, portrait);
  assert.deepEqual(heldAgain, held);
  const heldBottom = Math.max(...held.map((point) => point.y));
  assert.ok(heldBottom < 270, `portrait hold bottom moved to ${heldBottom}`);
});

test('the portrait drive hold keeps a rounded orbit around the timer', () => {
  // A portrait phone holds the drive stage as landscape and rotates it.
  const width = 844;
  const height = 390;
  const orbit = { ...COMPASS_ORBIT, timerWidth: 144, timerHeight: 61, timerTop: 78 };
  const ahead = headingOnOrbit(0, width, height, orbit);
  const behind = headingOnOrbit(Math.PI, width, height, orbit);
  assert.ok(ahead.y < orbit.timerTop);
  assert.ok(behind.y > orbit.timerTop + orbit.timerHeight);
  const points = compassOrbitPoints(width, height, orbit);
  const timer = {
    left: width / 2 - orbit.timerWidth / 2,
    right: width / 2 + orbit.timerWidth / 2,
    top: orbit.timerTop,
    bottom: orbit.timerTop + orbit.timerHeight,
  };
  let maxY = 0;
  for (const point of points) {
    maxY = Math.max(maxY, point.y);
    const inTimer = point.x > timer.left && point.x < timer.right && point.y > timer.top && point.y < timer.bottom;
    assert.equal(inTimer, false, `${point.x},${point.y}`);
  }
  const buttonTop = height - orbit.bottomBand;
  assert.ok(maxY < buttonTop, `orbit bottom ${maxY} reaches the bottom buttons`);
  assert.ok(maxY < height - 24, `orbit spikes to the screen edge at ${maxY}`);
  assert.ok(maxY > timer.bottom + 48, `hold orbit stays crushed at ${maxY}`);
  const left = points.reduce((best, point) => (point.x < best.x ? point : best), points[0]);
  const right = points.reduce((best, point) => (point.x > best.x ? point : best), points[0]);
  const top = points.reduce((best, point) => (point.y < best.y ? point : best), points[0]);
  const bottom = points.reduce((best, point) => (point.y > best.y ? point : best), points[0]);
  assert.ok(Math.abs(top.x - width / 2) < 36, `hold top tip drifted to ${top.x}`);
  assert.ok(Math.abs(bottom.x - width / 2) < 48, `hold bottom tip drifted to ${bottom.x}`);
  assert.ok(left.x < width * 0.22, `hold left tip stayed in at ${left.x}`);
  assert.ok(right.x > width * 0.78, `hold right tip stayed in at ${right.x}`);
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    assert.ok(turn < 0.7, `sharp orbit corner ${turn}`);
  }
  assertTipRounded(points, 'x');
  assertTipRounded(points, 'y');
});
