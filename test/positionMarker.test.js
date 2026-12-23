import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACE_MARKS, clampPosition, placeLabel } from '../src/positionMarker.js';

test('five starting positions map to trophy cups and place text', () => {
  assert.equal(PLACE_MARKS[1].kind, 'trophy');
  assert.equal(PLACE_MARKS[1].metal, 'gold');
  assert.equal(PLACE_MARKS[2].metal, 'silver');
  assert.equal(PLACE_MARKS[3].metal, 'bronze');
  assert.equal(PLACE_MARKS[4].text, '4TH');
  assert.equal(PLACE_MARKS[5].text, '5TH');
  assert.equal(placeLabel(1), '1st');
  assert.equal(clampPosition(3), 3);
  assert.equal(clampPosition(0), null);
  assert.equal(clampPosition(6), null);
});
