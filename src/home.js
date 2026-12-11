import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sitOffset } from './avatar.js';
import { markNear, markStructure } from './occlusion.js';
import {
  ALCOVE,
  CAMERA_CAP,
  CEILING,
  DOOR_HALF_Z,
  FLOOR_Y,
  GARDEN_Y,
  GLASS_X,
  ROOMS,
  SHELL,
  WALL_T,
  planToWorld,
  planYaw,
} from './homePlan.js';

// Low-poly stand-in for the Planner 5D home. Positions come from the
// project; meshes are simple shapes sized to read as that furniture.
// s/10826 sits on the round rug and is the floor-to-ceiling dance pole.
// s/447 is the TV cabinet; the 65-inch panel is not a catalog item.

const POLE_D = 0.048;

function mat(color, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0, ...extra });
}

function makeMaterials() {
  const brick = brickTexture();
  return {
    stucco: mat('#efe6d6', { roughness: 0.86 }),
    brick: mat('#ffffff', { map: brick, roughness: 0.9 }),
    living: mat('#f4f0e8', { roughness: 0.84 }),
    kitchen: mat('#f7f4ee', { roughness: 0.8 }),
    bedroom: mat('#B993A7', { roughness: 0.82 }),
    bath: mat('#f3efe8', { roughness: 0.8 }),
    beige: mat('#C8BDA1', { roughness: 0.84 }),
    ceiling: mat('#f6f3ee', { roughness: 0.9, side: THREE.DoubleSide }),
    roof: mat('#d9d3c6', { roughness: 0.88 }),
    floorLiving: mat('#ddd6cc', { roughness: 0.9, side: THREE.DoubleSide }),
    floorKitchen: mat('#e7e2d8', { roughness: 0.88, side: THREE.DoubleSide }),
    floorBed: mat('#d9cfc4', { roughness: 0.9, side: THREE.DoubleSide }),
    floorToilet: mat('#d2c8ba', { roughness: 0.92, side: THREE.DoubleSide }),
    floorBath: mat('#d8d2c8', { roughness: 0.75, side: THREE.DoubleSide }),
    frame: mat('#2c2926', { roughness: 0.45, metalness: 0.35 }),
    glass: new THREE.MeshStandardMaterial({
      color: '#d7e7ee',
      transparent: true,
      opacity: 0.22,
      roughness: 0.05,
      metalness: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    chrome: mat('#e6e8ea', { roughness: 0.16, metalness: 1 }),
    pole: mat('#f4f6f8', { roughness: 0.14, metalness: 1 }),
    wood: mat('#8d5a32', { roughness: 0.62 }),
    woodDark: mat('#3a2a22', { roughness: 0.55 }),
    ink: mat('#242220', { roughness: 0.5 }),
    tvCab: mat('#2a2422', { roughness: 0.48 }),
    leather: mat('#b7b2ac', { roughness: 0.62 }),
    bed: mat('#c5dbe3', { roughness: 0.85 }),
    bedSheet: mat('#e7f1f4', { roughness: 0.8 }),
    counter: mat('#f3f1ec', { roughness: 0.4 }),
    steel: mat('#c5c8cc', { roughness: 0.28, metalness: 0.75 }),
    ceramic: mat('#f7f7f5', { roughness: 0.35 }),
    grass: mat('#6e9a4c', { roughness: 0.95 }),
    soil: mat('#5a6a3c', { roughness: 0.95 }),
    path: mat('#cbbba4', { roughness: 0.9 }),
    leaf: mat('#3f7a3a', { roughness: 0.85 }),
    leafDark: mat('#2f5e34', { roughness: 0.88 }),
    trunk: mat('#6b4a32', { roughness: 0.9 }),
    flower: mat('#d45d73', { roughness: 0.6 }),
    flower2: mat('#e6c15a', { roughness: 0.6 }),
    drape: mat('#2a2a2a', { roughness: 0.92, side: THREE.DoubleSide }),
    drapeLight: mat('#e4e0d8', { roughness: 0.9, side: THREE.DoubleSide }),
    door: mat('#2a2a2a', { roughness: 0.5 }),
    gate: mat('#9aa1a6', { roughness: 0.32, metalness: 0.86 }),
    screen: null,
  };
}

function brickTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#a45b45';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#8d4a38';
  for (let row = 0; row < 4; row += 1) {
    ctx.fillRect(0, row * 16, 64, 2);
    const offset = row % 2 ? 32 : 0;
    ctx.fillRect(offset, row * 16, 2, 16);
    ctx.fillRect((offset + 32) % 64, row * 16, 2, 16);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 2);
  return texture;
}

function rugTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createRadialGradient(128, 128, 16, 128, 128, 124);
  paint.addColorStop(0, '#e2c48a');
  paint.addColorStop(0.5, '#c9a36a');
  paint.addColorStop(0.7, '#5a3d2e');
  paint.addColorStop(0.84, '#8d6244');
  paint.addColorStop(1, '#3f2a22');
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.arc(128, 128, 126, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function screenTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  const paint = ctx.createLinearGradient(0, 0, 0, 360);
  paint.addColorStop(0, '#2a3848');
  paint.addColorStop(0.42, '#14181e');
  paint.addColorStop(1, '#07080b');
  ctx.fillStyle = paint;
  ctx.fillRect(0, 0, 640, 360);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  ctx.fillRect(0, 36, 640, 16);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function shapeFrom(points) {
  const shape = new THREE.Shape();
  points.forEach(([x, z], index) => {
    if (index === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  return shape;
}

function addFloor(scene, points, y, material, label) {
  const geo = new THREE.ShapeGeometry(shapeFrom(points));
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.y = y;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (label) markStructure(mesh, label);
  return mesh;
}

function expandOut(points, amount) {
  let cx = 0;
  let cz = 0;
  for (const [x, z] of points) {
    cx += x;
    cz += z;
  }
  cx /= points.length;
  cz /= points.length;
  return points.map(([x, z]) => {
    const dx = x - cx;
    const dz = z - cz;
    const len = Math.hypot(dx, dz) || 1;
    return [x + (dx / len) * amount, z + (dz / len) * amount];
  });
}

function addRoof(scene, material) {
  const geo = new THREE.ExtrudeGeometry(shapeFrom(expandOut(SHELL, 0.16)), {
    depth: 0.14,
    bevelEnabled: false,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, CEILING, 0);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  scene.add(mesh);
  markStructure(mesh, 'roof');
}

function boxAt(scene, solids, x, y, z, w, h, d, material, collide = false, fade = 'near') {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y + h / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (fade === 'wall') markStructure(mesh, 'wall-item');
  else markNear(mesh, 'item');
  if (collide) {
    solids.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      tall: true,
      top: y + h,
    });
  }
  return mesh;
}

function faceMaterials(nx, nz, toward, away) {
  const mats = [away, away, away, away, away, away];
  if (Math.abs(nx) >= Math.abs(nz)) {
    if (nx > 0) mats[0] = toward;
    else mats[1] = toward;
  } else if (nz > 0) mats[4] = toward;
  else mats[5] = toward;
  return mats;
}

function addWall(scene, solids, ax, ay, bx, by, sample, toward, away, holes, shell) {
  const [x0, z0] = planToWorld(ax, ay);
  const [x1, z1] = planToWorld(bx, by);
  const [ix, iz] = planToWorld(sample[0], sample[1]);
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  const ux = dx / len;
  const uz = dz / len;
  let nx = -dz / len;
  let nz = dx / len;
  const mx = (x0 + x1) / 2;
  const mz = (z0 + z1) / 2;
  if ((ix - mx) * nx + (iz - mz) * nz < 0) {
    nx = -nx;
    nz = -nz;
  }
  const alongX = Math.abs(dx) >= Math.abs(dz);
  const thick = WALL_T;
  const spans = cutHoles(len, holes.map((hole) => ({
    at: distanceAlong(x0, z0, x1, z1, hole.px, hole.py),
    width: hole.width,
  })));
  const materials = faceMaterials(nx, nz, toward, away);
  for (const [a, b] of spans) {
    let a2 = a;
    let b2 = b;
    if (a <= 0.001) a2 -= 0.08;
    if (b >= len - 0.001) b2 += 0.08;
    const seg = b2 - a2;
    const cx = x0 + ux * ((a2 + b2) / 2);
    const cz = z0 + uz * ((a2 + b2) / 2);
    const sizeX = alongX ? seg : thick;
    const sizeZ = alongX ? thick : seg;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sizeX, CEILING, sizeZ), materials);
    mesh.position.set(cx, CEILING / 2, cz);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    markStructure(mesh, 'wall');
    let minX = cx - sizeX / 2;
    let maxX = cx + sizeX / 2;
    let minZ = cz - sizeZ / 2;
    let maxZ = cz + sizeZ / 2;
    const extra = shell ? 0.34 : 0;
    if (nx > 0.5) minX -= extra;
    else if (nx < -0.5) maxX += extra;
    if (nz > 0.5) minZ -= extra;
    else if (nz < -0.5) maxZ += extra;
    solids.push({ minX, maxX, minZ, maxZ, tall: true, top: CEILING });
  }
}

function distanceAlong(x0, z0, x1, z1, px, py) {
  const [hx, hz] = planToWorld(px, py);
  const dx = x1 - x0;
  const dz = z1 - z0;
  const len = Math.hypot(dx, dz);
  return ((hx - x0) * dx + (hz - z0) * dz) / len;
}

function cutHoles(len, holes) {
  const sorted = holes
    .map((hole) => ({
      a: Math.max(0, hole.at - hole.width / 2),
      b: Math.min(len, hole.at + hole.width / 2),
    }))
    .filter((hole) => hole.b > hole.a + 0.02)
    .sort((p, q) => p.a - q.a);
  const spans = [];
  let cursor = 0;
  for (const hole of sorted) {
    if (hole.a > cursor + 0.02) spans.push([cursor, hole.a]);
    cursor = Math.max(cursor, hole.b);
  }
  if (cursor < len - 0.02) spans.push([cursor, len]);
  return spans;
}

function addGlassWall(scene, solids, materials) {
  const [x, zSouth] = planToWorld(3733.64, 3391.2);
  const [, zNorth] = planToWorld(4319.89, 3391.2);
  const z0 = Math.min(zSouth, zNorth);
  const z1 = Math.max(zSouth, zNorth);
  const open0 = -DOOR_HALF_Z;
  const open1 = DOOR_HALF_Z;
  const glassH = 2.4;
  const glassY = 0.05;

  const panel = (za, zb) => {
    const width = zb - za;
    const pane = new THREE.Mesh(
      new THREE.BoxGeometry(0.025, glassH, width - 0.06),
      materials.glass,
    );
    pane.position.set(x, glassY + glassH / 2, (za + zb) / 2);
    pane.renderOrder = 3;
    scene.add(pane);
    markStructure(pane, 'glass');
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, glassH + 0.04, 0.05),
      materials.frame,
    );
    frame.position.set(x, glassY + glassH / 2, za);
    scene.add(frame);
    markStructure(frame, 'frame');
    const midCount = Math.max(1, Math.round(width / 0.7));
    for (let i = 1; i < midCount; i += 1) {
      const mullion = new THREE.Mesh(
        new THREE.BoxGeometry(0.045, glassH, 0.035),
        materials.frame,
      );
      mullion.position.set(x, glassY + glassH / 2, za + (width * i) / midCount);
      scene.add(mullion);
      markStructure(mullion, 'frame');
    }
    solids.push({
      minX: x - 0.06,
      maxX: x + 0.08,
      minZ: za,
      maxZ: zb,
      tall: true,
      top: CEILING,
    });
  };

  panel(z0, open0);
  panel(open1, z1);
  const end = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, glassH + 0.04, 0.05),
    materials.frame,
  );
  end.position.set(x, glassY + glassH / 2, z1);
  scene.add(end);
  markStructure(end, 'frame');

  const head = new THREE.Mesh(
    new THREE.BoxGeometry(0.1, CEILING - (glassY + glassH), z1 - z0),
    materials.frame,
  );
  head.position.set(x, (glassY + glassH + CEILING) / 2, (z0 + z1) / 2);
  scene.add(head);
  markStructure(head, 'frame');
  const track = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.04, z1 - z0),
    materials.frame,
  );
  track.position.set(x, 0.07, (z0 + z1) / 2);
  scene.add(track);
  markStructure(track, 'frame');

  // The leaf is slid fully clear of the opening, parked on the north jamb.
  const leafW = 0.85;
  const leaf = new THREE.Mesh(
    new THREE.BoxGeometry(0.03, glassH - 0.08, leafW),
    materials.glass,
  );
  leaf.position.set(x + 0.04, glassY + glassH / 2, open0 - leafW / 2);
  leaf.renderOrder = 3;
  scene.add(leaf);
  markStructure(leaf, 'glass');

  addDrape(scene, x + 0.18, open0 + 0.22, 0.42, 2.25, 2.5, Math.PI / 2, materials.drape);
  addDrape(scene, x + 0.2, open0 + 0.38, 0.28, 2.15, 2.48, Math.PI / 2, materials.drapeLight);
  addDrape(scene, x + 0.18, open1 - 0.22, 0.42, 2.25, 2.5, Math.PI / 2, materials.drape);
  addDrape(scene, x + 0.2, open1 - 0.38, 0.28, 2.15, 2.48, Math.PI / 2, materials.drapeLight);
  const rod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.015, 0.015, z1 - z0 - 0.2, 8),
    materials.frame,
  );
  rod.rotation.x = Math.PI / 2;
  rod.position.set(x + 0.16, 2.48, (z0 + z1) / 2);
  scene.add(rod);
  markStructure(rod, 'frame');
}

