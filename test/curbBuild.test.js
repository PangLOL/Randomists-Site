import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { boundaryChains, buildCurbBlocks, pathBetween, stepAlong, trackEdgesFromGrass } from '../src/curbBuild.js';
import { CAD_ROAD_TIP, CAD_TRACK_BODY, cadToWorld } from '../src/shajingCad.js';

test('the access-road tip is the side of the model nearest the garage', () => {
  const tip = cadToWorld(CAD_ROAD_TIP.x, CAD_ROAD_TIP.y, CAD_ROAD_TIP.z);
  const body = cadToWorld(CAD_TRACK_BODY.x, CAD_TRACK_BODY.y, CAD_TRACK_BODY.z);
  const tipDist = Math.hypot(tip[0], tip[2]);
  const bodyDist = Math.hypot(body[0], body[2]);
  assert.ok(tipDist < bodyDist, `${tipDist} vs ${bodyDist}`);
  assert.ok(body[0] > tip[0] && body[2] > tip[2]);
  assert.ok(tipDist < 34 && tipDist > 26, `tip distance ${tipDist}`);
});

test('curb blocks alternate outside the asphalt edge', () => {
  const positions = new Float32Array([
    0, -3, 0, 10, -3, 0, 10, -3, 10,
    0, -3, 0, 10, -3, 10, 0, -3, 10,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const chains = boundaryChains(geometry);
  assert.equal(chains.length, 1);
  const chain = chains[0];
  assert.equal(chain.closed, true);
  const end = chain.points.findIndex((point) => point.x > 8 && point.z > 8);
  const path = pathBetween(chain, 0, end, false);
  const built = buildCurbBlocks(path, { thickness: 1, span: 2, chicane: true });
  assert.ok(built.blocks.a.length > 0);
  assert.ok(built.blocks.b.length > 0);
  assert.ok(built.chicane.length > 0);
  const coords = built.blocks.a;
  let outside = false;
  for (let i = 0; i < coords.length; i += 3) {
    const x = coords[i];
    const z = coords[i + 2];
    if (x < -0.05 || x > 10.05 || z < -0.05 || z > 10.05) outside = true;
  }
  assert.ok(outside, 'blocks sit off the asphalt');
  const reversed = [...path].reverse();
  const back = buildCurbBlocks(reversed, { thickness: 1, span: 2, chicane: false });
  assertOffSquare(back.blocks.a);
  assertOffSquare(back.blocks.b);
});

function assertOffSquare(coords) {
  for (let i = 0; i < coords.length; i += 3) {
    const x = coords[i];
    const z = coords[i + 2];
    const inside = x > 0.15 && x < 9.85 && z > 0.15 && z < 9.85;
    assert.equal(inside, false, `${x}, ${z}`);
  }
}

test('a hole edge keeps the curb in the grass island, both ways along it', () => {
  const positions = new Float32Array([
    0, -3, 0, 20, -3, 0, 20, -3, 20, 0, -3, 20,
    6, -3, 6, 14, -3, 6, 14, -3, 14, 6, -3, 14,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex([
    0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5,
    2, 3, 7, 2, 7, 6,
    3, 0, 4, 3, 4, 7,
  ]);
  const chains = boundaryChains(geometry);
  const hole = chains.find((chain) => chain.points.every((point) => point.x >= 6 && point.x <= 14));
  const outer = chains.find((chain) => chain !== hole);
  assert.ok(hole && outer);
  for (const chain of [hole, outer]) {
    for (const long of [false, true]) {
      const path = pathBetween(chain, 0, 2, long);
      const built = buildCurbBlocks(path, { thickness: 1, span: 1, chicane: false });
      const coords = [...built.blocks.a, ...built.blocks.b];
      assert.ok(coords.length > 0);
      for (let i = 0; i < coords.length; i += 3) {
        const x = coords[i];
        const z = coords[i + 2];
        const onFrame = x > 0.2 && x < 19.8 && z > 0.2 && z < 19.8 && (x < 5.8 || x > 14.2 || z < 5.8 || z > 14.2);
        assert.equal(onFrame, false, `${x}, ${z}`);
      }
    }
  }
});

test('a curved curb follows the bend without crossing the asphalt', () => {
  const positions = [];
  const index = [];
  const segments = 48;
  const inner = 12;
  const outer = 20;
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI;
    positions.push(Math.cos(angle) * inner, -3, Math.sin(angle) * inner);
    positions.push(Math.cos(angle) * outer, -3, Math.sin(angle) * outer);
    if (i < segments) {
      const a = i * 2;
      index.push(a, a + 1, a + 3, a, a + 3, a + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(index);
  const chains = boundaryChains(geometry);
  const arc = chains[0];
  assert.ok(arc.points.length > 40, `contour ${arc.points.length}`);
  let longest = 0;
  for (let i = 1; i < arc.points.length; i += 1) {
    longest = Math.max(longest, Math.hypot(arc.points[i].x - arc.points[i - 1].x, arc.points[i].z - arc.points[i - 1].z));
  }
  assert.ok(longest < 3, `edge ${longest}`);
  const built = buildCurbBlocks(arc.points, { thickness: 1.2, span: 2, chicane: false });
  const coords = [...built.blocks.a, ...built.blocks.b];
  for (let i = 0; i < coords.length; i += 3) {
    const radius = Math.hypot(coords[i], coords[i + 2]);
    const angle = Math.atan2(coords[i + 2], coords[i]);
    const onRoad = angle > 0.08 && angle < Math.PI - 0.08 && radius > 12.4 && radius < 19.6;
    assert.equal(onRoad, false, `${coords[i]}, ${coords[i + 2]}`);
  }
});

test('scrub steps a short distance along a closed edge', () => {
  const positions = new Float32Array([
    0, -3, 0, 10, -3, 0, 10, -3, 10,
    0, -3, 0, 10, -3, 10, 0, -3, 10,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const chain = boundaryChains(geometry)[0];
  const next = stepAlong(chain, 0, 1, 0.55);
  const prev = stepAlong(chain, next, -1, 0.55);
  assert.notEqual(next, 0);
  assert.equal(prev, 0);
});

test('grass edges keep a straight that meets the asphalt', () => {
  const asphalt = new THREE.BufferGeometry();
  asphalt.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, -3, 0, 40, -3, 0, 40, -3, 8,
    0, -3, 0, 40, -3, 8, 0, -3, 8,
  ]), 3));
  const grass = new THREE.BufferGeometry();
  grass.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, -3, 8, 40, -3, 8, 40, -3, 20,
    0, -3, 8, 40, -3, 20, 0, -3, 20,
  ]), 3));
  const chains = trackEdgesFromGrass([grass], asphalt);
  const straight = chains.find((chain) => {
    const onLine = chain.points.filter((point) => Math.abs(point.z - 8) < 0.8);
    if (onLine.length < 10) return false;
    const xs = onLine.map((point) => point.x);
    return Math.max(...xs) - Math.min(...xs) > 30;
  });
  assert.ok(straight);
});

