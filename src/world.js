import * as THREE from 'three';
import { sitOffset } from './avatar.js';
import { BRAND } from './brand.js';
import { BUILDS, createCoupe } from './car.js';
import { STREET_NOSE_YAW } from './prelude.js';
import { yawFromForward } from './facing.js';
import { buildHome } from './home.js';
import { markStructure } from './occlusion.js';
import {
  MAP_HALF,
  MAP_SIZE,
  PLAZA_RADIUS,
  ceilingY,
  cityEdgeZ,
  hillHeight,
  trackLocalToWorld,
  zoneAt,
} from './layout.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createKart } from './kart.js';
import {
  CAD_ASPHALT,
  CAD_BUILDING,
  CAD_GRASS,
  CAD_GRASS_HEX,
  CAD_GRASS_LINEAR,
  CAD_OFFSET,
  CAD_YAW,
  SHAJING_CAD_URL,
  SHAJING_CURBS_URL,
} from './shajingCad.js';
import { addOutsideTrees } from './shajingTrees.js';

function yieldToMain() {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}
import { replaceTireBarriers } from './tireBarriers.js';
import { createStartLine, startLineCenter } from './startLine.js';
import {
  SHAJING_BAR_WIDTH_M,
  SHAJING_BARS,
  SHAJING_CURB_STRIPE_M,
  SHAJING_CURB_WIDTH_M,
  SHAJING_CORNER_CURBS,
  SHAJING_CURBS,
  SHAJING_GRASS,
  SHAJING_HOLES,
  SHAJING_LAP_M,
  SHAJING_OUTER,
  SHAJING_PIT_BUILDINGS,
  SHAJING_PIT_WALL,
  SHAJING_SEGMENTS,
  SHAJING_START,
  SHAJING_WIDTH_M,
} from './shajingTrack.js';

const PITCH = 48;
const ROAD = 7;
// The three build plinths live in the garage now. The home follows the plan.
const PLINTH_X = [-5.4, -2.4, 0.6];
const PLINTH_Z = 5.35;

function distToPeriod(value) {
  const wrapped = ((value % PITCH) + PITCH) % PITCH;
  return Math.min(wrapped, PITCH - wrapped);
}

function onRoad(x, z) {
  return distToPeriod(x) < ROAD || distToPeriod(z + 32) < ROAD;
}

export function resolveCircle(x, z, radius, solids) {
  const limit = MAP_HALF - radius - 1.4;
  let px = Math.min(limit, Math.max(-limit, x));
  let pz = Math.min(limit, Math.max(-limit, z));
  for (let pass = 0; pass < 3; pass += 1) {
    for (const box of solids) {
      if (box.active === false) continue;
      const cx = Math.min(Math.max(px, box.minX), box.maxX);
      const cz = Math.min(Math.max(pz, box.minZ), box.maxZ);
      const dx = px - cx;
      const dz = pz - cz;
      const radiusSq = radius * radius;
      const distSq = dx * dx + dz * dz;
      if (distSq >= radiusSq) continue;
      if (distSq < 1e-8) {
        const left = px - box.minX;
        const right = box.maxX - px;
        const down = pz - box.minZ;
        const up = box.maxZ - pz;
        const min = Math.min(left, right, down, up);
        if (min === left) px = box.minX - radius;
        else if (min === right) px = box.maxX + radius;
        else if (min === down) pz = box.minZ - radius;
        else pz = box.maxZ + radius;
      } else {
        const dist = Math.sqrt(distSq);
        const push = (radius - dist) / dist;
        px += dx * push;
        pz += dz * push;
      }
    }
  }
  return { x: px, z: pz };
}

// Step a move so a fast frame cannot skip a thin interior wall.
export function stepCircle(x, z, dx, dz, radius, solids, maxStep = 0.12) {
  const dist = Math.hypot(dx, dz);
  if (dist < 1e-8) return resolveCircle(x, z, radius, solids);
  const steps = Math.max(1, Math.ceil(dist / maxStep));
  let px = x;
  let pz = z;
  for (let i = 0; i < steps; i += 1) {
    const solved = resolveCircle(px + dx / steps, pz + dz / steps, radius, solids);
    px = solved.x;
    pz = solved.z;
  }
  return { x: px, z: pz };
}

export function nearestItem(x, z, items) {
  let best = null;
  let bestDist = Infinity;
  for (const item of items) {
    if (item.taken) continue;
    const dist = Math.hypot(item.x - x, item.z - z);
    if (dist <= item.radius && dist < bestDist) {
      best = item;
      bestDist = dist;
    }
  }
  return best;
}

function rgb(hex) {
  const value = parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function grassHash(ix, iz) {
  let n = Math.imul(ix | 0, 374761393) + Math.imul(iz | 0, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function grassNoise(x, z, period = 0) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const wrap = (n) => (period > 0 ? ((n % period) + period) % period : n);
  const a = grassHash(wrap(ix), wrap(iz));
  const b = grassHash(wrap(ix + 1), wrap(iz));
  const c = grassHash(wrap(ix), wrap(iz + 1));
  const d = grassHash(wrap(ix + 1), wrap(iz + 1));
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

// One tile covers this many metres. The same tile is sampled on the grass
// patches and on the surrounding green, so the two surfaces match.
const GRASS_TILE_M = 16;

// Warped noise builds irregular clumps with a finer pile inside them.
// Nothing is stamped on a cell grid, so the surface has no rows or dots.
function grassTuftShade(x, z) {
  const u = x / GRASS_TILE_M;
  const v = z / GRASS_TILE_M;
  const wx = u
    + (grassNoise(u * 5, v * 5, 5) - 0.5) * 0.06
    + (grassNoise(u * 11 + 0.4, v * 11 - 0.2, 11) - 0.5) * 0.025;
  const wz = v
    + (grassNoise(u * 5 + 1.7, v * 5 - 0.8, 5) - 0.5) * 0.06
    + (grassNoise(u * 11 - 0.6, v * 11 + 1.1, 11) - 0.5) * 0.025;
  const mass = grassNoise(wx * 52, wz * 52, 52) * 0.48 + grassNoise(wx * 78 + 1.2, wz * 78 - 0.6, 78) * 0.52;
  const pile = grassNoise(wx * 116, wz * 116, 116) * 0.5 + grassNoise(wx * 168 + 0.5, wz * 168 + 1.4, 168) * 0.5;
  const field = mass * 0.46 + pile * 0.54;
  const t = Math.max(0, Math.min(1, (field - 0.44) / 0.22));
  const clump = t * t * (3 - 2 * t);
  return (clump - 0.4) * 0.62 + (pile - 0.5) * 0.34;
}

function grassTuftColor(base, x, z) {
  const shade = grassTuftShade(x, z) * 24;
  return [
    Math.max(0, Math.min(255, Math.round(base[0] + shade * 0.62))),
    Math.max(0, Math.min(255, Math.round(base[1] + shade))),
    Math.max(0, Math.min(255, Math.round(base[2] + shade * 0.48))),
  ];
}

async function makeFluffyGrassTexture() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const image = ctx.createImageData(size, size);
  const base = rgb(CAD_GRASS_HEX);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const color = grassTuftColor(base, (x / size) * GRASS_TILE_M, (y / size) * GRASS_TILE_M);
      const i = (y * size + x) * 4;
      image.data[i] = color[0];
      image.data[i + 1] = color[1];
      image.data[i + 2] = color[2];
      image.data[i + 3] = 255;
    }
    if (y % 32 === 31) await yieldToMain();
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 8;
  return texture;
}

function attachGrassTufts(material, texture) {
  const previous = material.onBeforeCompile;
  const grass = CAD_GRASS_LINEAR.map((channel) => channel.toFixed(5)).join(', ');
  material.onBeforeCompile = (shader) => {
    previous(shader);
    shader.uniforms.grassTuft = { value: texture };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D grassTuft;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  float grassMask = 1.0 - smoothstep(0.035, 0.11, distance(diffuseColor.rgb, vec3(${grass})));
  vec2 grassUv = vMarkWorld.xz / ${GRASS_TILE_M.toFixed(1)};
  vec3 tuft = texture2D(grassTuft, grassUv).rgb;
  vec3 grassView = cameraPosition - vMarkWorld;
  float grassElev = abs(grassView.y) / max(length(grassView), 1e-4);
  float grassKeep = smoothstep(0.16, 0.58, grassElev);
  tuft = mix(vec3(${grass}), tuft, 0.10 + 0.90 * grassKeep);
  diffuseColor.rgb = mix(diffuseColor.rgb, tuft, grassMask);
}`,
      );
  };
}

function applyFluffyGrass(mesh, texture) {
  mesh.geometry = mesh.geometry.clone();
  const pos = mesh.geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const world = new THREE.Vector3();
  mesh.updateWorldMatrix(true, false);
  for (let i = 0; i < pos.count; i += 1) {
    world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    uv[i * 2] = world.x / GRASS_TILE_M;
    uv[i * 2 + 1] = world.z / GRASS_TILE_M;
  }
  mesh.geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: '#ffffff',
    roughness: 0.96,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const grass = CAD_GRASS_LINEAR.map((channel) => channel.toFixed(5)).join(', ');
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrassWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGrassWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGrassWorld;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
{
  vec3 grassView = cameraPosition - vGrassWorld;
  float grassElev = abs(grassView.y) / max(length(grassView), 1e-4);
  float grassKeep = smoothstep(0.16, 0.58, grassElev);
  diffuseColor.rgb = mix(vec3(${grass}), diffuseColor.rgb, 0.10 + 0.90 * grassKeep);
}`,
      );
  };
  material.customProgramCacheKey = () => 'fluffy-grass';
  mesh.material = material;
}

