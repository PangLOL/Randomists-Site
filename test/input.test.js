import test from 'node:test';
import assert from 'node:assert/strict';
import { KART_THROTTLE_LIGHT, throttleFromFader } from '../src/input.js';

test('the throttle fader maps the top to full and the bottom to a light press', () => {
  assert.equal(throttleFromFader(1), 1);
  assert.equal(throttleFromFader(0), KART_THROTTLE_LIGHT);
  assert.ok(throttleFromFader(0.5) > KART_THROTTLE_LIGHT);
  assert.ok(throttleFromFader(0.5) < 1);
  assert.equal(throttleFromFader(-1), KART_THROTTLE_LIGHT);
  assert.equal(throttleFromFader(2), 1);
});
