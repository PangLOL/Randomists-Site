import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { normalizeKartNumber as normalizeKartText } from '../shared/avatarConfig.js';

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
  // Lift-off keeps rolling. Mass and drag bleed speed off over several
  // seconds instead of pulling the kart straight down to a stop.
  coast: 0.22,
  steer: 2.65,
  // Slide still uses this overall value. Per-tire grip lives in KART_TIRE_GRIP.
  grip: 0.94,
  wheelBase: 1.04,
  halfTrack: 0.46,
  collide: 0.85,
  tireR: 0.17,
  halfW: 0.58,
  halfL: 0.96,
};

// Per-tire grip, kept as its own tunable so weather can change each
// contact patch later. Dry asphalt starts at the kart's current 0.94.
export const KART_TIRE_GRIP = {
  frontLeft: 0.94,
  frontRight: 0.94,
  rearLeft: 0.94,
  rearRight: 0.94,
};

export function kartFrontTireGrip(tires = KART_TIRE_GRIP) {
  return ((Number(tires.frontLeft) || 0) + (Number(tires.frontRight) || 0)) / 2;
}

export function kartRearTireGrip(tires = KART_TIRE_GRIP) {
  return ((Number(tires.rearLeft) || 0) + (Number(tires.rearRight) || 0)) / 2;
}

export const CAR_TIRE_GRIP = {
  frontLeft: 0.7,
  frontRight: 0.7,
  rearLeft: 0.7,
  rearRight: 0.7,
};

