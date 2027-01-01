import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DOOR_WIDTH,
  SLIDERS,
  STORAGE_KEY,
  applyPatch,
  bodyWidth,
  canonicalConfig,
  collisionRadius,
  configHash,
  defaultConfig,
  diffConfig,
  exportConfig,
  fitsDoor,
  normalizeConfig,
  normalizeKartNumber,
} from '../shared/avatarConfig.js';

test('default height stays 1.75 m and the storage key is stable', () => {
  assert.equal(STORAGE_KEY, 'randomists.avatar.v1');
  assert.equal(defaultConfig().sliders.height, 1.75);
  assert.equal(defaultConfig().hat, 'none');
  assert.equal(defaultConfig().paint, '');
  assert.equal(defaultConfig().kartColor, '#2f6fe0');
  assert.equal(defaultConfig().kartPaint, '');
  assert.equal(defaultConfig().kartPaintFront, '');
  assert.equal(defaultConfig().kartPaintSide, '');
  assert.equal(defaultConfig().kartPaintRear, '');
  assert.equal(defaultConfig().kartNumberOn, false);
  assert.equal(defaultConfig().kartNumber, '');
  assert.equal(defaultConfig().kartNumberPlate, false);
  assert.equal(defaultConfig().kartNumberInvert, false);
});

test('kart overlay text keeps ASCII and Chinese, and stops at 3 characters', () => {
  assert.equal(normalizeKartNumber('A7车extra'), 'A7车');
  assert.equal(normalizeKartNumber('#!9'), '#!9');
  assert.equal(normalizeKartNumber('赛车手X'), '赛车手');
  assert.equal(normalizeConfig({ kartNumber: 'Go!', kartNumberOn: true }).kartNumber, 'Go!');
  assert.equal(normalizeConfig({ kartNumberOn: true }).kartNumberOn, true);
  assert.equal(normalizeConfig({ kartNumberPlate: true }).kartNumberPlate, true);
  assert.equal(normalizeConfig({ kartNumberInvert: true }).kartNumberInvert, true);
  assert.equal(normalizeConfig({ kartNumberPlate: 'yes' }).kartNumberPlate, false);
});

test('every slider extreme still fits a 0.78 m door', () => {
  const config = defaultConfig();
  for (const key of Object.keys(SLIDERS)) config.sliders[key] = SLIDERS[key].max;
  assert.ok(bodyWidth(config) < DOOR_WIDTH);
  assert.ok(collisionRadius(config) * 2 < DOOR_WIDTH);
  assert.equal(fitsDoor(config), true);
  assert.equal(DOOR_WIDTH, 0.78);
});

test('girth at the default keeps the 0.28 m body radius', () => {
  assert.equal(collisionRadius(defaultConfig()), 0.28);
  assert.equal(bodyWidth(defaultConfig()), 0.7);
});

test('hash tracks the full config and ignores key order', async () => {
  const painted = defaultConfig();
  painted.paint = 'data:image/png;base64,aaaa';
  painted.hat = 'cap';
  const again = JSON.parse(canonicalConfig(painted));
  assert.equal(await configHash(painted), await configHash(again));
  const other = defaultConfig();
  other.paint = 'data:image/png;base64,bbbb';
  assert.notEqual(await configHash(painted), await configHash(other));
});

test('deltas carry only changed fields, including paint when it changes', () => {
  const before = defaultConfig();
  const height = normalizeConfig(before);
  height.sliders.height = 1.8;
  const heightPatch = diffConfig(before, height);
  assert.deepEqual(heightPatch, { sliders: { height: 1.8 } });
  assert.equal(heightPatch.paint, undefined);

  const painted = normalizeConfig(before);
  painted.paint = 'data:image/webp;base64,cccc';
  painted.hat = 'bow';
  painted.kartColor = '#e23b2f';
  painted.kartPaint = 'data:image/png;base64,kart';
  painted.kartPaintFront = 'data:image/png;base64,front';
  painted.kartPaintSide = 'data:image/png;base64,side';
  painted.kartPaintRear = 'data:image/png;base64,rear';
  painted.kartNumberOn = true;
  painted.kartNumber = 'A7车';
  painted.kartNumberPlate = true;
  painted.kartNumberInvert = true;
  const patch = diffConfig(before, painted);
  assert.equal(patch.paint, painted.paint);
  assert.equal(patch.hat, 'bow');
  assert.equal(patch.kartColor, '#e23b2f');
  assert.equal(patch.kartPaint, painted.kartPaint);
  assert.equal(patch.kartPaintFront, painted.kartPaintFront);
  assert.equal(patch.kartPaintSide, painted.kartPaintSide);
  assert.equal(patch.kartPaintRear, painted.kartPaintRear);
  assert.equal(patch.kartNumberOn, true);
  assert.equal(patch.kartNumber, 'A7车');
  assert.equal(patch.kartNumberPlate, true);
  assert.equal(patch.kartNumberInvert, true);
  assert.equal(patch.sliders, undefined);
  assert.deepEqual(applyPatch(before, patch), normalizeConfig(painted));
});

test('a bad hash leaves the stored config untouched', async () => {
  const before = defaultConfig();
  const next = applyPatch(before, { hat: 'crown', paint: 'data:image/png;base64,zzzz' });
  assert.equal(await configHash(next), await configHash(applyPatch(before, diffConfig(before, next))));
  const rejected = applyPatch(before, { hat: 'not-a-hat', sliders: { girth: 9 } });
  assert.equal(rejected.hat, 'none');
  assert.equal(rejected.sliders.girth, SLIDERS.girth.max);
});

test('backup JSON is the character config without the prompt flag', () => {
  const stored = { ...defaultConfig(), backupDismissed: true, hat: 'beanie' };
  const exported = exportConfig(stored);
  assert.equal(exported.backupDismissed, undefined);
  assert.equal(exported.hat, 'beanie');
  assert.equal(normalizeConfig(exported).hat, 'beanie');
});
