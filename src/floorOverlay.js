import * as THREE from 'three';
import { ALCOVE, DOOR_HALF_Z, GLASS_X, ROOMS, planToWorld } from './homePlan.js';
import { GRID_ORIGIN, GRID_SIZE } from './grid.js';

// See-through plan of the house, plus the same 10 cm lattice across the
// garage and garden so a prop snapped there still lands on a drawn line.
// Alpha lives in the texture. The mesh does not collide and is not an occluder.
const BOUNDS = { minX: -10, maxX: 26.8, minZ: -9.2, maxZ: 9.2 };
const PPM = 52;

const FILL = {
  living: 'rgba(176, 132, 86, 0.13)',
  kitchen: 'rgba(90, 96, 104, 0.10)',
  bedroom: 'rgba(92, 104, 150, 0.12)',
  toilet: 'rgba(70, 120, 128, 0.12)',
  bath: 'rgba(64, 110, 140, 0.12)',
};

const LABELS = {
  living: 'Living',
  kitchen: 'Kitchen',
  bedroom: 'Bedroom',
  toilet: 'Toilet',
  bath: 'Bath',
};

// Door centres from the shell, in plan centimetres.
const DOORS = [
  [3781.7, 3820.8],
  [3926.6, 3879.6],
  [3971.6, 4085.2],
  [4020.4, 4042.2],
  [3927.2, 4204.9],
];

export function createFloorOverlay() {
  const widthM = BOUNDS.maxX - BOUNDS.minX;
  const depthM = BOUNDS.maxZ - BOUNDS.minZ;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthM * PPM);
  canvas.height = Math.round(depthM * PPM);
  const ctx = canvas.getContext('2d');
  const toPx = (x, z) => [
    ((x - BOUNDS.minX) / widthM) * canvas.width,
    ((z - BOUNDS.minZ) / depthM) * canvas.height,
  ];

  drawChecker(ctx, toPx);
  drawGrid(ctx, toPx);
  drawRooms(ctx, toPx);
  drawSlider(ctx, toPx);
  drawDoorTicks(ctx, toPx);
  drawOrigin(ctx, toPx);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const geo = new THREE.PlaneGeometry(widthM, depthM);
  geo.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set((BOUNDS.minX + BOUNDS.maxX) / 2, 0.048, (BOUNDS.minZ + BOUNDS.maxZ) / 2);
  mesh.name = 'floor-plan';
  mesh.userData.floorPlan = true;
  mesh.renderOrder = 2;
  mesh.raycast = () => {};
  return mesh;
}

function drawChecker(ctx, toPx) {
  const [ox, , oz] = GRID_ORIGIN;
  const i0 = Math.ceil((BOUNDS.minX - ox) / GRID_SIZE - 1e-6);
  const i1 = Math.floor((BOUNDS.maxX - ox) / GRID_SIZE + 1e-6);
  const j0 = Math.ceil((BOUNDS.minZ - oz) / GRID_SIZE - 1e-6);
  const j1 = Math.floor((BOUNDS.maxZ - oz) / GRID_SIZE + 1e-6);
  ctx.fillStyle = 'rgba(17, 24, 36, 0.055)';
  for (let i = i0; i < i1; i += 1) {
    for (let j = j0; j < j1; j += 1) {
      if (((i + j) & 1) === 0) continue;
      const x = ox + i * GRID_SIZE;
      const z = oz + j * GRID_SIZE;
      const [px, py] = toPx(x, z);
      const [px2, py2] = toPx(x + GRID_SIZE, z + GRID_SIZE);
      ctx.fillRect(px, py, px2 - px, py2 - py);
    }
  }
}

function drawGrid(ctx, toPx) {
  const [ox, , oz] = GRID_ORIGIN;
  const i0 = Math.ceil((BOUNDS.minX - ox) / GRID_SIZE - 1e-6);
  const i1 = Math.floor((BOUNDS.maxX - ox) / GRID_SIZE + 1e-6);
  const j0 = Math.ceil((BOUNDS.minZ - oz) / GRID_SIZE - 1e-6);
  const j1 = Math.floor((BOUNDS.maxZ - oz) / GRID_SIZE + 1e-6);
  const strokeLines = (major) => {
    ctx.beginPath();
    for (let i = i0; i <= i1; i += 1) {
      if ((i % 10 === 0) !== major) continue;
      const [px, py0] = toPx(ox + i * GRID_SIZE, BOUNDS.minZ);
      const [, py1] = toPx(ox + i * GRID_SIZE, BOUNDS.maxZ);
      ctx.moveTo(px, py0);
      ctx.lineTo(px, py1);
    }
    for (let j = j0; j <= j1; j += 1) {
      if ((j % 10 === 0) !== major) continue;
      const [px0, py] = toPx(BOUNDS.minX, oz + j * GRID_SIZE);
      const [px1] = toPx(BOUNDS.maxX, oz + j * GRID_SIZE);
      ctx.moveTo(px0, py);
      ctx.lineTo(px1, py);
    }
    ctx.stroke();
  };
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(20, 28, 40, 0.28)';
  strokeLines(false);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(20, 28, 40, 0.55)';
  strokeLines(true);
}

function drawRooms(ctx, toPx) {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const [name, ring] of Object.entries(ROOMS)) {
    traceRing(ctx, toPx, ring);
    ctx.fillStyle = FILL[name] || 'rgba(0, 0, 0, 0.05)';
    ctx.fill();
  }
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(12, 18, 28, 0.92)';
  for (const ring of Object.values(ROOMS)) {
    traceRing(ctx, toPx, ring);
    ctx.stroke();
  }
  ctx.setLineDash([7, 6]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(12, 18, 28, 0.55)';
  traceRing(ctx, toPx, ALCOVE);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(12, 18, 28, 0.82)';
  ctx.font = '700 22px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [name, ring] of Object.entries(ROOMS)) {
    const [x, z] = centroid(ring);
    const [px, py] = toPx(x, z);
    ctx.fillText(LABELS[name] || name, px, py);
  }
}

function drawSlider(ctx, toPx) {
  const [x1, y1] = toPx(GLASS_X, -DOOR_HALF_Z);
  const [x2, y2] = toPx(GLASS_X, DOOR_HALF_Z);
  ctx.strokeStyle = 'rgba(0, 132, 168, 0.95)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function drawDoorTicks(ctx, toPx) {
  ctx.fillStyle = 'rgba(212, 84, 122, 0.95)';
  for (const [px, py] of DOORS) {
    const [x, z] = planToWorld(px, py);
    const [cx, cy] = toPx(x, z);
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawOrigin(ctx, toPx) {
  const [px, py] = toPx(GRID_ORIGIN[0], GRID_ORIGIN[2]);
  ctx.strokeStyle = 'rgba(212, 168, 32, 0.95)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 8, py);
  ctx.lineTo(px + 8, py);
  ctx.moveTo(px, py - 8);
  ctx.lineTo(px, py + 8);
  ctx.stroke();
}

function traceRing(ctx, toPx, ring) {
  ctx.beginPath();
  ring.forEach(([x, z], index) => {
    const [px, py] = toPx(x, z);
    if (index === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
}

function centroid(ring) {
  let x = 0;
  let z = 0;
  for (const [px, pz] of ring) {
    x += px;
    z += pz;
  }
  return [x / ring.length, z / ring.length];
}
