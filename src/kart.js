import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

// Lighter and shorter than the private car, with a quicker wheel and a
// lower top speed. Mass is relative to the car: the same surface impulse
// changes the kart's velocity by 1/mass. Top speed is the straight-line
// cap; steering lowers it in kartDrive.js.
export const KART_HANDLING = {
  id: 'kart',
  name: 'Go-kart',
  mass: 0.55,
  topSpeed: 22,
  reverse: 0.4,
  accel: 27,
  brake: 38,
  coast: 1.15,
  steer: 2.65,
  grip: 0.94,
  wheelBase: 1.04,
  halfTrack: 0.46,
  collide: 0.85,
  tireR: 0.17,
  halfW: 0.58,
  halfL: 0.96,
};

// Private car, street build, for the comparison. Top speed on the circuit
// comes from driveMax(); these are the rates the drive loop uses.
export const CAR_HANDLING = {
  mass: 1,
  accel: 16,
  brake: 30,
  coast: 1.8,
  steerBase: 1.1,
  wheelBase: 1.25,
  halfTrack: 0.76,
};

// Staggered start on the pit asphalt, in front of the pit buildings.
// Along-track x stays where the grass grid was. Nose points toward world -X,
// so the lap leaves the grid counterclockwise. Slot 4 stays empty.
const PIT_BAYS = [
  { id: 'kart-red', name: 'Red', color: '#e23b2f', x: 204.3, z: 176.1 },
  { id: 'kart-yellow', name: 'Yellow', color: '#f0c14a', x: 207.5, z: 174.3 },
  { id: 'kart-blue', name: 'Blue', color: '#2f6fe0', x: 210.7, z: 176.1 },
];

export const KART_PADDOCK = PIT_BAYS.map((bay) => ({
  ...bay,
  y: 0.06,
  yaw: Math.PI / 2,
}));

export const GO_KART_URL = '/assets/karts/go-kart.glb';

// File extents are about 2.08 m along Z and 1.32 m along X. Scale so the
// kart is about 1.9 m long, close to the old 1.16 m width.
const MODEL_LENGTH = 2.0892;
const TARGET_LENGTH = 1.9;
const MODEL_SCALE = TARGET_LENGTH / MODEL_LENGTH;

const WHEEL_EMPTIES = ['Empty043_22', 'Empty042_25', 'Empty041_29', 'Empty040_33'];
const BODY_MATERIAL = 'Body.001';
const FRAME_BLACK = '#111111';
const TIRE_GREY = '#3a3a3a';
const RIM_YELLOW = '#f0c400';
const WHEEL_GREY = '#3c4046';

const KART_SPEC = {
  id: 'kart',
  tireR: 0.182,
  halfW: 0.602,
  halfL: 0.95,
  collide: 0.85,
  spinAxis: 'x',
};

let template = null;
let loading = null;
const waiting = [];

export function loadGoKart() {
  if (!loading) {
    loading = fetchKart().catch((error) => {
      console.error('Go-kart mesh failed to load', error);
      throw error;
    });
  }
  return loading;
}

async function fetchKart() {
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(GO_KART_URL);
  template = prepareTemplate(gltf.scene);
  for (const slot of waiting) {
    mountKart(slot.group, slot.group.userData.paint || slot.color);
    paintKart(
      slot.group,
      slot.group.userData.paint || slot.color,
      slot.group.userData.kartPaint || slot.paint || '',
    );
  }
  waiting.length = 0;
}

function prepareTemplate(scene) {
  const root = new THREE.Group();
  root.name = 'go-kart-model';
  // The file nose is +Z. The rig drives along −Z.
  scene.rotation.y = Math.PI;
  scene.scale.setScalar(MODEL_SCALE);
  root.add(scene);
  root.updateMatrixWorld(true);

  const box = new THREE.Box3().setFromObject(root);
  const center = box.getCenter(new THREE.Vector3());
  scene.position.x -= center.x;
  scene.position.z -= center.z;
  scene.position.y -= box.min.y;
  root.updateMatrixWorld(true);

  const wheel = root.getObjectByName('steering_wheel_16');
  const column = root.getObjectByName('steering_column_15');
  // The column is parented under the wheel in the file. The wheel's tiny
  // scale is what cancels the column mesh's Sketchfab scale. attach keeps
  // that world size when the column is moved off the wheel, so the column
  // stays still while the rim turns. add() would drop the wheel scale and
  // stretch the column into a black sheet across the circuit.
  if (wheel && column) wheel.parent.attach(column);

  const wheels = [];
  for (const name of WHEEL_EMPTIES) {
    const empty = root.getObjectByName(name);
    if (!empty) continue;
    const pivot = new THREE.Group();
    pivot.name = `${name}-spin`;
    empty.parent.add(pivot);
    pivot.position.copy(empty.position);
    pivot.quaternion.copy(empty.quaternion);
    pivot.scale.copy(empty.scale);
    for (const child of [...empty.children]) {
      if (/rim|tyre/i.test(child.name)) pivot.attach(child);
    }
    wheels.push(pivot);
  }

  root.userData.wheels = wheels;
  root.userData.steerWheel = wheel;
  root.userData.steerRest = wheel ? wheel.quaternion.clone() : null;
  root.userData.seat = seatPoint(root);
  root.userData.grip = gripRadius(wheel);
  return root;
}

