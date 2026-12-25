import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadProgress, trackableUrl, UNFINISHED_CAP } from '../src/loadProgress.js';

test('started work advances the bar before the file finishes', () => {
  const progress = createLoadProgress();
  progress.ensure('/cad.glb', 1000);
  progress.ensure('/kart.glb', 1000);
  assert.equal(progress.percent(), 0);
  progress.start('/cad.glb', 1000);
  const afterStart = progress.percent();
  assert.ok(afterStart > 0, `started load should leave 0%, got ${afterStart}`);
  assert.ok(afterStart <= UNFINISHED_CAP);
  progress.update('/cad.glb', 500, 1000);
  const halfway = progress.percent();
  assert.ok(halfway > afterStart, `in-flight bytes should keep moving, ${afterStart} -> ${halfway}`);
  progress.complete('/cad.glb', 1000);
  assert.ok(progress.percent() > halfway);
  assert.ok(progress.percent() <= UNFINISHED_CAP);
});

test('the bar never exceeds 99% until loading is marked finished', () => {
  const progress = createLoadProgress();
  progress.complete('/a', 100);
  progress.complete('/b', 100);
  progress.start('/c', 100);
  progress.update('/c', 99, 100);
  assert.equal(progress.percent(), UNFINISHED_CAP);
  progress.complete('/c', 100);
  assert.equal(progress.percent(), UNFINISHED_CAP);
  progress.markFinished();
  assert.equal(progress.percent(), 100);
});

test('displayed progress never goes backwards when the total grows', () => {
  const progress = createLoadProgress();
  progress.complete('/small', 100);
  const first = progress.percent();
  progress.ensure('/huge.glb', 100000);
  progress.start('/huge.glb', 100000);
  const second = progress.percent();
  assert.ok(second >= first, `${second} < ${first}`);
});

test('seeded large files keep early progress from racing to 99%', () => {
  const progress = createLoadProgress();
  progress.seed([
    ['/logo.jpg', 100],
    ['/cad.glb', 9900],
  ]);
  progress.complete('/logo.jpg', 100);
  assert.ok(progress.percent() < 20, `logo alone should stay small, got ${progress.percent()}`);
  progress.start('/cad.glb', 9900);
  progress.update('/cad.glb', 4950, 9900);
  assert.ok(progress.percent() > 40);
  assert.ok(progress.percent() <= UNFINISHED_CAP);
});

test('trackableUrl keeps site assets and drops telemetry', () => {
  assert.equal(trackableUrl('/assets/karts/go-kart.glb'), '/assets/karts/go-kart.glb');
  assert.equal(trackableUrl('https://randomists.com/assets/shajing/shajing-cad-no-curbs.glb'), '/assets/shajing/shajing-cad-no-curbs.glb');
  assert.equal(trackableUrl('/cdn-cgi/rum'), null);
  assert.equal(trackableUrl('blob:https://randomists.com/abc'), null);
});
