import test from 'node:test';
import assert from 'node:assert/strict';
import {
  holdLandscapeScreenAngle,
  landscapeAngleFromTilt,
  landscapeHoldMotion,
  resolveScreenAngle,
  rollFromGravity,
  screenGravity,
  steerFromGravity,
} from '../src/gyro.js';

test('a level phone does not steer, and a right tilt steers right', () => {
  const level = screenGravity(60, 0, 0);
  assert.equal(steerFromGravity(level), 0);
  const right = screenGravity(0, 32, 0);
  assert.ok(steerFromGravity(right) > 0.3, `steer ${steerFromGravity(right)}`);
  const left = screenGravity(0, -32, 0);
  assert.ok(steerFromGravity(left) < -0.3, `steer ${steerFromGravity(left)}`);
});

test('tilt steering reaches full lock only after a larger tilt', () => {
  const modest = screenGravity(0, 28, 0);
  assert.ok(Math.abs(steerFromGravity(modest)) < 1, `steer ${steerFromGravity(modest)}`);
  const full = screenGravity(0, 48, 0);
  assert.equal(steerFromGravity(full), 1);
});

test('a portrait-upright phone stays level in the landscape hold', () => {
  const upright = landscapeHoldMotion(90, 0);
  assert.equal(upright.steer, 0);
  assert.equal(upright.roll, 0);
  const tilted = landscapeHoldMotion(62, 28);
  assert.ok(Math.abs(tilted.steer) > 0.15, `steer ${tilted.steer}`);
  assert.ok(Math.abs(tilted.roll) > 0.1, `roll ${tilted.roll}`);
});

test('both landscape poses stay level and steer from a small tilt', () => {
  const rightSideDown = landscapeHoldMotion(0, 90);
  const leftSideDown = landscapeHoldMotion(0, -90);
  assert.equal(rightSideDown.steer, 0);
  assert.equal(leftSideDown.steer, 0);
  assert.equal(rightSideDown.roll, 0);
  assert.equal(leftSideDown.roll, 0);
  const fromRight = landscapeHoldMotion(18, 90);
  const fromLeft = landscapeHoldMotion(18, -90);
  assert.ok(Math.abs(fromRight.steer) > 0.2, `right ${fromRight.steer}`);
  assert.ok(Math.abs(fromLeft.steer) > 0.2, `left ${fromLeft.steer}`);
  assert.ok(fromRight.steer * fromLeft.steer < 0);
});

test('turning the phone rolls the camera so the ground stays toward the bottom', () => {
  const upright = screenGravity(70, 0, 0);
  assert.ok(Math.abs(rollFromGravity(upright)) < 0.05, `roll ${rollFromGravity(upright)}`);
  const turned = screenGravity(0, 70, 0);
  assert.ok(Math.abs(rollFromGravity(turned)) > 1, `roll ${rollFromGravity(turned)}`);
});

function holdSweep(gamma, betas) {
  let neutral = null;
  let rollNeutral = null;
  return betas.map((beta) => {
    const motion = landscapeHoldMotion(beta, gamma, neutral, rollNeutral);
    neutral = motion.neutral;
    rollNeutral = motion.rollNeutral;
    return motion;
  });
}

function portraitHoldRotation(steps = 36) {
  let neutral = null;
  let rollNeutral = null;
  const samples = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI;
    const beta = Math.cos(t) * 90;
    const gamma = Math.sin(t) * 90;
    const motion = landscapeHoldMotion(beta, gamma, neutral, rollNeutral);
    neutral = motion.neutral;
    rollNeutral = motion.rollNeutral;
    samples.push({ beta, gamma, ...motion });
  }
  return samples;
}