function addDrape(scene, x, z, w, h, yTop, rotY, material) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
  mesh.position.set(x, yTop - h / 2, z);
  mesh.rotation.y = rotY;
  scene.add(mesh);
  markStructure(mesh, 'drape');
}

function addWindow(scene, materials, px, py, w, h, sill, normal) {
  const [x, z] = planToWorld(px, py);
  const group = new THREE.Group();
  const inset = 0.07;
  group.position.set(x + normal[0] * inset, sill + h / 2, z + normal[1] * inset);
  if (Math.abs(normal[0]) > 0.5) group.rotation.y = Math.PI / 2;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), materials.frame);
  const pane = new THREE.Mesh(
    new THREE.PlaneGeometry(w - 0.08, h - 0.08),
    materials.glass,
  );
  pane.position.z = 0.03;
  pane.renderOrder = 3;
  group.add(frame, pane);
  scene.add(group);
  markStructure(group, 'window');
}

// Leaf grows in local +X. Swing 0 points that along world +X.
// Open is π/2 from closed, perpendicular to the doorway.
const DOOR_REACH = 0.9;
const DOOR_HOLD_MS = 5000;
const DOOR_SPEED = 2.4;

function addDoorLeaf(scene, materials, doors, {
  name, px, py, width, axis, hinge, closed, open,
}) {
  const [cx, cz] = planToWorld(px, py);
  const along = width / 2 - 0.02;
  const side = hinge === 'max' ? 1 : -1;
  const group = new THREE.Group();
  group.name = `door-${name}`;
  group.position.set(
    axis === 'x' ? cx + side * along : cx,
    0,
    axis === 'z' ? cz + side * along : cz,
  );
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.06, 2.02, 0.04),
    materials.door,
  );
  panel.position.set((width - 0.06) / 2, 1.02, 0);
  panel.castShadow = true;
  group.add(panel);
  group.rotation.y = closed;
  scene.add(group);
  markStructure(group, 'door');
  const header = new THREE.Mesh(
    new THREE.BoxGeometry(axis === 'x' ? width : 0.1, CEILING - 2.08, axis === 'z' ? width : 0.1),
    materials.frame,
  );
  header.position.set(cx, (2.08 + CEILING) / 2, cz);
  scene.add(header);
  markStructure(header, 'door');
  doors.push({
    name,
    group,
    cx,
    cz,
    closed,
    open,
    current: closed,
    target: closed,
    closeAt: 0,
  });
}

export function updateDoors(doors, dt, x, z, now) {
  if (!doors) return;
  for (const door of doors) {
    const near = Math.hypot(x - door.cx, z - door.cz) < DOOR_REACH;
    if (near) {
      door.target = door.open;
      door.closeAt = 0;
    } else if (door.target !== door.closed && door.closeAt === 0) {
      door.closeAt = now + DOOR_HOLD_MS;
    }
    if (!near && door.closeAt && now >= door.closeAt) {
      door.target = door.closed;
      door.closeAt = 0;
    }
    const diff = door.target - door.current;
    if (Math.abs(diff) > 1e-4) {
      door.current += Math.sign(diff) * Math.min(Math.abs(diff), DOOR_SPEED * dt);
      door.group.rotation.y = door.current;
    }
  }
}

function addWedge(scene, x0, x1, z0, z1, y0, y1, yTop, material) {
  const geo = new THREE.BufferGeometry();
  const position = new Float32Array([
    x0, yTop, z0, x1, yTop, z0, x1, yTop, z1, x0, yTop, z1,
    x0, y0, z0, x1, y1, z0, x1, y1, z1, x0, y0, z1,
  ]);
  geo.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geo.setIndex([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 4, 7, 0, 7, 3,
    1, 2, 6, 1, 6, 5,
    0, 1, 5, 0, 5, 4,
    3, 7, 6, 3, 6, 2,
  ]);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  markStructure(mesh, 'ceiling');
  return mesh;
}

