import * as THREE from 'three';

// The CAD barriers are single tires lying flat. Each one is about 0.70 m
// across and 0.30 m tall, spaced about 0.80 m along the run.
const TIRE_NAMES = ['cad_0', 'cad_1', 'cad_2', 'cad_3', 'cad_4'];
const TIRE_DIAMETER = 0.7;
const TIRE_HEIGHT = 0.3;
const TIRE_HOLE = 0.2;
const RUN_GAP = 1.05;
// Photo paint: a muted barrier red and a cool off-white.
const TIRE_RED = '#b85a56';
const TIRE_WHITE = '#e8eeed';

function tireGeometry() {
  // Eight-sided ring: enough to read as a tire, with about half the
  // triangles of the previous extruded tire.
  const segments = 8;
  const outer = TIRE_DIAMETER / 2;
  const inner = TIRE_HOLE;
  const positions = [];
  const indices = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    positions.push(
      c * outer, 0, s * outer,
      c * outer, TIRE_HEIGHT, s * outer,
      c * inner, TIRE_HEIGHT, s * inner,
      c * inner, 0, s * inner,
    );
  }
  const quad = (a, b, c, d) => {
    indices.push(a, b, c, a, c, d);
  };
  for (let i = 0; i < segments; i += 1) {
    const a = i * 4;
    const b = ((i + 1) % segments) * 4;
    quad(a, b, b + 1, a + 1);
    quad(a + 1, b + 1, b + 2, a + 2);
    quad(a + 2, b + 2, b + 3, a + 3);
    quad(a + 3, b + 3, b, a);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function cadTireCenters(mesh) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const index = mesh.geometry.index;
  const world = new THREE.Vector3();
  const keys = new Map();
  const remap = new Int32Array(pos.count);
  const points = [];
  for (let i = 0; i < pos.count; i += 1) {
    world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    const key = `${world.x.toFixed(3)},${world.y.toFixed(3)},${world.z.toFixed(3)}`;
    let id = keys.get(key);
    if (id === undefined) {
      id = points.length;
      keys.set(key, id);
      points.push(world.clone());
    }
    remap[i] = id;
  }
  const parent = points.map((_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) {
      parent[a] = parent[parent[a]];
      a = parent[a];
    }
    return a;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[b] = a;
  };
  const triCount = index ? index.count / 3 : pos.count / 3;
  for (let t = 0; t < triCount; t += 1) {
    const a = remap[index ? index.getX(t * 3) : t * 3];
    const b = remap[index ? index.getX(t * 3 + 1) : t * 3 + 1];
    const c = remap[index ? index.getX(t * 3 + 2) : t * 3 + 2];
    union(a, b);
    union(b, c);
  }
  const groups = new Map();
  for (let i = 0; i < points.length; i += 1) {
    const root = find(i);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(points[i]);
  }
  const centers = [];
  for (const group of groups.values()) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of group) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z);
      maxZ = Math.max(maxZ, p.z);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    if (maxX - minX < 0.55 || maxZ - minZ < 0.55) continue;
    centers.push({
      x: (minX + maxX) / 2,
      z: (minZ + maxZ) / 2,
      y: (minY + maxY) / 2,
    });
  }
  return centers;
}

function mergeCenters(centers) {
  const used = new Uint8Array(centers.length);
  const merged = [];
  for (let i = 0; i < centers.length; i += 1) {
    if (used[i]) continue;
    let x = 0;
    let z = 0;
    let y = 0;
    let n = 0;
    for (let j = i; j < centers.length; j += 1) {
      if (used[j]) continue;
      if (Math.hypot(centers[j].x - centers[i].x, centers[j].z - centers[i].z) > 0.28) continue;
      used[j] = 1;
      x += centers[j].x;
      z += centers[j].z;
      y += centers[j].y;
      n += 1;
    }
    merged.push({ x: x / n, z: z / n, y: y / n });
  }
  return merged;
}

function orderRuns(centers) {
  const neighbors = centers.map(() => []);
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = i + 1; j < centers.length; j += 1) {
      const d = Math.hypot(centers[j].x - centers[i].x, centers[j].z - centers[i].z);
      if (d < RUN_GAP) {
        neighbors[i].push(j);
        neighbors[j].push(i);
      }
    }
  }
  const seen = new Uint8Array(centers.length);
  const runs = [];
  const walk = (start, prev) => {
    const run = [];
    let current = start;
    let from = prev;
    while (current !== -1 && !seen[current]) {
      seen[current] = 1;
      run.push(current);
      let next = -1;
      for (const candidate of neighbors[current]) {
        if (candidate !== from && !seen[candidate]) {
          next = candidate;
          break;
        }
      }
      from = current;
      current = next;
    }
    return run;
  };
  for (let i = 0; i < centers.length; i += 1) {
    if (seen[i] || neighbors[i].length > 1) continue;
    runs.push(walk(i, -1));
  }
  for (let i = 0; i < centers.length; i += 1) {
    if (seen[i]) continue;
    runs.push(walk(i, -1));
  }
  return runs.filter((run) => run.length > 0);
}

const _world = new THREE.Vector3();

