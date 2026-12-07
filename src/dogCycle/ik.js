import * as THREE from 'three';

const parentQ = new THREE.Quaternion();
const origin = new THREE.Vector3();
const dirWorld = new THREE.Vector3();
const localDir = new THREE.Vector3();
const restDir = new THREE.Vector3();
const aimQuat = new THREE.Quaternion();

const Y_AXIS = new THREE.Vector3(0, 1, 0);

export function applyWorldRotation(bone, worldDelta) {
  parentQ.identity();
  if (bone.parent) {
    bone.parent.updateWorldMatrix(true, false);
    bone.parent.getWorldQuaternion(parentQ);
  }
  const localDelta = parentQ.clone().invert().multiply(worldDelta).multiply(parentQ);
  bone.quaternion.premultiply(localDelta).normalize();
  bone.updateMatrixWorld(true);
}

export function aimBone(bone, child, worldTarget) {
  bone.updateWorldMatrix(true, false);
  bone.getWorldPosition(origin);
  parentQ.identity();
  if (bone.parent) bone.parent.getWorldQuaternion(parentQ);
  dirWorld.subVectors(worldTarget, origin);
  if (dirWorld.lengthSq() < 1e-10) return;
  dirWorld.normalize();
  localDir.copy(dirWorld).applyQuaternion(parentQ.invert());
  restDir.copy(child.position);
  if (restDir.lengthSq() < 1e-10) return;
  restDir.normalize();
  aimQuat.setFromUnitVectors(restDir, localDir);
  bone.quaternion.copy(aimQuat).normalize();
  bone.updateMatrixWorld(true);
}

// Knee (or neck mid) position for a two-bone chain. `pole` picks the bend side.
export function twoBoneMid(root, target, pole, upper, lower) {
  const offset = new THREE.Vector3().subVectors(target, root);
  let dist = offset.length();
  const max = upper + lower - 1e-4;
  const min = Math.abs(upper - lower) + 1e-4;
  if (dist < 1e-6) {
    offset.set(0, -1, 0);
    dist = min;
  } else {
    offset.multiplyScalar(1 / dist);
  }
  const clamped = THREE.MathUtils.clamp(dist, min, max);
  const cosUpper = THREE.MathUtils.clamp(
    (upper * upper + clamped * clamped - lower * lower) / (2 * upper * clamped),
    -1,
    1,
  );
  const sinUpper = Math.sqrt(Math.max(0, 1 - cosUpper * cosUpper));
  const poleDir = new THREE.Vector3().subVectors(pole, root);
  const side = new THREE.Vector3().crossVectors(offset, poleDir);
  const bend = new THREE.Vector3();
  if (side.lengthSq() < 1e-8) {
    bend.crossVectors(Y_AXIS, offset);
    if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0).cross(offset);
  } else {
    bend.crossVectors(side, offset);
  }
  if (bend.lengthSq() < 1e-8) bend.set(1, 0, 0);
  bend.normalize();
  if (poleDir.lengthSq() > 1e-8 && bend.dot(poleDir) < 0) bend.negate();
  return new THREE.Vector3()
    .copy(root)
    .addScaledVector(offset, cosUpper * upper)
    .addScaledVector(bend, sinUpper * upper);
}

function clampReach(rootPos, target, minReach, maxReach) {
  const offset = new THREE.Vector3().subVectors(target, rootPos);
  let dist = offset.length();
  if (dist < 1e-5) offset.set(0, -1, 0);
  else offset.normalize();
  dist = THREE.MathUtils.clamp(dist < 1e-5 ? minReach : dist, minReach, maxReach);
  return new THREE.Vector3().copy(rootPos).addScaledVector(offset, dist);
}

export function solveTwoBone(root, mid, end, target, pole) {
  root.updateWorldMatrix(true, true);
  const rootPos = root.getWorldPosition(new THREE.Vector3());
  const upper = Math.max(mid.position.length(), 1e-4);
  const lower = Math.max(end.position.length(), 1e-4);
  const endTarget = clampReach(rootPos, target, Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4);
  const midPos = twoBoneMid(rootPos, endTarget, pole, upper, lower);
  aimBone(root, mid, midPos);
  aimBone(mid, end, endTarget);
}

// Hind knees bend forward (+Z). Fore knees bend back (−Z).
export function legPole(rootPos, prefix) {
  const left = prefix.includes('Left') ? 1 : -1;
  const forward = prefix.startsWith('hind') ? 1 : -1;
  return rootPos.clone().add(new THREE.Vector3(left * 0.35, -0.25, forward));
}

export function solveLeg(root, knee, ankle, paw, target, pole) {
  root.updateWorldMatrix(true, true);
  const rootPos = root.getWorldPosition(new THREE.Vector3());
  const upper = Math.max(knee.position.length(), 1e-4);
  const lower = Math.max(ankle.position.length(), 1e-4);
  const foot = Math.max(paw.position.length(), 1e-4);
  const pawTarget = clampReach(rootPos, target, Math.abs(upper - lower) + foot, upper + lower + foot - 1e-4);
  const towardRoot = rootPos.clone().sub(pawTarget);
  if (towardRoot.lengthSq() < 1e-8) towardRoot.set(0, 1, 0);
  towardRoot.normalize();
  const ankleTarget = pawTarget.clone().addScaledVector(towardRoot, foot);
  const polePos = pole || legPole(rootPos, root.name.replace(/Root$/, ''));
  const kneePos = twoBoneMid(rootPos, ankleTarget, polePos, upper, lower);
  aimBone(root, knee, kneePos);
  aimBone(knee, ankle, ankleTarget);
  aimBone(ankle, paw, pawTarget);
}

function scaledFromTo(from, to, maxAngle) {
  const q = new THREE.Quaternion().setFromUnitVectors(from, to);
  const sinHalf = Math.hypot(q.x, q.y, q.z);
  if (sinHalf < 1e-8) return new THREE.Quaternion();
  const axis = new THREE.Vector3(q.x, q.y, q.z).multiplyScalar(1 / sinHalf);
  const angle = 2 * Math.atan2(sinHalf, q.w);
  const clamped = Math.max(-maxAngle, Math.min(maxAngle, angle));
  return new THREE.Quaternion().setFromAxisAngle(axis, clamped);
}

export function solveCcd(bones, tip, target, { iterations = 8, maxStep = 0.45 } = {}) {
  const toTip = new THREE.Vector3();
  const toTarget = new THREE.Vector3();
  const tipPos = new THREE.Vector3();
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = bones.length - 1; i >= 0; i -= 1) {
      const bone = bones[i];
      bone.updateWorldMatrix(true, true);
      bone.getWorldPosition(origin);
      tip.getWorldPosition(tipPos);
      toTip.subVectors(tipPos, origin);
      toTarget.subVectors(target, origin);
      if (toTip.lengthSq() < 1e-8 || toTarget.lengthSq() < 1e-8) continue;
      toTip.normalize();
      toTarget.normalize();
      applyWorldRotation(bone, scaledFromTo(toTip, toTarget, maxStep));
    }
  }
}
