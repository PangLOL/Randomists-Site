import * as THREE from 'three';
import { BRAND } from './brand.js';
import { normalizeConfig } from '../shared/avatarConfig.js';

// The unscaled rig stands 1.22 m, soles on y = 0, crown at y = 1.22.
// Height grows to 1.75 m. Girth and limb spacing stay put so the body
// still fits the 0.78 m doors; only the vertical measure and the round
// head (it is part of that height) scale.
const RIG_HEIGHT = 1.22;
export const AVATAR_HEIGHT = 1.75;
const HEIGHT_SCALE = AVATAR_HEIGHT / RIG_HEIGHT;

// Third-person aim just above the crown. The old rig used 1.25 m.
// Garage and house share this aim. The boom is not shortened indoors;
// walls and ceilings in the way are hidden instead.
export const AVATAR_FOCUS = AVATAR_HEIGHT + (1.25 - RIG_HEIGHT);

// Chest aim from before the boom stayed at the chosen zoom. Kept so a
// height-scaled indoor look can still be computed; the lounge uses the crown.
export const AVATAR_FOCUS_INDOOR = 1.2;

const HIP = 0.44 * HEIGHT_SCALE;

export function outdoorFocus(height = AVATAR_HEIGHT) {
  return AVATAR_FOCUS + (height - AVATAR_HEIGHT);
}

export function indoorFocus(height = AVATAR_HEIGHT) {
  return AVATAR_FOCUS_INDOOR * (height / AVATAR_HEIGHT);
}

// Root offset that rests the hip just above a seat of this height.
export function sitOffset(seatHeight) {
  return seatHeight + 0.08 - HIP;
}

function paintSuit(avatar, paint, generation) {
  const material = avatar.userData.suitMaterial;
  if (!paint) {
    if (material.map) {
      material.map.dispose();
      material.map = null;
    }
    material.color.set('#1c1c1c');
    material.needsUpdate = true;
    return;
  }
  const image = new Image();
  image.onload = () => {
    if (avatar.userData.paintGeneration !== generation) return;
    const texture = new THREE.Texture(image);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    if (material.map) material.map.dispose();
    material.map = texture;
    material.color.set('#ffffff');
    material.needsUpdate = true;
  };
  image.src = paint;
}

function clearGroup(group) {
  for (const child of [...group.children]) {
    child.traverse((node) => {
      node.geometry?.dispose();
      const materials = node.material
        ? (Array.isArray(node.material) ? node.material : [node.material])
        : [];
      for (const material of materials) material.dispose();
    });
    group.remove(child);
  }
}

function hatMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: color === BRAND.figureGold ? 0.45 : 0.05 });
}

function setHat(avatar, hat) {
  const pivot = avatar.userData.hatPivot;
  clearGroup(pivot);
  if (hat === 'none') return;
  const mesh = (geometry, material, x, y, z) => {
    const part = new THREE.Mesh(geometry, material);
    part.position.set(x, y, z);
    part.castShadow = true;
    pivot.add(part);
    return part;
  };
  if (hat === 'cap') {
    const cloth = hatMaterial(BRAND.atCyan);
    mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.08, 12), cloth, 0, 0.08, 0);
    mesh(new THREE.BoxGeometry(0.26, 0.02, 0.16), cloth, 0, 0.03, -0.1);
  } else if (hat === 'beanie') {
    const wool = hatMaterial(BRAND.hashMagenta);
    const beanie = mesh(new THREE.SphereGeometry(0.12, 14, 10), wool, 0, 0.08, 0);
    beanie.scale.y = 0.72;
  } else if (hat === 'crown') {
    const gold = hatMaterial(BRAND.figureGold);
    mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.04, 8), gold, 0, 0.04, 0);
    for (let point = 0; point < 4; point += 1) {
      const angle = (point / 4) * Math.PI * 2;
      mesh(
        new THREE.BoxGeometry(0.03, 0.1, 0.03),
        gold,
        Math.sin(angle) * 0.08,
        0.1,
        Math.cos(angle) * 0.08,
      );
    }
  } else if (hat === 'bow') {
    const ribbon = hatMaterial(BRAND.questionPink);
    const left = mesh(new THREE.BoxGeometry(0.1, 0.06, 0.03), ribbon, -0.07, 0.08, 0);
    const right = mesh(new THREE.BoxGeometry(0.1, 0.06, 0.03), ribbon, 0.07, 0.08, 0);
    left.rotation.z = 0.4;
    right.rotation.z = -0.4;
    mesh(new THREE.BoxGeometry(0.04, 0.04, 0.04), ribbon, 0, 0.08, 0);
  }
}

// Slider, hat, and paint changes reuse the same rig. Default values leave
// the placeholder (ink suit, paper head, gold belt, cyan visor, 1.75 m) as-is.
export function applyAvatarConfig(avatar, config) {
  const next = normalizeConfig(config);
  avatar.userData.avatarConfig = next;
  avatar.userData.standingHeight = next.sliders.height;
  avatar.scale.set(next.sliders.girth, next.sliders.height / AVATAR_HEIGHT, next.sliders.girth);
  avatar.userData.headMesh.scale.setScalar(next.sliders.head);
  avatar.userData.visorMesh.scale.set(next.sliders.visor, 1, 1);
  if (avatar.userData.paintSrc !== next.paint) {
    const generation = (avatar.userData.paintGeneration || 0) + 1;
    avatar.userData.paintGeneration = generation;
    avatar.userData.paintSrc = next.paint;
    paintSuit(avatar, next.paint, generation);
  }
  if (avatar.userData.hatId !== next.hat) {
    avatar.userData.hatId = next.hat;
    setHat(avatar, next.hat);
  }
  return avatar;
}