export function kartAverageTireGrip(tires = KART_TIRE_GRIP) {
  return (
    (Number(tires.frontLeft) || 0)
    + (Number(tires.frontRight) || 0)
    + (Number(tires.rearLeft) || 0)
    + (Number(tires.rearRight) || 0)
  ) / 4;
}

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
  buildPaintMasks(template);
  for (const slot of waiting) {
    mountKart(slot.group, slot.group.userData.paint || slot.color);
    paintKart(
      slot.group,
      slot.group.userData.paint || slot.color,
      slot.group.userData.kartPaints || slot.paint || '',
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
  attachRearPlate(group);
  group.userData.wheels = wheels;
  group.userData.steerWheel = steerWheel;
  group.userData.steerRest = template.userData.steerRest.clone();
  group.userData.seat = template.userData.seat.clone();
  group.userData.grip = template.userData.grip;
}

export const KART_PAINT_SIZE = 320;
// The rear plate is drawn after bloom. White plate pixels otherwise bloom,
// which turns the border into a halo and washes invert text toward the plate.
export const REAR_PLATE_LAYER = 1;
export const KART_PAINT_PARTS = [
  { id: 'front', label: 'Front bumper', field: 'kartPaintFront' },
  { id: 'side', label: 'Side bumper', field: 'kartPaintSide' },
  { id: 'rear', label: 'Rear bumper', field: 'kartPaintRear' },
];

const paintMasks = { front: null, side: null, sideRight: null, rear: null };
const numberSpots = { front: null, rear: null, left: null, right: null };
let sideBake = null;
// Rear bumper is an open frame. The licence plate is its own face, mounted
// on the lower rail, rather than a stamp squeezed onto that thin edge.
let rearPlateMount = null;

function isBodyPanel(node) {
  if (!node.isMesh || underSteerWheel(node)) return false;
  const kind = partKind(node);
  return kind === 'body' || node.material?.name === BODY_MATERIAL;
}

export function bumperPart(node) {
  for (let current = node; current; current = current.parent) {
    const name = current.name || '';
    if (/body_sheet_front/i.test(name)) return 'front';
    if (/body_sheet_side/i.test(name)) return 'side';
    if (/body_sheet_rare|body_sheet_rear/i.test(name)) return 'rear';
  }
  return '';
}

export function bumperSide(node) {
  for (let current = node; current; current = current.parent) {
    const name = current.name || '';
    if (/body_sheet_side_left/i.test(name)) return 'left';
    if (/body_sheet_side_ryt|body_sheet_side_right/i.test(name)) return 'right';
  }
  return '';
}

function bodyPanels(group) {
  const meshes = [];
  group.traverse((node) => {
    if (isBodyPanel(node)) meshes.push(node);
  });
  return meshes;
}

function isLiveryPanel(node) {
  return isBodyPanel(node) && node.material?.name === BODY_MATERIAL;
}

const PAINT_UV_PAD = 0.07;

function cloneMeshGeometry(mesh) {
  if (!mesh.geometry || mesh.geometry.userData?.paintProjected) return;
  mesh.geometry = mesh.geometry.clone();
  mesh.geometry.userData.paintProjected = true;
}

function worldBounds(meshes) {
  const box = new THREE.Box3();
  for (const mesh of meshes) {
    mesh.updateMatrixWorld(true);
    box.expandByObject(mesh);
  }
  return box;
}

function writeProjectedUvs(mesh, mapPoint) {
  cloneMeshGeometry(mesh);
  const pos = mesh.geometry.attributes.position;
  let uv = mesh.geometry.attributes.uv;
  if (!uv || uv.count !== pos.count) {
    uv = new THREE.BufferAttribute(new Float32Array(pos.count * 2), 2);
    mesh.geometry.setAttribute('uv', uv);
  }
  const point = new THREE.Vector3();
  mesh.updateMatrixWorld(true);
  for (let i = 0; i < pos.count; i += 1) {
    point.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    const mapped = mapPoint(point);
    uv.setXY(i, mapped.u, mapped.v);
  }
  uv.needsUpdate = true;
}

function axisSpan(min, max) {
  return Math.max(1e-4, max - min);
}

// Rear and side bumper UVs collapse into scraps or outlines. Project the
// mesh face onto the paint pad with one scale, so the silhouette keeps the
// bumper's proportions and every painted pixel lands back on that mesh.
function projectFaceUvs(meshes, axisU, flipU) {
  if (!meshes.length) return;
  const box = worldBounds(meshes);
  const minU = axisU === 'z' ? box.min.z : box.min.x;
  const maxU = axisU === 'z' ? box.max.z : box.max.x;
  const spanU = axisSpan(minU, maxU);
  const spanV = axisSpan(box.min.y, box.max.y);
  const usable = 1 - PAINT_UV_PAD * 2;
  const scale = usable / Math.max(spanU, spanV);
  const originU = (1 - spanU * scale) / 2;
  const originV = (1 - spanV * scale) / 2;
  for (const mesh of meshes) {
    writeProjectedUvs(mesh, (point) => {
      const along = originU + ((axisU === 'z' ? point.z : point.x) - minU) * scale;
      return {
        u: flipU ? 1 - along : along,
        v: originV + (point.y - box.min.y) * scale,
      };
    });
  }
}

function projectRearUvs(meshes) {
  // flipU false keeps the pad left-to-right with the view from behind the kart.
  projectFaceUvs(meshes, 'x', false);
}

function projectSideUvs(leftMeshes, rightMeshes) {
  projectFaceUvs([...leftMeshes, ...rightMeshes], 'z', true);
}

function rasterizeMask(meshes, size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = '#ffffff';
  for (const mesh of meshes) {
    const uv = mesh.geometry?.attributes?.uv;
    if (!uv) continue;
    const index = mesh.geometry.index;
    const triCount = index ? index.count / 3 : uv.count / 3;
    for (let tri = 0; tri < triCount; tri += 1) {
      ctx.beginPath();
      for (let corner = 0; corner < 3; corner += 1) {
        const id = index ? index.getX(tri * 3 + corner) : tri * 3 + corner;
        const x = uv.getX(id) * size;
        // CanvasTexture flipY is on, so canvas top is v = 1.
        const y = (1 - uv.getY(id)) * size;
        if (corner === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  return canvas;
}

function meshWorldPoints(mesh) {
  mesh.updateMatrixWorld(true);
  const pos = mesh.geometry.attributes.position;
  const uv = mesh.geometry.attributes.uv;
  const normal = mesh.geometry.attributes.normal;
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const points = [];
  for (let i = 0; i < pos.count; i += 1) {
    const world = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    const n = normal
      ? new THREE.Vector3().fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize()
      : new THREE.Vector3();
    points.push({ x: world.x, y: world.y, z: world.z, u: uv.getX(i), v: uv.getY(i), nx: n.x, ny: n.y, nz: n.z });
  }
  const index = mesh.geometry.index;
  const ids = [];
  if (index) {
    for (let i = 0; i < index.count; i += 1) ids.push(index.getX(i));
  } else {
    for (let i = 0; i < pos.count; i += 1) ids.push(i);
  }
  return { points, ids };
}

function findBodyMesh(root, test) {
  let found = null;
  root.traverse((node) => {
    if (found || !node.isMesh || !isLiveryPanel(node)) return;
    for (let current = node; current; current = current.parent) {
      if (test(current.name || '')) {
        found = node;
        return;
      }
    }
  });
  return found;
}

function maskIslands(mask) {
  const size = mask.width;
  const alpha = mask.getContext('2d').getImageData(0, 0, size, size).data;
  const labels = new Int32Array(size * size);
  labels.fill(-1);
  const islands = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const start = y * size + x;
      if (labels[start] >= 0 || alpha[start * 4 + 3] < 20) continue;
      const id = islands.length;
      const stack = [[x, y]];
      labels[start] = id;
      let count = 0;
      let sx = 0;
      let sy = 0;
      let minX = size;
      let maxX = 0;
      let minY = size;
      let maxY = 0;
      while (stack.length) {
        const [cx, cy] = stack.pop();
        count += 1;
        sx += cx;
        sy += cy;
        minX = Math.min(minX, cx);
        maxX = Math.max(maxX, cx);
        minY = Math.min(minY, cy);
        maxY = Math.max(maxY, cy);
        for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const i = ny * size + nx;
          if (labels[i] >= 0 || alpha[i * 4 + 3] < 20) continue;
          labels[i] = id;
          stack.push([nx, ny]);
        }
      }
      islands.push({
        id,
        count,
        x: sx / count,
        y: sy / count,
        minX,
        maxX,
        minY,
        maxY,
        hits: 0,
        points: [],
      });
    }
  }
  return { size, labels, islands };
}

// The front bumper UV joins a narrow nose panel to the wide face. The
// vertex centroid lands on that narrow join, so the overlay is placed on
// the widest solid band of the chosen island instead.
function islandBand(mask, labels, island) {
  const size = mask.width;
  const tall = (island.maxY - island.minY) > (island.maxX - island.minX) * 1.35;
  const lines = [];
  const limit = tall ? island.maxX : island.maxY;
  const startAt = tall ? island.minX : island.minY;
  for (let pos = startAt; pos <= limit; pos += 1) {
    let best = null;
    let runStart = -1;
    const end = tall ? island.maxY : island.maxX;
    const from = tall ? island.minY : island.minX;
    for (let cursor = from; cursor <= end + 1; cursor += 1) {
      const x = tall ? pos : cursor;
      const y = tall ? cursor : pos;
      const on = cursor <= end && labels[y * size + x] === island.id;
      if (on && runStart < 0) runStart = cursor;
      if (!on && runStart >= 0) {
        const run = { a: runStart, b: cursor - 1, len: cursor - runStart };
        if (!best || run.len > best.len) best = run;
        runStart = -1;
      }
    }
    if (best) lines.push({ pos, ...best });
  }
  if (!lines.length) return null;
  const peak = lines.reduce((best, line) => (line.len > best.len ? line : best), lines[0]);
  let bandMin = peak.pos;
  let bandMax = peak.pos;
  const wideEnough = (line) => line && line.len >= peak.len * 0.72;
  const byPos = new Map(lines.map((line) => [line.pos, line]));
  while (wideEnough(byPos.get(bandMin - 1))) bandMin -= 1;
  while (wideEnough(byPos.get(bandMax + 1))) bandMax += 1;
  const mid = byPos.get(Math.round((bandMin + bandMax) / 2)) || peak;
  const along = mid.len;
  const across = bandMax - bandMin + 1;
  if (tall) {
    return {
      x: (bandMin + bandMax) / 2,
      y: (mid.a + mid.b) / 2,
      along,
      across,
      tall: true,
    };
  }
  return {
    x: (mid.a + mid.b) / 2,
    y: (bandMin + bandMax) / 2,
    along,
    across,
    tall: false,
  };
}

function canvasSlope(points, axis, size) {
  if (points.length < 3) return { x: 1, y: 0 };
  let meanA = 0;
  let meanX = 0;
  let meanY = 0;
  for (const point of points) {
    meanA += axis(point);
    meanX += point.u * size;
    meanY += (1 - point.v) * size;
  }
  meanA /= points.length;
  meanX /= points.length;
  meanY /= points.length;
  let covX = 0;
  let covY = 0;
  let varA = 0;
  for (const point of points) {
    const delta = axis(point) - meanA;
    covX += delta * (point.u * size - meanX);
    covY += delta * ((1 - point.v) * size - meanY);
    varA += delta * delta;
  }
  if (varA < 1e-8) return { x: 1, y: 0 };
  return { x: covX / varA, y: covY / varA };
}

function islandSpot(mesh, pred, screenRight, mask) {
  if (!mask) return null;
  const data = meshWorldPoints(mesh);
  const face = data.points.filter(pred);
  const samples = face.length ? face : data.points;
  const { size, labels, islands } = maskIslands(mask);
  if (!islands.length) return null;
  for (const point of samples) {
    const x = Math.max(0, Math.min(size - 1, Math.round(point.u * size)));
    const y = Math.max(0, Math.min(size - 1, Math.round((1 - point.v) * size)));
    const label = labels[y * size + x];
    if (label < 0) continue;
    islands[label].hits += 1;
    islands[label].points.push(point);
  }
  const visible = islands.filter((island) => island.hits > 0);
  const largest = islands.reduce((best, island) => (island.count > best.count ? island : best), islands[0]);
  const faced = visible.length
    ? visible.reduce((best, island) => (island.count > best.count ? island : best), visible[0])
    : largest;
  // The side pods keep their broad outer panel on the largest island. A
  // stricter outward-normal test can land only on a thin lip, which hides
  // the overlay. Prefer that broad panel when it dwarfs the lip.
  const island = largest.count > faced.count * 2 ? largest : faced;
  // Place the overlay on the outward skin of the chosen island. The rear
  // bumper packs that skin into a narrow UV strip, and the inner lip would
  // otherwise pull the text off the face players actually see.
  const outward = [];
  let minX = size;
  let maxX = 0;
  let minY = size;
  let maxY = 0;
  for (const point of data.points) {
    if (!pred(point)) continue;
    const x = point.u * size;
    const y = (1 - point.v) * size;
    const ix = Math.max(0, Math.min(size - 1, Math.round(x)));
    const iy = Math.max(0, Math.min(size - 1, Math.round(y)));
    if (labels[iy * size + ix] !== island.id) continue;
    outward.push(point);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  const use = outward.length >= 3 ? outward : island.points;
  if (!use.length) {
    for (const point of data.points) {
      const x = Math.max(0, Math.min(size - 1, Math.round(point.u * size)));
      const y = Math.max(0, Math.min(size - 1, Math.round((1 - point.v) * size)));
      if (labels[y * size + x] === island.id) use.push(point);
    }
  }
  const right = canvasSlope(use, screenRight, size);
  const up = canvasSlope(use, (point) => point.y, size);
  const band = islandBand(mask, labels, island);
  let angle = Math.atan2(right.y, right.x);
  const width = Math.max(8, band ? (band.tall ? band.across : band.along) : (outward.length >= 3 ? maxX - minX : island.maxX - island.minX));
  const height = Math.max(8, band ? (band.tall ? band.along : band.across) : (outward.length >= 3 ? maxY - minY : island.maxY - island.minY));
  // A tall narrow skin, such as the rear bumper strip, reads across the kart
  // only when the baseline follows the long UV axis.
  if (height > width * 1.6) angle = right.y >= 0 ? Math.PI / 2 : -Math.PI / 2;
  else if (width > height * 1.6) angle = right.x >= 0 ? 0 : Math.PI;
  const textUpX = Math.sin(angle);
  const textUpY = -Math.cos(angle);
  const upLen = Math.hypot(up.x, up.y) || 1;
  const flipX = textUpX * (up.x / upLen) + textUpY * (up.y / upLen) < 0;
  const along = band ? band.along : Math.abs(Math.cos(angle)) * width + Math.abs(Math.sin(angle)) * height;
  const across = band ? band.across : Math.abs(Math.sin(angle)) * width + Math.abs(Math.cos(angle)) * height;
  // Thin rails, such as the rear bumper frame, still need a readable
  // 3-character overlay. Fit the glyphs to the rail instead of shrinking
  // them below the stroke that lands on that mesh.
  const fitAcross = Math.max(across, 18);
  return {
    x: band ? band.x : (outward.length >= 3 ? (minX + maxX) / 2 : island.x),
    y: band ? band.y : (outward.length >= 3 ? (minY + maxY) / 2 : island.y),
    size: Math.max(16, Math.min(fitAcross * 0.92, along / 3.05, size * 0.28)),
    along,
    across: fitAcross,
    angle,
    flipX,
  };
}

function pairMirroredSides(left, right) {
  const leftData = meshWorldPoints(left);
  const rightData = meshWorldPoints(right);
  const leftForRight = rightData.points.map((point) => {
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < leftData.points.length; i += 1) {
      const other = leftData.points[i];
      const dist = (point.x + other.x) ** 2 + (point.y - other.y) ** 2 + (point.z - other.z) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    }
    return best;
  });
  return { left: leftData, right: rightData, leftForRight };
}

// The rear frame's widest band is the lower rail. Centre the overlay there
// so the glyphs sit on the rail instead of hanging off its lower edge.
function rearRailSpot(mask, flipX) {
  if (!mask) return null;
  const size = mask.width;
  const alpha = mask.getContext('2d').getImageData(0, 0, size, size).data;
  const rows = [];
  let peak = 0;
  for (let y = 0; y < size; y += 1) {
    let count = 0;
    let minX = size;
    let maxX = 0;
    for (let x = 0; x < size; x += 1) {
      if (alpha[(y * size + x) * 4 + 3] < 20) continue;
      count += 1;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
    peak = Math.max(peak, count);
    rows.push({ y, count, minX, maxX });
  }
  if (peak < 8) return null;
  let y1 = size - 1;
  while (y1 >= 0 && rows[y1].count < peak * 0.55) y1 -= 1;
  if (y1 < 0) return null;
  let y0 = y1;
  while (y0 > 0 && rows[y0 - 1].count >= peak * 0.55) y0 -= 1;
  const mid = rows[Math.round((y0 + y1) / 2)];
  const across = y1 - y0 + 1;
  const along = Math.max(18, mid.maxX - mid.minX + 1);
  return {
    x: (mid.minX + mid.maxX) / 2,
    y: (y0 + y1) / 2,
    size: Math.max(14, Math.min(across * 0.72, along / 3.2, size * 0.22)),
    along,
    across,
    angle: 0,
    flipX,
  };
}

function canvasPointFromRear(box, scale, originU, originV, x, y, size) {
  return {
    x: (originU + (x - box.min.x) * scale) * size,
    y: (1 - (originV + (y - box.min.y) * scale)) * size,
  };
}

// Sit the plate on the lower rail and let it rise into the rear opening,
// where there is room for a plate a driver can read from behind.
function measureRearPlate(rearMeshes, mask) {
  const rail = rearRailSpot(mask, false);
  if (!rail || !rearMeshes.length || !mask) return null;
  const box = worldBounds(rearMeshes);
  const size = mask.width;
  const spanU = axisSpan(box.min.x, box.max.x);
  const spanV = axisSpan(box.min.y, box.max.y);
  const scale = (1 - PAINT_UV_PAD * 2) / Math.max(spanU, spanV);
  const originU = (1 - spanU * scale) / 2;
  const originV = (1 - spanV * scale) / 2;
  const railTopCanvas = rail.y - rail.across / 2;
  const railTopY = box.min.y + ((1 - railTopCanvas / size) - originV) / scale;
  const height = 0.15;
  const thickness = 0.012;
  const overlap = 0.048;
  const centerX = (box.min.x + box.max.x) / 2;
  const bottomY = railTopY - overlap;
  const centerY = bottomY + height / 2;
  const top = canvasPointFromRear(box, scale, originU, originV, centerX, centerY + height / 2, size);
  const bottom = canvasPointFromRear(box, scale, originU, originV, centerX, bottomY, size);
  return {
    centerX,
    centerY,
    rearZ: box.max.z,
    height,
    thickness,
    pad: {
      x: (top.x + bottom.x) / 2,
      y: (top.y + bottom.y) / 2,
      height: Math.abs(bottom.y - top.y),
    },
  };
}

// One margin on every side. The plate width follows the measured text, so
// one character is narrower than two, and two narrower than three.
function rearPlateLayout(number) {
  const canvasHeight = 128;
  const margin = Math.round(canvasHeight * 0.18);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  let fontSize = canvasHeight - margin * 2;
  ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
  let metrics = ctx.measureText(number);
  let textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  while (fontSize > 12 && textHeight > canvasHeight - margin * 2) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
    metrics = ctx.measureText(number);
    textHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
  }
  const textWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  const side = (canvasHeight - textHeight) / 2;
  return {
    canvasWidth: Math.max(canvasHeight * 0.55, Math.ceil(textWidth + side * 2)),
    canvasHeight,
    fontSize,
    margin: side,
    textWidth,
    textHeight,
  };
}

function paintRearPlateFace(ctx, layout, number, invert) {
  const { canvasWidth, canvasHeight, fontSize } = layout;
  const colors = kartTextColors(invert);
  ctx.fillStyle = colors.plate;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);
  const inset = Math.max(2, canvasHeight * 0.045);
  ctx.strokeStyle = colors.fill;
  ctx.lineWidth = Math.max(2, canvasHeight * 0.035);
  ctx.strokeRect(inset, inset, canvasWidth - inset * 2, canvasHeight - inset * 2);
  ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
  const metrics = ctx.measureText(number);
  const textWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
  const baseline = canvasHeight / 2 + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  ctx.fillStyle = colors.fill;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(number, (canvasWidth - textWidth) / 2 + metrics.actualBoundingBoxLeft, baseline);
}

function rearPlateTexture(number, invert) {
  const layout = rearPlateLayout(number);
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasWidth;
  canvas.height = layout.canvasHeight;
  paintRearPlateFace(canvas.getContext('2d'), layout, number, invert);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return { texture, layout };
}

function rearPlateWidth(layout) {
  return rearPlateMount.height * (layout.canvasWidth / layout.canvasHeight);
}

export function drawRearLicencePlate(ctx, number, invert = false) {
  const pad = rearPlateMount?.pad;
  if (!pad || !number) return;
  const layout = rearPlateLayout(number);
  const height = Math.max(12, pad.height);
  const width = Math.max(12, height * (layout.canvasWidth / layout.canvasHeight));
  const canvas = document.createElement('canvas');
  canvas.width = layout.canvasWidth;
  canvas.height = layout.canvasHeight;
  paintRearPlateFace(canvas.getContext('2d'), layout, number, invert);
  ctx.drawImage(canvas, pad.x - width / 2, pad.y - height / 2, width, height);
}

function attachRearPlate(group) {
  if (!group || group.userData.rearPlate || !rearPlateMount) return;
  const { height, thickness, centerX, centerY, rearZ } = rearPlateMount;
  const width = height;
  // ACES tone mapping washes a black plate toward gray. Keep the plate
  // colours as drawn so the rear plate stays black and white.
  const edge = new THREE.MeshBasicMaterial({ color: '#111111', toneMapped: false });
  const face = new THREE.MeshBasicMaterial({ color: '#111111', toneMapped: false });
  // Box faces: +X, -X, +Y, -Y, +Z, -Z. The kart rear faces local +Z.
  const plate = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, thickness),
    [edge, edge, edge, edge, face, edge],
  );
  plate.name = 'rear-licence-plate';
  plate.layers.set(REAR_PLATE_LAYER);
  plate.position.set(centerX, centerY, rearZ + thickness / 2 + 0.006);
  plate.castShadow = true;
  plate.visible = false;
  group.add(plate);
  group.userData.rearPlate = plate;
}