test('over-tilting past full lock in the landscape hold stays on the same side', () => {
  const right = holdSweep(90, [90, 70, 46, 44, 40, 70]);
  assert.ok(right[1].steer > 0.3, `right ${right[1].steer}`);
  assert.ok(right[2].steer > 0.85 && right[2].steer < 1, `before lock ${right[2].steer}`);
  assert.ok(right[3].steer > right[2].steer, `past halfway ${right[3].steer}`);
  assert.equal(right[4].steer, 1);
  assert.ok(right[5].steer > 0.3 && right[5].steer < 1, `back ${right[5].steer}`);
  assert.ok(right[3].roll * right[2].roll > 0, `roll ${right[2].roll} then ${right[3].roll}`);
  assert.ok(Math.abs(right[4].roll) > Math.abs(right[3].roll), `roll ${right[4].roll}`);

  const left = holdSweep(-90, [90, 70, 46, 44, 40, 70]);
  assert.ok(left[1].steer < -0.3, `left ${left[1].steer}`);
  assert.ok(left[3].steer < left[2].steer, `past halfway ${left[3].steer}`);
  assert.equal(left[4].steer, -1);
  assert.ok(left[5].steer < -0.3 && left[5].steer > -1, `back ${left[5].steer}`);
  assert.ok(left[3].roll * left[2].roll > 0, `roll ${left[2].roll} then ${left[3].roll}`);
});

test('a held landscape pose stays level, and real landscape stays at full lock past 48 degrees', () => {
  const arrived = holdSweep(90, [90, 46, 20, 0]);
  assert.equal(arrived[3].steer, 0);
  assert.ok(Math.abs(Math.abs(arrived[3].roll) - Math.PI / 2) < 0.05, `roll ${arrived[3].roll}`);
  const fromLandscape = landscapeHoldMotion(18, 90, arrived[3].neutral, arrived[3].rollNeutral);
  assert.ok(Math.abs(fromLandscape.steer) > 0.2, `steer ${fromLandscape.steer}`);
  assert.ok(Math.abs(fromLandscape.roll) > Math.PI / 2 - 0.4, `roll ${fromLandscape.roll}`);

  const landscapeFull = screenGravity(-60, 90, 90);
  assert.equal(steerFromGravity(landscapeFull), 1);
  const landscapeOther = screenGravity(60, -90, -90);
  assert.equal(steerFromGravity(landscapeOther), 1);
});

test('portrait landscape-hold roll stays continuous through and past 90 degrees', () => {
  const samples = portraitHoldRotation();
  let maxJump = 0;
  for (let i = 1; i < samples.length; i += 1) {
    maxJump = Math.max(maxJump, Math.abs(samples[i].roll - samples[i - 1].roll));
  }
  assert.ok(maxJump < 0.2, `roll jumped ${maxJump}`);
  assert.ok(Math.abs(samples[0].roll) < 0.05, `start roll ${samples[0].roll}`);
  assert.ok(Math.abs(Math.abs(samples[18].roll) - Math.PI / 2) < 0.05, `90 deg roll ${samples[18].roll}`);
  assert.ok(Math.abs(Math.abs(samples[36].roll) - Math.PI) < 0.05, `180 deg roll ${samples[36].roll}`);
  assert.equal(samples[18].steer, 0);
  assert.equal(samples[18].neutral, Math.PI / 2);
  assert.equal(samples[17].steer, 1);
  assert.ok(Math.abs(samples[17].roll) > 1.3, `before 90 roll ${samples[17].roll}`);
});

test('matching landscape angles stay level, and the opposite angle is corrected from tilt', () => {
  assert.equal(landscapeAngleFromTilt(0, 90), 90);
  assert.equal(landscapeAngleFromTilt(0, -90), -90);
  assert.equal(resolveScreenAngle({ reported: 90, landscape: true, betaDeg: 0, gammaDeg: 90 }), 90);
  assert.equal(resolveScreenAngle({ reported: 270, landscape: true, betaDeg: 0, gammaDeg: -90 }), 270);
  assert.equal(resolveScreenAngle({ reported: -90, landscape: true, betaDeg: 0, gammaDeg: -90 }), -90);

  const flippedRight = resolveScreenAngle({ reported: 270, landscape: true, betaDeg: 0, gammaDeg: 90 });
  const flippedLeft = resolveScreenAngle({ reported: 90, landscape: true, betaDeg: 0, gammaDeg: -90 });
  assert.equal(flippedRight, 90);
  assert.equal(flippedLeft, -90);

  const rightGravity = screenGravity(0, 90, flippedRight);
  const leftGravity = screenGravity(0, -90, flippedLeft);
  assert.ok(Math.abs(rollFromGravity(rightGravity)) < 0.05, `right roll ${rollFromGravity(rightGravity)}`);
  assert.ok(Math.abs(rollFromGravity(leftGravity)) < 0.05, `left roll ${rollFromGravity(leftGravity)}`);
  assert.equal(steerFromGravity(rightGravity), 0);
  assert.equal(steerFromGravity(leftGravity), 0);

  const uncorrected = screenGravity(0, 90, 270);
  assert.ok(Math.abs(rollFromGravity(uncorrected)) > 3, `uncorrected roll ${rollFromGravity(uncorrected)}`);
});

