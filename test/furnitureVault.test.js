import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { VAULT_MAX_BYTES, VAULT_MAX_TRIANGLES, vaultEntryError, vaultItems } from '../src/furnitureVault.js';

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
  assert.equal(item.stats.file_size_bytes, 1055024);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['foldable', 'dining', 'wood']);
  assert.equal(fs.statSync(GLB).size, item.stats.file_size_bytes);
});

test('shoe cabinet is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.name === 'shoe_cabinet');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.id, 'vault.shoe_cabinet');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/shoe_cabinet.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 9683);
  assert.equal(item.stats.file_size_bytes, 812040);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['shoe_cabinet', 'storage', 'living_room']);
  assert.equal(fs.statSync('public/assets/furniture/shoe_cabinet.glb').size, item.stats.file_size_bytes);
});

test('dining chair is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.dining_chair');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.name, 'dining_chair');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/dining_chair.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 4078);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['dining', 'chair', 'wood']);
  assert.equal(fs.statSync('public/assets/furniture/dining_chair.glb').size, 724284);
  assert.equal(item.stats.file_size_bytes, 724284);
});

test('tv cabinet is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.tv_cabinet');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.name, 'tv_cabinet');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/tv_cabinet.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 9766);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['tv', 'cabinet', 'living_room']);
  assert.equal(fs.statSync('public/assets/furniture/tv_cabinet.glb').size, 1162072);
  assert.equal(item.stats.file_size_bytes, 1162072);
});

test('a missing credit is rejected and an empty credit is kept', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.dining_table_foldable');
  assert.equal(vaultEntryError({ ...item, credit: '' }), null);
  const { credit, ...withoutCredit } = item;
  assert.equal(credit, '');
  assert.equal(vaultEntryError(withoutCredit), 'credit');
  assert.equal(vaultEntryError({ ...item, stats: { ...item.stats, triangle_count: VAULT_MAX_TRIANGLES + 1 } }), 'triangle_count');
  assert.equal(vaultEntryError({ ...item, stats: { ...item.stats, file_size_bytes: VAULT_MAX_BYTES + 1 } }), 'file_size_bytes');
});

test('coat closet is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.coat_closet');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.name, 'coat_closet');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/coat_closet.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 7109);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['coat_closet', 'storage', 'living_room']);
  assert.equal(fs.statSync('public/assets/furniture/coat_closet.glb').size, 846756);
  assert.equal(item.stats.file_size_bytes, 846756);
});

test('wood living desk is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.desk_wood_living');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.mesh.glb_path, 'assets/furniture/desk_wood_living.glb');
  assert.equal(item.stats.triangle_count, 1732);
  assert.equal(item.stats.file_size_bytes, 518440);
  assert.equal(item.credit, '');
  assert.equal(fs.statSync('public/assets/furniture/desk_wood_living.glb').size, 518440);
});

test('pink bedroom desk is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.desk_pink_bedroom');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.mesh.glb_path, 'assets/furniture/desk_pink_bedroom.glb');
  assert.equal(item.stats.triangle_count, 1806);
  assert.equal(item.stats.file_size_bytes, 326196);
  assert.equal(item.credit, '');
  assert.equal(fs.statSync('public/assets/furniture/desk_pink_bedroom.glb').size, 326196);
});

test('sofa is a valid vault entry with empty credit', () => {
  const vault = JSON.parse(fs.readFileSync('public/assets/furniture/vault.json', 'utf8'));
  const item = vaultItems(vault).find((entry) => entry.id === 'vault.sofa');
  assert.ok(item);
  assert.equal(vaultEntryError(item), null);
  assert.equal(item.name, 'sofa');
  assert.equal(item.source, 'vault_glb');
  assert.equal(item.mesh.glb_path, 'assets/furniture/sofa.glb');
  assert.deepEqual(item.transform, {
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1, 1, 1],
  });
  assert.equal(item.material_id, 'embedded');
  assert.equal(item.stats.triangle_count, 33054);
  assert.equal(item.license, 'original');
  assert.equal(item.credit, '');
  assert.deepEqual(item.tags, ['sofa', 'seating', 'living_room']);
  assert.equal(fs.statSync('public/assets/furniture/sofa.glb').size, 2197472);
  assert.equal(item.stats.file_size_bytes, 2197472);
});
