import assert from 'node:assert/strict';
import test from 'node:test';
import { configHash, defaultConfig } from '../shared/avatarConfig.js';
import { ROOM_LIMIT } from '../shared/protocol.js';
import { RoomSession, membersFromStored } from '../worker/roomSession.js';

async function person(id, overrides = {}) {
  const config = defaultConfig();
  Object.assign(config, overrides);
  if (overrides.sliders) config.sliders = { ...defaultConfig().sliders, ...overrides.sliders };
  const hash = await configHash(config);
  return { id, config, hash, pose: { x: 1, y: 0, z: 2, yaw: 0.4, speed: 0, sitting: false } };
}

test('a room starts at 16 and the 17th person stays out', async () => {
  assert.equal(ROOM_LIMIT, 16);
  const session = new RoomSession();
  for (let index = 0; index < ROOM_LIMIT; index += 1) {
    const member = await person(`player-${index}-ok`);
    assert.equal(session.join(member).ok, true);
  }
  const extra = await person('player-extra-nope');
  const refused = session.join(extra);
  assert.equal(refused.ok, false);
  assert.equal(refused.limit, 16);
  assert.equal(session.size(), 16);
});

test('join sends the full look once, and later pose ticks do not', async () => {
  const session = new RoomSession();
  const host = await person('host-player', { hat: 'crown', paint: 'data:image/png;base64,hostpaint', kartColor: '#e23b2f', kartPaint: 'data:image/png;base64,hostkart' });
  const guest = await person('guest-player', { hat: 'bow', paint: 'data:image/png;base64,guestpaint', kartPaint: 'data:image/png;base64,guestkart' });
  session.join(host);
  const joined = session.join(guest);
  assert.equal(joined.welcome.peers[0].config.paint, host.config.paint);
  assert.equal(joined.welcome.peers[0].config.hat, 'crown');
  assert.equal(joined.welcome.peers[0].config.kartColor, '#e23b2f');
  assert.equal(joined.welcome.peers[0].config.kartPaint, host.config.kartPaint);
  assert.equal(joined.joined.config.paint, guest.config.paint);
  assert.equal(joined.joined.config.hat, 'bow');
  assert.equal(joined.joined.config.kartPaint, guest.config.kartPaint);

  const pose = await session.handle(guest.id, {
    t: 'pose',
    x: 3,
    y: 0,
    z: 4,
    yaw: 1,
    speed: 2,
    sitting: false,
    hash: guest.hash,
    seq: 1,
    paint: guest.config.paint,
  });
  assert.equal(pose.broadcastExcept.t, 'pose');
  assert.equal(pose.broadcastExcept.hash, guest.hash);
  assert.equal(pose.broadcastExcept.paint, undefined);
  assert.equal(JSON.stringify(pose.broadcastExcept).includes('guestpaint'), false);
  assert.equal(pose.sendToSelf, undefined);
});

test('a slider change is a delta, and a mismatched hash asks for the config again', async () => {
  const session = new RoomSession();
  const host = await person('host-player');
  session.join(host);
  const next = structuredClone(host.config);
  next.sliders.height = 1.82;
  next.hat = 'cap';
  const patch = { sliders: { height: 1.82 }, hat: 'cap' };
  const hash = await configHash({ ...host.config, sliders: { ...host.config.sliders, height: 1.82 }, hat: 'cap' });
  const delta = await session.handle(host.id, { t: 'delta', patch, hash });
  assert.equal(delta.persist, true);
  assert.deepEqual(delta.broadcastExcept.patch, patch);
  assert.equal(delta.broadcastExcept.patch.paint, undefined);
  assert.equal(session.get(host.id).config.hat, 'cap');

  const stale = await session.handle('guest-missing', { t: 'need', id: host.id, hash });
  assert.equal(stale.error, 'Not in the room');

  const guest = await person('guest-player');
  session.join(guest);
  const fresh = await session.handle(guest.id, { t: 'need', id: host.id, hash });
  assert.equal(fresh.sendToSelf.config.hat, 'cap');
  assert.equal(fresh.sendToSelf.hash, hash);

  const behind = await session.handle(guest.id, { t: 'need', id: host.id, hash: '0123456789abcdef' });
  assert.equal(behind.sendToId, host.id);
  assert.equal(behind.message.t, 'need');

  const rejected = await session.handle(host.id, { t: 'delta', patch: { hat: 'bow' }, hash: '0123456789abcdef' });
  assert.equal(rejected.sendToSelf.t, 'need');
  assert.equal(session.get(host.id).config.hat, 'cap');

  const drifted = await session.handle(host.id, {
    t: 'pose',
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    speed: 0,
    sitting: false,
    hash: 'ffffeeeeffffeeee',
    seq: 2,
  });
  assert.equal(drifted.sendToSelf.t, 'need');
  assert.equal(drifted.broadcastExcept.hash, 'ffffeeeeffffeeee');
  assert.equal(drifted.broadcastExcept.paint, undefined);
});

test('a stored member without a live socket is not restored', () => {
  const rows = [
    { id: 'still-here', config: JSON.stringify(defaultConfig()), hash: 'abc', pose: '{"x":1,"y":0,"z":0,"yaw":0}' },
    { id: 'gone', config: JSON.stringify(defaultConfig()), hash: 'def', pose: null },
  ];
  const members = membersFromStored(rows, [{ id: 'still-here', pose: { x: 4, y: 1, z: 2, yaw: 0.2, speed: 1, sitting: false } }]);
  assert.equal(members.length, 1);
  assert.equal(members[0].id, 'still-here');
  assert.equal(members[0].pose.x, 4);
});