// The entrance corridor is the old side court. The metal gate is the
// building door on its open south side. The stair is a half-turn U:
// the corridor flight rises east only to a mid platform, and the return
// flight comes back west above the long toilet. The platform's underside
// is the half-height ceiling of the east cupboard.
function addEntrance(scene, solids, materials, doors) {
  const halfRise = (CEILING - FLOOR_Y) / 2;
  const platformTop = FLOOR_Y + halfRise;
  const deck = 0.1;
  const cupboardCeiling = platformTop - deck;
  const [westX] = planToWorld(3800, 3820.8);
  const [stairWest] = planToWorld(3800, 3920);
  const [stairEast] = planToWorld(3800, 4048);
  const [storeEast] = planToWorld(3800, 4165.6);
  const wallZ = planToWorld(3828.8, 4000)[1];
  const northZ = planToWorld(3926.6, 4000)[1];
  const southZ = planToWorld(3736, 3980)[1];
  const storeSouthZ = planToWorld(3742.2, 4100)[1];

  addFloor(scene, [
    planToWorld(3828.8, 3820.8),
    planToWorld(3926.6, 3820.8),
    planToWorld(3926.6, 3920),
    planToWorld(3828.8, 3920),
  ], CEILING - 0.02, materials.ceiling, 'ceiling');
  addFloor(scene, ALCOVE, CEILING - 0.02, materials.ceiling, 'ceiling');
  addFloor(scene, [
    planToWorld(3828.8, 4048),
    planToWorld(3926.6, 4048),
    planToWorld(3926.6, 4165.6),
    planToWorld(3828.8, 4165.6),
  ], CEILING - 0.02, materials.ceiling, 'ceiling');

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(storeEast - westX + 0.16, 0.14, southZ - wallZ + 0.1),
    materials.roof,
  );
  roof.position.set((westX + storeEast) / 2, CEILING + 0.07, (wallZ + southZ) / 2);
  scene.add(roof);
  markStructure(roof, 'roof');

  // Return flight, above the long toilet, rising west from the platform
  // to the ground-floor ceiling. From the toilet the underside is one
  // slanted ceiling in the lounge wall colour. Closed cheeks on both
  // long edges cover the tread ends, which otherwise show past the slope.
  const retZ0 = northZ + 0.06;
  const retZ1 = wallZ - 0.06;
  const retSteps = 8;
  const soffitEast = cupboardCeiling;
  const soffitWest = CEILING - 0.22;
  // Fresh lounge-wall material, not a clone of the patched wall stucco
  // and not registered with the ceiling fade. The house ceiling sheets
  // still dissolve; this slope is the toilet's finished ceiling.
  const soffitMat = mat('#efe6d6', { roughness: 0.86, side: THREE.DoubleSide });
  const cheek = 0.09;
  const zNorth = retZ0 - 0.012;
  const zSouth = retZ1 + 0.012;
  const rise = CEILING - platformTop;
  const xOf = (t) => stairEast + (stairWest - stairEast) * t;
  // One shell. The old cheeks sat on the same planes as the soffit, so the
  // join z-fought into a sawtooth lip and a jagged side seam. Each face
  // owns its vertices, and the bottom is a single straight slope.
  const lipZ0 = northZ + 0.012;
  const lipZ1 = wallZ - 0.012;
  const yEast = soffitEast - 0.016;
  const yWest = soffitWest;
  const xEast = stairEast;
  const deckEast = storeEast - 0.04;
  const positions = [];
  const indices = [];
  const quad = (a, b, c, d) => {
    const base = positions.length / 3;
    for (const p of [a, b, c, d]) positions.push(p[0], p[1], p[2]);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  quad(
    [stairWest, yWest, lipZ0],
    [xEast, yEast, lipZ0],
    [xEast, yEast, lipZ1],
    [stairWest, yWest, lipZ1],
  );
  const yAtX = (x) => yEast + (yWest - yEast) * ((xEast - x) / (xEast - stairWest));
  const ySide = (t) => Math.min(CEILING - 0.002, platformTop + 0.22 + rise * t);
  const tClip = (CEILING - 0.002 - (platformTop + 0.22)) / rise;
  const stations = [0, Math.min(0.99, Math.max(0.08, tClip)), 1];
  for (const z of [lipZ0, lipZ1]) {
    for (let i = 0; i < stations.length - 1; i += 1) {
      const t0 = stations[i];
      const t1 = stations[i + 1];
      quad(
        [xOf(t0), yAtX(xOf(t0)), z],
        [xOf(t1), yAtX(xOf(t1)), z],
        [xOf(t1), ySide(t1), z],
        [xOf(t0), ySide(t0), z],
      );
    }
  }
  // Stucco cap in front of the platform's west face, so the deck end
  // does not read as stair wood from the toilet. The corridor flight
  // stays south of this lip.
  quad(
    [stairEast - 0.008, yAtX(stairEast), lipZ0],
    [stairEast - 0.008, yAtX(stairEast), lipZ1],
    [stairEast - 0.008, platformTop + 0.01, lipZ1],
    [stairEast - 0.008, platformTop + 0.01, lipZ0],
  );
  quad(
    [stairWest + 0.012, yWest, lipZ0],
    [stairWest + 0.012, CEILING, lipZ0],
    [stairWest + 0.012, CEILING, lipZ1],
    [stairWest + 0.012, yWest, lipZ1],
  );
  // Flat stucco under the north landing, below the wood deck, so the
  // toilet sees the slope run into a stucco ceiling instead of a wood block.
  const yDeck = yEast;
  quad(
    [stairEast, yDeck, lipZ0],
    [deckEast, yDeck, lipZ0],
    [deckEast, yDeck, lipZ1],
    [stairEast, yDeck, lipZ1],
  );
  quad(
    [stairEast, yDeck, lipZ0],
    [stairEast, platformTop, lipZ0],
    [deckEast, platformTop, lipZ0],
    [deckEast, yDeck, lipZ0],
  );
  quad(
    [stairEast, yDeck, lipZ1],
    [deckEast, yDeck, lipZ1],
    [deckEast, platformTop, lipZ1],
    [stairEast, platformTop, lipZ1],
  );
  // South landing, seen from the toilet beside the slope's low end.
  // The corridor flight is west of stairEast and stays visible from the entrance.
  const joinEast = deckEast;
  const southFace = wallZ + 0.015;
  const southFar = storeSouthZ - 0.08;
  quad(
    [stairEast, yDeck, southFace],
    [joinEast, yDeck, southFace],
    [joinEast, yDeck, southFar],
    [stairEast, yDeck, southFar],
  );
  quad(
    [stairEast, yDeck, southFace],
    [stairEast, platformTop + 0.01, southFace],
    [joinEast, platformTop + 0.01, southFace],
    [joinEast, yDeck, southFace],
  );
  quad(
    [stairEast, platformTop + 0.008, lipZ0],
    [deckEast, platformTop + 0.008, lipZ0],
    [deckEast, platformTop + 0.008, lipZ1],
    [stairEast, platformTop + 0.008, lipZ1],
  );
  quad(
    [stairEast, platformTop + 0.008, southFace],
    [deckEast, platformTop + 0.008, southFace],
    [deckEast, platformTop + 0.008, southFar],
    [stairEast, platformTop + 0.008, southFar],
  );
  const soffitGeo = new THREE.BufferGeometry();
  soffitGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(positions), 3));
  soffitGeo.setIndex(indices);
  soffitGeo.computeVertexNormals();
  const soffitMesh = new THREE.Mesh(soffitGeo, soffitMat);
  soffitMesh.castShadow = true;
  soffitMesh.receiveShadow = true;
  soffitMesh.name = 'stair-soffit';
  scene.add(soffitMesh);
  const tz0 = retZ0 + cheek - 0.015;
  const tz1 = retZ1 - cheek + 0.015;
  for (let i = 0; i < retSteps; i += 1) {
    const t1 = (i + 1) / retSteps;
    const x1 = stairEast - (stairEast - stairWest) * (i / retSteps);
    const x0 = stairEast - (stairEast - stairWest) * t1;
    const top = platformTop + rise * t1;
    boxAt(
      scene,
      null,
      (x0 + x1) / 2,
      top - 0.04,
      (tz0 + tz1) / 2,
      (x1 - x0) * 0.98,
      0.045,
      tz1 - tz0,
      materials.woodDark,
      false,
    );
  }
  const railT = 0.8;
  const railZ = (zNorth + retZ0 + cheek) / 2;
  const railY0 = platformTop + 0.88;
  const railY1 = Math.min(CEILING - 0.06, platformTop + rise * railT + 0.88);
  const railX1 = xOf(railT);
  const retRailDx = railX1 - stairEast;
  const retRailDy = railY1 - railY0;
  const retRail = new THREE.Mesh(
    new THREE.BoxGeometry(Math.hypot(retRailDx, retRailDy), 0.04, 0.04),
    materials.woodDark,
  );
  retRail.position.set((stairEast + railX1) / 2, (railY0 + railY1) / 2, railZ);
  retRail.rotation.z = Math.atan2(retRailDy, retRailDx);
  scene.add(retRail);
  markNear(retRail, 'item');

  // U-turn platform. South lane is the cupboard ceiling. North lane is
  // where the return flight starts.
  const landX = (stairEast + storeEast) / 2;
  const landW = storeEast - stairEast;
  const headerX = planToWorld(3828.8, 4105)[0];
  boxAt(
    scene,
    null,
    landX,
    cupboardCeiling,
    (wallZ + storeSouthZ) / 2,
    landW,
    deck,
    storeSouthZ - wallZ - 0.06,
    materials.wood,
    false,
  );
  boxAt(
    scene,
    null,
    landX,
    cupboardCeiling,
    (northZ + wallZ) / 2,
    landW,
    deck,
    wallZ - northZ - 0.06,
    materials.wood,
    false,
  );
  boxAt(
    scene,
    null,
    headerX,
    cupboardCeiling,
    wallZ,
    0.9,
    deck,
    WALL_T + 0.16,
    materials.wood,
    false,
  );

  const stepZ0 = wallZ + 0.08;
  // Stay north of the open main-door leaf, which lies along z ≈ 2.82.
  const stepZ1 = southZ - 0.22;
  const steps = 8;
  for (let i = 0; i < steps; i += 1) {
    const t1 = (i + 1) / steps;
    const x0 = stairWest + ((stairEast - stairWest) * i) / steps;
    const x1 = stairWest + ((stairEast - stairWest) * (i + 1)) / steps;
    const top = FLOOR_Y + (platformTop - FLOOR_Y) * t1;
    boxAt(
      scene,
      null,
      (x0 + x1) / 2,
      FLOOR_Y,
      (stepZ0 + stepZ1) / 2,
      x1 - x0,
      top - FLOOR_Y,
      stepZ1 - stepZ0,
      materials.wood,
      false,
    );
    boxAt(
      scene,
      null,
      (x0 + x1) / 2,
      top - 0.04,
      (stepZ0 + stepZ1) / 2,
      (x1 - x0) * 0.98,
      0.045,
      (stepZ1 - stepZ0) * 0.96,
      materials.woodDark,
      false,
    );
  }
  solids.push({
    minX: stairWest,
    maxX: stairEast,
    minZ: stepZ0,
    maxZ: stepZ1,
    tall: true,
    top: CEILING,
  });
  const railDx = stairEast - stairWest;
  const railDy = (platformTop + 0.85) - 0.95;
  const rail = new THREE.Mesh(
    new THREE.BoxGeometry(Math.hypot(railDx, railDy), 0.04, 0.04),
    materials.woodDark,
  );
  rail.position.set((stairWest + stairEast) / 2, (0.95 + platformTop + 0.85) / 2, stepZ1 - 0.04);
  rail.rotation.z = Math.atan2(railDy, railDx);
  scene.add(rail);
  markNear(rail, 'item');

  // Divider between the flights. Its south face sits on the same plane as
  // the house wall and uses that wall's entrance colour. The top follows
  // the upper flight. Winding faces the entrance; a culled face let the
  // toilet sink and mirror show through.
  const rakeGeo = new THREE.BufferGeometry();
  const rakeZ0 = wallZ - WALL_T / 2;
  const rakeZ1 = wallZ + WALL_T / 2;
  rakeGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
    stairWest, CEILING, rakeZ0,
    stairEast, platformTop, rakeZ0,
    stairEast, platformTop, rakeZ1,
    stairWest, CEILING, rakeZ1,
    stairWest, 0, rakeZ0,
    stairEast, 0, rakeZ0,
    stairEast, 0, rakeZ1,
    stairWest, 0, rakeZ1,
  ]), 3));
  rakeGeo.setIndex([
    0, 2, 1, 0, 3, 2,
    4, 5, 6, 4, 6, 7,
    0, 5, 4, 0, 1, 5,
    3, 6, 2, 3, 7, 6,
    0, 7, 3, 0, 4, 7,
    1, 6, 5, 1, 2, 6,
  ]);
  rakeGeo.computeVertexNormals();
  const stairWall = materials.stucco.clone();
  stairWall.side = THREE.DoubleSide;
  const rake = new THREE.Mesh(rakeGeo, stairWall);
  rake.castShadow = true;
  rake.receiveShadow = true;
  scene.add(rake);
  markStructure(rake, 'wall');
  solids.push({
    minX: stairWest,
    maxX: stairEast,
    minZ: rakeZ0,
    maxZ: rakeZ1,
    tall: true,
    top: CEILING,
  });
  const openWest = headerX - 0.45;
  const openEast = headerX + 0.45;
  const lowWall = (x0, x1) => {
    if (x1 - x0 < 0.04) return;
    boxAt(
      scene,
      solids,
      (x0 + x1) / 2,
      0,
      wallZ,
      x1 - x0,
      platformTop,
      WALL_T,
      stairWall,
      true,
      'wall',
    );
  };
  lowWall(stairEast, openWest);
  lowWall(openEast, storeEast);

  const storeX0 = stairEast;
  const wallX0 = storeX0;
  const wallX1 = storeEast;
  const ventX = (wallX0 + wallX1) / 2;
  const ventW = 0.52;
  const ventSill = 0.92;
  const ventH = 0.28;
  const thick = WALL_T;
  const span = (x0, x1, y, h) => {
    if (x1 - x0 < 0.02 || h < 0.02) return;
    boxAt(scene, null, (x0 + x1) / 2, y, storeSouthZ, x1 - x0, h, thick, materials.brick, false, 'wall');
  };
  span(wallX0, wallX1, 0, ventSill);
  span(wallX0, wallX1, ventSill + ventH, CEILING - (ventSill + ventH));
  span(wallX0, ventX - ventW / 2, ventSill, ventH);
  span(ventX + ventW / 2, wallX1, ventSill, ventH);
  for (let i = 0; i < 3; i += 1) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(ventW - 0.04, 0.025, 0.02), materials.gate);
    bar.position.set(ventX, ventSill + 0.06 + i * 0.09, storeSouthZ);
    scene.add(bar);
    markStructure(bar, 'wall-item');
  }
  solids.push({
    minX: wallX0,
    maxX: wallX1,
    minZ: storeSouthZ - thick / 2,
    maxZ: storeSouthZ + thick / 2,
    tall: true,
    top: CEILING,
  });
  boxAt(
    scene,
    null,
    ventX,
    0.72,
    (wallZ + storeSouthZ) / 2,
    0.7,
    0.03,
    (storeSouthZ - wallZ) * 0.7,
    materials.wood,
    false,
  );

  const [cornerX, cornerZ] = planToWorld(3733.6, 3820.8);
  const hingeX = cornerX + 0.09;
  const hingeZ = cornerZ + 0.11;
  const gateW = 0.88;
  const group = new THREE.Group();
  group.name = 'door-gate';
  group.position.set(hingeX, 0, hingeZ);
  const iron = materials.gate;
  const leafW = gateW - 0.06;
  const stile = (x) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.035, 2.02, 0.03), iron);
    mesh.position.set(x, 1.02, 0);
    mesh.castShadow = true;
    return mesh;
  };
  const railBar = (y) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(leafW, 0.035, 0.03), iron);
    mesh.position.set(leafW / 2, y, 0);
    mesh.castShadow = true;
    return mesh;
  };
  group.add(stile(0.02), stile(leafW - 0.02), railBar(0.12), railBar(1.02), railBar(1.96));
  const bars = 6;
  for (let i = 1; i < bars; i += 1) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.016, 1.84, 0.02), iron);
    mesh.position.set((leafW * i) / bars, 1.04, 0);
    mesh.castShadow = true;
    group.add(mesh);
  }
  const brace = new THREE.Mesh(new THREE.BoxGeometry(Math.hypot(leafW, 1.7), 0.02, 0.015), iron);
  brace.position.set(leafW / 2, 1.02, 0);
  brace.rotation.z = Math.atan2(1.7, leafW);
  group.add(brace);
  scene.add(group);
  markStructure(group, 'door');
  doors.push({
    name: 'gate',
    group,
    cx: hingeX + leafW / 2,
    cz: hingeZ,
    closed: 0,
    open: -Math.PI / 2,
    current: 0,
    target: 0,
    closeAt: 0,
  });
}

