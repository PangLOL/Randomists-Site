import * as THREE from 'three';
import { CAD_ASPHALT, CAD_BUILDING, CAD_GRASS, CAD_OFFSET, CAD_POND, CAD_ROAD_TIP } from './shajingCad.js';
import { MAP_HALF, PLAZA_RADIUS, cityEdgeZ, zoneAt } from './layout.js';

const TREE_COUNT = 260;
const TREE_SEED = 0x5a1e17;
const MIN_GAP = 15;
const EDGE_CLEARANCE = 9;
const LAND_PAD = 48;
// Widest canopy is the 1.9 m cone, scaled by the mesh and the largest instance.
// 16 m from the access-road edge leaves about 6 m of open grass beyond that canopy.
export const ROAD_MARGIN = 16;
const MASK_CELL = 1.5;

const BLOCKED = new Set([...CAD_ASPHALT, CAD_BUILDING, CAD_POND, 'cad_0', 'cad_1', 'cad_2', 'cad_3', 'cad_4']);

function yieldToMain() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

function createSlicer(budgetMs = 12) {
  let started = performance.now();
  return async function slice() {
    if (performance.now() - started < budgetMs) return;
    await yieldToMain();
    started = performance.now();
  };
}

function mulberry32(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function paint(geometry, yCut, below, above) {
  const position = geometry.attributes.position;
  const colors = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const color = position.getY(i) < yCut ? below : above;
    colors[i * 3] = color[0];
    colors[i * 3 + 1] = color[1];
    colors[i * 3 + 2] = color[2];
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function treeGeometry(kind) {
  const trunk = new THREE.CylinderGeometry(0.11, 0.18, 1.25, 5);
  trunk.translate(0, 0.625, 0);
  const parts = [trunk];
  if (kind === 1) {
    const low = new THREE.ConeGeometry(1.55, 1.7, 6);
    low.translate(0, 1.7, 0);
    const high = new THREE.ConeGeometry(1.05, 1.5, 6);
    high.translate(0, 2.85, 0);
    parts.push(low, high);
  } else if (kind === 2) {
    const wide = new THREE.ConeGeometry(1.9, 2.2, 6);
    wide.translate(0, 1.85, 0);
    parts.push(wide);
  } else {
    const tall = new THREE.ConeGeometry(1.2, 3.15, 6);
    tall.translate(0, 2.15, 0);
    parts.push(tall);
  }
  const geometry = mergeParts(parts);
  paint(geometry, 1.3, [0.45, 0.32, 0.2], kind === 2 ? [0.28, 0.46, 0.18] : [0.2, 0.4, 0.14]);
  geometry.scale(2.8, 2.8, 2.8);
  return geometry;
}

function mergeParts(parts) {
  const expanded = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  let count = 0;
  for (const part of expanded) count += part.attributes.position.count;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  let offset = 0;
  for (const part of expanded) {
    const src = part.attributes.position;
    const nrm = part.attributes.normal;
    position.set(src.array, offset * 3);
    normal.set(nrm.array, offset * 3);
    offset += src.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return geometry;
}

function pointInTriangle(px, pz, ax, az, bx, bz, cx, cz) {
  const v0x = cx - ax;
  const v0z = cz - az;
  const v1x = bx - ax;
  const v1z = bz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-8) return false;
  const u = (dot11 * dot02 - dot01 * dot12) / denom;
  const v = (dot00 * dot12 - dot01 * dot02) / denom;
  return u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4;
}

async function buildTreeMaps(root) {
  const slice = createSlicer();
  const cell = 1;
  const blocked = new Set();
  const heights = new Map();
  const key = (x, z) => `${Math.round(x / cell)},${Math.round(z / cell)}`;
  const vertex = new THREE.Vector3();
  let seen = 0;
  const meshes = [];
  root.traverse((node) => {
    if (node.isMesh) meshes.push(node);
  });
  for (const mesh of meshes) {
    const grass = CAD_GRASS.has(mesh.name);
    const block = BLOCKED.has(mesh.name);
    const tire = mesh.name === 'cad_0' || mesh.name === 'cad_1' || mesh.name === 'cad_2' || mesh.name === 'cad_3' || mesh.name === 'cad_4';
    if (!grass && !block) continue;
    mesh.updateWorldMatrix(true, false);
    const position = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const count = index ? index.count : position.count;
    const at = (i) => (index ? index.getX(i) : i);
    const point = (i) => {
      vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      return [vertex.x, vertex.y, vertex.z];
    };
    if (grass || tire) {
      for (let i = 0; i < position.count; i += 1) {
        const p = point(i);
        if (grass) {
          const id = key(p[0], p[2]);
          const prev = heights.get(id);
          if (prev == null || p[1] > prev) heights.set(id, p[1]);
        }
        if (tire) blocked.add(key(p[0], p[2]));
        seen += 1;
        if (seen % 500 === 0) await slice();
      }
      continue;
    }
    for (let t = 0; t < count; t += 3) {
      const a = point(at(t));
      const b = point(at(t + 1));
      const c = point(at(t + 2));
      const minX = Math.floor(Math.min(a[0], b[0], c[0]) / cell);
      const maxX = Math.ceil(Math.max(a[0], b[0], c[0]) / cell);
      const minZ = Math.floor(Math.min(a[2], b[2], c[2]) / cell);
      const maxZ = Math.ceil(Math.max(a[2], b[2], c[2]) / cell);
      for (let gx = minX; gx <= maxX; gx += 1) {
        for (let gz = minZ; gz <= maxZ; gz += 1) {
          const x = gx * cell;
          const z = gz * cell;
          if (pointInTriangle(x, z, a[0], a[2], b[0], b[2], c[0], c[2])) blocked.add(`${gx},${gz}`);
        }
      }
      seen += 1;
      if (seen % 20 === 0) await slice();
    }
  }
  return {
    blockedAt(x, z) {
      return blocked.has(key(x, z));
    },
    heightAt(x, z) {
      return heights.get(key(x, z)) ?? -3;
    },
  };
}

function blockedNearby(maps, x, z) {
  for (const [dx, dz] of [[EDGE_CLEARANCE, 0], [-EDGE_CLEARANCE, 0], [0, EDGE_CLEARANCE], [0, -EDGE_CLEARANCE]]) {
    if (maps.blockedAt(x + dx, z + dz)) return true;
  }
  return false;
}

function worldToLocal(x, z) {
  return [CAD_OFFSET.x - x, CAD_OFFSET.z - z];
}

// Empty green of the time-attack land: the circuit zone around the track,
// wherever the asphalt, road, buildings, ponds, plaza, street, and hills are not.
function onCircuitGreen(worldX, worldZ) {
  if (worldX < 8 || worldX > MAP_HALF - 8) return false;
  if (zoneAt(worldX, worldZ) !== 'circuit') return false;
  if (worldZ < cityEdgeZ(worldX) + 12) return false;
  if (Math.hypot(worldX, worldZ) < PLAZA_RADIUS + 8) return false;
  return true;
}

// Infield pockets are the grass the asphalt loop encloses. The leading road
// is the asphalt spur from the garage tip up to that loop.
function circuitMask(root) {
  const triangles = asphaltTriangles(root);
  if (!triangles.length) return () => true;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const tri of triangles) {
    for (let i = 0; i < 6; i += 2) {
      minX = Math.min(minX, tri[i]);
      maxX = Math.max(maxX, tri[i]);
      minZ = Math.min(minZ, tri[i + 1]);
      maxZ = Math.max(maxZ, tri[i + 1]);
    }
  }
  minX -= 8;
  minZ -= 8;
  maxX += 8;
  maxZ += 8;
  const cols = Math.ceil((maxX - minX) / MASK_CELL);
  const rows = Math.ceil((maxZ - minZ) / MASK_CELL);
  const grid = new Uint8Array(cols * rows);
  const mark = (x, z) => {
    const c = Math.floor((x - minX) / MASK_CELL);
    const r = Math.floor((z - minZ) / MASK_CELL);
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    grid[r * cols + c] = 1;
  };
  const drawSeg = (ax, az, bx, bz) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      mark(ax + (bx - ax) * t, az + (bz - az) * t);
    }
  };
  for (const tri of triangles) {
    drawSeg(tri[0], tri[1], tri[2], tri[3]);
    drawSeg(tri[2], tri[3], tri[4], tri[5]);
    drawSeg(tri[4], tri[5], tri[0], tri[1]);
    mark((tri[0] + tri[2] + tri[4]) / 3, (tri[1] + tri[3] + tri[5]) / 3);
  }
  const barrier = new Uint8Array(grid);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      if (!grid[r * cols + c]) continue;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
          barrier[nr * cols + nc] = 1;
        }
      }
    }
  }
  const outside = new Uint8Array(cols * rows);
  const queue = [0];
  outside[0] = 1;
  for (let qi = 0; qi < queue.length; qi += 1) {
    const r = Math.floor(queue[qi] / cols);
    const c = queue[qi] % cols;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      const next = nr * cols + nc;
      if (outside[next] || barrier[next]) continue;
      outside[next] = 1;
      queue.push(next);
    }
  }
  const infield = new Uint8Array(cols * rows);
  const seen = new Int32Array(cols * rows);
  seen.fill(-1);
  let pocket = 0;
  let minIX = Infinity;
  let maxIX = -Infinity;
  let minIZ = Infinity;
  let maxIZ = -Infinity;
  let kept = false;
  for (let start = 0; start < grid.length; start += 1) {
    if (barrier[start] || outside[start] || seen[start] !== -1) continue;
    const cells = [start];
    seen[start] = pocket;
    let minx = Infinity;
    let maxx = -Infinity;
    let minz = Infinity;
    let maxz = -Infinity;
    for (let qi = 0; qi < cells.length; qi += 1) {
      const r = Math.floor(cells[qi] / cols);
      const c = cells[qi] % cols;
      const x = minX + (c + 0.5) * MASK_CELL;
      const z = minZ + (r + 0.5) * MASK_CELL;
      minx = Math.min(minx, x);
      maxx = Math.max(maxx, x);
      minz = Math.min(minz, z);
      maxz = Math.max(maxz, z);
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
        const next = nr * cols + nc;
        if (seen[next] !== -1 || barrier[next] || outside[next]) continue;
        seen[next] = pocket;
        cells.push(next);
      }
    }
    const span = Math.min(maxx - minx, maxz - minz);
    if (cells.length * MASK_CELL * MASK_CELL >= 80 && span >= 6) {
      kept = true;
      minIX = Math.min(minIX, minx);
      maxIX = Math.max(maxIX, maxx);
      minIZ = Math.min(minIZ, minz);
      maxIZ = Math.max(maxIZ, maxz);
      for (const cell of cells) infield[cell] = 1;
    }
    pocket += 1;
  }
  const road = [];
  if (kept) {
    const pad = 0;
    const insideCircuit = (x, z) => x > minIX - pad && x < maxIX + pad && z > minIZ - pad && z < maxIZ + pad;
    let start = -1;
    let best = Infinity;
    for (let i = 0; i < grid.length; i += 1) {
      if (!grid[i]) continue;
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = minX + (c + 0.5) * MASK_CELL;
      const z = minZ + (r + 0.5) * MASK_CELL;
      const dist = (x - CAD_ROAD_TIP.x) ** 2 + (z - CAD_ROAD_TIP.z) ** 2;
      if (dist < best) {
        best = dist;
        start = i;
      }
    }
    if (start < 0) return () => true;
    const walked = new Uint8Array(cols * rows);
    const roadQueue = [start];
    walked[start] = 1;
    for (let qi = 0; qi < roadQueue.length; qi += 1) {
      const r = Math.floor(roadQueue[qi] / cols);
      const c = roadQueue[qi] % cols;
      const x = minX + (c + 0.5) * MASK_CELL;
      const z = minZ + (r + 0.5) * MASK_CELL;
      road.push({ x, z });
      if (insideCircuit(x, z)) continue;
      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
        const next = nr * cols + nc;
        if (walked[next] || !grid[next]) continue;
        walked[next] = 1;
        roadQueue.push(next);
      }
    }
  }
  return (x, z) => {
    const c = Math.floor((x - minX) / MASK_CELL);
    const r = Math.floor((z - minZ) / MASK_CELL);
    if (c >= 0 && r >= 0 && c < cols && r < rows && infield[r * cols + c]) return false;
    const limit = ROAD_MARGIN + MASK_CELL * 0.5;
    for (let i = 0; i < road.length; i += 1) {
      if (Math.hypot(road[i].x - x, road[i].z - z) <= limit) return false;
    }
    return true;
  };
}

