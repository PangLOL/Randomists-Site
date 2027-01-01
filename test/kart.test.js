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

test('the old pit colours stay available as personal kart paints', () => {
  assert.equal(KART_PADDOCK.length, 3);
  assert.deepEqual(KART_PADDOCK.map((spot) => spot.id), ['kart-red', 'kart-yellow', 'kart-blue']);
});

test('kart graphics map onto the body panels only', () => {
  const source = fs.readFileSync(new URL('../src/kart.js', import.meta.url), 'utf8');
  assert.match(source, /export function paintKart/);
  assert.match(source, /kind === 'body' \|\| node.material\?\.name === BODY_MATERIAL/);
  assert.match(source, /material.map = texture/);
  assert.match(source, /body_sheet_front/);
  assert.match(source, /body_sheet_side/);
  assert.match(source, /body_sheet_rare/);
  assert.match(source, /kartPaintMask/);
  assert.match(source, /bakeMirroredSide/);
  assert.match(source, /isLiveryPanel/);
  assert.match(source, /WenQuanYi Micro Hei/);
  assert.match(source, /ctx.rotate\(spot.angle\)/);
  assert.match(source, /measureText\(number\)/);
  assert.match(source, /islandBand/);
  assert.match(source, /stampKartNumber/);
  assert.match(source, /kartNumberPlate/);
  assert.match(source, /kartNumberInvert/);
  assert.match(source, /style\.plate/);
  assert.match(source, /rear-licence-plate/);
  assert.match(source, /REAR_PLATE_LAYER/);
  assert.match(source, /drawRearLicencePlate/);
  assert.match(source, /measureRearPlate/);
  assert.match(source, /rearPlateLayout/);
  assert.match(source, /part !== 'rear'/);
  assert.match(source, /projectRearUvs/);
  assert.match(source, /projectSideUvs/);
  assert.match(source, /KART_PAINT_SIZE = 320/);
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
