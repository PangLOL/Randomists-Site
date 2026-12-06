import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isRoomLookup,
  joinDecision,
  panelBoxAboveKeyboard,
  roomServerBase,
} from '../shared/protocol.js';

const PAGES = 'https://cursor-multiplayer-preview-f.randomists-site.pages.dev';
const WORKER = 'https://randomists-multiplayer-preview.randomist.workers.dev';

const liveRoom = { created: true, members: 1, limit: 16, code: 'TAUQ' };

test('the Pages HTML answer is not a room, so join does not open a socket', () => {
  assert.equal(isRoomLookup(null), false);
  assert.equal(isRoomLookup('<!DOCTYPE html><html></html>'), false);
  assert.equal(isRoomLookup({}), false);
  const decision = joinDecision(200, null);
  assert.equal(decision.connect, false);
  assert.match(decision.message, /not the room server/);
});

test('a real worker lookup for TAUQ may connect, and a missing room may not', () => {
  assert.equal(isRoomLookup(liveRoom), true);
  assert.equal(joinDecision(200, liveRoom).connect, true);
  assert.equal(joinDecision(404, { error: 'No such room', code: 'TAUQ' }).connect, false);
  assert.match(joinDecision(404, { error: 'No such room', code: 'TAUQ' }).message, /No room/);
  assert.equal(joinDecision(200, { created: true, members: 16, limit: 16, code: 'TAUQ' }).connect, false);
});

test('an empty origin does not use the Pages site as the room server', () => {
  assert.equal(roomServerBase({ configured: '', pageOrigin: PAGES, devSameOrigin: false }), '');
  assert.equal(roomServerBase({ configured: PAGES, pageOrigin: PAGES, devSameOrigin: false }), '');
  assert.equal(
    roomServerBase({ configured: WORKER, pageOrigin: PAGES, devSameOrigin: false }),
    WORKER,
  );
  assert.equal(roomServerBase({ configured: '', pageOrigin: 'http://127.0.0.1:5173', devSameOrigin: true }), 'http://127.0.0.1:5173');
});

test('the room panel stays above an open iOS keyboard', () => {
  const closed = panelBoxAboveKeyboard({
    layoutHeight: 844,
    visualHeight: 844,
    visualOffsetTop: 0,
  });
  assert.equal(closed, null);

  const open = panelBoxAboveKeyboard({
    layoutHeight: 844,
    visualHeight: 390,
    visualOffsetTop: 0,
  });
  assert.ok(open);
  assert.ok(open.top + open.height <= open.visibleBottom - 12);
  assert.equal(open.visibleBottom, 390);

  const shifted = panelBoxAboveKeyboard({
    layoutHeight: 844,
    visualHeight: 390,
    visualOffsetTop: 80,
  });
  assert.ok(shifted.top >= 80);
  assert.ok(shifted.bottom <= shifted.visibleBottom - 12);
});
