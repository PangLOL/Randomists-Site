import test from 'node:test';
import assert from 'node:assert/strict';
import { START_LINE } from '../src/startLine.js';
import { MIN_LAP_TRAVEL_M, createLapTimer, startLineCrossing } from '../src/lapTiming.js';

const midZ = (START_LINE.z0 + START_LINE.z1) / 2;

test('a forward crossing of the painted line is detected', () => {
  const hit = startLineCrossing({ x: START_LINE.x + 2, z: midZ }, { x: START_LINE.x - 2, z: midZ });
  assert.ok(hit);
  assert.equal(hit.forward, true);
});

test('a reverse crossing is detected and marked not forward', () => {
  const hit = startLineCrossing({ x: START_LINE.x - 2, z: midZ }, { x: START_LINE.x + 2, z: midZ });
  assert.ok(hit);
  assert.equal(hit.forward, false);
});

test('crossing beside the painted line is ignored', () => {
  const hit = startLineCrossing(
    { x: START_LINE.x + 2, z: START_LINE.z0 - 3 },
    { x: START_LINE.x - 2, z: START_LINE.z0 - 3 },
  );
  assert.equal(hit, null);
});

test('the first forward kart crossing starts the lap and is not a finish', () => {
  const timer = createLapTimer({ minTravelM: 20 });
  timer.update({ x: START_LINE.x + 3, z: midZ, karting: true, now: 0 });
  const start = timer.update({ x: START_LINE.x - 3, z: midZ, karting: true, now: 1000 });
  assert.equal(start.event, 'start');
  assert.equal(start.running, true);
  assert.equal(start.lapCount, 0);
});

test('walking across the line does not start a lap', () => {
  const timer = createLapTimer({ minTravelM: 20 });
  timer.update({ x: START_LINE.x + 3, z: midZ, karting: false, now: 0 });
  const walk = timer.update({ x: START_LINE.x - 3, z: midZ, karting: false, now: 400 });
  assert.equal(walk.event, 'ignored');
  assert.equal(walk.running, false);
});

test('reversing back over the line does not finish a lap', () => {
  const timer = createLapTimer({ minTravelM: 20 });
  timer.update({ x: START_LINE.x + 3, z: midZ, karting: true, now: 0 });
  timer.update({ x: START_LINE.x - 3, z: midZ, karting: true, now: 500 });
  const reverse = timer.update({ x: START_LINE.x + 3, z: midZ, karting: true, now: 900 });
  assert.equal(reverse.event, 'reverse');
  assert.equal(reverse.lapCount, 0);
  assert.equal(reverse.running, true);
});

test('a short hop back across the line is not a lap', () => {
  const timer = createLapTimer({ minTravelM: MIN_LAP_TRAVEL_M });
  timer.update({ x: START_LINE.x + 3, z: midZ, karting: true, now: 0 });
  timer.update({ x: START_LINE.x - 3, z: midZ, karting: true, now: 400 });
  timer.update({ x: START_LINE.x - 8, z: midZ, karting: true, now: 800 });
  timer.update({ x: START_LINE.x + 3, z: midZ, karting: true, now: 1200 });
  const again = timer.update({ x: START_LINE.x - 3, z: midZ, karting: true, now: 1600 });
  assert.equal(again.event, 'short');
  assert.equal(again.lapCount, 0);
});

test('a full lap of travel then a forward crossing records the lap', () => {
  const timer = createLapTimer({ minTravelM: 20 });
  timer.update({ x: 170, z: midZ, karting: true, now: 0 });
  const start = timer.update({ x: 165, z: midZ, karting: true, now: 1000 });
  assert.equal(start.event, 'start');
  timer.update({ x: 140, z: midZ, karting: true, now: 2000 });
  timer.update({ x: 140, z: midZ + 30, karting: true, now: 3000 });
  timer.update({ x: 170, z: midZ, karting: true, now: 4000 });
  const recorded = timer.update({ x: 165, z: midZ, karting: true, now: 45000 });
  assert.equal(recorded.event, 'lap');
  assert.equal(recorded.lapCount, 1);
  assert.equal(recorded.lapMs, 44000);
});