function addShell(scene, solids, materials) {
  const doors = [];
  addFloor(scene, ROOMS.living, FLOOR_Y, materials.floorLiving);
  addFloor(scene, ROOMS.kitchen, FLOOR_Y, materials.floorKitchen);
  addFloor(scene, ROOMS.bedroom, FLOOR_Y, materials.floorBed);
  addFloor(scene, ROOMS.toilet, FLOOR_Y, materials.floorToilet);
  addFloor(scene, ROOMS.bath, FLOOR_Y, materials.floorBath);
  addFloor(scene, ROOMS.living, CEILING - 0.02, materials.ceiling, 'ceiling');
  addFloor(scene, ROOMS.kitchen, CEILING - 0.02, materials.ceiling, 'ceiling');
  addFloor(scene, ROOMS.bedroom, CEILING - 0.02, materials.ceiling, 'ceiling');
  // The toilet ceiling is split in addEntrance: full height at the door,
  // then the return flight's soffit, then the platform over the east end.
  addFloor(scene, ROOMS.bath, CEILING - 0.02, materials.ceiling, 'ceiling');
  addRoof(scene, materials.roof);

  const none = [];
  // South exterior of the living room (plan-left).
  addWall(scene, solids, 3733.6, 3391.2, 3733.6, 3820.8, [4000, 3600], materials.living, materials.stucco, none, true);
  // North exterior, split so the bedroom face is mauve.
  addWall(scene, solids, 4319.9, 3391.2, 4319.9, 3925.9, [4100, 3600], materials.living, materials.stucco, none, true);
  addWall(scene, solids, 4319.9, 3925.9, 4319.9, 4085.4, [4200, 4000], materials.kitchen, materials.stucco, none, true);
  addWall(scene, solids, 4319.9, 4085.4, 4319.9, 4373.8, [4200, 4200], materials.bedroom, materials.stucco, none, true);
  // East exterior.
  addWall(scene, solids, 4319.9, 4373.8, 3927.2, 4373.8, [4100, 4200], materials.bedroom, materials.stucco, none, true);
  addWall(scene, solids, 3927.2, 4373.8, 3742.2, 4373.8, [3850, 4250], materials.beige, materials.brick, none, true);
  // Bath's south wall and the step back to the narrow toilet.
  addWall(scene, solids, 3742.2, 4373.8, 3742.2, 4165.3, [3850, 4250], materials.bath, materials.brick, none, true);
  addWall(scene, solids, 3742.2, 4165.3, 3828.8, 4165.6, [3850, 4250], materials.bath, materials.brick, none, true);
  // Corridor / toilet wall. Full height only beside the entrance door.
  // The stair run and the landing are rebuilt in addEntrance: a raked
  // divider under the upper flight, and an open platform for the turn.
  addWall(scene, solids, 3828.8, 4165.6, 3828.8, 3820.8, [3880, 4000], materials.bath, materials.stucco, [
    { px: 3828.8, py: 4042.8, width: 2.46 },
  ], true);
  // Side door from the living room into the south court.
  addWall(scene, solids, 3828.8, 3820.8, 3733.6, 3820.8, [3780, 3600], materials.living, materials.stucco, [
    { px: 3781.7, py: 3820.8, width: 0.78 },
  ], true);
  // Living / toilet.
  addWall(scene, solids, 3926.6, 3820.8, 3828.8, 3820.8, [3880, 3700], materials.living, materials.bath, none, false);
  addWall(scene, solids, 3926.6, 3820.8, 3926.6, 4085, [3970, 3950], materials.living, materials.bath, [
    { px: 3926.6, py: 3879.6, width: 0.84 },
  ], false);
  addWall(scene, solids, 3926.6, 4085, 3926.6, 4165.6, [4000, 4120], materials.bedroom, materials.bath, none, false);
  // Far end of the narrow toilet, shared with the bath.
  addWall(scene, solids, 3828.8, 4165.6, 3926.6, 4165.6, [3880, 4000], materials.bath, materials.beige, none, false);
  // Bath / bedroom.
  addWall(scene, solids, 3927.2, 4165.3, 3927.2, 4373.8, [4100, 4260], materials.bedroom, materials.bath, [
    { px: 3927.2, py: 4204.9, width: 0.84 },
  ], false);
  // Passage into the bedroom, and the kitchen.
  addWall(scene, solids, 3926.6, 4085, 4020.4, 4085.4, [3970, 4000], materials.living, materials.bedroom, [
    { px: 3971.6, py: 4085.2, width: 0.82 },
  ], false);
  addWall(scene, solids, 4020.4, 3925.9, 4020.4, 4085.4, [4150, 4000], materials.kitchen, materials.living, [
    { px: 4020.4, py: 4042.2, width: 0.9 },
  ], false);
  addWall(scene, solids, 4020.4, 3925.9, 4319.9, 3925.9, [4200, 4000], materials.kitchen, materials.living, none, false);
  addWall(scene, solids, 4020.4, 4085.4, 4319.9, 4085.4, [4200, 4000], materials.kitchen, materials.bedroom, none, false);

  addGlassWall(scene, solids, materials);

  // Interior faces: north wall normal is +Z, east wall normal is −X.
  addWindow(scene, materials, 4319.9, 3611.8, 1.2, 1.15, 0.98, [0, 1]);
  addWindow(scene, materials, 4319.9, 4012.4, 0.9, 1.1, 0.95, [0, 1]);
  addWindow(scene, materials, 4075, 4373.8, 1.35, 0.5, 1.6, [-1, 0]);
  addWindow(scene, materials, 3871.5, 4373.8, 0.55, 0.75, 1.05, [-1, 0]);
  addDrape(scene, 18.55, -2.78, 0.32, 1.35, 2.2, 0, materials.drape);
  addDrape(scene, 18.25, -2.78, 0.32, 1.35, 2.2, 0, materials.drape);
  addDrape(scene, 22.15, -2.78, 0.28, 1.3, 2.15, 0, materials.drape);
  addDrape(scene, 22.65, -2.78, 0.28, 1.3, 2.15, 0, materials.drape);
  const bedWinZ = planToWorld(4075, 4373.8)[1];
  addDrape(scene, 25.88, bedWinZ - 0.42, 0.38, 1.15, 2.45, Math.PI / 2, materials.drape);
  addDrape(scene, 25.9, bedWinZ - 0.55, 0.22, 1.05, 2.42, Math.PI / 2, materials.drapeLight);
  addDrape(scene, 25.88, bedWinZ + 0.42, 0.38, 1.15, 2.45, Math.PI / 2, materials.drape);
  addDrape(scene, 25.9, bedWinZ + 0.55, 0.22, 1.05, 2.42, Math.PI / 2, materials.drapeLight);

  // Closed leaves span the opening. Open is π/2 from closed and stops
  // perpendicular to the doorway. A full turn would lay the leaf along
  // the hinge wall.
  // Court / main entrance. South jamb. Opens east, out into the south court.
  addDoorLeaf(scene, materials, doors, {
    name: 'court',
    px: 3781.7,
    py: 3820.8,
    width: 0.78,
    axis: 'z',
    hinge: 'max',
    closed: Math.PI / 2,
    open: 0,
  });
  // Living-room toilet door. West jamb. Opens south, into the toilet.
  addDoorLeaf(scene, materials, doors, {
    name: 'toilet',
    px: 3926.6,
    py: 3879.6,
    width: 0.84,
    axis: 'x',
    hinge: 'min',
    closed: 0,
    open: -Math.PI / 2,
  });
  // Bedroom passage. South jamb. Opens east, into the bedroom.
  addDoorLeaf(scene, materials, doors, {
    name: 'bedroom',
    px: 3971.6,
    py: 4085.2,
    width: 0.8,
    axis: 'z',
    hinge: 'max',
    closed: Math.PI / 2,
    open: 0,
  });
  // Kitchen. East jamb. Opens north, into the kitchen.
  addDoorLeaf(scene, materials, doors, {
    name: 'kitchen',
    px: 4020.4,
    py: 4042.2,
    width: 0.9,
    axis: 'x',
    hinge: 'max',
    closed: Math.PI,
    open: Math.PI / 2,
  });
  // Bedroom toilet (bath). West jamb. Opens south, into the bath.
  addDoorLeaf(scene, materials, doors, {
    name: 'bath',
    px: 3927.2,
    py: 4204.9,
    width: 0.84,
    axis: 'x',
    hinge: 'min',
    closed: 0,
    open: -Math.PI / 2,
  });
  addEntrance(scene, solids, materials, doors);
  return doors;
}

