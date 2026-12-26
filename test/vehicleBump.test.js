import assert from 'node:assert/strict';
import test from 'node:test';
import { bounceVehicles, vehicleBumpRadius } from '../shared/vehicleBump.js';

test('vehicles that are apart do not bounce', () => {
  const result = bounceVehicles(
    { x: 0, z: 0, vx: 8, vz: 0, radius: 0.85 },
    [{ x: 6, z: 0, vx: 1, vz: 0, radius: 0.85 }],
  );
  assert.equal(result.hit, false);
  assert.equal(result.vx, 8);
});

test('the faster vehicle keeps more of its motion than the slower one', () => {
  const fast = bounceVehicles(
    { x: 0, z: 0, vx: 10, vz: 0, radius: 0.85 },
    [{ x: 1.2, z: 0, vx: 2, vz: 0, radius: 0.85 }],
  );
  const slow = bounceVehicles(
    { x: 1.2, z: 0, vx: 2, vz: 0, radius: 0.85 },
    [{ x: 0, z: 0, vx: 10, vz: 0, radius: 0.85 }],
  );
  assert.equal(fast.hit, true);
  assert.equal(slow.hit, true);
  const fastKept = Math.hypot(fast.vx, fast.vz);
  const slowKept = Math.hypot(slow.vx - 2, slow.vz);
  assert.ok(Math.abs(fast.vx - 10) < Math.abs(slow.vx - 2));
  assert.ok(fastKept > 7);
  assert.ok(slow.vx > 2);
  assert.ok(slowKept > 1);
});

test('bounce follows relative velocity in any direction', () => {
  const result = bounceVehicles(
    { x: 0, z: 0, vx: 1, vz: 1, radius: 0.85 },
    [{ x: 0.9, z: 0.9, vx: -5, vz: -5, radius: 0.85 }],
  );
  assert.equal(result.hit, true);
  // Local is closing on the other along +X+Z, so the bounce pushes local back.
  assert.ok(result.vx < 1);
  assert.ok(result.vz < 1);
  assert.ok(Math.hypot(result.vx - 1, result.vz - 1) > 0.4);
});

test('every colliding vehicle contributes to the bounce', () => {
  const one = bounceVehicles(
    { x: 0, z: 0, vx: 1, vz: 0, radius: 0.85 },
    [{ x: 1.1, z: 0, vx: 4, vz: 0, radius: 0.85 }],
  );
  const two = bounceVehicles(
    { x: 0, z: 0, vx: 1, vz: 0, radius: 0.85 },
    [
      { x: 1.1, z: 0, vx: 4, vz: 0, radius: 0.85 },
      { x: 0, z: 1.1, vx: 0, vz: 4, radius: 0.85 },
    ],
  );
  assert.equal(two.hit, true);
  assert.ok(Math.hypot(two.vx - 1, two.vz) > Math.hypot(one.vx - 1, one.vz));
});

test('kart and garage car use their own bump radii', () => {
  assert.equal(vehicleBumpRadius('kart'), 0.85);
  assert.equal(vehicleBumpRadius('car'), 1.6);
  assert.equal(vehicleBumpRadius(''), 0);
});