test('a corrected opposite landscape still steers and rolls with the same tilt', () => {
  const angle = resolveScreenAngle({ reported: 270, landscape: true, betaDeg: -25, gammaDeg: 90 });
  assert.equal(angle, 90);
  const gravity = screenGravity(-25, 90, angle);
  assert.ok(steerFromGravity(gravity) > 0.3, `steer ${steerFromGravity(gravity)}`);
  assert.ok(rollFromGravity(gravity) < -0.2, `roll ${rollFromGravity(gravity)}`);

  const other = resolveScreenAngle({ reported: 90, landscape: true, betaDeg: 25, gammaDeg: -90 });
  assert.equal(other, -90);
  const otherGravity = screenGravity(25, -90, other);
  assert.ok(steerFromGravity(otherGravity) > 0.3, `other steer ${steerFromGravity(otherGravity)}`);
  assert.ok(rollFromGravity(otherGravity) < -0.2, `other roll ${rollFromGravity(otherGravity)}`);
});

function heldSweep(reported, samples) {
  let held = null;
  return samples.map(([betaDeg, gammaDeg]) => {
    held = holdLandscapeScreenAngle(held, {
      reported,
      landscape: true,
      betaDeg,
      gammaDeg,
    });
    const gravity = screenGravity(betaDeg, gammaDeg, held.angle);
    return {
      angle: held.angle,
      roll: rollFromGravity(gravity),
      steer: steerFromGravity(gravity),
    };
  });
}

function rotationSamples(fromGamma, steps = 36) {
  const samples = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * Math.PI;
    samples.push([Math.sin(t) * 90, Math.cos(t) * fromGamma]);
  }
  return samples;
}

test('a locked landscape keeps one screen reference through the opposite hold', () => {
  const start = holdLandscapeScreenAngle(null, {
    reported: 90,
    landscape: true,
    betaDeg: 0,
    gammaDeg: 90,
  });
  assert.equal(start.angle, 90);
  assert.equal(start.held, true);

  const opposite = holdLandscapeScreenAngle(start, {
    reported: 90,
    landscape: true,
    betaDeg: 0,
    gammaDeg: -90,
  });
  assert.equal(opposite.angle, 90);
  const gravity = screenGravity(0, -90, opposite.angle);
  assert.ok(Math.abs(Math.abs(rollFromGravity(gravity)) - Math.PI) < 0.05, `roll ${rollFromGravity(gravity)}`);
  assert.equal(steerFromGravity(gravity), 0);

  const oldSnap = resolveScreenAngle({ reported: 90, landscape: true, betaDeg: 0, gammaDeg: -90 });
  assert.equal(oldSnap, -90);
});

test('rotating a locked landscape past the old snap keeps roll continuous and steer on the same side', () => {
  const samples = rotationSamples(90);
  const held = heldSweep(90, samples);
  const raw = samples.map(([betaDeg, gammaDeg]) => {
    const angle = resolveScreenAngle({ reported: 90, landscape: true, betaDeg, gammaDeg });
    const gravity = screenGravity(betaDeg, gammaDeg, angle);
    return { angle, roll: rollFromGravity(gravity), steer: steerFromGravity(gravity) };
  });

  let rawJump = 0;
  let heldJump = 0;
  for (let i = 1; i < held.length; i += 1) {
    rawJump = Math.max(rawJump, Math.abs(raw[i].roll - raw[i - 1].roll));
    heldJump = Math.max(heldJump, Math.abs(held[i].roll - held[i - 1].roll));
    assert.equal(held[i].angle, 90);
  }
  assert.ok(rawJump > 2.5, `old path still jumps ${rawJump}`);
  assert.ok(heldJump < 0.4, `held path jumped ${heldJump}`);

  const before = held[30];
  const after = held[31];
  assert.ok(before.steer < -0.8, `before ${before.steer}`);
  assert.ok(after.steer < 0, `after ${after.steer}`);
  assert.ok(after.steer * before.steer > 0, `steer reversed ${before.steer} -> ${after.steer}`);
  assert.ok(raw[31].steer > 0, `old steer ${raw[31].steer}`);

  const small = heldSweep(90, [[0, 90], [-25, 90], [25, 90]]);
  assert.equal(small[0].steer, 0);
  assert.ok(small[1].steer > 0.3, `right tilt ${small[1].steer}`);
  assert.ok(small[2].steer < -0.3, `left tilt ${small[2].steer}`);
  assert.ok(small[1].roll < -0.2, `right roll ${small[1].roll}`);
  assert.ok(small[2].roll > 0.2, `left roll ${small[2].roll}`);
});

