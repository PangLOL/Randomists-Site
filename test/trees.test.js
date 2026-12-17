import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAD_GRASS_HEX, CAD_GRASS_SRGB, cadToWorld } from '../src/shajingCad.js';
import { PLAZA_RADIUS, zoneAt } from '../src/layout.js';
import { addOutsideTrees } from '../src/shajingTrees.js';

test('the surround green is the CAD grass albedo', () => {
  assert.deepEqual(CAD_GRASS_SRGB, [122, 164, 115]);
  assert.equal(CAD_GRASS_HEX, '#7aa473');
});

test('trees stay off the asphalt and keep a stable count', () => {
  const root = new THREE.Group();
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 80),
    new THREE.MeshBasicMaterial(),
  );
  grass.name = 'cad_6';
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -3;
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(16, 40),
    new THREE.MeshBasicMaterial(),
  );
  asphalt.name = 'cad_11';
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.set(0, -2.9, 0);
  root.add(grass, asphalt);
  const first = addOutsideTrees(root);
  const again = new THREE.Group();
  const grass2 = grass.clone();
  grass2.name = 'cad_6';
  const asphalt2 = asphalt.clone();
  asphalt2.name = 'cad_11';
  again.add(grass2, asphalt2);
  const second = addOutsideTrees(again);
  assert.equal(first, second);
  assert.ok(first > 15 && first <= 260);
  const trees = root.getObjectByName('shajing-trees');
  const dummy = new THREE.Object3D();
  trees.children.forEach((mesh) => {
    for (let i = 0; i < mesh.count; i += 1) {
      mesh.getMatrixAt(i, dummy.matrix);
      dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale);
      const onAsphalt = Math.abs(dummy.position.x) < 8 && Math.abs(dummy.position.z) < 20;
      assert.equal(onAsphalt, false, `${dummy.position.x}, ${dummy.position.z}`);
      const [worldX, , worldZ] = cadToWorld(dummy.position.x, dummy.position.y, dummy.position.z);
      assert.equal(zoneAt(worldX, worldZ), 'circuit');
      assert.ok(worldX > 0, `hill ${worldX}`);
      assert.ok(Math.hypot(worldX, worldZ) > PLAZA_RADIUS, `plaza ${worldX}, ${worldZ}`);
    }
  });
});