function addPole(scene, solids, materials) {
  const [x, z] = planToWorld(3922.1, 3595.4);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(POLE_D / 2, POLE_D / 2, CEILING, 20),
    materials.pole,
  );
  pole.position.set(x, CEILING / 2, z);
  pole.castShadow = true;
  scene.add(pole);
  markNear(pole, 'item');
  const flange = new THREE.CylinderGeometry(0.075, 0.09, 0.02, 20);
  const base = new THREE.Mesh(flange, materials.chrome);
  base.position.set(x, FLOOR_Y + 0.01, z);
  scene.add(base);
  markNear(base, 'item');
  const cap = new THREE.Mesh(flange, materials.chrome);
  cap.position.set(x, CEILING - 0.012, z);
  scene.add(cap);
  markNear(cap, 'item');
  solids.push({
    minX: x - 0.09,
    maxX: x + 0.09,
    minZ: z - 0.09,
    maxZ: z + 0.09,
    tall: true,
    top: CEILING,
  });
  return { x, z };
}

// L desk footprint, 1.2 m square with the +X/+Z quadrant open in local space.
// yaw 0 keeps that notch; yaw π flips it to world −X/−Z.
function addDeskSolids(solids, x, z, yaw) {
  const arms = [
    [-0.6, 0.6, -0.6, 0],
    [-0.6, 0, 0, 0.6],
  ];
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (const [x0, x1, z0, z1] of arms) {
    const corners = [[x0, z0], [x0, z1], [x1, z0], [x1, z1]];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [lx, lz] of corners) {
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      minX = Math.min(minX, wx);
      maxX = Math.max(maxX, wx);
      minZ = Math.min(minZ, wz);
      maxZ = Math.max(maxZ, wz);
    }
    solids.push({
      minX,
      maxX,
      minZ,
      maxZ,
      tall: true,
      top: FLOOR_Y + 1.695,
    });
  }
}

// Place a vault GLB. anchor* picks which side of the bbox lands on x/y/z.
// 'min' and 'max' use that bound; anything else uses the center.
function addVaultMesh(scene, url, name, { yaw = 0, x, y, z, anchorX, anchorY = 'min', anchorZ } = {}) {
  const loader = new GLTFLoader();
  const bound = (box, axis, anchor) => {
    if (anchor === 'min') return box.min[axis];
    if (anchor === 'max') return box.max[axis];
    if (anchor === 'origin') return 0;
    return (box.min[axis] + box.max[axis]) / 2;
  };
  loader.load(
    url,
    (gltf) => {
      const root = gltf.scene;
      root.name = name;
      root.rotation.set(0, yaw, 0);
      root.position.set(0, 0, 0);
      root.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
      });
      root.updateWorldMatrix(true, true);
      const box = new THREE.Box3().setFromObject(root);
      root.position.set(
        x - bound(box, 'x', anchorX),
        y - bound(box, 'y', anchorY),
        z - bound(box, 'z', anchorZ),
      );
      scene.add(root);
      markNear(root, name);
    },
    undefined,
    (error) => console.error(`${name} failed to load`, error),
  );
}