function framePositions() {
  const coords = [];
  const push = (x0, z0, x1, z1) => {
    const steps = 8;
    for (let i = 0; i < steps; i += 1) {
      const a = x0 + ((x1 - x0) * i) / steps;
      const b = x0 + ((x1 - x0) * (i + 1)) / steps;
      const c = z0 + ((z1 - z0) * i) / steps;
      const d = z0 + ((z1 - z0) * (i + 1)) / steps;
      const horizontal = Math.abs(z1 - z0) < Math.abs(x1 - x0);
      if (horizontal) {
        coords.push(a, -3, z0, b, -3, z0, b, -3, z1, a, -3, z0, b, -3, z1, a, -3, z1);
      } else {
        coords.push(x0, -3, c, x1, -3, c, x1, -3, d, x0, -3, c, x1, -3, d, x0, -3, d);
      }
    }
  };
  push(0, 0, 40, 8);
  push(0, 32, 40, 40);
  push(0, 8, 8, 32);
  push(32, 8, 40, 32);
  return new Float32Array(coords);
}

test('an inner grass island keeps a selectable edge on the grass side', () => {
  const asphalt = new THREE.BufferGeometry();
  asphalt.setAttribute('position', new THREE.BufferAttribute(framePositions(), 3));
  const grass = new THREE.BufferGeometry();
  grass.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    0, -3, -12, 40, -3, -12, 40, -3, 0,
    0, -3, -12, 40, -3, 0, 0, -3, 0,
  ]), 3));
  const chains = trackEdgesFromGrass([grass], asphalt);
  const inner = chains.find((chain) => chain.points.every((point) => point.x > 4 && point.x < 36 && point.z > 4 && point.z < 36));
  assert.ok(inner, 'inner shore missing');
  const path = inner.points.slice(0, Math.min(inner.points.length, 12));
  const built = buildCurbBlocks(path, { thickness: 1.2, span: 2, chicane: false });
  const coords = [...built.blocks.a, ...built.blocks.b];
  for (let i = 0; i < coords.length; i += 3) {
    const x = coords[i];
    const z = coords[i + 2];
    const onAsphalt = (z < 8.2 || z > 31.8 || x < 8.2 || x > 31.8) && x > -0.2 && x < 40.2 && z > -0.2 && z < 40.2;
    assert.equal(onAsphalt, false, `${x}, ${z}`);
  }
});

