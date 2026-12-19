import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

function loadGlb(path) {
  const data = fs.readFileSync(path);
  const jsonLen = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString());
  const bin = data.subarray(20 + jsonLen + 8);
  const view = (idx) => {
    const accessor = json.accessors[idx];
    const bufferView = json.bufferViews[accessor.bufferView];
    const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const width = accessor.type === 'VEC3' ? 3 : 1;
    const bpe = accessor.componentType === 5126 ? 4 : accessor.componentType === 5123 ? 2 : 4;
    const slice = bin.subarray(start, start + accessor.count * width * bpe);
    const copy = new Uint8Array(slice.byteLength);
    copy.set(slice);
    if (accessor.componentType === 5126) return new Float32Array(copy.buffer);
    if (accessor.componentType === 5123) return new Uint16Array(copy.buffer);
    return new Uint32Array(copy.buffer);
  };
  return { json, view };
}

function geometryOf(loaded, meshIndex) {
  const primitive = loaded.json.meshes[meshIndex].primitives[0];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(loaded.view(primitive.attributes.POSITION), 3));
  if (primitive.indices != null) geometry.setIndex(new THREE.BufferAttribute(loaded.view(primitive.indices), 1));
  return geometry;
}

function pointInTriangle(px, pz, ax, az, bx, bz, cx, cz) {
  const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  const ab = (px - ax) * (bz - az) - (bx - ax) * (pz - az);
  const bc = (px - bx) * (cz - bz) - (cx - bx) * (pz - bz);
  const ca = (px - cx) * (az - cz) - (ax - cx) * (pz - cz);
  if ((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) return area !== 0;
  return false;
}

function asphaltTest(cad) {
  const triangles = [];
  for (const meshIndex of [11, 12]) {
    const geometry = geometryOf(cad, meshIndex);
    const position = geometry.attributes.position;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const at = (i) => (index ? index.getX(i) : i);
    for (let t = 0; t < count; t += 3) {
      const a = at(t);
      const b = at(t + 1);
      const c = at(t + 2);
      triangles.push([
        position.getX(a), position.getZ(a),
        position.getX(b), position.getZ(b),
        position.getX(c), position.getZ(c),
      ]);
    }
  }
  return (x, z) => triangles.some((tri) => pointInTriangle(x, z, tri[0], tri[1], tri[2], tri[3], tri[4], tri[5]));
}

function onTrack(geometry, inside) {
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  let deep = 0;
  for (let t = 0; t < count; t += 3) {
    const a = at(t);
    const b = at(t + 1);
    const c = at(t + 2);
    const x = (position.getX(a) + position.getX(b) + position.getX(c)) / 3;
    const z = (position.getZ(a) + position.getZ(b) + position.getZ(c)) / 3;
    if (!inside(x, z)) continue;
    const around = [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]].filter(([dx, dz]) => inside(x + dx, z + dz)).length;
    if (around >= 3) deep += 1;
  }
  return deep;
}

test('installed Shajing curbs sit on the grass and the top seam is one strip', () => {
  const cad = loadGlb(new URL('../public/assets/shajing/shajing-cad-no-curbs.glb', import.meta.url));
  const curbs = loadGlb(new URL('../public/assets/shajing/shajing-curbs.glb', import.meta.url));
  assert.equal(curbs.json.nodes[0].name, 'curbs-only');
  const inside = asphaltTest(cad);
  const meshes = curbs.json.nodes.filter((node) => node.mesh != null);
  assert.ok(meshes.length >= 60);
  for (const node of meshes) {
    assert.equal(onTrack(geometryOf(curbs, node.mesh), inside), 0, `${node.name} ${node.mesh}`);
  }

  // The old two-part curb met near CAD (-102.3, -154.4). One strip now covers that join.
  const seam = { x: -102.28, z: -154.42 };
  let nearest = Infinity;
  let covering = 0;
  for (const node of meshes) {
    const geometry = geometryOf(curbs, node.mesh);
    const position = geometry.attributes.position;
    let hit = false;
    for (let i = 0; i < position.count; i += 1) {
      const dist = Math.hypot(position.getX(i) - seam.x, position.getZ(i) - seam.z);
      nearest = Math.min(nearest, dist);
      if (dist < 1.2) hit = true;
    }
    if (hit) covering += 1;
  }
  assert.ok(nearest < 0.35, `seam gap ${nearest}`);
  assert.equal(covering, 2);
});