// Placeholder body. The repo has no idol-group meshes, so this stays a
// clearly fake stand-in until a saved look says otherwise.
export function createAvatar(config) {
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
  const torso = part(new THREE.CylinderGeometry(0.2, 0.22, 0.48 * HEIGHT_SCALE, 12), suit, 0, hip + 0.18 * HEIGHT_SCALE, 0);
  part(new THREE.BoxGeometry(0.36, 0.08 * HEIGHT_SCALE, 0.24), gold, 0, hip + 0.02 * HEIGHT_SCALE, 0);
  const head = part(new THREE.SphereGeometry(headR, 16, 12), paper, 0, headY, 0);
  const visor = part(
    new THREE.BoxGeometry(0.18 * HEIGHT_SCALE, 0.06 * HEIGHT_SCALE, 0.08 * HEIGHT_SCALE),
    visorMat,
    0,
    0.02 * HEIGHT_SCALE,
    -headR * 0.75,
    head,
  );
  const hatPivot = new THREE.Group();
  hatPivot.position.set(0, headR * 0.62, 0);
  head.add(hatPivot);

  function limb(x, y, length, girth) {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(girth, length, girth), suit);
    mesh.position.y = -length / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    pivot.userData.reach = length;
    root.add(pivot);
    return pivot;
  }

  const leftLeg = limb(-0.1, hip - 0.02 * HEIGHT_SCALE, legLength, 0.12);
  const rightLeg = limb(0.1, hip - 0.02 * HEIGHT_SCALE, legLength, 0.12);
  const leftArm = limb(-0.3, hip + 0.36 * HEIGHT_SCALE, 0.38 * HEIGHT_SCALE, 0.1);
  const rightArm = limb(0.3, hip + 0.36 * HEIGHT_SCALE, 0.38 * HEIGHT_SCALE, 0.1);

  root.userData.limbs = { leftLeg, rightLeg, leftArm, rightArm };
  root.userData.torso = torso;
  root.userData.phase = 0;
  root.userData.suitMaterial = suit;
  root.userData.headMesh = head;
  root.userData.visorMesh = visor;
  root.userData.hatPivot = hatPivot;
  applyAvatarConfig(root, config);
  return root;
}

const _armDir = new THREE.Vector3();
const _armRest = new THREE.Vector3(0, -1, 0);
const _armQuat = new THREE.Quaternion();

function setArmReach(arm, reach) {
  const base = arm.userData.reach || 0.54;
  const mesh = arm.children[0];
  const scale = Math.max(0.35, reach / base);
  mesh.scale.y = scale;
  mesh.position.y = (-base * scale) / 2;
  arm.userData.driveReach = base * scale;
}

function aimArm(arm, target) {
  _armDir.copy(target).sub(arm.position);
  const dist = _armDir.length();
  setArmReach(arm, dist);
  if (_armDir.lengthSq() < 1e-8) return;
  _armDir.normalize();
  _armQuat.setFromUnitVectors(_armRest, _armDir);
  arm.quaternion.copy(_armQuat);
}

// Seated kart pose. grips are wheel points in the avatar's local space.
// steer is -1..1, positive to the driver's right. Hands stay on those grips
// while the shoulders and the wheel turn with the steer.
// Avatar and kart both face local −Z. A limb hangs down −Y, so a positive
// rotation.x swings the feet and hands toward the nose. The old −1.15
// folded the legs backward, which read as kneeling.
const KART_LEG_FORWARD = 1.15;

export function poseKartDriver(avatar, steer, grips) {
  const { leftLeg, rightLeg, leftArm, rightArm } = avatar.userData.limbs;
  const turn = Math.max(-1, Math.min(1, steer));
  leftLeg.rotation.set(KART_LEG_FORWARD, 0, 0);
  rightLeg.rotation.set(KART_LEG_FORWARD, 0, 0);
  if (grips) {
    aimArm(leftArm, grips.left);
    aimArm(rightArm, grips.right);
  } else {
    leftArm.rotation.set(1.05, 0, 0.18);
    rightArm.rotation.set(1.05, 0, -0.18);
  }
  avatar.userData.torsoTurn = turn;
  if (avatar.userData.torso) avatar.userData.torso.rotation.y = turn * 0.55;
}

export function clearKartDriverPose(avatar) {
  const { leftLeg, rightLeg, leftArm, rightArm } = avatar.userData.limbs;
  leftLeg.rotation.set(0, 0, 0);
  rightLeg.rotation.set(0, 0, 0);
  leftArm.rotation.set(0, 0, 0);
  rightArm.rotation.set(0, 0, 0);
  for (const arm of [leftArm, rightArm]) {
    const mesh = arm.children[0];
    mesh.scale.y = 1;
    mesh.position.y = -(arm.userData.reach || 0.54) / 2;
    arm.userData.driveReach = arm.userData.reach;
  }
  avatar.userData.torsoTurn = 0;
  if (avatar.userData.torso) avatar.userData.torso.rotation.y = 0;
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