test('two close marks on the sweeper follow the curve, not an out-and-back', () => {
  const data = fs.readFileSync(new URL('../public/assets/shajing/shajing-cad-no-curbs.glb', import.meta.url));
  const jsonLen = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString());
  const bin = data.subarray(20 + jsonLen + 8);
  const view = (idx) => {
    const accessor = json.accessors[idx];
    const bufferView = json.bufferViews[accessor.bufferView];
    const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const width = accessor.type === 'VEC3' ? 3 : 1;
    const slice = bin.subarray(start, start + accessor.count * width * 4);
    const copy = new Uint8Array(slice.byteLength);
    copy.set(slice);
    return accessor.componentType === 5126 ? new Float32Array(copy.buffer) : new Uint32Array(copy.buffer);
  };
  const geom = (meshIndex) => {
    const primitive = json.meshes[meshIndex].primitives[0];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(view(primitive.attributes.POSITION), 3));
    if (primitive.indices != null) geometry.setIndex(new THREE.BufferAttribute(view(primitive.indices), 1));
    return geometry;
  };
  const chains = trackEdgesFromGrass([6, 7, 8, 9].map(geom), geom(11), [geom(12)]);
  let best = null;
  chains.forEach((chain, chainIndex) => {
    let start = 0;
    let end = 0;
    let startDist = Infinity;
    let endDist = Infinity;
    chain.points.forEach((point, index) => {
      const toStart = Math.hypot(point.x - 53, point.z - 15.6);
      const toEnd = Math.hypot(point.x - 54.6, point.z - 10.6);
      if (toStart < startDist) {
        startDist = toStart;
        start = index;
      }
      if (toEnd < endDist) {
        endDist = toEnd;
        end = index;
      }
    });
    if (startDist > 2 || endDist > 2) return;
    const path = pathBetween(chain, start, end, false);
    let length = 0;
    for (let i = 1; i < path.length; i += 1) {
      length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    }
    if (!best || length < best.length) best = { chainIndex, length, path };
  });
  assert.ok(best, 'the sweeper marks are not on one edge');
  assert.ok(best.length < 25, `path ${best.length}`);
  const built = buildCurbBlocks(best.path, { thickness: 1.2, span: 2, chicane: false });
  const asphalt = geom(11);
  const position = asphalt.attributes.position;
  const asphaltIndex = asphalt.index;
  let onAsphalt = 0;
  let offAsphalt = 0;
  for (const coords of [built.blocks.a, built.blocks.b]) {
    for (let i = 0; i < coords.length; i += 3) {
      let inside = false;
      for (let t = 0; t < asphaltIndex.count; t += 3) {
        const a = asphaltIndex.getX(t);
        const b = asphaltIndex.getX(t + 1);
        const c = asphaltIndex.getX(t + 2);
        const ax = position.getX(a);
        const az = position.getZ(a);
        const bx = position.getX(b);
        const bz = position.getZ(b);
        const cx = position.getX(c);
        const cz = position.getZ(c);
        const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        const x = coords[i];
        const z = coords[i + 2];
        const ab = (x - ax) * (bz - az) - (bx - ax) * (z - az);
        const bc = (x - bx) * (cz - bz) - (cx - bx) * (z - bz);
        const ca = (x - cx) * (az - cz) - (ax - cx) * (z - cz);
        if (((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) && area !== 0) {
          inside = true;
          break;
        }
      }
      if (inside) onAsphalt += 1;
      else offAsphalt += 1;
    }
  }
  assert.ok(offAsphalt >= onAsphalt, `grass ${offAsphalt} asphalt ${onAsphalt}`);
});