function syncRearPlate(group, number, invert) {
  attachRearPlate(group);
  const plate = group?.userData?.rearPlate;
  if (!plate) return;
  const colors = kartTextColors(invert);
  for (const material of plate.material) {
    if (material.map) {
      material.map.dispose();
      material.map = null;
    }
    material.color.set(colors.plate);
    material.needsUpdate = true;
  }
  if (!number) {
    plate.visible = false;
    return;
  }
  const { texture, layout } = rearPlateTexture(number, invert);
  const width = rearPlateWidth(layout);
  if (Math.abs((plate.userData.plateWidth || 0) - width) > 1e-4) {
    plate.geometry.dispose();
    plate.geometry = new THREE.BoxGeometry(width, rearPlateMount.height, rearPlateMount.thickness);
    plate.userData.plateWidth = width;
  }
  const face = plate.material[4];
  face.map = texture;
  face.color.set('#ffffff');
  face.needsUpdate = true;
  plate.visible = true;
}

function buildPaintMasks(root) {
  root.updateMatrixWorld(true);
  const groups = { front: [], side: [], sideRight: [], rear: [] };
  root.traverse((node) => {
    // Object_8 sits on the rear sheet but its UVs collapse to a point, and
    // seam triangles would fill the rear pad. Livery uses the Body.001 sheets.
    if (!isLiveryPanel(node)) return;
    const part = bumperPart(node);
    if (part === 'side') {
      const side = bumperSide(node);
      if (side === 'right') groups.sideRight.push(node);
      else groups.side.push(node);
      return;
    }
    if (part) groups[part].push(node);
  });
  projectSideUvs(groups.side, groups.sideRight);
  projectRearUvs(groups.rear);
  for (const part of Object.keys(groups)) paintMasks[part] = rasterizeMask(groups[part], KART_PAINT_SIZE);

  const front = findBodyMesh(root, (name) => /body_sheet_front/i.test(name));
  const rear = findBodyMesh(root, (name) => /body_sheet_rare|body_sheet_rear/i.test(name));
  const left = findBodyMesh(root, (name) => /body_sheet_side_left/i.test(name));
  const right = findBodyMesh(root, (name) => /body_sheet_side_ryt|body_sheet_side_right/i.test(name));
  const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
  const outward = (mesh) => {
    const box = new THREE.Box3().setFromObject(mesh);
    const mid = box.getCenter(new THREE.Vector3());
    const dx = mid.x - center.x;
    const dz = mid.z - center.z;
    if (Math.abs(dx) >= Math.abs(dz)) {
      const sign = Math.sign(dx) || 1;
      return (p) => p.nx * sign > 0.25;
    }
    const sign = Math.sign(dz) || 1;
    return (p) => p.nz * sign > 0.25;
  };
  // Viewing a face: screen-right is the kart axis that should read left-to-right.
  // The template is rotated so the nose points toward local -Z.
  if (front) numberSpots.front = islandSpot(front, outward(front), (p) => p.x, paintMasks.front);
  if (rear) numberSpots.rear = islandSpot(rear, outward(rear), (p) => -p.x, paintMasks.rear);
  if (left) numberSpots.left = islandSpot(left, outward(left), (p) => -p.z, paintMasks.side);
  if (right) numberSpots.right = islandSpot(right, outward(right), (p) => p.z, paintMasks.sideRight);
  // Each face is stamped on its own texture, so the overlay stays
  // left-to-right for a viewer standing on that side. Side graphics still
  // mirror through the baked right-hand paint map. The front pad and the
  // front mesh share that left-to-right reading, so the front stamp is
  // not mirrored.
  if (numberSpots.front) {
    numberSpots.front.angle = 0;
    numberSpots.front.flipX = false;
  }
  if (numberSpots.rear) {
    numberSpots.rear.angle = 0;
    numberSpots.rear.flipX = false;
  }
  rearPlateMount = measureRearPlate(groups.rear, paintMasks.rear);
  if (numberSpots.left) {
    numberSpots.left.angle = 0;
    numberSpots.left.flipX = false;
  }
  if (numberSpots.right) {
    numberSpots.right.angle = 0;
    numberSpots.right.flipX = true;
  }
  sideBake = left && right ? pairMirroredSides(left, right) : null;
}

