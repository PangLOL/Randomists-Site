import test from 'node:test';
import assert from 'node:assert/strict';
import { BUILD_BY_ID } from '../src/car.js';
import { CAR_HANDLING, KART_HANDLING, KART_PADDOCK } from '../src/kart.js';

test('the go-kart is quicker to turn and slower on top speed than the coupe', () => {
  const street = BUILD_BY_ID.street;
  const grip = street.stats.grip / 100;
  const carSteer = CAR_HANDLING.steerBase + grip;
  assert.ok(KART_HANDLING.steer > carSteer);
  assert.ok(KART_HANDLING.accel > CAR_HANDLING.accel);
  assert.ok(KART_HANDLING.mass < CAR_HANDLING.mass);
  assert.ok(KART_HANDLING.topSpeed < 30);
  assert.ok(KART_HANDLING.wheelBase < CAR_HANDLING.wheelBase);
});

test('three karts sit in the pit lane in front of the garages', () => {
  assert.equal(KART_PADDOCK.length, 3);
  for (const spot of KART_PADDOCK) {
    assert.ok(spot.x > 150 && spot.x < 340, spot.x);
    assert.ok(spot.z > 283 && spot.z < 286, spot.z);
    assert.equal(spot.yaw, -Math.PI / 2);
  }
  const ids = KART_PADDOCK.map((spot) => spot.id);
  assert.deepEqual(ids, ['kart-red', 'kart-yellow', 'kart-blue']);
});
