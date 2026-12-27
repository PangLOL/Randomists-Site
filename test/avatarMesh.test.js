import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { applyAvatarConfig, createAvatar, poseKartDriver } from '../src/avatar.js';
import { defaultConfig } from '../shared/avatarConfig.js';

const HEIGHT_SCALE = 1.75 / 1.22;

test('the default rig is still the 1.75 m placeholder', () => {
  const avatar = createAvatar();
  assert.equal(avatar.scale.x, 1);
  assert.equal(avatar.scale.y, 1);
  assert.equal(avatar.scale.z, 1);
  assert.equal(avatar.userData.standingHeight, 1.75);
  assert.equal(avatar.userData.hatPivot.children.length, 0);
  assert.equal(avatar.userData.suitMaterial.color.getHexString(), '1c1c1c');
  assert.equal(avatar.userData.suitMaterial.map, null);

  const headR = 0.16 * HEIGHT_SCALE;
  const headY = 1.75 - headR;
  avatar.updateWorldMatrix(true, true);
  const visor = new THREE.Vector3();
  avatar.userData.visorMesh.getWorldPosition(visor);
  assert.ok(Math.abs(visor.y - (headY + 0.02 * HEIGHT_SCALE)) < 1e-4);
  assert.ok(Math.abs(visor.z - (-headR * 0.75)) < 1e-4);
});

test('the same config changes the local mesh a remote player would use', () => {
  const avatar = createAvatar();
  const config = defaultConfig();
  config.sliders.girth = 1.08;
  config.sliders.height = 1.75;
  config.hat = 'crown';
  applyAvatarConfig(avatar, config);
  assert.equal(avatar.scale.x, 1.08);
  assert.equal(avatar.scale.y, 1);
  assert.ok(avatar.userData.hatPivot.children.length > 0);
  assert.equal(avatar.userData.standingHeight, 1.75);

  const remote = createAvatar(config);
  assert.equal(remote.scale.x, avatar.scale.x);
  assert.equal(remote.userData.hatPivot.children.length, avatar.userData.hatPivot.children.length);
});

test('kart driver legs point toward the kart nose', () => {
  const avatar = createAvatar();
  poseKartDriver(avatar, 0);
  avatar.updateWorldMatrix(true, true);
  const foot = new THREE.Vector3();
  const leg = avatar.userData.limbs.leftLeg;
  foot.set(0, -(leg.userData.reach || 0.5), 0);
  leg.localToWorld(foot);
  avatar.worldToLocal(foot);
  // Avatar and kart face local −Z. Forward legs sit in front of the hips.
  assert.ok(foot.z < -0.2, `foot z ${foot.z}`);
  assert.ok(foot.z < leg.position.z);
});