export function kartPaintMask(part) {
  return paintMasks[part] || null;
}

export function kartNumberSpot(part) {
  return numberSpots[part] || null;
}

function paintsFrom(input) {
  if (!input || typeof input === 'string') {
    return {
      front: '',
      side: '',
      rear: '',
      legacy: typeof input === 'string' ? input : '',
      numberOn: false,
      number: '',
      plate: false,
      invert: false,
    };
  }
  return {
    front: input.kartPaintFront || input.front || '',
    side: input.kartPaintSide || input.side || '',
    rear: input.kartPaintRear || input.rear || '',
    legacy: input.kartPaint || '',
    numberOn: input.kartNumberOn === true || input.numberOn === true,
    number: normalizeKartText(input.kartNumber || input.number || ''),
    plate: input.kartNumberPlate === true || input.plate === true,
    invert: input.kartNumberInvert === true || input.invert === true,
  };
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
    material.map = null;
    material.needsUpdate = true;
  }
  const textures = group.userData.kartTextures || {};
  for (const texture of Object.values(textures)) texture?.dispose();
  group.userData.kartTextures = {};
  if (group.userData.kartTexture) {
    group.userData.kartTexture.dispose();
    group.userData.kartTexture = null;
  }
  syncRearPlate(group, '', false);
}

