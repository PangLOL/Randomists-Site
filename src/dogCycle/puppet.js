import * as THREE from 'three';
import { BONE_NAMES, BONE_PARENT, buildRestLocal } from './bones.js';
import { applyPose, capturePose } from './pose.js';
import { legPole, solveLeg } from './ik.js';

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const dir = new THREE.Vector3();
const hipPos = new THREE.Vector3();
const chestPos = new THREE.Vector3();
const along = new THREE.Vector3();

function noRaycast() {}

function regionColor(id) {
  if (id.startsWith('tail')) return 0xd5b4e2;
  if (id.startsWith('neck') || id === 'head') return 0xf0d48a;
  if (id.includes('Right')) return 0xb3c0ce;
  return 0xf4f7fb;
}

function regionRadius(id, metrics) {
  if (id.startsWith('tail')) return 0.02 + (6 - Number(id.slice(4))) * 0.006;
  if (id.startsWith('neck') || id === 'head') return metrics.thick * 0.55;
  return metrics.thick * 0.48;
}

function addJoint(bone, hitRadius) {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffd25a,
    emissive: 0x3a2a00,
    emissiveIntensity: 0.2,
    roughness: 0.38,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), material);
  mesh.castShadow = true;
  mesh.userData = { role: 'joint', id: bone.name };
  bone.add(mesh);

  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(hitRadius, 8, 8),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  hit.userData = { role: 'joint', id: bone.name };
  bone.add(hit);
  return { mesh, material };
}

function addHandle(bone, id, chain, hitRadius) {
  const material = new THREE.MeshStandardMaterial({
    color: 0x00b4e6,
    emissive: 0x007ea3,
    emissiveIntensity: 0.45,
    roughness: 0.32,
  });
  const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), material);
  mesh.castShadow = true;
  mesh.userData = { role: 'ik', id, chain };
  bone.add(mesh);
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(hitRadius, 8, 8),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false,
    }),
  );
  hit.userData = { role: 'ik', id, chain };
  bone.add(hit);
  return material;
}

function plantFeet(bones, metrics) {
  for (const prefix of ['foreLeft', 'foreRight', 'hindLeft', 'hindRight']) {
    const root = bones[`${prefix}Root`];
    root.updateWorldMatrix(true, true);
    const rootPos = root.getWorldPosition(new THREE.Vector3());
    const zBias = prefix.startsWith('fore') ? 0.04 : -0.03;
    const target = new THREE.Vector3(rootPos.x, metrics.pawY, rootPos.z + zBias);
    solveLeg(
      root,
      bones[`${prefix}Knee`],
      bones[`${prefix}Ankle`],
      bones[`${prefix}Paw`],
      target,
      legPole(rootPos, prefix),
    );
  }
}

function orientAlong(object, direction) {
  const z = direction.clone().normalize();
  const x = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), z);
  if (x.lengthSq() < 1e-8) x.set(1, 0, 0);
  x.normalize();
  const y = new THREE.Vector3().crossVectors(z, x).normalize();
  object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