test('the pit-mouth hook on the pavement is not a selectable edge', () => {
  const data = fs.readFileSync(new URL('../public/assets/shajing/shajing-cad-no-curbs.glb', import.meta.url));
  const jsonLen = data.readUInt32LE(12);
  const json = JSON.parse(data.subarray(20, 20 + jsonLen).toString());
  const bin = data.subarray(20 + jsonLen + 8);
  const view = (idx) => {
    const accessor = json.accessors[idx];
    const bufferView = json.bufferViews[accessor.bufferView];
    const start = (bufferView.byteOffset || 0) + (accessor.byteOffset || 0);
    const width = accessor.type === 'VEC3' ? 3 : 1;
    const slice = bin.subarray(start, start + accessor.count * width * 4);
    const copy = new Uint8Array(slice.byteLength);
    copy.set(slice);
    return accessor.componentType === 5126 ? new Float32Array(copy.buffer) : new Uint32Array(copy.buffer);
  };
  const geom = (meshIndex) => {
    const primitive = json.meshes[meshIndex].primitives[0];
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(view(primitive.attributes.POSITION), 3));
    if (primitive.indices != null) geometry.setIndex(new THREE.BufferAttribute(view(primitive.indices), 1));
    return geometry;
  };
  const asphalt = [geom(11), geom(12)];
  const inside = (x, z) => asphalt.some((geometry) => {
    const position = geometry.attributes.position;
    const asphaltIndex = geometry.index;
    for (let t = 0; t < asphaltIndex.count; t += 3) {
      const a = asphaltIndex.getX(t);
      const b = asphaltIndex.getX(t + 1);
      const c = asphaltIndex.getX(t + 2);
      const ax = position.getX(a);
      const az = position.getZ(a);
      const bx = position.getX(b);
      const bz = position.getZ(b);
      const cx = position.getX(c);
      const cz = position.getZ(c);
      const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
      const ab = (x - ax) * (bz - az) - (bx - ax) * (z - az);
      const bc = (x - bx) * (cz - bz) - (cx - bx) * (z - bz);
      const ca = (x - cx) * (az - cz) - (ax - cx) * (z - cz);
      if (((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) && area !== 0) return true;
    }
    return false;
  });
  const chains = trackEdgesFromGrass([6, 7, 8, 9].map(geom), asphalt[0], [asphalt[1]]);
  let nearest = Infinity;
  chains.forEach((chain) => {
    chain.points.forEach((point) => {
      nearest = Math.min(nearest, Math.hypot(point.x - 41.55, point.z - 2.23));
    });
  });
  assert.ok(nearest > 0.8, `pavement hook still selectable at ${nearest}`);
  let best = null;
  chains.forEach((chain) => {
    let start = 0;
    let end = 0;
    let startDist = Infinity;
    let endDist = Infinity;
    chain.points.forEach((point, index) => {
      const toStart = Math.hypot(point.x - 47.4, point.z + 5.3);
      const toEnd = Math.hypot(point.x - 48.6, point.z + 8.6);
      if (toStart < startDist) {
        startDist = toStart;
        start = index;
      }
      if (toEnd < endDist) {
        endDist = toEnd;
        end = index;
      }
    });
    if (startDist > 1 || endDist > 1) return;
    const path = pathBetween(chain, start, end, false);
    let length = 0;
    for (let i = 1; i < path.length; i += 1) {
      length += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    }
    if (path.some((point) => Math.hypot(point.x - 41.55, point.z - 2.23) < 1)) return;
    if (!best || length < best.length) best = { length, path };
  });
  assert.ok(best, 'the inside of the pit-opening curve is not one edge');
  assert.ok(best.length < 8, `inside path ${best.length}`);
  const built = buildCurbBlocks(best.path, { thickness: 1.2, span: 2, chicane: false });
  for (const coords of [built.blocks.a, built.blocks.b]) {
    for (let i = 0; i < coords.length; i += 3) {
      assert.equal(inside(coords[i], coords[i + 2]), false, `${coords[i]}, ${coords[i + 2]}`);
    }
  }
});

test('a chicane is the patch between the curb edge and the straight chord', () => {
  const path = [];
  for (let i = 0; i <= 8; i += 1) {
    const t = i / 8;
    path.push({ x: t * 10, y: -3, z: Math.sin(t * Math.PI) * 4 });
  }
  const built = buildCurbBlocks(path, { thickness: 1, span: 2, chicane: true });
  assert.ok(built.chicane.length >= 9);
  let chord = false;
  for (let i = 0; i < built.chicane.length; i += 9) {
    const tri = [0, 1, 2].map((k) => [built.chicane[i + k * 3], built.chicane[i + k * 3 + 2]]);
    const hasStart = tri.some(([x, z]) => Math.hypot(x, z) < 0.05);
    const hasEnd = tri.some(([x, z]) => Math.hypot(x - 10, z) < 0.05);
    if (hasStart && hasEnd) chord = true;
    tri.forEach(([, z]) => assert.ok(z >= -0.05 && z <= 4.05));
  }
  assert.equal(chord, true);
});