function applyKartColor(group, color) {
  for (const node of bodyPanels(group)) node.material.color.set(color);
  recolorSteerGrips(group, color);
}

function paintLayer(image, part) {
  const size = KART_PAINT_SIZE;
  const layer = document.createElement('canvas');
  layer.width = size;
  layer.height = size;
  const layerCtx = layer.getContext('2d');
  if (image) layerCtx.drawImage(image, 0, 0, size, size);
  const mask = kartPaintMask(part);
  if (mask) {
    layerCtx.globalCompositeOperation = 'destination-in';
    layerCtx.drawImage(mask, 0, 0, size, size);
  }
  return layer;
}

function sampleCanvas(data, size, u, v) {
  const x = Math.max(0, Math.min(size - 1, u * size));
  const y = Math.max(0, Math.min(size - 1, (1 - v) * size));
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(size - 1, x0 + 1);
  const y1 = Math.min(size - 1, y0 + 1);
  const tx = x - x0;
  const ty = y - y0;
  const i = (px, py) => (py * size + px) * 4;
  const mix = (a, b, t) => a + (b - a) * t;
  const out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c += 1) {
    const top = mix(data[i(x0, y0) + c], data[i(x1, y0) + c], tx);
    const bot = mix(data[i(x0, y1) + c], data[i(x1, y1) + c], tx);
    out[c] = mix(top, bot, ty);
  }
  return out;
}

