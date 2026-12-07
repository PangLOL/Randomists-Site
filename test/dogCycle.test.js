import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { BONE_NAMES, BONE_PARENT, attachmentRoot, buildRestLocal } from '../src/dogCycle/bones.js';
import {
  CYCLE_LABEL,
  CYCLES,
  FORMAT,
  clampFps,
  createDocument,
  declareFrame,
  deleteFrame,
  moveFrame,
  parseDocument,
  playbackSample,
  replaceFrame,
  serializeDocument,
} from '../src/dogCycle/cycles.js';
import { solveCcd, solveLeg, legPole } from '../src/dogCycle/ik.js';
import { capturePose, clonePose, interpolatePoses } from '../src/dogCycle/pose.js';
import { createPuppet } from '../src/dogCycle/puppet.js';

test('chest and hip are the dual spine joints', () => {
  const { pose, metrics } = buildRestLocal();
  assert.equal(pose.chest.position[1], pose.hip.position[1]);
  assert.equal(pose.chest.position[1], metrics.spineY);
  assert.ok(Math.abs(pose.chest.position[2] - metrics.bodyLen * 0.3) < 1e-9);
  assert.ok(Math.abs(pose.hip.position[2] + metrics.bodyLen * 0.3) < 1e-9);
  assert.equal(metrics.joint, metrics.bodyLen * 0.3);
});

test('forelegs and neck hang off chest; hind legs and tail hang off hip', () => {
  assert.equal(attachmentRoot('foreLeftPaw'), 'chest');
  assert.equal(attachmentRoot('foreRightKnee'), 'chest');
  assert.equal(attachmentRoot('neckTop'), 'chest');
  assert.equal(attachmentRoot('head'), 'chest');
  assert.equal(attachmentRoot('hindLeftRoot'), 'hip');
  assert.equal(attachmentRoot('hindRightAnkle'), 'hip');
  assert.equal(attachmentRoot('tail5'), 'hip');
  for (const prefix of ['foreLeft', 'foreRight', 'hindLeft', 'hindRight']) {
    assert.equal(BONE_PARENT[`${prefix}Knee`], `${prefix}Root`);
    assert.equal(BONE_PARENT[`${prefix}Ankle`], `${prefix}Knee`);
    assert.equal(BONE_PARENT[`${prefix}Paw`], `${prefix}Ankle`);
  }
  assert.equal(BONE_PARENT.tail1, 'hip');
  assert.equal(BONE_PARENT.tail2, 'tail1');
  assert.equal(BONE_PARENT.tail5, 'tail4');
  assert.equal(BONE_NAMES.length, 26);
  assert.deepEqual(CYCLES, ['idle', 'walk', 'run', 'sit']);
  assert.equal(CYCLE_LABEL.walk, 'Walk');
});

test('the puppet parents match the skeleton and plants four paws', () => {
  const puppet = createPuppet();
  assert.equal(puppet.bones.hip.parent, puppet.rig);
  assert.equal(puppet.bones.chest.parent, puppet.rig);
  assert.equal(puppet.bones.foreLeftRoot.parent, puppet.bones.chest);
  assert.equal(puppet.bones.hindRightPaw.parent.name, 'hindRightAnkle');
  assert.equal(puppet.bones.tail1.parent, puppet.bones.hip);
  for (const name of ['foreLeftPaw', 'foreRightPaw', 'hindLeftPaw', 'hindRightPaw']) {
    const paw = new THREE.Vector3();
    puppet.bones[name].getWorldPosition(paw);
    assert.ok(Math.abs(paw.y - puppet.metrics.pawY) < 0.035, `${name} y=${paw.y}`);
  }
  const knee = new THREE.Vector3();
  const root = new THREE.Vector3();
  puppet.bones.hindLeftKnee.getWorldPosition(knee);
  puppet.bones.hindLeftRoot.getWorldPosition(root);
  assert.ok(knee.z > root.z + 0.02, `hind knee z ${knee.z} root z ${root.z}`);
  puppet.bones.foreLeftKnee.getWorldPosition(knee);
  puppet.bones.foreLeftRoot.getWorldPosition(root);
  assert.ok(knee.z < root.z - 0.02, `fore knee z ${knee.z} root z ${root.z}`);
});

test('hip translation does not move the chest joint', () => {
  const puppet = createPuppet();
  const chestZ = puppet.bones.chest.position.z;
  puppet.bones.hip.position.y -= 0.3;
  puppet.rig.updateMatrixWorld(true);
  assert.equal(puppet.bones.chest.position.z, chestZ);
  const pose = capturePose(puppet.bones);
  assert.ok(pose.hip.position[1] < pose.chest.position[1]);
});

test('IK puts a paw on a reachable target', () => {
  const puppet = createPuppet();
  const root = puppet.bones.foreLeftRoot;
  const rootPos = root.getWorldPosition(new THREE.Vector3());
  const target = new THREE.Vector3(rootPos.x + 0.08, puppet.metrics.pawY + 0.22, rootPos.z + 0.18);
  solveLeg(
    root,
    puppet.bones.foreLeftKnee,
    puppet.bones.foreLeftAnkle,
    puppet.bones.foreLeftPaw,
    target,
    legPole(rootPos, 'foreLeft'),
  );
  const got = puppet.bones.foreLeftPaw.getWorldPosition(new THREE.Vector3());
  assert.ok(got.distanceTo(target) < 0.025, got.toArray().join(','));
});