function asphaltTriangles(root) {
  root.updateMatrixWorld(true);
  const rootInv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const vertex = new THREE.Vector3();
  const triangles = [];
  root.traverse((node) => {
    if (!node.isMesh || !CAD_ASPHALT.has(node.name)) return;
    const position = node.geometry.attributes.position;
    const index = node.geometry.index;
    const count = index ? index.count : position.count;
    const at = (i) => (index ? index.getX(i) : i);
    const point = (i) => {
      vertex.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld).applyMatrix4(rootInv);
      return [vertex.x, vertex.z];
    };
    for (let t = 0; t < count; t += 3) {
      triangles.push([...point(at(t)), ...point(at(t + 1)), ...point(at(t + 2))]);
    }
  });
  return triangles;
}

export function circuitAllowsTree(root, x, z) {
  return circuitMask(root)(x, z);
}

async function chooseSpots(root) {
  root.updateMatrixWorld(true);
  const maps = await buildTreeMaps(root);
  const bounds = new THREE.Box3().setFromObject(root);
  const worldMinX = CAD_OFFSET.x - bounds.max.x;
  const worldMaxX = CAD_OFFSET.x - bounds.min.x;
  const worldMinZ = CAD_OFFSET.z - bounds.max.z;
  const worldMaxZ = CAD_OFFSET.z - bounds.min.z;
  const minX = Math.max(8, worldMinX - LAND_PAD);
  const maxX = Math.min(MAP_HALF - 8, worldMaxX + LAND_PAD);
  const minZ = worldMinZ - LAND_PAD;
  const maxZ = Math.min(MAP_HALF - 8, worldMaxZ + LAND_PAD);
  const rand = mulberry32(TREE_SEED);
  const slice = createSlicer();
  const spots = [];
  for (let attempt = 0; attempt < 12000 && spots.length < TREE_COUNT; attempt += 1) {
    const worldX = minX + rand() * (maxX - minX);
    const worldZ = minZ + rand() * (maxZ - minZ);
    if (!onCircuitGreen(worldX, worldZ)) continue;
    const [x, z] = worldToLocal(worldX, worldZ);
    if (maps.blockedAt(x, z)) continue;
    if (blockedNearby(maps, x, z)) continue;
    const y = maps.heightAt(x, z);
    if (spots.some((spot) => Math.hypot(spot.x - x, spot.z - z) < MIN_GAP)) continue;
    spots.push({
      x,
      y,
      z,
      kind: Math.floor(rand() * 3),
      scale: 1.15 + rand() * 0.7,
      yaw: rand() * Math.PI * 2,
      tint: 0.84 + rand() * 0.28,
    });
    if (attempt % 30 === 29) await slice();
  }
  const allows = circuitMask(root);
  return spots.filter((spot) => allows(spot.x, spot.z));
}

// Low-poly trees in CAD space, parented to the model so the garage turn
// carries them. The same seed runs on the driving preview and on /curbs.
export async function addOutsideTrees(root) {
  const spots = await chooseSpots(root);
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  const buckets = [[], [], []];
  for (const spot of spots) buckets[spot.kind].push(spot);
  const group = new THREE.Group();
  group.name = 'shajing-trees';
  const dummy = new THREE.Object3D();
  buckets.forEach((list, kind) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(treeGeometry(kind), material, list.length);
    mesh.name = `trees-${kind}`;
    list.forEach((spot, index) => {
      dummy.position.set(spot.x, spot.y, spot.z);
      dummy.rotation.set(0, spot.yaw, 0);
      dummy.scale.setScalar(spot.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, new THREE.Color(spot.tint, spot.tint, spot.tint));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    group.add(mesh);
  });
  root.add(group);
  return spots.length;
}