function bakeMirroredSide(leftLayer) {
  const size = KART_PAINT_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!sideBake) return canvas;
  const source = leftLayer.getContext('2d').getImageData(0, 0, size, size).data;
  const image = ctx.createImageData(size, size);
  const { left, right, leftForRight } = sideBake;
  for (let tri = 0; tri < right.ids.length; tri += 3) {
    const rIds = [right.ids[tri], right.ids[tri + 1], right.ids[tri + 2]];
    const dst = rIds.map((id) => ({
      x: right.points[id].u * size,
      y: (1 - right.points[id].v) * size,
    }));
    const src = rIds.map((id) => left.points[leftForRight[id]]);
    const minX = Math.max(0, Math.floor(Math.min(dst[0].x, dst[1].x, dst[2].x)));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(dst[0].x, dst[1].x, dst[2].x)));
    const minY = Math.max(0, Math.floor(Math.min(dst[0].y, dst[1].y, dst[2].y)));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(dst[0].y, dst[1].y, dst[2].y)));
    const area = (dst[1].x - dst[0].x) * (dst[2].y - dst[0].y) - (dst[2].x - dst[0].x) * (dst[1].y - dst[0].y);
    if (Math.abs(area) < 1e-6) continue;
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const w0 = ((dst[1].x - x) * (dst[2].y - y) - (dst[2].x - x) * (dst[1].y - y)) / area;
        const w1 = ((dst[2].x - x) * (dst[0].y - y) - (dst[0].x - x) * (dst[2].y - y)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
        const u = src[0].u * w0 + src[1].u * w1 + src[2].u * w2;
        const v = src[0].v * w0 + src[1].v * w1 + src[2].v * w2;
        const pixel = sampleCanvas(source, size, u, v);
        const offset = (y * size + x) * 4;
        image.data[offset] = pixel[0];
        image.data[offset + 1] = pixel[1];
        image.data[offset + 2] = pixel[2];
        image.data[offset + 3] = pixel[3];
      }
    }
  }
  ctx.putImageData(image, 0, 0);
  const mask = kartPaintMask('sideRight');
  if (mask) {
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0, size, size);
  }
  return canvas;
}

