import * as THREE from 'three';
import { BONE_NAMES } from './bones.js';

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();

export function clonePose(pose) {
  const out = {};
  for (const name of BONE_NAMES) {
    const bone = pose[name];
    if (!bone) throw new Error(`Pose is missing ${name}.`);
    out[name] = {
      position: bone.position.slice(0, 3),
      rotation: bone.rotation.slice(0, 4),
    };
  }
  return out;
}

export function capturePose(bones) {
  const pose = {};
  for (const name of BONE_NAMES) {
    const bone = bones[name];
    pose[name] = {
      position: [bone.position.x, bone.position.y, bone.position.z],
      rotation: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w],
    };
  }
  return pose;
}

export function applyPose(bones, pose) {
  for (const name of BONE_NAMES) {
    const transform = pose[name];
    if (!transform) continue;
    const bone = bones[name];
    bone.position.fromArray(transform.position);
    bone.quaternion.fromArray(transform.rotation).normalize();
  }
  let root = bones.hip;
  while (root.parent) root = root.parent;
  root.updateMatrixWorld(true);
}

export function interpolatePoses(a, b, t) {
  const out = {};
  const blend = Math.min(1, Math.max(0, t));
  for (const name of BONE_NAMES) {
    qa.fromArray(a[name].rotation);
    qb.fromArray(b[name].rotation);
    if (qa.dot(qb) < 0) qb.set(-qb.x, -qb.y, -qb.z, -qb.w);
    qa.slerp(qb, blend);
    const pa = a[name].position;
    const pb = b[name].position;
    out[name] = {
      position: [
        pa[0] + (pb[0] - pa[0]) * blend,
        pa[1] + (pb[1] - pa[1]) * blend,
        pa[2] + (pb[2] - pa[2]) * blend,
      ],
      rotation: [qa.x, qa.y, qa.z, qa.w],
    };
  }
  return out;
}
