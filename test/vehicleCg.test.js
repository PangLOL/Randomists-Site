import test from 'node:test';
import assert from 'node:assert/strict';
import { CAR_CG, KART_CG, createVehicleCg, frontGripFromCg, rearAxleLateralGrip, stepVehicleCg } from '../src/vehicleCg.js';
import { KART_TIRE_GRIP } from '../src/kart.js';

test('throttle moves the CG rearward and braking moves it forward', () => {
  const throttle = createVehicleCg(KART_CG);
  stepVehicleCg(throttle, {
    speed: 18,
    prevSpeed: 17.6,
    yawRate: 0,
    throttle: 1,
    braking: false,
    coasting: false,
    speedShift: 1,
    dt: 1 / 60,
  }, KART_CG);
  const brake = createVehicleCg(KART_CG);
  stepVehicleCg(brake, {
    speed: 16,
    prevSpeed: 18,
    yawRate: 0,
    throttle: 0,
    braking: true,
    coasting: false,
    speedShift: 1,
    dt: 1 / 60,
  }, KART_CG);
  assert.ok(throttle.long < 0, `throttle long ${throttle.long}`);
  assert.ok(brake.long > 0, `brake long ${brake.long}`);
  assert.ok(throttle.frontLoad < brake.frontLoad);
});

test('cornering moves the CG toward the outside wheels', () => {
  const leftTurn = createVehicleCg(KART_CG);
  stepVehicleCg(leftTurn, {
    speed: 16,
    prevSpeed: 16,
    yawRate: 1.4,
    throttle: 0.4,
    braking: false,
    coasting: false,
    speedShift: 0.5,
    dt: 1 / 60,
  }, KART_CG);
  const rightTurn = createVehicleCg(KART_CG);
  stepVehicleCg(rightTurn, {
    speed: 16,
    prevSpeed: 16,
    yawRate: -1.4,
    throttle: 0.4,
    braking: false,
    coasting: false,
    speedShift: 0.5,
    dt: 1 / 60,
  }, KART_CG);
  // Drive yaw rises in a left turn, so the CG moves to the right-hand wheels.
  assert.ok(leftTurn.lat > 0.04, `left lat ${leftTurn.lat}`);
  assert.ok(rightTurn.lat < -0.04, `right lat ${rightTurn.lat}`);
  assert.ok(leftTurn.wheels.frontRight > leftTurn.wheels.frontLeft);
  assert.ok(rightTurn.wheels.frontLeft > rightTurn.wheels.frontRight);
});

test('braking unloads the rear tires and lowers rear lateral grip', () => {
  const rest = createVehicleCg(KART_CG);
  const brake = createVehicleCg(KART_CG);
  stepVehicleCg(brake, {
    speed: 14,
    prevSpeed: 16,
    yawRate: -1.2,
    throttle: 0,
    braking: true,
    coasting: false,
    speedShift: 0,
    dt: 1 / 60,
  }, KART_CG);
  assert.ok(brake.long > 0.2);
  assert.ok(Math.abs(brake.lat) > 0.04);
  assert.ok(rearAxleLateralGrip(brake, KART_TIRE_GRIP) < rearAxleLateralGrip(rest, KART_TIRE_GRIP));
});

test('front grip follows CG load and the front tire values', () => {
  const cg = createVehicleCg(KART_CG);
  stepVehicleCg(cg, {
    speed: 20,
    prevSpeed: 20,
    yawRate: 0,
    throttle: 1,
    braking: false,
    coasting: false,
    speedShift: 1,
    dt: 1 / 60,
  }, KART_CG);
  const rest = frontGripFromCg(createVehicleCg(KART_CG), KART_TIRE_GRIP);
  assert.ok(frontGripFromCg(cg, KART_TIRE_GRIP) < rest);
  const coupe = createVehicleCg(CAR_CG);
  stepVehicleCg(coupe, {
    speed: 20,
    prevSpeed: 19,
    yawRate: 0.8,
    throttle: 1,
    braking: false,
    coasting: false,
    speedShift: 1,
    dt: 1 / 60,
  }, CAR_CG);
  assert.ok(Number.isFinite(coupe.long) && Number.isFinite(coupe.lat));
});
