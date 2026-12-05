import * as THREE from 'three';

// Checked against Three.js r187 Object3D quaternions:
// rotation.y = 0 leaves local -Z on world -Z.
// The coupe mesh is built with its nose on local +X. Parenting it with
// rotation.y = COUPE_NOSE_YAW turns that nose onto the rig's -Z, which is
// "forward" for both the avatar and the car.
export const COUPE_NOSE_YAW = Math.PI / 2;

const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _offset = new THREE.Vector3();

export function forwardFromYaw(yaw, out = _forward) {
  out.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  return out;
}

export function rightFromYaw(yaw, out = _right) {
  out.set(Math.cos(yaw), 0, -Math.sin(yaw));
  return out;
}

export function yawFromForward(x, z) {
  return Math.atan2(-x, -z);
}

// Camera sits behind a subject that faces forwardFromYaw(yaw).
export function cameraOffset(yaw, pitch, dist, out = _offset) {
  const cp = Math.cos(pitch);
  out.set(Math.sin(yaw) * cp * dist, Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist);
  return out;
}

export function damp(current, target, lambda, dt) {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function dampAngle(current, target, lambda, dt) {
  let delta = target - current;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return current + delta * (1 - Math.exp(-lambda * dt));
}