function seatPoint(root) {
  const seat = root.getObjectByName('seat003_13');
  const point = new THREE.Vector3(0, 0.12, 0.18);
  if (!seat) return point;
  const box = new THREE.Box3().setFromObject(seat);
  const center = box.getCenter(new THREE.Vector3());
  // Avatar origin is at the feet. Sit the hips down in the pan, against
  // the seat back, rather than on top of the cushion.
  root.worldToLocal(point.set(center.x, 0.07, center.z + 0.08));
  return point;
}

function gripRadius(wheel) {
  if (!wheel) return 0.12;
  const rim = wheel.getObjectByName('Object_37') || wheel.children.find((child) => child.isMesh);
  if (!rim) return 0.12;
  const box = new THREE.Box3().setFromObject(rim);
  const size = box.getSize(new THREE.Vector3());
  return Math.max(0.08, size.x * 0.42);
}

function partKind(node) {
  for (let current = node; current; current = current.parent) {
    const name = current.name || '';
    if (/^rim/i.test(name)) return 'rim';
    if (/^tyre/i.test(name)) return 'tyre';
    if (/frame/i.test(name)) return 'frame';
    if (/body_sheet/i.test(name)) return 'body';
  }
  return '';
}

function underSteerWheel(node) {
  for (let current = node; current; current = current.parent) {
    if (current.name === 'steering_wheel_16') return true;
  }
  return false;
}

function shadeKart(node, color) {
  const source = node.material;
  if (!source) return;
  const material = source.clone();
  const kind = partKind(node);
  if (kind === 'body' || material.name === BODY_MATERIAL) {
    material.color.set(color);
    // The file paint is a dark metal. Drop the metal so the kart colour reads.
    material.metalness = 0.12;
    material.roughness = 0.46;
  } else if (kind === 'frame') {
    material.color.set(FRAME_BLACK);
    material.metalness = 0.35;
    material.roughness = 0.55;
  } else if (kind === 'tyre') {
    material.color.set(TIRE_GREY);
    material.metalness = 0;
    material.roughness = 0.86;
  } else if (kind === 'rim') {
    material.color.set(RIM_YELLOW);
    material.metalness = 0.28;
    material.roughness = 0.38;
  }
  node.material = material;
}

function paintSteerWheel(wheel, color) {
  if (!wheel) return;
  wheel.updateMatrixWorld(true);
  const rim = wheel.getObjectByName('Object_37');
  for (const child of [...wheel.children]) {
    if (!child.isMesh || child === rim) continue;
    const material = child.material.clone();
    material.color.set(WHEEL_GREY);
    material.metalness = 0.12;
    material.roughness = 0.58;
    child.material = material;
    child.castShadow = true;
  }
  if (!rim) return;
  rim.updateMatrixWorld(true);
  const source = rim.geometry;
  const index = source.index;
  const buckets = { left: [], right: [], top: [], bottom: [] };
  const point = new THREE.Vector3();
  const centre = new THREE.Vector3();
  const triCount = index ? index.count / 3 : source.attributes.position.count / 3;
  for (let tri = 0; tri < triCount; tri++) {
    const ids = index
      ? [index.getX(tri * 3), index.getX(tri * 3 + 1), index.getX(tri * 3 + 2)]
      : [tri * 3, tri * 3 + 1, tri * 3 + 2];
    centre.set(0, 0, 0);
    for (const id of ids) {
      point.fromBufferAttribute(source.attributes.position, id);
      rim.localToWorld(point);
      wheel.worldToLocal(point);
      centre.add(point);
    }
    centre.multiplyScalar(1 / 3);
    const sector = Math.abs(centre.x) >= Math.abs(centre.y)
      ? (centre.x < 0 ? 'left' : 'right')
      : (centre.y < 0 ? 'bottom' : 'top');
    buckets[sector].push(ids[0], ids[1], ids[2]);
  }
  for (const [sector, ids] of Object.entries(buckets)) {
    if (!ids.length) continue;
    const geometry = source.clone();
    geometry.setIndex(ids);
    const material = rim.material.clone();
    const grip = sector === 'left' || sector === 'right';
    material.color.set(grip ? color : WHEEL_GREY);
    material.metalness = 0.08;
    material.roughness = 0.62;
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `steer-rim-${sector}`;
    mesh.position.copy(rim.position);
    mesh.quaternion.copy(rim.quaternion);
    mesh.scale.copy(rim.scale);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    rim.parent.add(mesh);
  }
  rim.parent.remove(rim);
}

