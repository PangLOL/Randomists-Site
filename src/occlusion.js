import * as THREE from 'three';

// Foot camera keeps the chosen boom. Structural meshes the boom passes
// through (walls, ceilings, roofs, glass, doors) are not drawn, including
// a short stretch behind the lens so a surface the camera has entered
// stays invisible until the lens is clear of it. Floors, furniture, the
// avatar, and the car are not registered, so the figure and the ground
// around them stay on screen at any zoom.
const BEHIND = 0.5;

const entries = [];
const hidden = new Set();
const _behind = new THREE.Vector3();
const _right = new THREE.Vector3();
const _targets = Array.from({ length: 6 }, () => new THREE.Vector3());

function thicken(box) {
  for (const axis of ['x', 'y', 'z']) {
    if (box.max[axis] - box.min[axis] < 0.04) {
      box.min[axis] -= 0.03;
      box.max[axis] += 0.03;
    }
  }
}

export function markStructure(root, label = 'occluder') {
  if (!root) return root;
  root.traverse((node) => {
    if (!node.isMesh || node.userData.occlude) return;
    node.userData.occlude = 'structure';
    if (!node.name) node.name = label;
    node.updateWorldMatrix(true, false);
    const box = new THREE.Box3().setFromObject(node);
    if (box.isEmpty()) return;
    thicken(box);
    entries.push({ mesh: node, box });
  });
  return root;
}

function segmentHitsBox(p, q, box) {
  let tmin = 0;
  let tmax = 1;
  const origin = [p.x, p.y, p.z];
  const delta = [q.x - p.x, q.y - p.y, q.z - p.z];
  const min = [box.min.x, box.min.y, box.min.z];
  const max = [box.max.x, box.max.y, box.max.z];
  for (let i = 0; i < 3; i += 1) {
    if (Math.abs(delta[i]) < 1e-8) {
      if (origin[i] < min[i] || origin[i] > max[i]) return false;
      continue;
    }
    let t1 = (min[i] - origin[i]) / delta[i];
    let t2 = (max[i] - origin[i]) / delta[i];
    if (t1 > t2) {
      const swap = t1;
      t1 = t2;
      t2 = swap;
    }
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return false;
  }
  return true;
}

function pointBehind(cameraPos, target, out) {
  out.copy(cameraPos).sub(target);
  const len = out.length();
  if (len < 1e-4) {
    out.copy(cameraPos);
    return out;
  }
  out.multiplyScalar(BEHIND / len).add(cameraPos);
  return out;
}

function protectedMesh(mesh) {
  let node = mesh;
  while (node) {
    if (node.name === 'avatar' || node.name === 'carRig') return true;
    node = node.parent;
  }
  return false;
}

// A flat ceiling or roof still covers the room when the boom enters
// through a wall below it, so the segment test never crosses the slab.
// If the lens is above that slab and the avatar stands in its footprint,
// drop the whole slab. Walls stay on the segment test.
function avatarUnderSlab(box, cameraPos, feet) {
  const height = box.max.y - box.min.y;
  const spanX = box.max.x - box.min.x;
  const spanZ = box.max.z - box.min.z;
  if (height > 0.45 || spanX < 1.5 || spanZ < 1.5) return false;
  if (cameraPos.y < box.max.y) return false;
  return feet.x >= box.min.x && feet.x <= box.max.x && feet.z >= box.min.z && feet.z <= box.max.z;
}

export function updateOcclusion(camera, avatar, enabled) {
  for (const mesh of hidden) mesh.visible = true;
  hidden.clear();
  if (!enabled) return 0;

  const feet = avatar.position;
  _right.set(1, 0, 0).applyQuaternion(camera.quaternion);
  const aim = [
    [1.68, 0],
    [1.15, 0],
    [0.58, 0],
    [1.15, 0.36],
    [1.15, -0.36],
    // Above the crown, so a header or lintel the head passes under
    // still drops out instead of drawing a bar across the view.
    [2.4, 0],
  ];
  for (let i = 0; i < aim.length; i += 1) {
    const [y, side] = aim[i];
    const target = _targets[i];
    target.copy(feet);
    target.y += y;
    if (side) target.addScaledVector(_right, side);
  }

  for (const entry of entries) {
    if (protectedMesh(entry.mesh)) continue;
    let hit = avatarUnderSlab(entry.box, camera.position, feet);
    if (!hit) {
      for (const target of _targets) {
        pointBehind(camera.position, target, _behind);
        if (segmentHitsBox(_behind, target, entry.box)) {
          hit = true;
          break;
        }
      }
    }
    if (!hit) continue;
    entry.mesh.visible = false;
    hidden.add(entry.mesh);
  }
  return hidden.size;
}
