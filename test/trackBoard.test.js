import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_BOARD } from '../src/trackBoard.js';
import { START_LINE } from '../src/startLine.js';

test('the physical leaderboard sits on the approved grass spot, not the start line', () => {
  assert.equal(TRACK_BOARD.x, 204.8);
  assert.equal(TRACK_BOARD.z, 254.5);
  assert.equal(TRACK_BOARD.axisDeg, 14.7);
  assert.ok(Math.hypot(TRACK_BOARD.x - START_LINE.x, TRACK_BOARD.z - START_LINE.z0) > 40);
  assert.ok(TRACK_BOARD.z > 240 && TRACK_BOARD.z < 270);
  assert.ok(TRACK_BOARD.x > 190 && TRACK_BOARD.x < 220);
});