const KART_TEXT_FONT = '"WenQuanYi Micro Hei", "Noto Sans CJK SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Droid Sans Fallback", sans-serif';

function fitKartText(ctx, number, maxAlong, maxAcross, startSize) {
  let fontSize = startSize;
  ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
  while (fontSize > 11 && (ctx.measureText(number).width > maxAlong || fontSize > maxAcross)) {
    fontSize -= 1;
    ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
  }
  return fontSize;
}

function kartTextColors(invert) {
  return invert
    ? { fill: '#111111', stroke: '#ffffff', plate: '#ffffff' }
    : { fill: '#ffffff', stroke: '#111111', plate: '#111111' };
}

function kartPlatePad(fontSize) {
  return {
    x: Math.max(4, fontSize * 0.28),
    y: Math.max(3, fontSize * 0.2),
  };
}

function fitKartPlate(ctx, number, fontSize, maxAlong, maxAcross) {
  let size = fontSize;
  while (size > 8) {
    const pad = kartPlatePad(size);
    ctx.font = `800 ${size}px ${KART_TEXT_FONT}`;
    const width = ctx.measureText(number).width + pad.x * 2;
    const height = size + pad.y * 2;
    if (width <= maxAlong && height <= maxAcross) break;
    size -= 1;
  }
  return size;
}