function addLiving(scene, solids, materials) {
  const [rugX, rugZ] = planToWorld(3922.8, 3601.5);
  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 40),
    new THREE.MeshStandardMaterial({ map: rugTexture(), roughness: 0.95 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(rugX, FLOOR_Y + 0.008, rugZ);
  rug.receiveShadow = true;
  scene.add(rug);
  markNear(rug, 'item');

  // Large mat s/24211 just inside the slider.
  const [matX, matZ] = planToWorld(4069.77, 3415.67);
  const entry = new THREE.Mesh(
    new THREE.CircleGeometry(1.05, 28),
    mat('#cbb89a', { roughness: 0.92 }),
  );
  entry.rotation.x = -Math.PI / 2;
  entry.position.set(matX, FLOOR_Y + 0.006, matZ);
  entry.receiveShadow = true;
  scene.add(entry);
  markNear(entry, 'item');

  // Production stand-in: 1.7 m square at this plan point, yaw 0.
  // The plan note said angle 270; the box never used it. Yaw stays 0 so
  // local −X (the folded leaf) points at the garden and local +X (open
  // leaf, stands out) points into the house, toward the bedroom passage.
  // The file origin is that table center, 0.38 m above the floor contact.
  // The set then slides in +X with the sofa so the east chair's backrest
  // (its right edge, seen from the south) and the sofa's east edge share
  // the TV cabinet's east edge. Z and yaw stay put. The TV cabinet does not.
  const [tablePlanX, tableZ] = planToWorld(4055.35, 3573.37);
  const [, tvPlanZ] = planToWorld(4295.1, 3672.4);
  const tvZ = tvPlanZ + 0.1;
  const eastFaceX = planToWorld(4020.4, 3925.9)[0] - WALL_T / 2;
  const tvHalfX = 0.789;
  const tvX = eastFaceX - 1.85 - tvHalfX;
  const tvEast = tvX + tvHalfX;
  const chairDepth = 0.4624;
  const chairFront = 0.2317;
  // East chair faces west, so the tall backrest (local z of its rear face)
  // is the eastern edge of that back.
  const chairBackZ = -0.13314;
  const chairBackEast = tablePlanX + 0.863 - chairDepth * 0.7 + chairFront - chairBackZ;
  const diningShift = tvEast - chairBackEast;
  const tableX = tablePlanX + diningShift;
  solids.push({
    minX: tableX - 0.188,
    maxX: tableX + 0.863,
    minZ: tableZ - 0.4,
    maxZ: tableZ + 0.4,
    tall: true,
    top: FLOOR_Y + 0.76,
  });
  addVaultMesh(scene, '/assets/furniture/dining_table_foldable.glb', 'dining-table-foldable', {
    x: tableX,
    y: FLOOR_Y,
    z: tableZ,
    anchorX: 'origin',
    anchorY: 'min',
    anchorZ: 'origin',
  });
  // Two chairs in an L at the open-leaf corner. Front is local +Z.
  // 70% of each chair's depth sits under the usable top; the back 30% sticks out.
  // East faces west. South faces north. A few centimetres of plan gap keeps the boxes apart.
  const eastEdge = tableX + 0.863;
  const southEdge = tableZ + 0.4;
  const tuck = eastEdge - chairDepth * 0.7 + chairFront;
  addVaultMesh(scene, '/assets/furniture/dining_chair.glb', 'dining-chair-east', {
    yaw: -Math.PI / 2,
    x: tuck,
    y: FLOOR_Y,
    z: southEdge - 0.2175 - 0.04,
    anchorX: 'origin',
    anchorY: 'min',
    anchorZ: 'origin',
  });
  addVaultMesh(scene, '/assets/furniture/dining_chair.glb', 'dining-chair-south', {
    yaw: Math.PI,
    // +0.10 m toward the open leaf clears the cabinet face. +0.29 m toward
    // the sofa puts the seat south of the open-leaf stand and the east chair.
    x: tuck - chairFront - 0.2175 - 0.04 + 0.10,
    y: FLOOR_Y,
    z: southEdge - chairDepth * 0.7 + chairFront + 0.29,
    anchorX: 'origin',
    anchorY: 'min',
    anchorZ: 'origin',
  });

  // Authored sofa between the table and the TV. The file is XZ-centred.
  // Backrest is local −Z; the seat faces local +Z. Yaw π turns the seat
  // toward the TV (world −Z) and puts the backrest against the table.
  // Bounds are symmetric, so the same centre Z keeps that back 2 mm off
  // the table's TV-facing edge. The east edge is the TV cabinet's east edge.
  // Feet (local y min) sit on the floor. Width stays 2.16 m.
  const sofaHalfX = 1.08;
  const sofaHalfZ = 0.755;
  const sofaFrontGap = 0.002;
  const tableNorth = tableZ - 0.4;
  const sofaX = tvEast - sofaHalfX;
  const sofaZ = tableNorth - sofaFrontGap - sofaHalfZ;
  solids.push({
    minX: sofaX - sofaHalfX,
    maxX: sofaX + sofaHalfX,
    minZ: sofaZ - sofaHalfZ,
    maxZ: sofaZ + sofaHalfZ,
    tall: true,
    top: FLOOR_Y + 0.931,
  });
  addVaultMesh(scene, '/assets/furniture/sofa.glb', 'sofa', {
    yaw: Math.PI,
    x: sofaX,
    y: FLOOR_Y,
    z: sofaZ,
    anchorY: 'min',
  });

  // Armchair s/574 used to sit just west of the TV. It is removed.

  // Wood desk, planner s/3089 p135, angle 90. Outer L corner (local −X, −Z)
  // sits in the garden-north corner. The open arch is local +Z, into the room.
  // The hutch is local −X, against the garden wall.
  const woodDeskX = 16.856;
  const woodDeskZ = -2.281;
  addDeskSolids(solids, woodDeskX, woodDeskZ, 0);
  addVaultMesh(scene, '/assets/furniture/desk_wood_living.glb', 'desk-wood', {
    x: woodDeskX,
    y: FLOOR_Y,
    z: woodDeskZ,
    anchorY: 'min',
  });

  const [potX, potZ] = planToWorld(4290.1, 3545.4);
  addPlant(scene, potX, potZ, 0.85, materials, false);

  // TV cabinet s/447. Drawers and brass face local +Z, into the room.
  // The back panel rises above the shelf the panel sits on (local y ≈ -0.152).
  // The marked gap is to the kitchen partition (world +X): 1.85 m from that
  // wall's living-room face to the cabinet's east side. tvX / tvZ are fixed above.
  // Remeasured cabinet is 1.47 m tall. The origin sits 9 cm higher than the
  // old file, so the shelf's local y moved with it and shelfWorldY stays 0.628.
  const tvCabMinY = -0.735;
  const tvShelfY = -0.152;
  const shelfWorldY = FLOOR_Y - tvCabMinY + tvShelfY;
  solids.push({
    minX: tvX - 0.789,
    maxX: tvX + 0.789,
    minZ: tvZ - 0.2325,
    maxZ: tvZ + 0.2325,
    tall: true,
    top: FLOOR_Y + 1.47,
  });
  addVaultMesh(scene, '/assets/furniture/tv_cabinet.glb', 'tv-cabinet', {
    x: tvX,
    y: FLOOR_Y,
    z: tvZ,
    anchorY: 'min',
  });
  // 65-inch 16:9. The old 75-inch set (1.66 × 0.934) stuck out past the back board.
  const tvW = 1.66 * (65 / 75);
  const tvH = 0.934 * (65 / 75);
  const bezelDepth = 0.045;
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(tvW + 0.05, tvH + 0.05, bezelDepth), materials.ink);
  // Outer top is 9 cm above the shorter back board (world y 1.515 + 0.09).
  // Set back so the bezel's rear face is 5 cm from the center back-board
  // room face (local z −0.2215). Both moves apply to the screen as well.
  const tvLift = 0.117533;
  const tvFaceZ = tvZ - 0.149;
  const tvY = shelfWorldY + (tvH + 0.05) / 2 + tvLift;
  bezel.position.set(tvX, tvY, tvFaceZ);
  bezel.castShadow = true;
  scene.add(bezel);
  markNear(bezel, 'item');
  const map = screenTexture();
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(tvW, tvH),
    new THREE.MeshStandardMaterial({
      map,
      emissive: '#8ea0b4',
      emissiveMap: map,
      emissiveIntensity: 0.55,
      roughness: 0.4,
    }),
  );
  screen.position.set(tvX, tvY, tvFaceZ + bezelDepth / 2 + 0.004);
  scene.add(screen);
  markNear(screen, 'item');

  // Coat closet replaces the catalog 508 brown box. Cross braces are local
  // −Z (z ≈ −0.206); yaw 0 puts that face toward the north wall and the
  // open front (local +Z) into the room, same as the TV drawers. 50 mm of
  // clear space from the cabinet's east side. The brace face shares the
  // TV mesh's wall-side plane. Authored size, not the old 1.9 m width.
  const closetHalfX = 0.455;
  const closetMinZ = -0.20924848;
  const tvMeshMinZ = -0.23650001;
  const closetX = tvEast + 0.05 + closetHalfX;
  const closetZ = tvZ + tvMeshMinZ - closetMinZ;
  solids.push({
    minX: closetX - closetHalfX,
    maxX: closetX + closetHalfX,
    minZ: closetZ + closetMinZ,
    maxZ: closetZ + 0.20924604,
    tall: true,
    top: FLOOR_Y + 1.683,
  });
  addVaultMesh(scene, '/assets/furniture/coat_closet.glb', 'coat-closet', {
    x: closetX,
    y: FLOOR_Y,
    z: closetZ,
    anchorY: 'min',
  });
  // The mid-lounge brown chest used to sit here. The shoe cabinet takes
  // that center. Brass is local +Z; yaw −π/2 turns it toward the garden.
  const shoeX = 20.28;
  const shoeZ = 1.55;
  solids.push({
    minX: shoeX - 0.1855,
    maxX: shoeX + 0.1855,
    minZ: shoeZ - 0.5,
    maxZ: shoeZ + 0.5,
    tall: true,
    top: FLOOR_Y + 2.1,
  });
  addVaultMesh(scene, '/assets/furniture/shoe_cabinet.glb', 'shoe-cabinet', {
    yaw: -Math.PI / 2,
    x: shoeX,
    y: FLOOR_Y,
    z: shoeZ,
    anchorY: 'min',
  });
  boxAt(scene, null, 18.5, 1.05, 2.84, 0.7, 1.05, 0.04, materials.frame, false, 'wall');
  const mirrorPane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 0.9),
    mat('#d5dde3', { roughness: 0.08, metalness: 0.85 }),
  );
  mirrorPane.position.set(18.5, 1.6, 2.82);
  scene.add(mirrorPane);
  markStructure(mirrorPane, 'wall-item');

  const [shelfX, shelfZ] = planToWorld(4039.5, 3892.5);
  boxAt(scene, solids, shelfX + 0.12, FLOOR_Y, shelfZ - 0.45, 0.34, 1.85, 0.7, materials.woodDark, true);
  for (const y of [0.45, 0.9, 1.35]) {
    boxAt(scene, null, shelfX + 0.12, FLOOR_Y + y, shelfZ - 0.45, 0.3, 0.03, 0.62, materials.wood, false);
  }
  const [mirrorX, mirrorZ] = planToWorld(4104.2, 3917.9);
  boxAt(scene, null, mirrorX + 0.08, 1.15, mirrorZ, 0.04, 1.15, 0.7, materials.frame, false, 'wall');
  const wallMirror = new THREE.Mesh(
    new THREE.PlaneGeometry(0.58, 1.0),
    mat('#dfe6ea', { roughness: 0.08, metalness: 0.85 }),
  );
  wallMirror.position.set(mirrorX + 0.02, 1.7, mirrorZ);
  wallMirror.rotation.y = Math.PI / 2;
  scene.add(wallMirror);
  markStructure(wallMirror, 'wall-item');

  addPlant(scene, 16.55, 1.7, 0.55, materials, false);
  boxAt(scene, null, 16.58, FLOOR_Y, 2.55, 0.7, 0.42, 0.32, materials.wood, false);

  return {
    // On the cushion, in front of the backrest, facing the TV.
    sofa: { x: sofaX, z: sofaZ - 0.08 },
    table: { x: tableX, z: tableZ },
    tv: { x: tvX, z: tvZ + 0.7 },
  };
}