export function createPuppet() {
  const built = buildRestLocal();
  const { metrics } = built;
  const rig = new THREE.Group();
  rig.name = 'dogRig';
  const bones = {};

  for (const name of BONE_NAMES) {
    const group = new THREE.Group();
    group.name = name;
    bones[name] = group;
  }
  for (const name of BONE_NAMES) {
    const parentName = BONE_PARENT[name];
    (parentName ? bones[parentName] : rig).add(bones[name]);
  }
  applyPose(bones, built.pose);

  const shaftGeo = new THREE.CylinderGeometry(1, 1, 1, 8);
  const segments = [];
  const joints = {};

  function addSegment(parentBone, child, color, radius, roleId) {
    const mesh = new THREE.Mesh(
      shaftGeo,
      new THREE.MeshStandardMaterial({ color, roughness: 0.46, metalness: 0.02 }),
    );
    mesh.castShadow = true;
    mesh.userData = { role: 'joint', id: roleId };
    parentBone.add(mesh);
    segments.push({ mesh, child, radius });
  }

  for (const name of BONE_NAMES) {
    const hit = name.startsWith('tail') ? 0.09 : 0.15;
    joints[name] = addJoint(bones[name], hit);
    const parentName = BONE_PARENT[name];
    if (!parentName) continue;
    addSegment(bones[parentName], bones[name], regionColor(name), regionRadius(name, metrics), parentName);
  }

  const tailTip = new THREE.Group();
  tailTip.name = 'tailTip';
  tailTip.position.set(0, 0, -metrics.tailSeg);
  bones.tail5.add(tailTip);
  addSegment(bones.tail5, tailTip, regionColor('tail5'), regionRadius('tail5', metrics), 'tail5');
  const tailHandle = addHandle(tailTip, 'tail5', 'tail', 0.2);
  tailTip.userData = { role: 'ik', id: 'tail5', chain: 'tail' };

  for (const prefix of ['foreLeft', 'foreRight', 'hindLeft', 'hindRight']) {
    addHandle(bones[`${prefix}Paw`], `${prefix}Paw`, 'leg', 0.2);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(metrics.thick * 1.7, Math.max(0.03, metrics.pawY * 0.85), metrics.foot * 0.75),
      new THREE.MeshStandardMaterial({ color: 0xfff6df, roughness: 0.6 }),
    );
    pad.position.set(0, -metrics.pawY * 0.3, metrics.foot * 0.12);
    pad.raycast = noRaycast;
    pad.castShadow = true;
    bones[`${prefix}Paw`].add(pad);
  }

  const headMat = new THREE.MeshStandardMaterial({ color: 0xf3d48a, roughness: 0.48 });
  const skull = new THREE.Mesh(new THREE.SphereGeometry(metrics.headR * 0.62, 20, 14), headMat);
  skull.position.set(0, metrics.headR * 0.02, metrics.headR * 0.12);
  skull.raycast = noRaycast;
  skull.castShadow = true;
  bones.head.add(skull);
  const snout = new THREE.Mesh(new THREE.SphereGeometry(metrics.headR * 0.28, 14, 10), headMat);
  snout.scale.set(1, 0.78, 1.45);
  snout.position.set(0, -metrics.headR * 0.08, metrics.headR * 0.7);
  snout.raycast = noRaycast;
  snout.castShadow = true;
  bones.head.add(snout);
  for (const x of [1, -1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(metrics.headR * 0.26, 10, 8), headMat);
    ear.scale.set(0.5, 1.2, 0.38);
    ear.position.set(x * metrics.headR * 0.4, metrics.headR * 0.48, 0.02);
    ear.raycast = noRaycast;
    ear.castShadow = true;
    bones.head.add(ear);
  }
  const headHandle = addHandle(bones.head, 'head', 'head', 0.2);

  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color: 0x6e93a8,
      transparent: true,
      opacity: 0.2,
      roughness: 0.55,
      depthWrite: false,
    }),
  );
  torso.raycast = noRaycast;
  rig.add(torso);

  const spine = new THREE.Mesh(
    shaftGeo,
    new THREE.MeshStandardMaterial({ color: 0x3ec6e0, roughness: 0.35, emissive: 0x0c4a5a, emissiveIntensity: 0.25 }),
  );
  spine.raycast = noRaycast;
  spine.castShadow = true;
  rig.add(spine);

  plantFeet(bones, metrics);
  const rest = capturePose(bones);

  function syncSegment(entry) {
    const len = entry.child.position.length();
    if (len < 1e-4) {
      entry.mesh.visible = false;
      return;
    }
    entry.mesh.visible = true;
    entry.mesh.position.copy(entry.child.position).multiplyScalar(0.5);
    dir.copy(entry.child.position).multiplyScalar(1 / len);
    entry.mesh.quaternion.setFromUnitVectors(Y_AXIS, dir);
    entry.mesh.scale.set(entry.radius, len, entry.radius);
  }

  function sync(selectedId) {
    for (const entry of segments) syncSegment(entry);
    bones.hip.getWorldPosition(hipPos);
    bones.chest.getWorldPosition(chestPos);
    along.subVectors(chestPos, hipPos);
    const span = along.length() || 0.001;
    along.multiplyScalar(1 / span);
    const mid = hipPos.clone().add(chestPos).multiplyScalar(0.5);
    torso.position.copy(mid);
    orientAlong(torso, along);
    const overhang = metrics.bodyLen * 0.4;
    torso.scale.set(metrics.rx * 2.25, metrics.ry * 2.05, span + overhang);
    spine.position.copy(mid);
    spine.quaternion.setFromUnitVectors(Y_AXIS, along);
    spine.scale.set(0.045, span, 0.045);

    for (const name of BONE_NAMES) {
      const on = name === selectedId;
      const { mesh, material } = joints[name];
      material.emissive.set(on ? 0xfff6d0 : 0x3a2a00);
      material.emissiveIntensity = on ? 0.9 : 0.18;
      mesh.scale.setScalar(on ? 1.45 : 1);
    }
    headHandle.emissiveIntensity = selectedId === 'head' ? 0.9 : 0.45;
    tailHandle.emissiveIntensity = selectedId === 'tail5' ? 0.9 : 0.45;
  }

  return { rig, bones, rest, metrics, tailTip, sync };
}