function mountKart(group, color) {
  const model = template.clone(true);
  const wheels = [];
  let steerWheel = null;
  model.traverse((node) => {
    if (node.name.endsWith('-spin')) wheels.push(node);
    if (node.name === 'steering_wheel_16') steerWheel = node;
    if (!node.isMesh) return;
    node.castShadow = true;
    node.receiveShadow = true;
    if (!underSteerWheel(node)) shadeKart(node, color);
  });
  paintSteerWheel(steerWheel, color);
  group.add(model);
  group.userData.wheels = wheels;
  group.userData.steerWheel = steerWheel;
  group.userData.steerRest = template.userData.steerRest.clone();
  group.userData.seat = template.userData.seat.clone();
  group.userData.grip = template.userData.grip;
}

function isBodyPanel(node) {
  if (!node.isMesh || underSteerWheel(node)) return false;
  const kind = partKind(node);
  return kind === 'body' || node.material?.name === BODY_MATERIAL;
}

function bodyPanels(group) {
  const meshes = [];
  group.traverse((node) => {
    if (isBodyPanel(node)) meshes.push(node);
  });
  return meshes;
}

function recolorSteerGrips(group, color) {
  for (const name of ['steer-rim-left', 'steer-rim-right']) {
    const mesh = group.getObjectByName(name);
    if (mesh?.material?.color) mesh.material.color.set(color);
  }
}

function clearKartMaps(group) {
  const seen = new Set();
  for (const node of bodyPanels(group)) {
    const material = node.material;
    if (!material || seen.has(material)) continue;
    seen.add(material);
    if (material.map && material.map !== group.userData.kartTexture) material.map.dispose();
    material.map = null;
    material.needsUpdate = true;
  }
  if (group.userData.kartTexture) {
    group.userData.kartTexture.dispose();
    group.userData.kartTexture = null;
  }
}

function applyKartColor(group, color) {
  for (const node of bodyPanels(group)) node.material.color.set(color);
  recolorSteerGrips(group, color);
}

function kartPaintTexture(color, image) {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 64, 64);
  if (image) ctx.drawImage(image, 0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

// Body panels take the base colour. Drawn graphics composite onto that
// colour and map through the kart UVs, the same way suit paint maps onto
// the avatar. Tyres, frame, seat, and engine stay as modelled.
export function paintKart(group, color, paint = '') {
  if (!group) return;
  const nextColor = color || '#2f6fe0';
  const nextPaint = typeof paint === 'string' ? paint : '';
  group.userData.paint = nextColor;
  group.userData.kartPaint = nextPaint;
  const slot = waiting.find((entry) => entry.group === group);
  if (slot) {
    slot.color = nextColor;
    slot.paint = nextPaint;
  }
  if (!group.children.length) return;

  const generation = (group.userData.paintGeneration || 0) + 1;
  group.userData.paintGeneration = generation;
  clearKartMaps(group);
  applyKartColor(group, nextColor);
  if (!nextPaint) return;

  const image = new Image();
  image.onload = () => {
    if (group.userData.paintGeneration !== generation) return;
    const texture = kartPaintTexture(nextColor, image);
    group.userData.kartTexture = texture;
    const seen = new Set();
    for (const node of bodyPanels(group)) {
      const material = node.material;
      if (!material || seen.has(material)) continue;
      seen.add(material);
      material.map = texture;
      material.color.set('#ffffff');
      material.needsUpdate = true;
    }
  };
  image.src = nextPaint;
}

export function createKart(color, paint = '') {
  const group = new THREE.Group();
  group.name = 'go-kart';
  group.userData.vehicleKind = 'kart';
  group.userData.spec = { ...KART_SPEC };
  group.userData.wheels = [];
  group.userData.paint = color;
  group.userData.kartPaint = paint || '';
  if (template) {
    mountKart(group, color);
    paintKart(group, color, paint);
  } else waiting.push({ group, color, paint: paint || '' });
  return group;
}

export function recolorKart(group, color, paint) {
  paintKart(group, color, paint ?? group?.userData?.kartPaint ?? '');
}