function addKitchen(scene, solids, materials) {
  // West run s/2782, along the north–south wall. Kept inside the room.
  const [runX] = planToWorld(4252.71, 3954.62);
  const runZ = -1.9;
  boxAt(scene, solids, runX, FLOOR_Y, runZ, 0.62, 0.9, 1.9, materials.ink, true);
  boxAt(scene, null, runX, FLOOR_Y + 0.9, runZ, 0.68, 0.05, 1.95, materials.counter, false);
  const sink = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.32), materials.steel);
  sink.position.set(runX, FLOOR_Y + 0.96, runZ - 0.35);
  scene.add(sink);
  markNear(sink, 'item');
  const tap = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.22, 8), materials.chrome);
  tap.position.set(runX, FLOOR_Y + 1.08, runZ - 0.22);
  scene.add(tap);
  markNear(tap, 'item');
  boxAt(scene, null, runX, FLOOR_Y + 0.92, runZ + 0.45, 0.5, 0.025, 0.5, materials.ink, false);

  // North counter s/3091.
  const [northX, northZ] = planToWorld(4290.72, 4035.91);
  boxAt(scene, solids, northX, FLOOR_Y, Math.min(northZ, -2.58), 1.15, 0.9, 0.58, materials.ink, true);
  boxAt(scene, null, northX, FLOOR_Y + 0.9, Math.min(northZ, -2.58), 1.2, 0.05, 0.64, materials.counter, false);
  boxAt(scene, null, northX, FLOOR_Y + 1.45, Math.min(northZ, -2.58) - 0.1, 1.15, 0.62, 0.34, materials.kitchen, false, 'wall');

  const [fridgeX, fridgeZ] = planToWorld(4230.2, 3962);
  boxAt(scene, solids, fridgeX, FLOOR_Y, fridgeZ, 0.7, 1.8, 0.7, materials.steel, true);
  boxAt(scene, null, fridgeX, FLOOR_Y + 1.15, fridgeZ + 0.36, 0.55, 0.03, 0.02, materials.ink, false);

  const [ovenX, ovenZ] = planToWorld(4055.9, 3965.4);
  boxAt(scene, solids, ovenX, FLOOR_Y, ovenZ - 0.15, 0.62, 0.9, 0.58, materials.ink, true);
  boxAt(scene, null, ovenX, FLOOR_Y + 0.9, ovenZ - 0.15, 0.66, 0.05, 0.62, materials.counter, false);
  boxAt(scene, null, ovenX, FLOOR_Y + 0.93, ovenZ - 0.15, 0.48, 0.02, 0.4, materials.ink, false);
}

function addToilet(scene, materials) {
  const [sinkX, sinkPlanZ] = planToWorld(3845.72, 3934.61);
  // The stair wall's toilet face. The old mirror sat 0.8 mm on the
  // entrance side of that wall, so it drew in the corridor.
  const wallNorth = planToWorld(3828.8, 3934.61)[1] - WALL_T / 2;
  const basinR = 0.2;
  const sinkZ = Math.min(sinkPlanZ, wallNorth - 0.02 - basinR);
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.72, 10), materials.ceramic);
  pedestal.position.set(sinkX, FLOOR_Y + 0.36, sinkZ);
  scene.add(pedestal);
  markNear(pedestal, 'item');
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(basinR, 0.16, 0.1, 14), materials.ceramic);
  basin.position.set(sinkX, FLOOR_Y + 0.78, sinkZ);
  scene.add(basin);
  markNear(basin, 'item');
  const faucet = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.16, 6), materials.chrome);
  faucet.position.set(sinkX, FLOOR_Y + 0.9, sinkZ - 0.08);
  scene.add(faucet);
  markNear(faucet, 'item');

  const [toiletX, toiletZ] = planToWorld(3878.52, 4029.71);
  addToiletBowl(scene, materials, toiletX, toiletZ);

  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.32, 0.5),
    mat('#e7eef2', { roughness: 0.08, metalness: 0.7 }),
  );
  glass.position.set(sinkX, 1.45, wallNorth - 0.02);
  glass.rotation.y = Math.PI;
  scene.add(glass);
  markStructure(glass, 'wall-item');
}

function addToiletBowl(scene, materials, x, z) {
  const bowl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.32, 0.48), materials.ceramic);
  bowl.position.set(x, FLOOR_Y + 0.2, z);
  bowl.castShadow = true;
  scene.add(bowl);
  markNear(bowl, 'item');
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.05, 0.42), materials.ink);
  seat.position.set(x, FLOOR_Y + 0.38, z);
  scene.add(seat);
  markNear(seat, 'item');
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.16), materials.ceramic);
  tank.position.set(x, FLOOR_Y + 0.48, z + 0.16);
  scene.add(tank);
  markNear(tank, 'item');
}

function addBath(scene, solids, materials) {
  // Tub s/11609, about 1.7 m along the east wall.
  const [tubX, tubZ] = planToWorld(3807.56, 4308.81);
  boxAt(scene, solids, tubX, FLOOR_Y, tubZ, 0.72, 0.52, 1.65, materials.ceramic, true);
  boxAt(scene, null, tubX, FLOOR_Y + 0.5, tubZ, 0.58, 0.08, 1.45, mat('#d5e4ea', { roughness: 0.3 }), false);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8), materials.chrome);
  head.rotation.z = Math.PI / 2;
  head.position.set(tubX + 0.28, 2.05, tubZ + 0.55);
  scene.add(head);
  markStructure(head, 'wall-item');
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.28, 6), materials.chrome);
  arm.position.set(tubX + 0.12, 1.95, tubZ + 0.55);
  scene.add(arm);
  markStructure(arm, 'wall-item');
  addDrape(scene, tubX - 0.4, tubZ + 0.4, 0.35, 1.5, 2.15, Math.PI / 2, materials.drapeLight);

  const [vanX, vanZ] = planToWorld(3764.1, 4209.71);
  boxAt(scene, solids, vanX, FLOOR_Y, vanZ, 0.48, 0.8, 0.45, materials.wood, true);
  boxAt(scene, null, vanX, FLOOR_Y + 0.8, vanZ, 0.52, 0.05, 0.48, materials.counter, false);
  const vMirror = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, 0.7),
    mat('#e4ecef', { roughness: 0.08, metalness: 0.75 }),
  );
  vMirror.position.set(vanX, 1.55, vanZ + 0.16);
  scene.add(vMirror);
  markStructure(vMirror, 'wall-item');

  const [bathToiletX, bathToiletZ] = planToWorld(3894.64, 4341.8);
  addToiletBowl(scene, materials, bathToiletX, bathToiletZ);
  solids.push({
    minX: bathToiletX - 0.22,
    maxX: bathToiletX + 0.22,
    minZ: bathToiletZ - 0.22,
    maxZ: bathToiletZ + 0.28,
    tall: true,
    top: 0.7,
  });
}

function addBedroom(scene, solids, materials) {
  // Bed catalog 75. Plan centre (25.29, −1.74), angle 90°.
  const [bedX, bedZ] = planToWorld(4200.3, 4299.88);
  boxAt(scene, solids, bedX, FLOOR_Y, bedZ, 1.6, 0.32, 2.0, materials.woodDark, true);
  boxAt(scene, null, bedX - 0.02, FLOOR_Y + 0.32, bedZ, 1.5, 0.18, 1.9, materials.bed, false);
  boxAt(scene, null, bedX + 0.7, FLOOR_Y + 0.32, bedZ, 0.1, 0.55, 2.0, materials.woodDark, false);
  boxAt(scene, null, bedX + 0.35, FLOOR_Y + 0.5, bedZ - 0.45, 0.28, 0.12, 0.4, materials.bedSheet, false);
  boxAt(scene, null, bedX + 0.35, FLOOR_Y + 0.5, bedZ + 0.45, 0.28, 0.12, 0.4, materials.bedSheet, false);

  // Pink desk, planner s/3089 p134, angle 270. Yaw π sends the outer L corner
  // (local −X, −Z) into the bedroom wall corner and the open arch into the room.
  // The office chair stays in the notch.
  const pinkDeskX = 25.37;
  const pinkDeskZ = 0.338;
  addDeskSolids(solids, pinkDeskX, pinkDeskZ, Math.PI);
  addVaultMesh(scene, '/assets/furniture/desk_pink_bedroom.glb', 'desk-pink', {
    yaw: Math.PI,
    x: pinkDeskX,
    y: FLOOR_Y,
    z: pinkDeskZ,
    anchorY: 'min',
  });

  const [chairX, chairZ] = planToWorld(4021.2, 4277.46);
  const chair = new THREE.Group();
  chair.position.set(chairX, FLOOR_Y, chairZ);
  chair.rotation.y = planYaw(40);
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.62), materials.leather);
  chairSeat.position.y = 0.2;
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.4, 0.1), materials.ink);
  chairBack.position.set(0, 0.6, -0.26);
  chair.add(chairSeat, chairBack);
  scene.add(chair);
  markNear(chair, 'item');

  // Dresser s/16902 on the north wall, and the two s/519 cabinets.
  const [dressX, dressZ] = planToWorld(4306.34, 4300.47);
  boxAt(scene, solids, dressX, FLOOR_Y, Math.min(dressZ, -2.68), 0.9, 1.5, 0.4, materials.ink, true);
  const [cabAX, cabAZ] = planToWorld(4133.92, 4115.38);
  const [cabBX, cabBZ] = planToWorld(4203.38, 4115.38);
  boxAt(scene, solids, cabAX, FLOOR_Y, cabAZ, 0.7, 0.72, 0.42, materials.woodDark, true);
  boxAt(scene, solids, cabBX, FLOOR_Y, cabBZ, 0.85, 0.72, 0.42, materials.woodDark, true);
  const dressMirror = new THREE.Mesh(
    new THREE.PlaneGeometry(0.7, 0.85),
    mat('#e5ecef', { roughness: 0.08, metalness: 0.8 }),
  );
  dressMirror.position.set(dressX, 1.35, Math.min(dressZ, -2.68) + 0.22);
  scene.add(dressMirror);
  markStructure(dressMirror, 'wall-item');

  return { bed: { x: bedX - 0.9, z: bedZ } };
}

