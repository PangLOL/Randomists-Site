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

test('three karts sit in a staggered grid on the pit grass, noses toward -X', () => {
  assert.equal(KART_PADDOCK.length, 3);
  const [red, yellow, blue] = KART_PADDOCK;
  assert.deepEqual(KART_PADDOCK.map((spot) => spot.id), ['kart-red', 'kart-yellow', 'kart-blue']);
  assert.ok(red.x < yellow.x && yellow.x < blue.x);
  assert.equal(red.z, blue.z);
  assert.ok(red.z > yellow.z);
  for (const spot of KART_PADDOCK) {
    assert.equal(spot.yaw, Math.PI / 2);
    assert.ok(spot.z - 0.56 > 177.13, spot.z);
    assert.ok(spot.z + 0.56 < 182.66, spot.z);
    assert.ok(spot.z - 0.56 > 172.66, spot.z);
  }
});
