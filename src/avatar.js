import * as THREE from 'three';
import { BRAND } from './brand.js';

// Placeholder body. The repo has no idol-group meshes, so this stays a
// clearly fake stand-in: ink suit, paper head, gold belt, cyan visor.
export function createAvatar() {
  const root = new THREE.Group();
  root.name = 'avatar';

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

  // The leg mesh hangs `length` below its pivot. The pivot has to sit at
  // that length so the soles land on y=0. A hip of 0.86 left a 0.42 m gap
  // under the feet, which read as hovering above the shadow.
  const legLength = 0.42;
  const hip = legLength + 0.02;
  part(new THREE.CylinderGeometry(0.2, 0.22, 0.48, 12), suit, 0, hip + 0.18, 0);
  part(new THREE.BoxGeometry(0.36, 0.08, 0.24), gold, 0, hip + 0.02, 0);
  part(new THREE.SphereGeometry(0.16, 16, 12), paper, 0, hip + 0.62, 0);
  part(new THREE.BoxGeometry(0.18, 0.06, 0.08), visorMat, 0, hip + 0.64, -0.12);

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

  const leftLeg = limb(-0.1, hip - 0.02, legLength, 0.12);
  const rightLeg = limb(0.1, hip - 0.02, legLength, 0.12);
  const leftArm = limb(-0.3, hip + 0.36, 0.38, 0.1);
  const rightArm = limb(0.3, hip + 0.36, 0.38, 0.1);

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