test('tail IK moves the tip toward a target', () => {
  const puppet = createPuppet();
  const beforeTip = puppet.tailTip.getWorldPosition(new THREE.Vector3());
  const target = beforeTip.clone().add(new THREE.Vector3(0.25, 0.2, -0.15));
  const before = beforeTip.distanceTo(target);
  solveCcd(
    [puppet.bones.tail1, puppet.bones.tail2, puppet.bones.tail3, puppet.bones.tail4, puppet.bones.tail5],
    puppet.tailTip,
    target,
    { iterations: 12, maxStep: 0.5 },
  );
  const after = puppet.tailTip.getWorldPosition(new THREE.Vector3()).distanceTo(target);
  assert.ok(after < before - 0.02, `before ${before} after ${after}`);
});

test('each cycle keeps its own frames', () => {
  const rest = buildRestLocal().pose;
  const doc = createDocument(10);
  const posed = clonePose(rest);
  posed.hip.position = [0, 0.2, -0.4];
  assert.equal(declareFrame(doc, 'walk', posed), 0);
  posed.hip.position[1] = 9;
  assert.equal(doc.cycles.walk[0].hip.position[1], 0.2);
  assert.equal(doc.cycles.idle.length, 0);
  assert.equal(doc.cycles.run.length, 0);
  declareFrame(doc, 'run', rest);
  declareFrame(doc, 'sit', rest);
  const second = clonePose(rest);
  second.head.position = [0, 1, 0.2];
  declareFrame(doc, 'walk', second);
  assert.equal(moveFrame(doc, 'walk', 1, 0), 0);
  assert.equal(doc.cycles.walk[0].head.position[1], 1);
  assert.equal(doc.cycles.run.length, 1);
  assert.equal(replaceFrame(doc, 'sit', 0, second), true);
  assert.equal(doc.cycles.sit[0].head.position[1], 1);
  assert.notEqual(doc.cycles.run[0].head.position[1], 1);
  assert.equal(deleteFrame(doc, 'walk', 0), 0);
  assert.equal(doc.cycles.walk.length, 1);
  assert.equal(doc.cycles.idle.length, 0);
  assert.equal(clampFps(0), 1);
  assert.equal(clampFps(90), 48);
});

test('export and import round-trip bone names and local transforms', () => {
  const rest = buildRestLocal().pose;
  const doc = createDocument(12);
  const frame = clonePose(rest);
  frame.foreLeftKnee.rotation = [0.2, 0.1, 0, 0.97];
  declareFrame(doc, 'idle', frame);
  declareFrame(doc, 'walk', rest);
  const dumped = serializeDocument(doc);
  assert.equal(dumped.format, FORMAT);
  assert.equal(dumped.version, 1);
  assert.equal(dumped.fps, 12);
  assert.ok(dumped.cycles.idle.frames[0].bones.foreLeftKnee);
  assert.deepEqual(dumped.cycles.idle.frames[0].bones.foreLeftKnee.rotation, frame.foreLeftKnee.rotation);
  assert.deepEqual(Object.keys(dumped.cycles.walk.frames[0].bones), BONE_NAMES);
  assert.deepEqual(dumped.cycles.run.frames, []);
  assert.deepEqual(dumped.cycles.sit.frames, []);
  const loaded = parseDocument(JSON.parse(JSON.stringify(dumped)), rest);
  assert.equal(loaded.cycles.walk.length, 1);
  assert.equal(loaded.cycles.idle.length, 1);
  assert.deepEqual(loaded.cycles.idle[0].foreLeftKnee.rotation, frame.foreLeftKnee.rotation);
  assert.equal(loaded.fps, 12);
  assert.throws(() => parseDocument({ format: 'other', version: 1 }, rest), /dog-cycle JSON/);
  assert.throws(() => parseDocument({
    format: FORMAT,
    version: 1,
    cycles: { walk: { frames: [{ bones: { hip: { position: [1], rotation: [0, 0, 0, 1] } } }] } },
  }, rest), /hip/);
});

test('scrub playback blends declared frames and loops', () => {
  const rest = buildRestLocal().pose;
  const a = clonePose(rest);
  const b = clonePose(rest);
  b.chest.position = [0, 2, 1];
  const doc = createDocument(8);
  declareFrame(doc, 'run', a);
  declareFrame(doc, 'run', b);
  const start = playbackSample(doc.cycles.run, 0, 8);
  assert.equal(start.index, 0);
  assert.equal(start.pose.chest.position[1], a.chest.position[1]);
  const mid = playbackSample(doc.cycles.run, 0.5 / 8, 8);
  assert.equal(mid.index, 0);
  const y0 = a.chest.position[1];
  assert.ok(Math.abs(mid.pose.chest.position[1] - (y0 + 2) / 2) < 1e-6);
  const loop = playbackSample(doc.cycles.run, 2 / 8, 8);
  assert.equal(loop.index, 0);
  const held = playbackSample(doc.cycles.run, 0, 8);
  const atStart = interpolatePoses(a, b, 0);
  const atEnd = interpolatePoses(a, b, 1);
  assert.equal(atStart.chest.position[1], a.chest.position[1]);
  assert.equal(atEnd.chest.position[1], b.chest.position[1]);
  assert.equal(held.pose.chest.position[2], a.chest.position[2]);
  assert.equal(playbackSample([], 1, 8), null);
});