// The CAD tire centres sit halfway up the original tire, and that original
// tire already stood above the track. The replacement stack uses its own
// bottom as the origin, so planting that origin on the CAD centre left the
// bottom row in the air. Drop each stack onto the ground under it.
function groundMeshes(scene) {
  const meshes = [];
  scene.traverse((object) => {
    if (!object.isMesh || object.name === 'tire-barrier') return;
    const surface = object.userData.driveSurface;
    if (surface === 'grass' || surface === 'asphalt' || surface === 'curb' || surface === 'ground') meshes.push(object);
  });
  return meshes;
}

function yieldToMain() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

async function buildGroundHeights(meshes) {
  const cell = 0.75;
  const grid = new Map();
  let seen = 0;
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i += 1) {
      _world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const id = `${Math.round(_world.x / cell)},${Math.round(_world.z / cell)}`;
      const prev = grid.get(id);
      if (prev == null || _world.y > prev) grid.set(id, _world.y);
      seen += 1;
      if (seen % 2500 === 0) await yieldToMain();
    }
  }
  return (x, z) => {
    const cx = Math.round(x / cell);
    const cz = Math.round(z / cell);
    let best = null;
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const y = grid.get(`${cx + dx},${cz + dz}`);
        if (y == null) continue;
        if (best == null || y > best) best = y;
      }
    }
    return best ?? 0;
  };
}

function runTangent(centers, run, index) {
  const here = centers[run[index]];
  const prev = centers[run[Math.max(0, index - 1)]];
  const next = centers[run[Math.min(run.length - 1, index + 1)]];
  let dx = next.x - prev.x;
  let dz = next.z - prev.z;
  if (Math.hypot(dx, dz) < 1e-4) {
    dx = 1;
    dz = 0;
  }
  const len = Math.hypot(dx, dz);
  return { x: dx / len, z: dz / len, y: here.y };
}

export async function replaceTireBarriers(root, scene, solids) {
  const raw = [];
  for (const name of TIRE_NAMES) {
    const mesh = root.getObjectByName(name);
    if (!mesh) continue;
    // cad_0 is the outer ring and cad_1 is the tire body. Some rings in
    // cad_0 are incomplete, so cad_1 fills those tires. cad_2 to cad_4 are
    // inner parts of the same tires, and using them plants extra stacks.
    if (name === 'cad_0' || name === 'cad_1') raw.push(...cadTireCenters(mesh));
    mesh.visible = false;
  }
  const centers = mergeCenters(raw);
  scene.updateMatrixWorld(true);
  const groundHeight = await buildGroundHeights(groundMeshes(scene));
  for (const tire of centers) tire.y = groundHeight(tire.x, tire.z);
  const runs = orderRuns(centers);
  const placements = [];
  for (const run of runs) {
    for (let i = 0; i < run.length; i += 1) {
      const tire = centers[run[i]];
      const tangent = runTangent(centers, run, i);
      const red = Math.floor(i / 5) % 2 === 0;
      for (let layer = 0; layer < 3; layer += 1) {
        const shift = layer === 1 ? TIRE_DIAMETER / 2 : 0;
        placements.push({
          x: tire.x + tangent.x * shift,
          y: tire.y + layer * TIRE_HEIGHT,
          z: tire.z + tangent.z * shift,
          red,
        });
      }
    }
  }
  const redMaterial = new THREE.MeshStandardMaterial({
    color: TIRE_RED,
    roughness: 0.84,
    metalness: 0,
  });
  const whiteMaterial = new THREE.MeshStandardMaterial({
    color: TIRE_WHITE,
    roughness: 0.84,
    metalness: 0,
  });
  const source = tireGeometry();
  const barriers = new THREE.Group();
  barriers.name = 'tire-barriers';
  let cursor = 0;
  for (const run of runs) {
    for (let start = 0; start < run.length; start += 5) {
      const count = Math.min(5, run.length - start);
      const group = placements.slice(cursor, cursor + count * 3);
      cursor += count * 3;
      const pieces = group.map((tire) => {
        const piece = source.clone();
        piece.translate(tire.x, tire.y, tire.z);
        return piece;
      });
      const merged = mergeTirePieces(pieces);
      for (const piece of pieces) piece.dispose();
      const mesh = new THREE.Mesh(merged, group[0].red ? redMaterial : whiteMaterial);
      mesh.name = 'tire-barrier';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      barriers.add(mesh);
    }
  }
  source.dispose();
  scene.add(barriers);
  // The replacement stacks are visual only unless each tire also blocks the
  // kart and the cars. One box per ground tire covers the three-high stack.
  if (solids) {
    const radius = TIRE_DIAMETER / 2;
    for (const tire of centers) {
      solids.push({
        minX: tire.x - radius,
        maxX: tire.x + radius,
        minZ: tire.z - radius,
        maxZ: tire.z + radius,
      });
    }
  }
  return { tires: centers.length, stacks: placements.length, runs: runs.length, groups: barriers.children.length };
}

function mergeTirePieces(pieces) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const piece of pieces) {
    vertexCount += piece.attributes.position.count;
    indexCount += piece.index ? piece.index.count : piece.attributes.position.count;
  }
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices = vertexCount > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const piece of pieces) {
    positions.set(piece.attributes.position.array, vertexOffset * 3);
    normals.set(piece.attributes.normal.array, vertexOffset * 3);
    const count = piece.index ? piece.index.count : piece.attributes.position.count;
    for (let i = 0; i < count; i += 1) {
      indices[indexOffset + i] = (piece.index ? piece.index.getX(i) : i) + vertexOffset;
    }
    vertexOffset += piece.attributes.position.count;
    indexOffset += count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