function lowerGrassToTrack(mesh, trackY) {
  mesh.geometry = mesh.geometry.clone();
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  const world = new THREE.Vector3();
  const inverse = mesh.matrixWorld.clone().invert();
  let moved = false;
  for (let i = 0; i < pos.count; i += 1) {
    world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    if (world.y <= trackY + 0.004) continue;
    world.y = trackY;
    world.applyMatrix4(inverse);
    pos.setXYZ(i, world.x, world.y, world.z);
    moved = true;
  }
  if (!moved) return;
  pos.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  mesh.geometry.computeBoundingBox();
  mesh.geometry.computeBoundingSphere();
}

// cad_6 is a thin slab. Its side walls shade darker than the top and read as a
// dotted seam where the patch meets the surrounding green. Keep the top face
// only, at the track height, so the join stays continuous.
function keepGrassCap(mesh) {
  mesh.updateWorldMatrix(true, false);
  const source = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
  const pos = source.attributes.position;
  const world = new THREE.Vector3();
  let top = -Infinity;
  for (let i = 0; i < pos.count; i += 1) {
    world.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    if (world.y > top) top = world.y;
  }
  const kept = [];
  for (let i = 0; i < pos.count; i += 3) {
    let cap = true;
    for (let k = 0; k < 3; k += 1) {
      world.fromBufferAttribute(pos, i + k).applyMatrix4(mesh.matrixWorld);
      if (world.y < top - 0.0004) cap = false;
    }
    if (!cap) continue;
    for (let k = 0; k < 3; k += 1) {
      kept.push(pos.getX(i + k), pos.getY(i + k), pos.getZ(i + k));
    }
  }
  if (kept.length === pos.count * 3 && !mesh.geometry.index) return;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
  geom.computeVertexNormals();
  geom.computeBoundingBox();
  geom.computeBoundingSphere();
  mesh.geometry = geom;
}

function addBuildingFootprints(building, solids) {
  building.updateWorldMatrix(true, true);
  const geom = building.geometry;
  const pos = geom.attributes.position;
  const index = geom.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const parent = Array.from({ length: triCount }, (_, i) => i);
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
  const world = new THREE.Vector3();
  const keyOf = (vertex) => {
    world.fromBufferAttribute(pos, vertex).applyMatrix4(building.matrixWorld);
    return `${world.x.toFixed(2)},${world.y.toFixed(2)},${world.z.toFixed(2)}`;
  };
  const seen = new Map();
  const tris = [];
  for (let t = 0; t < triCount; t += 1) {
    const ids = [0, 1, 2].map((k) => (index ? index.getX(t * 3 + k) : t * 3 + k));
    const points = ids.map((id) => {
      world.fromBufferAttribute(pos, id).applyMatrix4(building.matrixWorld);
      return world.clone();
    });
    tris.push(points);
    for (const id of ids) {
      const key = keyOf(id);
      if (seen.has(key)) union(t, seen.get(key));
      else seen.set(key, t);
    }
  }
  const groups = new Map();
  for (let t = 0; t < triCount; t += 1) {
    const root = find(t);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(tris[t]);
  }
  const cell = 1;
  for (const group of groups.values()) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let top = -Infinity;
    for (const tri of group) {
      for (const p of tri) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minZ = Math.min(minZ, p.z);
        maxZ = Math.max(maxZ, p.z);
        top = Math.max(top, p.y);
      }
    }
    const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
    const rows = Math.max(1, Math.ceil((maxZ - minZ) / cell));
    const occupied = Array.from({ length: rows }, () => Array(cols).fill(false));
    const inside = (x, z, tri) => {
      const [a, b, c] = tri;
      const v0x = c.x - a.x;
      const v0z = c.z - a.z;
      const v1x = b.x - a.x;
      const v1z = b.z - a.z;
      const v2x = x - a.x;
      const v2z = z - a.z;
      const dot00 = v0x * v0x + v0z * v0z;
      const dot01 = v0x * v1x + v0z * v1z;
      const dot02 = v0x * v2x + v0z * v2z;
      const dot11 = v1x * v1x + v1z * v1z;
      const dot12 = v1x * v2x + v1z * v2z;
      const denom = dot00 * dot11 - dot01 * dot01;
      if (Math.abs(denom) < 1e-8) return false;
      const u = (dot11 * dot02 - dot01 * dot12) / denom;
      const v = (dot00 * dot12 - dot01 * dot02) / denom;
      return u >= -0.02 && v >= -0.02 && u + v <= 1.02;
    };
    for (const tri of group) {
      const tMinX = Math.min(tri[0].x, tri[1].x, tri[2].x);
      const tMaxX = Math.max(tri[0].x, tri[1].x, tri[2].x);
      const tMinZ = Math.min(tri[0].z, tri[1].z, tri[2].z);
      const tMaxZ = Math.max(tri[0].z, tri[1].z, tri[2].z);
      const c0 = Math.max(0, Math.floor((tMinX - minX) / cell));
      const c1 = Math.min(cols - 1, Math.floor((tMaxX - minX) / cell));
      const r0 = Math.max(0, Math.floor((tMinZ - minZ) / cell));
      const r1 = Math.min(rows - 1, Math.floor((tMaxZ - minZ) / cell));
      for (let r = r0; r <= r1; r += 1) {
        for (let c = c0; c <= c1; c += 1) {
          const x = minX + (c + 0.5) * cell;
          const z = minZ + (r + 0.5) * cell;
          if (inside(x, z, tri) || (tMaxX - tMinX < cell && tMaxZ - tMinZ < cell)) occupied[r][c] = true;
        }
      }
    }
    const used = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        if (!occupied[r][c] || used[r][c]) continue;
        let c1 = c;
        while (c1 + 1 < cols && occupied[r][c1 + 1] && !used[r][c1 + 1]) c1 += 1;
        let r1 = r;
        let grow = true;
        while (grow && r1 + 1 < rows) {
          for (let cc = c; cc <= c1; cc += 1) {
            if (!occupied[r1 + 1][cc] || used[r1 + 1][cc]) grow = false;
          }
          if (grow) r1 += 1;
        }
        for (let rr = r; rr <= r1; rr += 1) {
          for (let cc = c; cc <= c1; cc += 1) used[rr][cc] = true;
        }
        solids.push({
          minX: minX + c * cell,
          maxX: Math.min(maxX, minX + (c1 + 1) * cell),
          minZ: minZ + r * cell,
          maxZ: Math.min(maxZ, minZ + (r1 + 1) * cell),
          tall: true,
          top,
        });
      }
    }
  }
}

