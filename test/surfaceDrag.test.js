import test from 'node:test';
import assert from 'node:assert/strict';
import { SURFACE_DRAG, ramped, surfaceContactImpulse } from '../src/surfaceDrag.js';

const forward = { x: 1, z: 0 };
const right = { x: 0, z: 1 };
const origin = { x: 0, z: 0 };

function hit(partial) {
  return {
    nx: 0,
    ny: 1,
    nz: 0,
    side: 1,
    axle: 'front',
    px: 1.25,
    pz: 0.76,
    ...partial,
  };
}

test('curb drag stays slight, including at lap speed', () => {
  const curb = SURFACE_DRAG.curb;
  const rolling = ramped(3, curb.speedStart, curb.speedFull, curb.dragLow, curb.dragHigh);
  const fast = ramped(30, curb.speedStart, curb.speedFull, curb.dragLow, curb.dragHigh);
  assert.ok(Math.abs(rolling - curb.dragLow) < 1e-6);
  assert.ok(Math.abs(fast - curb.dragHigh) < 1e-6);
  assert.ok(curb.dragHigh > curb.dragLow);
  assert.equal(curb.lateralLow, 0);
  assert.equal(curb.lateralHigh, 0);
  assert.equal(curb.bumpLow, 0);
  assert.equal(curb.bumpHigh, 0);
});

test('a curb contact slows the kart and does not suck it sideways', () => {
  const out = surfaceContactImpulse({
    contacts: [hit({ surface: 'curb', vx: 20, vz: 0, side: 1, pz: 0, px: 0 })],
    forward,
    right,
    origin,
    dt: 0.02,
    phase: 0.4,
  });
  assert.ok(out.dvx < 0);
  assert.equal(out.dvz, 0);
});

test('grass drag rises sooner and stays much higher than curb drag', () => {
  const grass = SURFACE_DRAG.grass;
  const curb = SURFACE_DRAG.curb;
  assert.ok(grass.speedFull < curb.speedFull);
  const mid = 16;
  const grassDrag = ramped(mid, grass.speedStart, grass.speedFull, grass.dragLow, grass.dragHigh);
  const curbDrag = ramped(mid, curb.speedStart, curb.speedFull, curb.dragLow, curb.dragHigh);
  assert.ok(grassDrag > curbDrag * 4, `grass ${grassDrag} curb ${curbDrag}`);
  const grassFast = ramped(30, grass.speedStart, grass.speedFull, grass.dragLow, grass.dragHigh);
  const curbFast = ramped(30, curb.speedStart, curb.speedFull, curb.dragLow, curb.dragHigh);
  assert.ok(grassFast > curbFast * 4, `lap grass ${grassFast} curb ${curbFast}`);
  const slowYaw = ramped(3, grass.speedStart, grass.speedFull, grass.yawLow, grass.yawHigh);
  const fastYaw = ramped(24, grass.speedStart, grass.speedFull, grass.yawLow, grass.yawHigh);
  assert.ok(slowYaw < grass.yawLow + 0.02);
  assert.ok(fastYaw > grass.yawHigh * 0.99);
});

test('a stopped wheel takes no impulse', () => {
  const out = surfaceContactImpulse({
    contacts: [hit({ surface: 'grass', vx: 0, vz: 0 })],
    forward,
    right,
    origin,
    dt: 0.016,
  });
  assert.equal(out.dvx, 0);
  assert.equal(out.dvz, 0);
  assert.equal(out.dyaw, 0);
});

test('drag impulse opposes velocity and scales with it, not a fixed cut', () => {
  const slow = surfaceContactImpulse({
    contacts: [hit({ surface: 'curb', vx: 4, vz: 0, side: 1, pz: 0, px: 0 })],
    forward,
    right,
    origin,
    dt: 0.02,
    phase: 0,
  });
  const fast = surfaceContactImpulse({
    contacts: [hit({ surface: 'curb', vx: 28, vz: 0, side: 1, pz: 0, px: 0 })],
    forward,
    right,
    origin,
    dt: 0.02,
    phase: 0,
  });
  assert.ok(slow.dvx < 0 && fast.dvx < 0);
  assert.ok(Math.abs(fast.dvx) > Math.abs(slow.dvx) * 4);
  // Δv / (v dt) is the coefficient. It must rise with speed.
  const slowMu = Math.abs(slow.dvx) / (4 * 0.02);
  const fastMu = Math.abs(fast.dvx) / (28 * 0.02);
  assert.ok(fastMu > slowMu * 3, `mu ${slowMu} -> ${fastMu}`);
});

test('grass on the front axle yaws, the rear axle and a matched pair do not', () => {
  const one = surfaceContactImpulse({
    contacts: [hit({ surface: 'grass', vx: 22, vz: 0, axle: 'front', px: 1.25, pz: 0.76 })],
    forward,
    right,
    origin,
    dt: 0.05,
  });
  const rear = surfaceContactImpulse({
    contacts: [hit({ surface: 'grass', vx: 22, vz: 0, axle: 'rear', px: -1.25, pz: 0.76 })],
    forward,
    right,
    origin,
    dt: 0.05,
  });
  const pair = surfaceContactImpulse({
    contacts: [
      hit({ surface: 'grass', vx: 22, vz: 0, axle: 'front', px: 1.25, pz: 0.76 }),
      hit({ surface: 'grass', vx: 22, vz: 0, axle: 'front', px: 1.25, pz: -0.76 }),
    ],
    forward,
    right,
    origin,
    dt: 0.05,
  });
  assert.ok(Math.abs(one.dyaw) > 0.02, `front yaw ${one.dyaw}`);
  // Right-side grass must yaw right, which is negative drive yaw.
  assert.ok(one.dyaw < 0, `right grass yaw ${one.dyaw}`);
  const left = surfaceContactImpulse({
    contacts: [hit({ surface: 'grass', vx: 22, vz: 0, axle: 'front', side: -1, px: 1.25, pz: -0.76 })],
    forward,
    right,
    origin,
    dt: 0.05,
  });
  assert.ok(left.dyaw > 0, `left grass yaw ${left.dyaw}`);
  assert.equal(rear.dyaw, 0);
  assert.ok(Math.abs(pair.dyaw) < Math.abs(one.dyaw) * 0.05);
  assert.ok(one.dvx < -0.05 && rear.dvx < -0.05);
  assert.ok(Math.abs(one.dvx - rear.dvx) < 1e-6);
});

test('low-speed grass yaws far less than a fast excursion', () => {
  const args = (vx) => ({
    contacts: [hit({ surface: 'grass', vx, vz: 0, axle: 'front', px: 1.25, pz: 0.76 })],
    forward,
    right,
    origin,
    dt: 0.05,
  });
  const slow = surfaceContactImpulse(args(4));
  const fast = surfaceContactImpulse(args(24));
  assert.ok(Math.abs(fast.dyaw) > Math.abs(slow.dyaw) * 8, `${slow.dyaw} vs ${fast.dyaw}`);
  assert.ok(Math.abs(slow.dyaw) < 0.02);
});
