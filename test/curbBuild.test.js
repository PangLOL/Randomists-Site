import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { boundaryChains, buildCurbBlocks, pathBetween } from '../src/curbBuild.js';
import { CAD_ROAD_TIP, CAD_TRACK_BODY, cadToWorld } from '../src/shajingCad.js';

test('the access-road tip is the side of the model nearest the garage', () => {
  const tip = cadToWorld(CAD_ROAD_TIP.x, CAD_ROAD_TIP.y, CAD_ROAD_TIP.z);
  const body = cadToWorld(CAD_TRACK_BODY.x, CAD_TRACK_BODY.y, CAD_TRACK_BODY.z);
  const tipDist = Math.hypot(tip[0], tip[2]);
  const bodyDist = Math.hypot(body[0], body[2]);
  assert.ok(tipDist < bodyDist, `${tipDist} vs ${bodyDist}`);
  assert.ok(body[0] > tip[0] && body[2] > tip[2]);
  assert.ok(tip[0] > 40 && tip[2] > 40);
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
  const end = chain.points.findIndex((point, index) => index > 0 && Math.hypot(point.x - chain.points[0].x, point.z - chain.points[0].z) > 4);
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
});
