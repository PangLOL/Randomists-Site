import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAP_PLAYER_NAME_KEY,
  PLAYER_NAME_KEY,
  readPlayerName,
  savePlayerName,
} from '../src/playerName.js';

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    data,
  };
}

test('a saved name is a plain trimmed string on both keys', () => {
  const storage = memoryStorage();
  const saved = savePlayerName('  Ada   Lovelace  ', storage);
  assert.equal(saved.ok, true);
  assert.equal(saved.name, 'Ada Lovelace');
  assert.equal(storage.data[PLAYER_NAME_KEY], 'Ada Lovelace');
  assert.equal(storage.data[LAP_PLAYER_NAME_KEY], 'Ada Lovelace');
  assert.equal(readPlayerName(storage), 'Ada Lovelace');
});

test('an empty name is rejected and nothing is stored', () => {
  const storage = memoryStorage();
  const saved = savePlayerName('   ', storage);
  assert.equal(saved.ok, false);
  assert.equal(storage.data[PLAYER_NAME_KEY], undefined);
  assert.equal(readPlayerName(storage), '');
});

test('a name already stored for lap records is shown again', () => {
  const storage = memoryStorage({
    [LAP_PLAYER_NAME_KEY]: '{"name":"Pang"}',
  });
  assert.equal(readPlayerName(storage), 'Pang');
});