function paintKartGlyphs(ctx, number, fontSize, { plate = false, invert = false } = {}) {
  const colors = kartTextColors(invert);
  ctx.font = `800 ${fontSize}px ${KART_TEXT_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  if (plate) {
    const width = ctx.measureText(number).width;
    const pad = kartPlatePad(fontSize);
    ctx.fillStyle = colors.plate;
    ctx.fillRect(-width / 2 - pad.x, -fontSize / 2 - pad.y, width + pad.x * 2, fontSize + pad.y * 2);
  } else {
    ctx.lineWidth = Math.max(3, fontSize * 0.16);
    ctx.strokeStyle = colors.stroke;
    ctx.strokeText(number, 0, 0);
  }
  ctx.fillStyle = colors.fill;
  ctx.fillText(number, 0, 0);
}

export function drawKartNumber(ctx, spot, number, style = {}) {
  if (!spot || !number) return;
  ctx.save();
  ctx.translate(spot.x, spot.y);
  if (spot.angle) ctx.rotate(spot.angle);
  if (spot.flipX) ctx.scale(-1, 1);
  const maxAlong = Math.max(12, (spot.along || spot.size * 3.2) * 0.92);
  const maxAcross = Math.max(8, (spot.across || spot.size * 1.2) * 0.94);
  let fontSize = fitKartText(ctx, number, maxAlong, maxAcross, spot.size);
  // The rear rail is thin, so the plate is fitted to the rail instead of
  // hanging off its lower edge.
  if (style.plate) fontSize = fitKartPlate(ctx, number, fontSize, maxAlong, maxAcross);
  paintKartGlyphs(ctx, number, fontSize, style);
  ctx.restore();
}

export function stampKartNumber(ctx, part, number, { forMesh = false, plate = false, invert = false } = {}) {
  if (!number) return;
  // The rear overlay is a plate on the bumper. The rectangular-background
  // toggle does not shrink it back onto the thin lower rail.
  if (part === 'rear') {
    drawRearLicencePlate(ctx, number, invert);
    return;
  }
  const spot = kartNumberSpot(
    part === 'side' ? 'left' : part === 'sideRight' ? 'right' : part,
  );
  const style = { plate, invert };
  // The front mesh UV mirrors the paint canvas. The widget pad shows the
  // canvas directly, so only the mesh stamp is flipped back to left-to-right.
  if (forMesh && part === 'front' && spot) {
    drawKartNumber(ctx, { ...spot, flipX: !spot.flipX }, number, style);
    return;
  }
  drawKartNumber(ctx, spot, number, style);
}

function kartPaintTexture(color, layer, part, number, style = {}) {
  const size = KART_PAINT_SIZE;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  if (layer) ctx.drawImage(layer, 0, 0);
  // Rear text lives on the licence plate mesh, not on the bumper rail.
  if (number && part !== 'rear') {
    const overlay = document.createElement('canvas');
    overlay.width = size;
    overlay.height = size;
    const overlayCtx = overlay.getContext('2d');
    stampKartNumber(overlayCtx, part, number, { forMesh: true, ...style });
    const mask = kartPaintMask(part);
    if (mask) {
      overlayCtx.globalCompositeOperation = 'destination-in';
      overlayCtx.drawImage(mask, 0, 0, size, size);
    }
    ctx.drawImage(overlay, 0, 0);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function loadPaintImage(url) {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

// Body panels take the base colour. Each bumper keeps its own drawing,
// clipped to the UV silhouette of the mesh that actually receives it.
export function paintKart(group, color, paint = '') {
  if (!group) return;
  const nextColor = color || '#2f6fe0';
  const paints = paintsFrom(paint);
  group.userData.paint = nextColor;
  group.userData.kartPaints = paints;
  group.userData.kartPaint = paints.front || paints.legacy || '';
  const slot = waiting.find((entry) => entry.group === group);
  if (slot) {
    slot.color = nextColor;
    slot.paint = paints;
  }
  if (!group.children.length) return;
  attachRearPlate(group);

  const generation = (group.userData.paintGeneration || 0) + 1;
  group.userData.paintGeneration = generation;
  clearKartMaps(group);
  applyKartColor(group, nextColor);

  const jobs = KART_PAINT_PARTS.map(async (part) => {
    const url = paints[part.id] || (!paints.front && !paints.side && !paints.rear ? paints.legacy : '');
    const image = await loadPaintImage(url);
    return { part: part.id, image };
  });
  void Promise.all(jobs).then((loaded) => {
    if (group.userData.paintGeneration !== generation) return;
    const images = Object.fromEntries(loaded.map((entry) => [entry.part, entry.image]));
    const number = paints.numberOn ? paints.number : '';
    const textStyle = { plate: paints.plate, invert: paints.invert };
    syncRearPlate(group, number, paints.invert);
    const frontLayer = images.front ? paintLayer(images.front, 'front') : null;
    const sideLayer = images.side ? paintLayer(images.side, 'side') : null;
    const rearLayer = images.rear ? paintLayer(images.rear, 'rear') : null;
    const rightLayer = sideLayer ? bakeMirroredSide(sideLayer) : null;
    const textures = {};
    if (frontLayer || number) textures.front = kartPaintTexture(nextColor, frontLayer, 'front', number, textStyle);
    if (sideLayer || number) textures.side = kartPaintTexture(nextColor, sideLayer, 'side', number, textStyle);
    if (rightLayer || number) textures.sideRight = kartPaintTexture(nextColor, rightLayer, 'sideRight', number, textStyle);
    if (rearLayer) textures.rear = kartPaintTexture(nextColor, rearLayer, 'rear', '', textStyle);
    group.userData.kartTextures = textures;
    const seen = new Set();
    for (const node of bodyPanels(group)) {
      if (!isLiveryPanel(node)) continue;
      const part = bumperPart(node);
      const key = part === 'side' && bumperSide(node) === 'right' ? 'sideRight' : part;
      const texture = textures[key];
      const material = node.material;
      if (!texture || !material || seen.has(material)) continue;
      seen.add(material);
      material.map = texture;
      material.color.set('#ffffff');
      material.needsUpdate = true;
    }
  });
}

export function createKart(color, paint = '') {
  const group = new THREE.Group();
  group.name = 'go-kart';
  group.userData.vehicleKind = 'kart';
  group.userData.spec = { ...KART_SPEC };
  group.userData.wheels = [];
  group.userData.paint = color;
  group.userData.kartPaints = paintsFrom(paint);
  group.userData.kartPaint = group.userData.kartPaints.front || group.userData.kartPaints.legacy || '';
  if (template) {
    mountKart(group, color);
    paintKart(group, color, paint);
  } else waiting.push({ group, color, paint });
  return group;
}

export function recolorKart(group, color, paint) {
  paintKart(group, color, paint ?? group?.userData?.kartPaints ?? '');
}
