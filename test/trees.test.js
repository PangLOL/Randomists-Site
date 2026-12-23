import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAD_GRASS_HEX, CAD_GRASS_SRGB, cadToWorld } from '../src/shajingCad.js';
import { PLAZA_RADIUS, zoneAt } from '../src/layout.js';
import { ROAD_MARGIN, addOutsideTrees, circuitAllowsTree } from '../src/shajingTrees.js';

test('the surround green is the CAD grass albedo', () => {
  assert.deepEqual(CAD_GRASS_SRGB, [122, 164, 115]);
  assert.equal(CAD_GRASS_HEX, '#7aa473');
});

test('trees stay off the asphalt and keep a stable count', async () => {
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
  const first = await addOutsideTrees(root);
  const again = new THREE.Group();
  const grass2 = grass.clone();
  grass2.name = 'cad_6';
  const asphalt2 = asphalt.clone();
  asphalt2.name = 'cad_11';
  again.add(grass2, asphalt2);
  const second = await addOutsideTrees(again);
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

function quad(name, x0, z0, x1, z1) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    x0, -3, z0, x1, -3, z0, x1, -3, z1,
    x0, -3, z0, x1, -3, z1, x0, -3, z1,
  ]), 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  mesh.name = name;
  return mesh;
}

test('enclosed infield and the access road stay clear of trees', () => {
  const root = new THREE.Group();
  root.add(
    quad('cad_11', -50, -50, -10, -42),
    quad('cad_11', -50, -18, -10, -10),
    quad('cad_11', -50, -42, -42, -18),
    quad('cad_11', -18, -42, -10, -18),
    quad('cad_12', 140, 150, 170, 158),
  );
  assert.equal(ROAD_MARGIN, 16);
  assert.equal(circuitAllowsTree(root, -30, -30), false);
  assert.equal(circuitAllowsTree(root, 156, 145), false);
  assert.equal(circuitAllowsTree(root, 156, 120), true);
  assert.equal(circuitAllowsTree(root, -80, -80), true);
});
