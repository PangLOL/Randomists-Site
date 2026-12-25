import * as THREE from 'three';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';

export const POSITION_FONT_URL = '/assets/fonts/helvetiker_bold.typeface.json';

// Places 1-3 are trophy cups. Places 4-10 use the same floating 3D text.
// 4TH and 5TH were specified; 6TH through 10TH follow that same style
// because no separate charm was chosen for those places.
export const PLACE_MARKS = {
  1: { kind: 'trophy', metal: 'gold', label: '1st', color: '#f5c518' },
  2: { kind: 'trophy', metal: 'silver', label: '2nd', color: '#d5dbe3' },
  3: { kind: 'trophy', metal: 'bronze', label: '3rd', color: '#c47a3a' },
  4: { kind: 'text', text: '4TH', label: '4th', color: '#f4efe6' },
  5: { kind: 'text', text: '5TH', label: '5th', color: '#f4efe6' },
  6: { kind: 'text', text: '6TH', label: '6th', color: '#f4efe6' },
  7: { kind: 'text', text: '7TH', label: '7th', color: '#f4efe6' },
  8: { kind: 'text', text: '8TH', label: '8th', color: '#f4efe6' },
  9: { kind: 'text', text: '9TH', label: '9th', color: '#f4efe6' },
  10: { kind: 'text', text: '10TH', label: '10th', color: '#f4efe6' },
};

export function clampPosition(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 10) return null;
  return n;
}

export function placeLabel(position) {
  return PLACE_MARKS[position]?.label || '';
}

let fontPromise = null;

export function loadPositionFont() {
  if (!fontPromise) {
    fontPromise = new FontLoader().loadAsync(POSITION_FONT_URL);
  }
  return fontPromise;
}

function metalMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness: 0.82,
    roughness: 0.28,
    emissive: color,
    emissiveIntensity: 0.12,
  });
}

function addMesh(group, geometry, material, x, y, z) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  group.add(mesh);
  return mesh;
}

export function createTrophy(color) {
  const group = new THREE.Group();
  group.name = 'trophy-cup';
  const metal = metalMaterial(color);
  const dark = metalMaterial('#3a2a18');

  addMesh(group, new THREE.CylinderGeometry(0.2, 0.14, 0.24, 18), metal, 0, 0.4, 0);
  addMesh(group, new THREE.TorusGeometry(0.2, 0.02, 8, 18), metal, 0, 0.52, 0).rotation.x = Math.PI / 2;
  const left = addMesh(group, new THREE.TorusGeometry(0.085, 0.018, 8, 14, Math.PI), metal, -0.2, 0.4, 0);
  left.rotation.z = Math.PI / 2;
  const right = addMesh(group, new THREE.TorusGeometry(0.085, 0.018, 8, 14, Math.PI), metal, 0.2, 0.4, 0);
  right.rotation.z = -Math.PI / 2;
  addMesh(group, new THREE.CylinderGeometry(0.04, 0.05, 0.14, 12), metal, 0, 0.21, 0);
  addMesh(group, new THREE.CylinderGeometry(0.14, 0.15, 0.055, 16), dark, 0, 0.11, 0);
  addMesh(group, new THREE.CylinderGeometry(0.17, 0.17, 0.04, 16), metal, 0, 0.06, 0);
  return group;
}

export function createPlaceText(text, font, color) {
  const geometry = new TextGeometry(text, {
    font,
    size: 0.34,
    depth: 0.07,
    curveSegments: 6,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  geometry.translate(-(box.max.x + box.min.x) / 2, -box.min.y, -(box.max.z + box.min.z) / 2);
  const material = new THREE.MeshStandardMaterial({
    color,
    metalness: 0.25,
    roughness: 0.38,
    emissive: color,
    emissiveIntensity: 0.18,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.name = `place-text-${text}`;
  return mesh;
}

export function createPositionMarker(position, font) {
  const spec = PLACE_MARKS[position];
  const root = new THREE.Group();
  root.name = `position-marker-${position}`;
  root.userData.position = position;
  if (!spec) return root;
  if (spec.kind === 'trophy') {
    root.add(createTrophy(spec.color));
  } else if (font) {
    root.add(createPlaceText(spec.text, font, spec.color));
  }
  return root;
}

export function markerLift(avatar) {
  const height = avatar?.userData?.standingHeight || 1.75;
  const scaleY = avatar?.scale?.y || 1;
  return height * scaleY + 0.28;
}

export function updatePositionMarker(marker, avatar, camera, time) {
  if (!marker || !avatar) return;
  const bob = Math.sin(time * 2.4) * 0.06;
  marker.position.set(avatar.position.x, avatar.position.y + markerLift(avatar) + bob, avatar.position.z);
  if (camera) {
    marker.rotation.y = Math.atan2(camera.position.x - marker.position.x, camera.position.z - marker.position.z);
  }
  marker.visible = avatar.visible !== false;
}
