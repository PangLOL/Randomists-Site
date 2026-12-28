import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TEAMMATE_EDGE_INSET,
  headingOffset,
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

function assertOnInsetRectangle(point, width, height, inset = TEAMMATE_EDGE_INSET) {
  const left = width * inset;
  const right = width - left;
  const top = height * inset;
  const bottom = height - top;
  const onLeft = Math.abs(point.x - left) < 1e-6;
  const onRight = Math.abs(point.x - right) < 1e-6;
  const onTop = Math.abs(point.y - top) < 1e-6;
  const onBottom = Math.abs(point.y - bottom) < 1e-6;
  assert.ok(onLeft || onRight || onTop || onBottom, `${point.x},${point.y} left the inset rectangle`);
  assert.ok(point.x >= left - 1e-6 && point.x <= right + 1e-6);
  assert.ok(point.y >= top - 1e-6 && point.y <= bottom + 1e-6);
}

test('teammate icons follow a rectangle inset 5% from the screen edges', () => {
  assert.equal(TEAMMATE_EDGE_INSET, 0.05);
  const width = 800;
  const height = 400;
  const ahead = headingOnScreenEdge(0, width, height);
  assert.ok(Math.abs(ahead.x - width / 2) < 1e-6);
  assert.ok(Math.abs(ahead.y - height * 0.05) < 1e-6);
  const right = headingOnScreenEdge(Math.PI / 2, width, height);
  assert.ok(Math.abs(right.x - width * 0.95) < 1e-6);
  assert.ok(Math.abs(right.y - height / 2) < 1e-6);
  const behind = headingOnScreenEdge(Math.PI, width, height);
  assert.ok(Math.abs(behind.x - width / 2) < 1e-6);
  assert.ok(Math.abs(behind.y - height * 0.95) < 1e-6);
  const left = headingOnScreenEdge(-Math.PI / 2, width, height);
  assert.ok(Math.abs(left.x - width * 0.05) < 1e-6);
  assert.ok(Math.abs(left.y - height / 2) < 1e-6);

  const portrait = headingOnScreenEdge(Math.PI / 2, 400, 800);
  assert.ok(Math.abs(portrait.x - 400 * 0.95) < 1e-6);
  assert.ok(Math.abs(portrait.y - 400) < 1e-6);
  const portraitAhead = headingOnScreenEdge(0, 400, 800);
  assert.ok(Math.abs(portraitAhead.y - 800 * 0.05) < 1e-6);
});

test('the portrait drive hold uses 5% of the rotated landscape stage', () => {
  // A portrait phone holds the drive stage as landscape and rotates it.
  const width = 844;
  const height = 390;
  const ahead = headingOnScreenEdge(0, width, height);
  const right = headingOnScreenEdge(Math.PI / 2, width, height);
  const behind = headingOnScreenEdge(Math.PI, width, height);
  assert.ok(Math.abs(ahead.y - height * 0.05) < 1e-6);
  assert.ok(Math.abs(right.x - width * 0.95) < 1e-6);
  assert.ok(Math.abs(behind.y - height * 0.95) < 1e-6);
  for (let step = 0; step < 36; step += 1) {
    const heading = -Math.PI + (step * Math.PI * 2) / 36;
    assertOnInsetRectangle(headingOnScreenEdge(heading, width, height), width, height);
  }
});

test('the inset path stays a rectangle and does not dodge the HUD', () => {
  const width = 1280;
  const height = 800;
  const timer = {
    left: width / 2 - 39,
    right: width / 2 + 39,
    top: 78,
    bottom: 110,
  };
  const ahead = headingOnScreenEdge(0, width, height);
  assert.ok(ahead.y < timer.top, `ahead icon ${ahead.y} dropped below the top inset`);
  assert.ok(Math.abs(ahead.y - height * 0.05) < 1e-6);

  const buttons = { left: 1114, top: 576, right: 1264, bottom: 784 };
  let hitsButton = false;
  for (let step = 0; step < 72; step += 1) {
    const heading = -Math.PI + (step * Math.PI * 2) / 72;
    const point = headingOnScreenEdge(heading, width, height);
    assertOnInsetRectangle(point, width, height);
    if (point.x > buttons.left && point.x < buttons.right && point.y > buttons.top && point.y < buttons.bottom) {
      hitsButton = true;
    }
  }
  assert.equal(hitsButton, true, 'the rectangle never crossed the driving buttons');

  const corner = headingOnScreenEdge(Math.atan2(width * 0.45, height * 0.45), width, height);
  assert.ok(Math.abs(corner.x - width * 0.95) < 1 || Math.abs(corner.y - height * 0.05) < 1);
});