test('the Android opposite-angle correction still applies before the landscape reference is held', () => {
  const pending = holdLandscapeScreenAngle(null, {
    reported: 270,
    landscape: true,
    betaDeg: 80,
    gammaDeg: 10,
  });
  assert.equal(pending.held, false);

  const corrected = holdLandscapeScreenAngle(pending, {
    reported: 270,
    landscape: true,
    betaDeg: 0,
    gammaDeg: 90,
  });
  assert.equal(corrected.angle, 90);
  assert.equal(corrected.held, true);

  const tilted = holdLandscapeScreenAngle(corrected, {
    reported: 270,
    landscape: true,
    betaDeg: -25,
    gammaDeg: 90,
  });
  assert.equal(tilted.angle, 90);
  const gravity = screenGravity(-25, 90, tilted.angle);
  assert.ok(steerFromGravity(gravity) > 0.3, `steer ${steerFromGravity(gravity)}`);
  assert.ok(rollFromGravity(gravity) < -0.2, `roll ${rollFromGravity(gravity)}`);
});

test('a real screen-orientation change picks a new landscape reference', () => {
  const start = holdLandscapeScreenAngle(null, {
    reported: 90,
    landscape: true,
    betaDeg: 0,
    gammaDeg: 90,
  });
  const turned = holdLandscapeScreenAngle(start, {
    reported: -90,
    landscape: true,
    betaDeg: 0,
    gammaDeg: -90,
  });
  assert.equal(turned.angle, -90);
  const gravity = screenGravity(0, -90, turned.angle);
  assert.ok(Math.abs(rollFromGravity(gravity)) < 0.05, `roll ${rollFromGravity(gravity)}`);
  assert.equal(steerFromGravity(gravity), 0);
});

test('a right-side-down tilt rolls the camera opposite the old horizon drop', () => {
  const rightDown = screenGravity(-25, 90, 90);
  assert.ok(rightDown.x > 0.2, `gx ${rightDown.x}`);
  assert.ok(rollFromGravity(rightDown) < -0.2, `roll ${rollFromGravity(rightDown)}`);
  const leftDown = screenGravity(25, 90, 90);
  assert.ok(leftDown.x < -0.2, `gx ${leftDown.x}`);
  assert.ok(rollFromGravity(leftDown) > 0.2, `roll ${rollFromGravity(leftDown)}`);
  const otherRight = screenGravity(25, -90, -90);
  const otherLeft = screenGravity(-25, -90, -90);
  assert.ok(rollFromGravity(otherRight) < -0.2, `other roll ${rollFromGravity(otherRight)}`);
  assert.ok(rollFromGravity(otherLeft) > 0.2, `other roll ${rollFromGravity(otherLeft)}`);
  const holdRight = landscapeHoldMotion(65, 25);
  const holdLeft = landscapeHoldMotion(65, -25);
  assert.ok(holdRight.roll < -0.1, `hold roll ${holdRight.roll}`);
  assert.ok(holdLeft.roll > 0.1, `hold roll ${holdLeft.roll}`);
  assert.ok(holdRight.steer > 0.1, `hold steer ${holdRight.steer}`);
  assert.ok(holdLeft.steer < -0.1, `hold steer ${holdLeft.steer}`);
});
