import test from 'node:test';
import assert from 'node:assert/strict';
import { PLACE_MARKS, clampPosition, placeLabel } from '../src/positionMarker.js';

test('top-ten places map to trophy cups and floating place text', () => {
  assert.equal(PLACE_MARKS[1].kind, 'trophy');
  assert.equal(PLACE_MARKS[1].metal, 'gold');
  assert.equal(PLACE_MARKS[2].metal, 'silver');
  assert.equal(PLACE_MARKS[3].metal, 'bronze');
  assert.equal(PLACE_MARKS[4].text, '4TH');
  assert.equal(PLACE_MARKS[5].text, '5TH');
  assert.equal(PLACE_MARKS[6].text, '6TH');
  assert.equal(PLACE_MARKS[10].text, '10TH');
  assert.equal(placeLabel(1), '1st');
  assert.equal(placeLabel(10), '10th');
  assert.equal(clampPosition(3), 3);
  assert.equal(clampPosition(10), 10);
  assert.equal(clampPosition(0), null);
  assert.equal(clampPosition(11), null);
});
