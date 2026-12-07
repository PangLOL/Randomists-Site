import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { vaultEntryError, vaultItems } from '../src/furnitureVault.js';

const GLB = 'public/assets/furniture/dining_table_foldable.glb';

test('foldable dining table is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const items = vaultItems(vault);
  const item = items.find((entry) => entry.name === 'dining_table_foldable');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.id, 'vault.dining_table_foldable');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/dining_table_foldable.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 760);
  assert.equal(item.stats.file_size_bytes, 1054884);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['foldable', 'dining', 'wood']);
  assert.equal(fs.statSync(GLB).size, item.stats.file_size_bytes);
});

test('a missing credit is rejected and an empty credit is kept', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.dining_table_foldable');
  assert.equal(vaultEntryError({ ...item, credit: '' }), null);
  const { credit, ...withoutCredit } = item;
  assert.equal(credit, '');
  assert.equal(vaultEntryError(withoutCredit), 'credit');
  assert.equal(vaultEntryError({ ...item, stats: { ...item.stats, triangle_count: 10001 } }), 'triangle_count');
  assert.equal(vaultEntryError({ ...item, stats: { ...item.stats, file_size_bytes: 2000001 } }), 'file_size_bytes');
});
