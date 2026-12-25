import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatStoredPlayerName,
  insertLap,
  lapEarnsPlace,
  parseStoredPlayerName,
  PLAYER_NAME_KEY,
  rankForTime,
  sanitizeName,
} from '../shared/leaderboard.js';

test('the shared player-name key stores a JSON name object', () => {
  assert.equal(PLAYER_NAME_KEY, 'randomists.player.name');
  assert.equal(formatStoredPlayerName('  Pang  '), '{"name":"Pang"}');
  assert.equal(parseStoredPlayerName('{"name":"Pang"}'), 'Pang');
  assert.equal(parseStoredPlayerName('Pang'), 'Pang');
  assert.equal(parseStoredPlayerName(''), '');
  assert.equal(parseStoredPlayerName('{"name":""}'), '');
});

test('empty names are rejected and long names are capped', () => {
  assert.equal(sanitizeName('').ok, false);
  assert.equal(sanitizeName('   ').ok, false);
  assert.equal(sanitizeName('abcdefghijklmnopq').ok, false);
  assert.equal(sanitizeName('Pang').name, 'Pang');
});

test('a faster lap replaces the same name and ranks the board', () => {
  let board = [];
  const first = insertLap(board, { name: 'Pang', timeMs: 62000, at: 1, id: 'a' });
  assert.equal(first.ok, true);
  assert.equal(first.rank, 1);
  board = first.entries;
  const slower = insertLap(board, { name: 'Pang', timeMs: 64000, at: 2, id: 'b' });
  assert.equal(slower.ok, false);
  const faster = insertLap(board, { name: 'Pang', timeMs: 58000, at: 3, id: 'c' });
  assert.equal(faster.ok, true);
  assert.equal(faster.entries.length, 1);
  assert.equal(faster.entries[0].timeMs, 58000);
  const other = insertLap(faster.entries, { name: 'Leung', timeMs: 60000, at: 4, id: 'd' });
  assert.equal(other.rank, 2);
  assert.equal(rankForTime(other.entries, 50000), 1);
  assert.equal(lapEarnsPlace(other.entries, 'Pang', 57000), true);
  assert.equal(lapEarnsPlace(other.entries, 'Pang', 59000), false);
});

test('an eleventh slower time does not enter a full board', () => {
  let board = [];
  for (let i = 0; i < 10; i += 1) {
    board = insertLap(board, { name: `P${i}`, timeMs: 50000 + i * 1000, at: i, id: `id${i}` }).entries;
  }
  assert.equal(board.length, 10);
  assert.equal(rankForTime(board, 70000), null);
  const miss = insertLap(board, { name: 'Late', timeMs: 70000, at: 20, id: 'late' });
  assert.equal(miss.ok, false);
});