async function paintGround() {
  const res = 1536;
  const canvas = document.createElement('canvas');
  canvas.width = res;
  canvas.height = res;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.createImageData(res, res);
  const data = image.data;
  const plaza = rgb('#f3ead7');
  const road = rgb('#3c4450');
  const cross = rgb('#f2f2f2');
  const lot = rgb('#7e8794');
  const dirt = rgb('#c6a15c');
  const dirtHigh = rgb('#966c3a');
  const contour = rgb('#7a542c');
  const grassGreen = rgb(CAD_GRASS_HEX);
  const ink = rgb('#141414');
  const seam = rgb('#2a2a2a');

  for (let py = 0; py < res; py += 1) {
    const z = (py / res) * MAP_SIZE - MAP_HALF;
    for (let px = 0; px < res; px += 1) {
      const x = (px / res) * MAP_SIZE - MAP_HALF;
      let color = grassGreen;
      const edgeDist = MAP_HALF - Math.max(Math.abs(x), Math.abs(z));
      if (edgeDist < 3) color = ink;
      else if (Math.hypot(x, z) < PLAZA_RADIUS) {
        color = Math.abs(x) < ROAD && z < -6 ? road : plaza;
      } else {
        const zone = zoneAt(x, z);
        if (Math.abs(z - cityEdgeZ(x)) < 1.15 || (Math.abs(x) < 1.15 && z > cityEdgeZ(x))) {
          color = seam;
        } else if (zone === 'city') {
          const ns = distToPeriod(x);
          const ew = distToPeriod(z + 32);
          if (ns < ROAD || ew < ROAD) {
            // Zebra only on the four arms. Filling the whole crossing, and
            // flipping stripe direction across the diagonals, drew a target.
            const arm = ns < 8.5 && ew < 8.5 && Math.max(ns, ew) > 3.4;
            const stripe = Math.floor((ns < ew ? z : x) / 0.9) % 2 === 0;
            color = arm && stripe ? cross : road;
          } else color = lot;
        } else if (zone === 'offroad') {
          const height = hillHeight(x, z);
          const t = Math.min(1, height / 18);
          color = mix(dirt, dirtHigh, t);
          const band = height / 2 - Math.floor(height / 2);
          if (height > 1.1 && band < 0.07) color = contour;
        } else color = grassGreen;
      }
      const index = (py * res + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
    if (py % 24 === 23) await yieldToMain();
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeLabelTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fffaf2';
  roundRect(ctx, 12, 12, 488, 232, 28);
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = BRAND.wordmarkBlack;
  ctx.stroke();
  ctx.fillStyle = BRAND.wordmarkBlack;
  ctx.textAlign = 'center';
  ctx.font = '700 48px Trebuchet MS, sans-serif';
  ctx.fillText(title, 256, subtitle ? 118 : 148);
  if (subtitle) {
    ctx.font = '28px Trebuchet MS, sans-serif';
    ctx.fillText(subtitle, 256, 172);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// World-locked paint so the near road streams by at real speed. The ground
// texture is about 0.75 m per pixel, too coarse for a lane dash.
const MARK_LIB = /* glsl */ `
float markPeriod(float value) {
  float wrapped = mod(value, 48.0);
  return min(wrapped, 48.0 - wrapped);
}
float markStripe(float lateral, float halfWidth, float along, float dashLen, float period, float phase) {
  float side = clamp(fwidth(lateral), 0.002, 0.06);
  float stripe = 1.0 - smoothstep(halfWidth, halfWidth + side, lateral);
  float coord = mod(along + phase, period);
  float ahead = clamp(fwidth(along), 0.004, 0.1);
  float painted = 1.0 - smoothstep(dashLen, dashLen + ahead, coord);
  return stripe * painted;
}
float markPattern(float across, float along, float lane, float edge) {
  // Grazing pixels cover whole dashes and turn them into blocks. Fade those
  // out. The band just ahead of the car still shows each dash.
  float fade = 1.0 - smoothstep(0.28, 0.75, fwidth(along));
  float mark = markStripe(abs(across), 0.14, along, 1.7, 4.0, 0.0);
  if (lane > 0.0) {
    mark = max(mark, markStripe(abs(abs(across) - lane), 0.13, along, 1.35, 4.0, 2.0));
  }
  if (edge > 0.0) {
    mark = max(mark, markStripe(abs(abs(across) - edge), 0.09, along, 3.15, 4.0, 0.0));
  }
  return clamp(mark, 0.0, 1.0) * fade;
}
`;

function attachMarkShader(material, applyGlsl, useWorld) {
  material.onBeforeCompile = (shader) => {
    if (useWorld) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMarkWorld;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n\tvMarkWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;',
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vMarkWorld;\n${MARK_LIB}`,
      );
    } else {
      // r187 only declares vUv when USE_UV is set, and nothing in this
      // material sets that. The ribbon's uv attribute is still bound.
      shader.vertexShader = shader.vertexShader.replace('#define STANDARD', '#define STANDARD\n#define USE_UV');
      shader.fragmentShader = shader.fragmentShader
        .replace('#define STANDARD', '#define STANDARD\n#define USE_UV')
        .replace('#include <common>', `#include <common>\n${MARK_LIB}`);
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>\n${applyGlsl}`,
    );
  };
}

function attachCityMarks(material) {
  attachMarkShader(
    material,
    /* glsl */ `
{
  vec2 p = vMarkWorld.xz;
  float ns = markPeriod(p.x);
  float ew = markPeriod(p.y + 32.0);
  float onRoad = step(min(ns, ew), 7.0);
  float crossing = step(ns, 8.5) * step(ew, 8.5) * step(3.4, max(ns, ew));
  float cityEdge = mix(18.0, -30.0, clamp(abs(p.x) / 580.0, 0.0, 1.0));
  float inCity = step(p.y, cityEdge);
  float inPlaza = step(dot(p, p), 34.0 * 34.0);
  float plazaRoad = inPlaza * step(abs(p.x), 6.5) * step(p.y, -9.0);
  float allow = (plazaRoad + inCity * (1.0 - inPlaza)) * onRoad * (1.0 - crossing);
  float centerX = floor(p.x / 48.0 + 0.5) * 48.0;
  float centerZ = floor((p.y + 32.0) / 48.0 + 0.5) * 48.0 - 32.0;
  float useNS = step(ns, ew);
  float across = mix(p.y - centerZ, p.x - centerX, useNS);
  float along = mix(p.x, p.y, useNS);
  float mask = allow * markPattern(across, along, 3.15, 6.15);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.98, 0.99), mask);
}
`,
    true,
  );
}

export async function createWorld(scene, anisotropy = 8, onStage = () => {}) {
  const solids = [];
  const items = [];
  const markers = [];

  const groundMap = await paintGround();
  groundMap.anisotropy = anisotropy;
  onStage('ground');
  await yieldToMain();
  const groundGeo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, 180, 180);
  groundGeo.rotateX(-Math.PI / 2);
  const positions = groundGeo.attributes.position;
  for (let i = 0; i < positions.count; i += 1) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    positions.setY(i, hillHeight(x, z));
  }
  positions.needsUpdate = true;
  groundGeo.computeVertexNormals();
  const groundMat = new THREE.MeshStandardMaterial({ map: groundMap, roughness: 0.92, metalness: 0.02 });
  attachCityMarks(groundMat);
  const grassMap = await makeFluffyGrassTexture();
  scene.userData.grassMap = grassMap;
  attachGrassTufts(groundMat, grassMap);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  ground.userData.driveSurface = 'ground';
  scene.add(ground);
  onStage('grass');
  await yieldToMain();

  addBoundary(scene, solids);
  addBuildings(scene, solids);
  addTrack(scene, solids, onStage);
  scene.add(createStartLine());
  const rooms = addHome(scene, solids);
  addRocks(scene, solids);
  const trackKm = scene.userData.trackKm;
  onStage('city');
  await yieldToMain();

  const markerGeo = new THREE.TorusGeometry(0.22, 0.028, 8, 16);
  const markerMat = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    emissive: BRAND.figureGold,
    emissiveIntensity: 0.28,
    roughness: 0.4,
  });

  function addItem(item) {
    items.push(item);
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.rotation.x = Math.PI / 2;
    const markerY = item.markerY ?? 0.42;
    marker.position.set(item.x, markerY, item.z);
    marker.userData.baseY = markerY;
    marker.userData.item = item;
    marker.userData.phase = items.length;
    scene.add(marker);
    markers.push(marker);
    return item;
  }

  addItem({
    id: 'car',
    kind: 'car',
    x: 0,
    z: -2.2,
    radius: 4.2,
    markerY: 3.1,
    prompt: 'Equip a build',
    dynamic: true,
  });
  const spot = { id: 'personal-kart', name: 'Kart', color: '#2f6fe0', x: 207.5, y: 0.06, z: 174.3, yaw: Math.PI / 2 };
  const mesh = createKart(spot.color);
  mesh.position.set(spot.x, spot.y, spot.z);
  mesh.rotation.y = spot.yaw;
  mesh.userData.parkYaw = spot.yaw;
  scene.add(mesh);
  const item = addItem({
    id: spot.id,
    kind: 'kart',
    x: spot.x,
    z: spot.z,
    radius: 2.4,
    markerY: 1.15,
    prompt: 'A · Your kart',
  });
  item.mesh = mesh;
  const solid = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, active: true, tall: false, kart: true };
  solids.push(solid);
  const karts = [{ id: spot.id, name: spot.name, mesh, item, solid, yaw: spot.yaw }];
  addItem({
    id: 'bench',
    kind: 'menu',
    x: -6.4,
    z: -3.2,
    radius: 2.1,
    prompt: 'A · Open pre-battle',
  });
  addItem({
    id: 'chest',
    kind: 'inspect',
    x: -6.6,
    z: 2.5,
    radius: 1.8,
    prompt: 'A · Tool chest',
    title: 'Tool chest',
    paragraphs: ['Placeholder tools. The pre-battle bench is where the coupe actually changes.'],
  });
  addItem({
    id: 'poster',
    kind: 'inspect',
    x: 0,
    z: 6.7,
    radius: 1.8,
    prompt: 'A · Read the wall',
    title: 'One coupe, three builds',
    paragraphs: ['Rally, street, and time attack. Body, suspension, tires, aero, and the engine tune all swap together.'],
  });
  BUILDS.forEach((build, index) => {
    addItem({
      id: `plinth-${build.id}`,
      kind: 'build',
      buildId: build.id,
      x: PLINTH_X[index],
      z: PLINTH_Z - 0.9,
      radius: 1.35,
      prompt: `A · View ${build.name}`,
    });
  });

  const home = buildHome(scene, solids);
  for (const item of home.items) addItem(item);

  addItem({
    id: 'about',
    kind: 'inspect',
    x: -7.7,
    z: 5.5,
    radius: 1.4,
    prompt: 'A · About',
    title: 'About',
    paragraphs: [
      'Randomists. The garage is home base for the three builds. The garden door leads into the house.',
      'Prelude model based on “Honda Prelude SiR BB4” by DoNNy ST*R (3D Warehouse). Honda marks belong to their owners.',
    ],
  });
  addItem({
    id: 'contact',
    kind: 'inspect',
    x: -7.7,
    z: 3.5,
    radius: 1.4,
    prompt: 'A · Contact',
    title: 'Contact',
    paragraphs: ['Contact is a placeholder. Nothing is sent from the garage.'],
  });
  addItem({
    id: 'street-kiosk',
    kind: 'inspect',
    x: 8.5,
    z: -70,
    radius: 2.4,
    markerY: 0.45,
    prompt: 'A · Street Racer',
    title: 'Street Racer',
    paragraphs: ['Video portfolio. This city grid is the stand-in stop for that work.'],
  });
  addItem({
    id: 'photo',
    kind: 'inspect',
    x: -8.5,
    z: -50,
    radius: 2.2,
    markerY: 0.45,
    prompt: 'A · Photo spot',
    title: 'Photo spot',
    paragraphs: ['A stand-in overlook on the street grid. The reels are not in yet.'],
  });
  addItem({
    id: 'offroad-sign',
    kind: 'inspect',
    x: -42,
    z: 28,
    radius: 2.3,
    markerY: 0.45,
    prompt: 'A · Off-road',
    title: '4×4 / Off-road',
    paragraphs: ['Gadgets portfolio. The hills west of home are the off-road zone.'],
  });
  const view = { x: -108, z: 128 };
  const viewYaw = yawFromForward(-view.x, -view.z);
  const viewGround = hillHeight(view.x, view.z);
  addBox(
    scene,
    solids,
    [1.4, 0.34, 0.55],
    [view.x, viewGround + 0.17, view.z],
    new THREE.MeshStandardMaterial({ color: '#8d6844', roughness: 0.75 }),
    true,
  );
  addItem({
    id: 'viewpoint',
    kind: 'rest',
    x: view.x,
    z: view.z + 2.2,
    radius: 2.5,
    markerY: viewGround + 0.55,
    prompt: 'A · Rest on the hill',
    sit: { x: view.x, z: view.z, y: sitOffset(0.34), yaw: viewYaw },
    stand: { x: view.x, z: view.z + 2.2 },
  });
  addSign(scene, solids, 8.5, -70, 'STREET', 'video');
  addSign(scene, solids, -8.5, -50, 'PHOTO', 'spot');
  addSign(scene, solids, -42, 28, 'OFF-ROAD', 'gadgets');
  addSign(scene, solids, 40, 52, 'CIRCUIT', 'games');
  addSign(scene, solids, 6.4, -11, 'HOME', 'garage');
  addItem({
    id: 'circuit-kiosk',
    kind: 'inspect',
    x: 40,
    z: 52,
    radius: 2.4,
    markerY: 0.45,
    prompt: 'A · Time-attack',
    title: 'Time-attack circuit',
    paragraphs: [
      `Games portfolio, including Grawl. Shenzhen Shajing, a flat counterclockwise kart circuit of ${trackKm} km. National A, ten metres wide, start on the pit straight.`,
    ],
  });
  const gantry = scene.userData.gantryPoint;
  addItem({
    id: 'gantry',
    kind: 'inspect',
    x: gantry.x,
    z: gantry.z,
    radius: 4.5,
    markerY: 0.5,
    prompt: 'A · Start line',
    title: 'Start line',
    paragraphs: [`${trackKm} km, counterclockwise, flat. The start/finish line is painted across the main pit straight. The hills are the other way.`],
  });
  addItem({
    id: 'home-sign',
    kind: 'inspect',
    x: 6.4,
    z: -11,
    radius: 2,
    markerY: 0.45,
    prompt: 'A · Garage & home',
    title: 'Garage & home',
    paragraphs: ['Home. Drive out the north door, or walk east through the garden into the house.'],
  });

  const carSolid = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, active: true, tall: false };
  solids.push(carSolid);

  return {
    solids,
    carSolid,
    items,
    markers,
    groundMap,
    trackKm,
    trackLength: scene.userData.trackLength,
    trackSurfaces: scene.userData.trackSurfaces || [],
    whenReady: scene.userData.trackReady || Promise.resolve(),
    karts,
    buildingCount: scene.userData.buildingCount,
    updatePartKit: rooms.updatePartKit,
    doors: home.doors,
    cameraBlocked(x, y, z, options) {
      const ceilings = options?.ceilings !== false;
      const home = options?.home !== false;
      if (ceilings) {
        const cap = ceilingY(x, z);
        if (cap != null && y > cap) return true;
      }
      for (const box of solids) {
        if (!box.tall || box.active === false) continue;
        if (!home && box.home) continue;
        if (y > (box.top ?? 40)) continue;
        if (x > box.minX && x < box.maxX && z > box.minZ && z < box.maxZ) return true;
      }
      return false;
    },
  };
}

function addBoundary(scene, solids) {
  const height = 2.5;
  const thick = 1.6;
  const span = MAP_SIZE + thick;
  const material = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9 });
  const specs = [
    { size: [span, height, thick], pos: [0, height / 2, MAP_HALF], box: { minX: -MAP_HALF - 1, maxX: MAP_HALF + 1, minZ: MAP_HALF - 1.2, maxZ: MAP_HALF + 2 } },
    { size: [span, height, thick], pos: [0, height / 2, -MAP_HALF], box: { minX: -MAP_HALF - 1, maxX: MAP_HALF + 1, minZ: -MAP_HALF - 2, maxZ: -MAP_HALF + 1.2 } },
    { size: [thick, height, span], pos: [MAP_HALF, height / 2, 0], box: { minX: MAP_HALF - 1.2, maxX: MAP_HALF + 2, minZ: -MAP_HALF - 1, maxZ: MAP_HALF + 1 } },
    { size: [thick, height, span], pos: [-MAP_HALF, height / 2, 0], box: { minX: -MAP_HALF - 2, maxX: -MAP_HALF + 1.2, minZ: -MAP_HALF - 1, maxZ: MAP_HALF + 1 } },
  ];
  for (const spec of specs) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...spec.size), material);
    mesh.position.set(...spec.pos);
    mesh.receiveShadow = true;
    scene.add(mesh);
    solids.push({ ...spec.box, tall: true, top: height });
  }
}

function addBuildings(scene, solids) {
  const windows = makeWindowTexture();
  const material = new THREE.MeshStandardMaterial({
    map: windows,
    roughness: 0.84,
    metalness: 0.04,
    color: '#d5dbe3',
  });
  const blocks = [];
  const reach = Math.ceil(MAP_HALF / PITCH) + 1;
  for (let i = -reach; i <= reach; i += 1) {
    for (let j = 0; j <= reach; j += 1) {
      const x = i * PITCH + PITCH / 2;
      const z = -32 - PITCH / 2 - j * PITCH;
      const width = 26;
      const depth = 22;
      if (footprintBlocked(x, z, width / 2, depth / 2)) continue;
      const n = hash2(i, j);
      const height = 5 + n * 11 + (n > 0.86 ? 7 : 0);
      blocks.push({ x, z, width, depth, height, shade: 0.72 + n * 0.28 });
    }
  }
  scene.userData.buildingCount = blocks.length;
  if (!blocks.length) return;
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, blocks.length);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  blocks.forEach((block, index) => {
    dummy.position.set(block.x, block.height / 2, block.z);
    dummy.scale.set(block.width, block.height, block.depth);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    color.setRGB(block.shade, block.shade, block.shade + 0.02);
    mesh.setColorAt(index, color);
    solids.push({
      minX: block.x - block.width / 2,
      maxX: block.x + block.width / 2,
      minZ: block.z - block.depth / 2,
      maxZ: block.z + block.depth / 2,
      tall: true,
      top: block.height,
    });
  });
  mesh.instanceColor.needsUpdate = true;
  scene.add(mesh);

  const poleMat = new THREE.MeshStandardMaterial({ color: '#2c3138', roughness: 0.6 });
  const lampMat = new THREE.MeshStandardMaterial({
    color: '#fff6d8',
    emissive: '#fff1c4',
    emissiveIntensity: 0.4,
  });
  for (const z of [-40, -88, -136]) {
    for (const x of [-8.4, 8.4]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 4.2, 8), poleMat);
      pole.position.set(x, 2.1, z);
      scene.add(pole);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.28), lampMat);
      lamp.position.set(x, 4.2, z);
      scene.add(lamp);
    }
  }
}

function footprintBlocked(x, z, hx, hz) {
  if (Math.hypot(x, z) < PLAZA_RADIUS + 8) return true;
  if (Math.abs(x) < 12 && z > -100 && z < 12) return true;
  const corners = [
    [x - hx, z - hz],
    [x + hx, z - hz],
    [x - hx, z + hz],
    [x + hx, z + hz],
  ];
  for (const [cx, cz] of corners) {
    if (Math.abs(cx) > MAP_HALF - 10 || Math.abs(cz) > MAP_HALF - 10) return true;
    if (zoneAt(cx, cz) !== 'city') return true;
  }
  if (onRoad(x, z) || onRoad(x, z - hz * 0.8) || onRoad(x, z + hz * 0.8)) return true;
  return false;
}

function hash2(i, j) {
  const n = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function makeWindowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#8d97a6';
  ctx.fillRect(0, 0, 64, 64);
  ctx.fillStyle = '#d7e6f3';
  ctx.fillRect(8, 8, 16, 14);
  ctx.fillRect(36, 8, 16, 14);
  ctx.fillRect(8, 36, 16, 14);
  ctx.fillRect(36, 36, 16, 14);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 4);
  return texture;
}

function addTrack(scene, solids, onStage = () => {}) {
  // GL's placed curbs are installed on the CAD model. The access-road tip
  // stays turned toward the garage.
  const km = (SHAJING_LAP_M / 1000).toFixed(2);
  scene.userData.trackLength = SHAJING_LAP_M;
  scene.userData.trackKm = km;
  scene.userData.trackSurfaces = [];
  scene.userData.gantryPoint = startLineCenter();
  const group = new THREE.Group();
  group.name = 'shajing-cad';
  group.rotation.y = CAD_YAW;
  group.position.set(CAD_OFFSET.x, CAD_OFFSET.y, CAD_OFFSET.z);
  scene.add(group);
  const loader = new GLTFLoader();
  const surfaces = scene.userData.trackSurfaces;
  let curbsRoot = null;
  let trackReady = false;
  let curbsSettled = false;
  let cadSettled = false;
  let settleTrack = () => {};
  const trackReadyPromise = new Promise((resolve) => {
    settleTrack = resolve;
  });
  scene.userData.trackReady = trackReadyPromise;
  const finishTrack = () => {
    if (curbsSettled && cadSettled) settleTrack();
  };
  let seatJob = null;
  const seatWhenReady = () => {
    if (!curbsRoot || !trackReady) return Promise.resolve();
    if (!seatJob) seatJob = seatCurbsOnGround(curbsRoot, scene);
    return seatJob;
  };
  loader.load(SHAJING_CURBS_URL, (gltf) => {
    const root = gltf.scene;
    root.name = 'curbs-only';
    // Grass now sits at the track height, so the curb export stays on that
    // surface instead of being lifted onto the old raised grass.
    root.position.y = 0;
    root.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true;
      node.receiveShadow = true;
      if (node.material) node.material.side = THREE.DoubleSide;
      node.userData.driveSurface = 'curb';
      surfaces.push(node);
    });
    group.add(root);
    curbsRoot = root;
    void seatWhenReady().then(() => {
      curbsSettled = true;
      onStage('curbs');
      finishTrack();
    });
  }, undefined, () => {
    curbsSettled = true;
    onStage('curbs');
    finishTrack();
  });
  loader.load(SHAJING_CAD_URL, (gltf) => {
    void (async () => {
      try {
      const root = gltf.scene;
      root.traverse((node) => {
        if (!node.isMesh) return;
        node.castShadow = true;
        node.receiveShadow = true;
        if (node.material) node.material.side = THREE.DoubleSide;
        if (CAD_GRASS.has(node.name)) node.userData.driveSurface = 'grass';
        if (CAD_ASPHALT.has(node.name)) node.userData.driveSurface = 'asphalt';
      });
      await yieldToMain();
      await addOutsideTrees(root);
      await yieldToMain();
      group.add(root);
      group.updateWorldMatrix(true, true);
      const asphalt = root.getObjectByName('cad_11');
      const trackY = asphalt ? new THREE.Box3().setFromObject(asphalt).max.y : 0.061;
      for (const name of CAD_GRASS) {
        const mesh = root.getObjectByName(name);
        if (!mesh) continue;
        lowerGrassToTrack(mesh, trackY);
        keepGrassCap(mesh);
        applyFluffyGrass(mesh, scene.userData.grassMap);
        // The lower sheets sat under the raised grass. After the grass drops
        // to the track, those sheets share the same plane and shimmer.
        if (name === 'cad_7' || name === 'cad_8') mesh.visible = false;
      }
      trackReady = true;
      await yieldToMain();
      const building = root.getObjectByName(CAD_BUILDING);
      if (building) addBuildingFootprints(building, solids);
      await replaceTireBarriers(root, scene, solids);
      root.traverse((node) => {
        if (node.isMesh && node.userData.driveSurface) surfaces.push(node);
      });
      await seatWhenReady();
      cadSettled = true;
      onStage('cad');
      finishTrack();
      } catch (error) {
        console.error('Track failed to finish loading', error);
        cadSettled = true;
        onStage('cad');
        finishTrack();
      }
    })();
  }, undefined, () => {
    cadSettled = true;
    onStage('cad');
    finishTrack();
  });
}

const _curbWorld = new THREE.Vector3();

// The curb export sits about 4 cm above the track grass, and the chicane
// strips sit about 2 cm above it. Drop each mesh straight down onto the
// ground under it. Sideways placement, shape, and colour stay put.
async function buildSurfaceHeights(meshes) {
  // Raycasting the CAD grass tests every triangle and froze the waiting room.
  // A vertex height grid keeps the same seat height without that scan.
  const cell = 0.75;
  const grid = new Map();
  const key = (x, z) => `${Math.round(x / cell)},${Math.round(z / cell)}`;
  let seen = 0;
  for (const mesh of meshes) {
    mesh.updateWorldMatrix(true, false);
    const pos = mesh.geometry?.attributes?.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i += 1) {
      _curbWorld.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      const id = key(_curbWorld.x, _curbWorld.z);
      const prev = grid.get(id);
      if (prev == null || _curbWorld.y > prev) grid.set(id, _curbWorld.y);
      seen += 1;
      if (seen % 2500 === 0) await yieldToMain();
    }
  }
  return {
    heightAt(x, z) {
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
      return best;
    },
  };
}

async function seatCurbsOnGround(root, scene) {
  scene.updateMatrixWorld(true);
  const groundMeshes = [];
  scene.traverse((object) => {
    if (!object.isMesh) return;
    const surface = object.userData.driveSurface;
    // The waiting room hides the map by clearing scene-child visibility.
    // Seat against the track surfaces themselves, and skip the grass sheets
    // that were turned off after they were dropped onto the track.
    if (surface === 'ground') {
      groundMeshes.push(object);
      return;
    }
    if ((surface === 'grass' || surface === 'asphalt') && object.visible) groundMeshes.push(object);
  });
  const heights = await buildSurfaceHeights(groundMeshes);
  const curbMeshes = [];
  root.traverse((node) => {
    if (node.isMesh) curbMeshes.push(node);
  });
  for (let m = 0; m < curbMeshes.length; m += 1) {
    const node = curbMeshes[m];
    node.updateWorldMatrix(true, false);
    const pos = node.geometry.attributes.position;
    let minY = Infinity;
    const samples = [];
    const step = Math.max(1, Math.floor(pos.count / 8));
    for (let i = 0; i < pos.count; i += 1) {
      _curbWorld.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      if (_curbWorld.y < minY) minY = _curbWorld.y;
      if (i % step === 0) samples.push(_curbWorld.x, _curbWorld.z);
    }
    let ground = null;
    for (let i = 0; i < samples.length; i += 2) {
      const y = heights.heightAt(samples[i], samples[i + 1]);
      if (y == null) continue;
      if (ground == null || y > ground) ground = y;
    }
    if (ground != null) {
      // Flat curb strips have no thickness. Resting them on the exact grass
      // plane makes the stripes z-fight and break apart. Two millimetres keeps
      // the strip on the ground and clear of that plane.
      const gap = minY - (ground + 0.002);
      if (gap > 0.008) {
        node.getWorldPosition(_curbWorld);
        _curbWorld.y -= gap;
        node.parent.worldToLocal(_curbWorld);
        node.position.copy(_curbWorld);
        node.updateWorldMatrix(true, false);
      }
    }
    if (m % 8 === 7) await yieldToMain();
  }
}

function localRing(ring) {
  return ring.map(([x, z]) => {
    const [wx, wz] = trackLocalToWorld(x, z);
    return new THREE.Vector2(wx, wz);
  });
}

function addAsphalt(scene) {
  const shape = new THREE.Shape(localRing(SHAJING_OUTER));
  for (const hole of SHAJING_HOLES) {
    if (hole.length >= 3) shape.holes.push(new THREE.Path(localRing(hole)));
  }
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: 0x2b3036,
      roughness: 0.86,
      metalness: 0.04,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  mesh.position.y = 0.08;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return tagDriveSurface(mesh, 'asphalt');
}

function addCornerSegments(scene) {
  const meshes = [];
  const material = new THREE.MeshStandardMaterial({
    color: 0x2b3036,
    roughness: 0.86,
    metalness: 0.04,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  for (const ring of SHAJING_SEGMENTS) {
    if (ring.length < 3) continue;
    const geometry = new THREE.ShapeGeometry(new THREE.Shape(localRing(ring)));
    geometry.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0.081;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes.push(tagDriveSurface(mesh, 'asphalt'));
  }
  return meshes;
}

// Samples an open polyline in world metres, keeping the distance along it.
function sampleLine(line, step) {
  const world = line.map(([x, z]) => trackLocalToWorld(x, z));
  if (world.length < 2) return [];
  const out = [{ x: world[0][0], z: world[0][1], dist: 0 }];
  let dist = 0;
  for (let i = 1; i < world.length; i += 1) {
    const a = world[i - 1];
    const b = world[i];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 1e-4) continue;
    let walked = 0;
    while (walked + step < span) {
      walked += step;
      dist += step;
      const t = walked / span;
      out.push({
        x: a[0] + (b[0] - a[0]) * t,
        z: a[1] + (b[1] - a[1]) * t,
        dist,
      });
    }
    dist += span - walked;
    out.push({ x: b[0], z: b[1], dist });
  }
  return out;
}

function pushRibbon(positions, colors, indices, samples, width, y, colorAt) {
  let run = [];
  let stripe = -1;
  const flush = () => {
    if (run.length < 2) {
      run = [];
      return;
    }
    const start = positions.length / 3;
    for (const sample of run) {
      positions.push(sample.x - sample.rx, y, sample.z - sample.rz, sample.x + sample.rx, y, sample.z + sample.rz);
      colors.push(...sample.color, ...sample.color);
    }
    for (let i = 0; i < run.length - 1; i += 1) {
      const a = start + i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    run = [];
  };
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    const prev = samples[Math.max(0, i - 1)];
    const next = samples[Math.min(samples.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const id = colorAt.striped ? Math.floor(sample.dist / colorAt.stripe) : 0;
    const color = colorAt.striped ? (id % 2 === 0 ? colorAt.red : colorAt.white) : colorAt.white;
    const point = {
      x: sample.x,
      z: sample.z,
      rx: -tz * width * 0.5,
      rz: tx * width * 0.5,
      color,
    };
    if (run.length && id !== stripe) {
      // Keep the finished tile one solid color. The next tile starts on the
      // same edge, so the blocks meet flush with no blended outline.
      const held = run[run.length - 1].color;
      run.push({ ...point, color: held });
      flush();
      run.push(point);
    } else {
      run.push(point);
    }
    stripe = id;
  }
  flush();
}

function addRibbonMesh(scene, lines, width, y, colorAt, offset) {
  const positions = [];
  const colors = [];
  const indices = [];
  for (const line of lines) {
    const samples = sampleLine(line, 0.4);
    if (samples.length < 2) continue;
    pushRibbon(positions, colors, indices, samples, width, y, colorAt);
  }
  if (!indices.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: offset,
      polygonOffsetUnits: offset,
    }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function tagDriveSurface(mesh, kind) {
  if (!mesh) return null;
  mesh.userData.driveSurface = kind;
  return mesh;
}

function addClosureLines(scene) {
  addRibbonMesh(
    scene,
    SHAJING_BARS,
    SHAJING_BAR_WIDTH_M,
    0.1,
    { striped: false, white: [0.95, 0.95, 0.93] },
    -3,
  );
}

function grassTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#6f8c3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i += 1) {
    const shade = 90 + ((i * 47) % 70);
    ctx.fillStyle = `rgba(${shade - 20}, ${shade + 30}, ${40 + (i % 25)}, 0.35)`;
    ctx.fillRect((i * 13) % 256, (i * 29) % 256, 2 + (i % 3), 2);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(28, 24);
  return texture;
}

function addCircuitGround(scene) {
  const shape = new THREE.Shape(SHAJING_GRASS.map(([x, z]) => new THREE.Vector2(...trackLocalToWorld(x, z))));
  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      map: grassTexture(),
      color: '#7d9a45',
      roughness: 0.96,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  mesh.position.y = 0.025;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return tagDriveSurface(mesh, 'grass');
}

function sampleStripes(line, stripe) {
  const world = line.map(([x, z]) => trackLocalToWorld(x, z));
  if (world.length < 2) return [];
  const out = [{ x: world[0][0], z: world[0][1] }];
  let dist = 0;
  let next = stripe;
  for (let i = 1; i < world.length; i += 1) {
    const a = world[i - 1];
    const b = world[i];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (span < 1e-4) continue;
    let walked = 0;
    while (dist + (span - walked) >= next - 1e-4) {
      const need = next - dist;
      walked += need;
      const t = walked / span;
      out.push({ x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t });
      dist = next;
      next += stripe;
    }
    dist += span - walked;
  }
  const last = world[world.length - 1];
  const prev = out[out.length - 1];
  if (Math.hypot(last[0] - prev.x, last[1] - prev.z) > 0.2) {
    out.push({ x: last[0], z: last[1] });
  }
  return out;
}

function addCircuitCurbs(scene) {
  const width = SHAJING_CURB_WIDTH_M;
  const stripe = SHAJING_CURB_STRIPE_M;
  const y = 0.12;
  const height = 0.04;
  const redGeo = new THREE.BoxGeometry(1, height, width);
  const whiteGeo = new THREE.BoxGeometry(1, height, width);
  const redMat = new THREE.MeshStandardMaterial({ color: '#c42820', roughness: 0.94, metalness: 0 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.94, metalness: 0 });
  const group = new THREE.Group();
  group.name = 'curb-tiles';
  for (const line of [...SHAJING_CURBS, ...SHAJING_CORNER_CURBS]) {
    const samples = sampleStripes(line, stripe);
    for (let i = 0; i < samples.length - 1; i += 1) {
      const a = samples[i];
      const b = samples[Math.min(samples.length - 1, i + 1)];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const span = Math.hypot(dx, dz);
      if (span < 0.05) continue;
      const tile = new THREE.Mesh(i % 2 === 0 ? redGeo : whiteGeo, i % 2 === 0 ? redMat : whiteMat);
      tile.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
      // Box length is local +X. This yaw lays that axis along the curb.
      tile.rotation.y = Math.atan2(-dz, dx);
      tile.scale.x = span * 1.06;
      tile.receiveShadow = true;
      tile.userData.driveSurface = 'curb';
      group.add(tile);
    }
  }
  scene.add(group);
  return tagDriveSurface(group, 'curb');
}

function addPitBuildings(scene, solids) {
  const paints = ['#e7e4dc', '#d5dbe6', '#c9b5a2'];
  SHAJING_PIT_BUILDINGS.forEach(([x, z, w, d], index) => {
    const [wx, wz] = trackLocalToWorld(x, z);
    const height = 4.6 + (index % 3) * 0.7;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, height, d),
      new THREE.MeshStandardMaterial({ color: paints[index % paints.length], roughness: 0.82 }),
    );
    mesh.position.set(wx + w / 2, height / 2, wz + d / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    solids.push({
      minX: wx,
      maxX: wx + w,
      minZ: wz,
      maxZ: wz + d,
      tall: true,
      top: height,
    });
  });
  // Low pit wall along the straight, south of the asphalt and north of the roofs.
  const [wallX, wallZ] = trackLocalToWorld(SHAJING_PIT_WALL[0], SHAJING_PIT_WALL[1]);
  const wallW = SHAJING_PIT_WALL[2];
  const wallD = 0.7;
  const wallH = 0.85;
  const wall = new THREE.Mesh(
    new THREE.BoxGeometry(wallW, wallH, wallD),
    new THREE.MeshStandardMaterial({ color: '#f3f1ea', roughness: 0.7 }),
  );
  wall.position.set(wallX + wallW / 2, wallH / 2, wallZ);
  wall.castShadow = true;
  scene.add(wall);
}

function addWall(scene, solids, minX, maxX, minZ, maxZ, material) {
  const height = 4.7;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(maxX - minX, height, maxZ - minZ),
    material,
  );
  mesh.position.set((minX + maxX) / 2, height / 2, (minZ + maxZ) / 2);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  markStructure(mesh, 'garage-wall');
  solids.push({ minX, maxX, minZ, maxZ, tall: true, top: height, home: true });
}

function addHome(scene, solids) {
  const garageWall = new THREE.MeshStandardMaterial({ color: '#e6e0d4', roughness: 0.78 });
  const gold = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    metalness: 0.45,
    roughness: 0.35,
  });
  const concrete = new THREE.MeshStandardMaterial({ color: '#c4c0b8', roughness: 0.9 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#d9d3c8', roughness: 0.8 });

  // Garage shell. North door opens to the street. East door opens to the garden.
  addWall(scene, solids, -9.5, -4.3, -8.5, -8, garageWall);
  addWall(scene, solids, 4.3, 9.5, -8.5, -8, garageWall);
  addWall(scene, solids, -9.5, 9.5, 8, 8.5, garageWall);
  addWall(scene, solids, -9.5, -9, -8.5, 8.5, garageWall);
  addWall(scene, solids, 9, 9.5, -8.5, -1.5, garageWall);
  addWall(scene, solids, 9, 9.5, 1.5, 8.5, garageWall);
  // Lintel over the garden door. Visual only — a solid here would block the walk.
  const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.5, 2.05, 3), garageWall);
  lintel.position.set(9.25, 3.75, 0);
  lintel.castShadow = true;
  scene.add(lintel);
  markStructure(lintel, 'garage-lintel');

  const garageFloor = new THREE.Mesh(new THREE.PlaneGeometry(18, 16.2), concrete);
  garageFloor.rotation.x = -Math.PI / 2;
  garageFloor.position.set(0, 0.02, 0);
  garageFloor.receiveShadow = true;
  scene.add(garageFloor);

  const pad = new THREE.Mesh(
    new THREE.CircleGeometry(3.3, 40),
    new THREE.MeshStandardMaterial({ color: '#c5d0ea', roughness: 0.7, metalness: 0.05 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, 0.035, -2.2);
  pad.receiveShadow = true;
  scene.add(pad);

  const garageRoof = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.16, 17.2), roofMat);
  garageRoof.position.set(0, 4.85, 0);
  scene.add(garageRoof);
  markStructure(garageRoof, 'garage-roof');

  const trim = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.08, 0.06), gold);
  trim.position.set(0, 1.35, -7.95);
  scene.add(trim);

  const doorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.6),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('GARAGE', 'HOME'), transparent: true }),
  );
  doorSign.position.set(0, 3.15, -8.7);
  doorSign.rotation.y = Math.PI;
  scene.add(doorSign);
  const gardenSign = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 0.7),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('GARDEN', 'home'), transparent: true }),
  );
  gardenSign.position.set(8.55, 1.7, 2.15);
  gardenSign.rotation.y = -Math.PI / 2;
  scene.add(gardenSign);

  addWorkbench(scene, solids);
  addChest(scene, solids);
  addPoster(scene);
  const updatePartKit = addPartKit(scene);
  addLounge(scene, solids);

  const warm = new THREE.PointLight('#ffe0b0', 6, 16, 2);
  warm.position.set(0, 3.6, -1);
  scene.add(warm);
  const cyan = new THREE.PointLight(BRAND.atCyan, 2.4, 7, 2);
  cyan.position.set(PLINTH_X[2] + 1.1, 1.6, PLINTH_Z);
  scene.add(cyan);
  const pink = new THREE.PointLight(BRAND.questionPink, 2, 7, 2);
  pink.position.set(PLINTH_X[0] - 1.1, 1.6, PLINTH_Z);
  scene.add(pink);

  return { updatePartKit };
}

function addBox(scene, solids, size, position, material, solid) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  if (solid) {
    const [x, y, z] = position;
    const [w, , d] = size;
    solids.push({
      minX: x - w / 2,
      maxX: x + w / 2,
      minZ: z - d / 2,
      maxZ: z + d / 2,
      tall: false,
      top: y + size[1] / 2,
    });
  }
  return mesh;
}

function addWorkbench(scene, solids) {
  const wood = new THREE.MeshStandardMaterial({ color: '#8d6844', roughness: 0.7 });
  const steel = new THREE.MeshStandardMaterial({ color: '#c5c8ce', metalness: 0.5, roughness: 0.35 });
  addBox(scene, solids, [1.1, 0.82, 2.4], [-7.55, 0.41, -3.4], wood, true);
  addBox(scene, null, [1.15, 0.06, 2.5], [-7.55, 0.85, -3.4], steel, false);
}

function addChest(scene, solids) {
  const mat = new THREE.MeshStandardMaterial({ color: '#8e3a3a', roughness: 0.55 });
  addBox(scene, solids, [0.7, 1.05, 1.15], [-7.7, 0.52, 2.5], mat, true);
}

function addPoster(scene) {
  const poster = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, 1.2),
    new THREE.MeshBasicMaterial({
      map: makeLabelTexture('THREE BUILDS', 'frost white Prelude'),
      transparent: true,
    }),
  );
  poster.position.set(0, 2.1, 7.95);
  scene.add(poster);
}

function addPartKit(scene) {
  const gold = new THREE.MeshStandardMaterial({ color: BRAND.figureGold, metalness: 0.4, roughness: 0.35 });
  const metal = new THREE.MeshStandardMaterial({ color: '#222', metalness: 0.5, roughness: 0.4 });
  const rubber = new THREE.MeshStandardMaterial({ color: '#1a1a1a', roughness: 0.9 });
  const pink = new THREE.MeshStandardMaterial({ color: BRAND.questionPink, roughness: 0.4 });
  const group = new THREE.Group();
  group.position.set(-7.55, 0.95, -3.4);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.18), gold);
  panel.position.z = -0.85;
  const spring = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 8), metal);
  spring.position.z = -0.42;
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 12), rubber);
  tire.rotation.z = Math.PI / 2;
  tire.position.z = 0;
  const aero = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.28), pink);
  aero.position.z = 0.42;
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.16), metal);
  engine.position.z = 0.85;
  group.add(panel, spring, tire, aero, engine);
  scene.add(group);

  return function updatePartKit(build) {
    panel.material.color.set(build.bodyColor || BRAND.figureGold);
    panel.scale.set(1 + build.flare * 1.6, 1, 1);
    spring.scale.y = 0.45 + build.shock;
    tire.scale.set(0.7 + build.tireW * 1.4, 0.45 + build.tireR * 1.3, 0.45 + build.tireR * 1.3);
    aero.visible = true;
    aero.scale.set(build.wing === 'gt' ? 1.4 : 0.8, 1, 1);
    aero.material = build.accent
      ? aero.userData.accent || (aero.userData.accent = pink)
      : pink;
    engine.scale.set(1, build.blower || build.vents ? 1.35 : 0.7, 1);
  };
}

function addLounge(scene, solids) {
  const cream = new THREE.MeshStandardMaterial({ color: '#f7f1e6', roughness: 0.7 });
  const gold = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    metalness: 0.4,
    roughness: 0.38,
  });
  const ink = new THREE.MeshStandardMaterial({ color: '#242424', roughness: 0.6 });

  const about = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.75),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('ABOUT', 'home'), transparent: true }),
  );
  about.position.set(-8.95, 1.7, 5.5);
  about.rotation.y = Math.PI / 2;
  scene.add(about);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.75),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('CONTACT', 'soon'), transparent: true }),
  );
  contact.position.set(-8.95, 1.65, 3.5);
  contact.rotation.y = Math.PI / 2;
  scene.add(contact);

  BUILDS.forEach((build, index) => {
    const x = PLINTH_X[index];
    addBox(scene, solids, [1.45, 0.55, 1.45], [x, 0.275, PLINTH_Z - 0.9], cream, true);
    addBox(scene, null, [1.5, 0.05, 1.5], [x, 0.57, PLINTH_Z - 0.9], gold, false);
    const mini = createCoupe(build);
    mini.userData.castShadow = false;
    mini.scale.setScalar(0.26);
    mini.rotation.y = build.id === 'street' ? STREET_NOSE_YAW : -Math.PI / 2;
    mini.position.set(x, 0.6, PLINTH_Z - 0.9);
    mini.traverse((node) => {
      node.castShadow = false;
    });
    scene.add(mini);
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.65),
      new THREE.MeshBasicMaterial({
        map: makeLabelTexture(build.name.toUpperCase(), ''),
        transparent: true,
      }),
    );
    label.position.set(x, 0.46, PLINTH_Z - 0.9 - 0.78);
    label.rotation.y = Math.PI;
    scene.add(label);
  });

  const lampMat = (color) => new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const cyanLamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), lampMat(BRAND.atCyan));
  cyanLamp.position.set(PLINTH_X[2] + 1.05, 1.15, PLINTH_Z - 0.9);
  scene.add(cyanLamp);
  const pinkLamp = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), lampMat(BRAND.questionPink));
  pinkLamp.position.set(PLINTH_X[0] - 1.05, 1.15, PLINTH_Z - 0.9);
  scene.add(pinkLamp);
  addBox(scene, null, [0.07, 1.05, 0.07], [PLINTH_X[2] + 1.05, 0.52, PLINTH_Z - 0.9], ink, false);
  addBox(scene, null, [0.07, 1.05, 0.07], [PLINTH_X[0] - 1.05, 0.52, PLINTH_Z - 0.9], ink, false);
}

function addRocks(scene, solids) {
  const mat = new THREE.MeshStandardMaterial({ color: '#8d7352', roughness: 0.95 });
  const geo = new THREE.DodecahedronGeometry(1, 0);
  let made = 0;
  for (let n = 1; n <= 24 && made < 8; n += 1) {
    const x = -50 - rand(n) * 280;
    const z = 40 + rand(n + 9) * 260;
    if (zoneAt(x, z) !== 'offroad') continue;
    const height = hillHeight(x, z);
    if (height < 3) continue;
    const rock = new THREE.Mesh(geo, mat);
    const scale = 0.8 + rand(n + 3) * 1.6;
    rock.scale.set(scale, scale * 0.7, scale);
    rock.position.set(x, height + scale * 0.2, z);
    rock.rotation.y = rand(n + 5) * Math.PI;
    rock.castShadow = true;
    scene.add(rock);
    solids.push({
      minX: x - scale,
      maxX: x + scale,
      minZ: z - scale,
      maxZ: z + scale,
      tall: false,
      top: height + scale,
    });
    made += 1;
  }
}

function rand(n) {
  const x = Math.sin(n * 127.1) * 43758.5453;
  return x - Math.floor(x);
}

function addSign(scene, solids, x, z, title, subtitle) {
  const y = hillHeight(x, z);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.1, 1.5, 8),
    new THREE.MeshStandardMaterial({ color: '#5c4632', roughness: 0.8 }),
  );
  pole.position.set(x, y + 0.75, z);
  pole.castShadow = true;
  scene.add(pole);
  const board = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: makeLabelTexture(title, subtitle), transparent: true }),
  );
  board.position.set(x, y + 1.85, z);
  board.scale.set(2.2, 1.1, 1);
  scene.add(board);
  solids.push({
    minX: x - 0.28,
    maxX: x + 0.28,
    minZ: z - 0.28,
    maxZ: z + 0.28,
    tall: false,
    top: y + 1.6,
  });
}