function addPlant(scene, x, z, height, materials, collide) {
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.12, 0.22, 8), materials.ink);
  pot.position.set(x, FLOOR_Y + 0.11, z);
  pot.castShadow = true;
  scene.add(pot);
  markNear(pot, 'item');
  const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), materials.leaf);
  leaves.position.set(x, FLOOR_Y + 0.22 + height * 0.45, z);
  leaves.scale.y = height;
  scene.add(leaves);
  markNear(leaves, 'item');
  if (collide) {
    return { minX: x - 0.2, maxX: x + 0.2, minZ: z - 0.2, maxZ: z + 0.2, tall: false, top: height };
  }
  return null;
}

function addGarden(scene, solids, materials) {
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(6.9, 9.4), materials.grass);
  grass.rotation.x = -Math.PI / 2;
  grass.position.set(12.65, GARDEN_Y, 0);
  grass.receiveShadow = true;
  scene.add(grass);

  const path = new THREE.Mesh(new THREE.PlaneGeometry(12.15, 1.35), materials.path);
  path.rotation.x = -Math.PI / 2;
  path.position.set(10.15, GARDEN_Y + 0.012, 0);
  path.receiveShadow = true;
  scene.add(path);
  // Paver joints.
  for (let x = 4.4; x <= 15.8; x += 0.7) {
    const joint = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.01, 1.35), mat('#b3a48e', { roughness: 1 }));
    joint.position.set(x, GARDEN_Y + 0.02, 0);
    scene.add(joint);
  }

  addFloor(scene, ALCOVE, FLOOR_Y, materials.floorLiving);

  const beds = [
    [15.35, 1.2],
    [15.35, -1.2],
    [14.4, 2.15],
    [14.5, -2.15],
    [13.2, 3.15],
    [12.6, -3.25],
  ];
  for (const [x, z] of beds) {
    const bed = new THREE.Mesh(new THREE.CircleGeometry(0.55, 14), materials.soil);
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(x, GARDEN_Y + 0.008, z);
    scene.add(bed);
  }

  const shrubs = [
    [15.2, 1.25, 0.55],
    [15.45, 1.85, 0.4],
    [15.2, -1.25, 0.5],
    [15.5, -1.9, 0.42],
    [14.3, 2.2, 0.48],
    [14.55, -2.25, 0.46],
  ];
  for (const [x, z, s] of shrubs) {
    const shrub = new THREE.Mesh(new THREE.SphereGeometry(s, 8, 6), materials.leaf);
    shrub.position.set(x, GARDEN_Y + s * 0.75, z);
    shrub.scale.y = 0.8;
    shrub.castShadow = true;
    scene.add(shrub);
    markNear(shrub, 'item');
    solids.push({
      minX: x - s * 0.7,
      maxX: x + s * 0.7,
      minZ: z - s * 0.7,
      maxZ: z + s * 0.7,
      tall: false,
      top: s * 1.4,
    });
  }

  addTree(scene, solids, 13.4, 2.7, materials);
  addTree(scene, solids, 12.5, -2.95, materials);

  const flowers = [
    [14.9, 0.95, materials.flower],
    [14.7, 1.15, materials.flower2],
    [15.0, -0.95, materials.flower2],
    [14.75, -1.15, materials.flower],
    [11.8, 1.05, materials.flower],
    [11.5, -1.0, materials.flower2],
  ];
  for (const [x, z, color] of flowers) {
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 4), materials.leafDark);
    stem.position.set(x, GARDEN_Y + 0.14, z);
    scene.add(stem);
    markNear(stem, 'item');
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 5), color);
    head.position.set(x, GARDEN_Y + 0.32, z);
    scene.add(head);
    markNear(head, 'item');
  }

  const lampPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.04, 0.05, 1.7, 8),
    materials.ink,
  );
  lampPole.position.set(11.2, 0.85, 1.85);
  scene.add(lampPole);
  markNear(lampPole, 'item');
  const lampHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 10, 8),
    new THREE.MeshStandardMaterial({
      color: '#ffe6b0',
      emissive: '#ffe6b0',
      emissiveIntensity: 0.7,
      roughness: 0.4,
    }),
  );
  lampHead.position.set(11.2, 1.75, 1.85);
  scene.add(lampHead);
  markNear(lampHead, 'item');
  const gardenLight = new THREE.PointLight('#ffe2b4', 4, 9, 2);
  gardenLight.position.set(11.2, 1.8, 1.6);
  scene.add(gardenLight);

  const warm = new THREE.PointLight('#ffe0c2', 9, 11, 2);
  warm.position.set(18.3, 2.45, 0.2);
  scene.add(warm);
  const kitchenLight = new THREE.PointLight('#fff1dd', 5, 6, 2);
  kitchenLight.position.set(22.3, 2.4, -1.5);
  scene.add(kitchenLight);
  const bedLight = new THREE.PointLight('#ffd8c8', 5, 7, 2);
  bedLight.position.set(24.7, 2.4, -1.2);
  scene.add(bedLight);
  const bathLight = new THREE.PointLight('#fff6ee', 3.5, 5, 2);
  bathLight.position.set(25.0, 2.35, 1.9);
  scene.add(bathLight);
  const toiletLight = new THREE.PointLight('#fff4e8', 3, 4.5, 2);
  toiletLight.position.set(21.15, 2.3, 1.45);
  const storeLight = new THREE.PointLight('#fff4e8', 1.5, 3, 2);
  storeLight.position.set(23.35, 1.15, 2.4);
  scene.add(storeLight);
  scene.add(toiletLight);
}

function addTree(scene, solids, x, z, materials) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.4, 6), materials.trunk);
  trunk.position.set(x, 0.7, z);
  trunk.castShadow = true;
  scene.add(trunk);
  markNear(trunk, 'item');
  const crown = new THREE.Mesh(new THREE.SphereGeometry(0.85, 10, 8), materials.leafDark);
  crown.position.set(x, 1.85, z);
  crown.castShadow = true;
  scene.add(crown);
  markNear(crown, 'item');
  solids.push({
    minX: x - 0.28,
    maxX: x + 0.28,
    minZ: z - 0.28,
    maxZ: z + 0.28,
    tall: false,
    top: 1.5,
  });
}

export function buildHome(scene, solids) {
  const markFrom = solids.length;
  const materials = makeMaterials();
  const doors = addShell(scene, solids, materials);
  const pole = addPole(scene, solids, materials);
  const living = addLiving(scene, solids, materials);
  addKitchen(scene, solids, materials);
  addToilet(scene, materials);
  addBath(scene, solids, materials);
  const bedroom = addBedroom(scene, solids, materials);
  addGarden(scene, solids, materials);
  for (let i = markFrom; i < solids.length; i += 1) solids[i].home = true;

  return {
    cameraCap: CAMERA_CAP,
    doors,
    items: [
      {
        id: 'sofa',
        kind: 'rest',
        // The table is flush with the back. The seat faces the TV, and the
        // prompt is the garden side of that seat, where the floor is open.
        x: living.sofa.x - 0.72,
        z: living.sofa.z,
        radius: 1.35,
        prompt: 'A · Rest',
        sit: { x: living.sofa.x, z: living.sofa.z, y: sitOffset(0.57), yaw: 0 },
        stand: { x: living.sofa.x - 1.08 - 0.5, z: living.sofa.z + 0.08 },
      },
      {
        id: 'dining',
        kind: 'menu',
        x: living.table.x,
        z: living.table.z,
        radius: 1.55,
        prompt: 'A · Open pre-battle',
      },
      {
        id: 'tv',
        kind: 'inspect',
        x: living.tv.x,
        z: living.tv.z,
        radius: 1.6,
        prompt: 'A · Television',
        title: 'Television',
        paragraphs: [
          'A 65-inch 16:9 panel, about 144 cm wide, sitting on the living-room cabinet in front of its back panel. The screen is just a picture — nothing plays.',
        ],
      },
      {
        id: 'pole',
        kind: 'inspect',
        x: pole.x,
        z: pole.z,
        radius: 1.25,
        prompt: 'A · Dance pole',
        title: 'Dance pole',
        paragraphs: [
          'Floor-to-ceiling chrome pole, 48 mm across, in the middle of the living-room rug. It is a dance pole, not a building column.',
        ],
      },
      {
        id: 'bed',
        kind: 'rest',
        x: bedroom.bed.x,
        z: bedroom.bed.z,
        radius: 1.4,
        prompt: 'A · Rest',
        sit: { x: bedroom.bed.x + 0.35, z: bedroom.bed.z, y: sitOffset(0.5), yaw: Math.PI / 2 },
        stand: { x: bedroom.bed.x - 0.15, z: bedroom.bed.z },
      },
    ],
  };
}

