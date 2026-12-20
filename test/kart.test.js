import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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

test('three karts sit in a staggered grid on the pit asphalt, noses toward -X', () => {
  assert.equal(KART_PADDOCK.length, 3);
  const [red, yellow, blue] = KART_PADDOCK;
  assert.deepEqual(KART_PADDOCK.map((spot) => spot.id), ['kart-red', 'kart-yellow', 'kart-blue']);
  assert.equal(red.x, 204.3);
  assert.equal(yellow.x, 207.5);
  assert.equal(blue.x, 210.7);
  assert.ok(red.x < yellow.x && yellow.x < blue.x);
  assert.equal(red.z, blue.z);
  assert.ok(red.z > yellow.z);
  for (const spot of KART_PADDOCK) {
    assert.equal(spot.yaw, Math.PI / 2);
    assert.ok(spot.z + 0.58 < 177.1, spot.z);
    assert.ok(spot.z - 0.58 > 172.66, spot.z);
  }
});

test('the steering column keeps the wheel scale that cancels its mesh scale', () => {
  const source = fs.readFileSync(new URL('../src/kart.js', import.meta.url), 'utf8');
  assert.match(source, /wheel\.parent\.attach\(column\)/);
  assert.doesNotMatch(source, /wheel\.parent\.add\(column\)/);
});

test('the runtime go-kart mesh is the compressed ROY model', () => {
  const source = fs.statSync(new URL('../source/go-kart.glb', import.meta.url));
  const runtime = fs.statSync(new URL('../public/assets/karts/go-kart.glb', import.meta.url));
  assert.equal(source.size, 2556312);
  assert.ok(runtime.size < source.size / 2);
  assert.ok(runtime.size > 100000);
});
