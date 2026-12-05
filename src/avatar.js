import * as THREE from 'three';
import { BRAND } from './brand.js';

// The unscaled rig stands 1.22 m, soles on y = 0, crown at y = 1.22.
// Height grows to 1.75 m. Girth and limb spacing stay put so the body
// still fits the 0.78 m doors; only the vertical measure and the round
// head (it is part of that height) scale.
const RIG_HEIGHT = 1.22;
export const AVATAR_HEIGHT = 1.75;
const HEIGHT_SCALE = AVATAR_HEIGHT / RIG_HEIGHT;

// Third-person aim just above the crown. The old rig used 1.25 m.
export const AVATAR_FOCUS = AVATAR_HEIGHT + (1.25 - RIG_HEIGHT);

// Under the 2.75 m ceiling, aiming at the crown pulls the camera into
// the body and crops the feet. A chest aim lets the existing cap keep
// the camera far enough back to frame the whole figure.
export const AVATAR_FOCUS_INDOOR = 1.2;

const HIP = 0.44 * HEIGHT_SCALE;

// Root offset that rests the hip just above a seat of this height.
export function sitOffset(seatHeight) {
  return seatHeight + 0.08 - HIP;
}

// Placeholder body. The repo has no idol-group meshes, so this stays a
// clearly fake stand-in: ink suit, paper head, gold belt, cyan visor.
export function createAvatar() {
  const root = new THREE.Group();
  root.name = 'avatar';
  root.userData.standingHeight = AVATAR_HEIGHT;

  const suit = new THREE.MeshStandardMaterial({ color: '#1c1c1c', roughness: 0.7 });
  const paper = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.55 });
  const gold = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    metalness: 0.4,
    roughness: 0.35,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: BRAND.atCyan,
    emissive: BRAND.atCyan,
    emissiveIntensity: 0.35,
    roughness: 0.25,
  });

  function part(geometry, material, x, y, z, parent = root) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // The leg mesh hangs `length` below its pivot. The pivot sits at that
  // length so the soles land on y = 0.
  const legLength = 0.42 * HEIGHT_SCALE;
  const hip = legLength + 0.02 * HEIGHT_SCALE;
  const headR = 0.16 * HEIGHT_SCALE;
  // 1.06 * scale + head radius is the old crown. Pin it to 1.75 m.
  const headY = AVATAR_HEIGHT - headR;
  part(new THREE.CylinderGeometry(0.2, 0.22, 0.48 * HEIGHT_SCALE, 12), suit, 0, hip + 0.18 * HEIGHT_SCALE, 0);
  part(new THREE.BoxGeometry(0.36, 0.08 * HEIGHT_SCALE, 0.24), gold, 0, hip + 0.02 * HEIGHT_SCALE, 0);
  part(new THREE.SphereGeometry(headR, 16, 12), paper, 0, headY, 0);
  part(
    new THREE.BoxGeometry(0.18 * HEIGHT_SCALE, 0.06 * HEIGHT_SCALE, 0.08 * HEIGHT_SCALE),
    visorMat,
    0,
    headY + 0.02 * HEIGHT_SCALE,
    -headR * 0.75,
  );

  function limb(x, y, length, girth) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(girth, length, girth), suit);
    mesh.position.y = -length / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    root.add(pivot);
    return pivot;
  }

  const leftLeg = limb(-0.1, hip - 0.02 * HEIGHT_SCALE, legLength, 0.12);
  const rightLeg = limb(0.1, hip - 0.02 * HEIGHT_SCALE, legLength, 0.12);
  const leftArm = limb(-0.3, hip + 0.36 * HEIGHT_SCALE, 0.38 * HEIGHT_SCALE, 0.1);
  const rightArm = limb(0.3, hip + 0.36 * HEIGHT_SCALE, 0.38 * HEIGHT_SCALE, 0.1);

  root.userData.limbs = { leftLeg, rightLeg, leftArm, rightArm };
  root.userData.phase = 0;
  return root;
}

export function updateAvatar(avatar, dt, speed, sitting) {
  const { leftLeg, rightLeg, leftArm, rightArm } = avatar.userData.limbs;
  if (sitting) {
    leftLeg.rotation.x = -1.15;
    rightLeg.rotation.x = -1.15;
    leftArm.rotation.x = 0.2;
    rightArm.rotation.x = 0.2;
    return;
  }
  if (speed > 0.25) {
    avatar.userData.phase += dt * speed * 2.2;
    const swing = Math.sin(avatar.userData.phase) * 0.7;
    leftLeg.rotation.x = swing;
    rightLeg.rotation.x = -swing;
    leftArm.rotation.x = -swing * 0.7;
    rightArm.rotation.x = swing * 0.7;
  } else {
    leftLeg.rotation.x *= 0.82;
    rightLeg.rotation.x *= 0.82;
    leftArm.rotation.x *= 0.82;
    rightArm.rotation.x *= 0.82;
  }
}
