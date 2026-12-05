import * as THREE from 'three';
import { BRAND } from './brand.js';
import { BUILDS, createCoupe } from './car.js';
import { yawFromForward } from './facing.js';
import {
  MAP_HALF,
  MAP_SIZE,
  PLAZA_RADIUS,
  cityEdgeZ,
  createTrackCurve,
  hillHeight,
  interiorAt,
  zoneAt,
} from './layout.js';

const PITCH = 48;
const ROAD = 7;
const PLINTH_X = [12.3, 15.05, 17.8];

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

export function nearestItem(x, z, items) {
  let best = null;
  let bestDist = Infinity;
  for (const item of items) {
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

function paintGround() {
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
  const teal = rgb('#3c8a8c');
  const ink = rgb('#141414');
  const seam = rgb('#2a2a2a');

  for (let py = 0; py < res; py += 1) {
    const z = (py / res) * MAP_SIZE - MAP_HALF;
    for (let px = 0; px < res; px += 1) {
      const x = (px / res) * MAP_SIZE - MAP_HALF;
      let color = teal;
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
        } else color = teal;
      }
      const index = (py * res + px) * 4;
      data[index] = color[0];
      data[index + 1] = color[1];
      data[index + 2] = color[2];
      data[index + 3] = 255;
    }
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

function attachTrackMarks(material) {
  attachMarkShader(
    material,
    /* glsl */ `
{
  float across = (vUv.x - 0.5) * 9.0;
  float along = vUv.y;
  float mask = markPattern(across, along, 2.15, 0.0);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.98, 0.99), mask);
}
`,
    false,
  );
}

function buildRibbon(curve, width, y, color, marks = false) {
  const segments = 480;
  const positions = [];
  const uvs = [];
  const indices = [];
  const length = marks ? curve.getLength() : 0;
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const point = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const rightX = -tangent.z;
    const rightZ = tangent.x;
    const rightLen = Math.hypot(rightX, rightZ) || 1;
    const rx = (rightX / rightLen) * (width / 2);
    const rz = (rightZ / rightLen) * (width / 2);
    positions.push(point.x - rx, y, point.z - rz, point.x + rx, y, point.z + rz);
    if (marks) uvs.push(0, t * length, 1, t * length);
  }
  for (let i = 0; i < segments; i += 1) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (marks) geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0.04 }),
  );
  if (marks) attachTrackMarks(mesh.material);
  mesh.receiveShadow = true;
  return mesh;
}

export function createWorld(scene, anisotropy = 8) {
  const solids = [];
  const items = [];
  const markers = [];

  const groundMap = paintGround();
  groundMap.anisotropy = anisotropy;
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
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.receiveShadow = true;
  scene.add(ground);

  addBoundary(scene, solids);
  addBuildings(scene, solids);
  addTrack(scene);
  const rooms = addHome(scene, solids);
  addRocks(scene, solids);
  const trackKm = scene.userData.trackKm;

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
  addItem({
    id: 'sofa',
    kind: 'rest',
    x: 14.8,
    z: 2.15,
    radius: 1.8,
    prompt: 'A · Rest',
    sit: { x: 14.8, z: 3.15, y: 0.12, yaw: 0 },
    stand: { x: 14.8, z: 1.7 },
  });
  addItem({
    id: 'table',
    kind: 'menu',
    x: 14.8,
    z: 0.85,
    radius: 1.7,
    prompt: 'A · Open pre-battle',
  });

  BUILDS.forEach((build, index) => {
    addItem({
      id: `plinth-${build.id}`,
      kind: 'build',
      buildId: build.id,
      x: PLINTH_X[index],
      z: -3.15,
      radius: 1.45,
      prompt: `A · View ${build.name}`,
    });
  });

  addItem({
    id: 'about',
    kind: 'inspect',
    x: 11.4,
    z: 5.35,
    radius: 1.5,
    prompt: 'A · About',
    title: 'About',
    paragraphs: ['Randomists. This lounge is home base: rest, look at the three builds, then take the coupe outside.'],
  });
  addItem({
    id: 'contact',
    kind: 'inspect',
    x: 18.3,
    z: 5.35,
    radius: 1.5,
    prompt: 'A · Contact',
    title: 'Contact',
    paragraphs: ['Contact is a placeholder. Nothing is sent from this lounge.'],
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
    sit: { x: view.x, z: view.z, y: 0.28, yaw: viewYaw },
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
      `Games portfolio, including Grawl. A flat Suzuka-style loop of ${trackKm} km — start straight, esses, a hairpin, and a sweeper. Not a Nürburgring layout.`,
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
    paragraphs: [`${trackKm} km, flat. Time attack likes this asphalt. The hills are the other way.`],
  });
  addItem({
    id: 'home-sign',
    kind: 'inspect',
    x: 6.4,
    z: -11,
    radius: 2,
    markerY: 0.45,
    prompt: 'A · Garage & lounge',
    title: 'Garage & lounge',
    paragraphs: ['Home. Walk in to rest or swap the coupe, or drive out through the open door.'],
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
    buildingCount: scene.userData.buildingCount,
    updatePartKit: rooms.updatePartKit,
    cameraBlocked(x, y, z) {
      if (interiorAt(x, z) && y > 4.72) return true;
      for (const box of solids) {
        if (!box.tall || box.active === false) continue;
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

function addTrack(scene) {
  const curve = createTrackCurve();
  const length = curve.getLength();
  const km = (length / 1000).toFixed(2);
  scene.userData.trackLength = length;
  scene.userData.trackKm = km;
  scene.add(buildRibbon(curve, 11.4, 0.04, 0xf2f2f2));
  scene.add(buildRibbon(curve, 9, 0.07, 0x2b3036, true));

  const point = curve.getPointAt(0);
  const tangent = curve.getTangentAt(0);
  const right = new THREE.Vector3(-tangent.z, 0, tangent.x).normalize();
  scene.userData.gantryPoint = { x: point.x, z: point.z };

  const line = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.02, 8.6),
    new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }),
  );
  line.position.set(point.x, 0.1, point.z);
  line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), right);
  scene.add(line);

  const gantry = new THREE.Group();
  gantry.position.set(point.x, 0, point.z);
  const across = new THREE.Vector3(1, 0, 0);
  gantry.quaternion.setFromUnitVectors(across, right);
  const postMat = new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.45 });
  const postGeo = new THREE.BoxGeometry(0.28, 4.4, 0.28);
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(side * 5.3, 2.2, 0);
    post.castShadow = true;
    gantry.add(post);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(11.2, 0.22, 0.28), postMat);
  beam.position.y = 4.35;
  gantry.add(beam);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 2.2),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('TIME ATTACK', `${km} km`), transparent: true }),
  );
  banner.position.set(0, 3.05, 0.2);
  gantry.add(banner);
  scene.add(gantry);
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
  solids.push({ minX, maxX, minZ, maxZ, tall: true, top: height });
}

function addHome(scene, solids) {
  const garageWall = new THREE.MeshStandardMaterial({ color: '#e6e0d4', roughness: 0.78 });
  const loungeWall = new THREE.MeshStandardMaterial({ color: '#f6f0e4', roughness: 0.72 });
  const gold = new THREE.MeshStandardMaterial({
    color: BRAND.figureGold,
    metalness: 0.45,
    roughness: 0.35,
  });
  const concrete = new THREE.MeshStandardMaterial({ color: '#c4c0b8', roughness: 0.9 });
  const wood = new THREE.MeshStandardMaterial({ color: '#b58858', roughness: 0.62 });
  const roofMat = new THREE.MeshStandardMaterial({ color: '#d9d3c8', roughness: 0.8 });

  // Garage shell. North door and east lounge door are gaps.
  addWall(scene, solids, -9.5, -4.3, -8.5, -8, garageWall);
  addWall(scene, solids, 4.3, 9.5, -8.5, -8, garageWall);
  addWall(scene, solids, -9.5, 9.5, 8, 8.5, garageWall);
  addWall(scene, solids, -9.5, -9, -8.5, 8.5, garageWall);
  addWall(scene, solids, 9, 9.5, -8.5, -1.5, garageWall);
  addWall(scene, solids, 9, 9.5, 1.5, 8.5, garageWall);

  // Lounge shell, open on the west into the garage.
  addWall(scene, solids, 9.5, 21.4, -6.3, -5.8, loungeWall);
  addWall(scene, solids, 9.5, 21.4, 6.4, 6.9, loungeWall);
  addWall(scene, solids, 20.9, 21.4, -6.3, 6.9, loungeWall);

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

  const loungeFloor = new THREE.Mesh(new THREE.PlaneGeometry(12.2, 12.4), wood);
  loungeFloor.rotation.x = -Math.PI / 2;
  loungeFloor.position.set(15.2, 0.025, 0.3);
  loungeFloor.receiveShadow = true;
  scene.add(loungeFloor);

  const garageRoof = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.16, 17.2), roofMat);
  garageRoof.position.set(0, 4.85, 0);
  scene.add(garageRoof);
  const loungeRoof = new THREE.Mesh(new THREE.BoxGeometry(12.4, 0.16, 13.4), roofMat);
  loungeRoof.position.set(15.2, 4.85, 0.3);
  scene.add(loungeRoof);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(18.4, 0.08, 0.06), gold);
  trim.position.set(0, 1.35, -7.95);
  scene.add(trim);

  const doorSign = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 1.6),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('GARAGE', 'LOUNGE'), transparent: true }),
  );
  doorSign.position.set(0, 3.15, -8.7);
  doorSign.rotation.y = Math.PI;
  scene.add(doorSign);

  addWorkbench(scene, solids);
  addChest(scene, solids);
  addPoster(scene);
  const updatePartKit = addPartKit(scene);
  addLounge(scene, solids);

  const warm = new THREE.PointLight('#ffe0b0', 6, 16, 2);
  warm.position.set(0, 3.6, -1);
  scene.add(warm);
  const loungeLight = new THREE.PointLight('#ffd7a4', 8, 18, 2);
  loungeLight.position.set(15, 3.4, 1.2);
  scene.add(loungeLight);
  const cyan = new THREE.PointLight(BRAND.atCyan, 3, 8, 2);
  cyan.position.set(19.4, 1.6, -4.6);
  scene.add(cyan);
  const pink = new THREE.PointLight(BRAND.questionPink, 2.5, 8, 2);
  pink.position.set(11.2, 1.6, -4.6);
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
      map: makeLabelTexture('THREE BUILDS', 'one gold coupe'),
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
  const wood = new THREE.MeshStandardMaterial({ color: '#8d6844', roughness: 0.65 });

  // Sofa against the south side, facing the three builds.
  addBox(scene, solids, [2.6, 0.32, 0.9], [14.8, 0.28, 3.45], cream, true);
  addBox(scene, null, [2.6, 0.7, 0.22], [14.8, 0.7, 3.82], cream, false);
  addBox(scene, null, [0.22, 0.42, 0.9], [13.55, 0.4, 3.45], gold, false);
  addBox(scene, null, [0.22, 0.42, 0.9], [16.05, 0.4, 3.45], gold, false);
  addBox(scene, null, [0.32, 0.16, 0.2], [14.2, 0.5, 3.15], new THREE.MeshStandardMaterial({
    color: BRAND.atCyan,
    roughness: 0.45,
  }), false);
  addBox(scene, null, [0.32, 0.16, 0.2], [15.4, 0.5, 3.15], new THREE.MeshStandardMaterial({
    color: BRAND.questionPink,
    roughness: 0.45,
  }), false);

  addBox(scene, solids, [1.5, 0.34, 0.8], [14.8, 0.2, 0.85], wood, true);
  const card = new THREE.Mesh(
    new THREE.PlaneGeometry(0.56, 0.28),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('MENU', ''), transparent: true }),
  );
  card.rotation.x = -Math.PI / 2;
  card.position.set(14.8, 0.39, 0.85);
  scene.add(card);

  BUILDS.forEach((build, index) => {
    const x = PLINTH_X[index];
    addBox(scene, solids, [1.45, 0.55, 1.45], [x, 0.275, -4.05], cream, true);
    addBox(scene, null, [1.5, 0.05, 1.5], [x, 0.57, -4.05], gold, false);
    const mini = createCoupe(build);
    mini.scale.setScalar(0.26);
    mini.rotation.y = -Math.PI / 2;
    mini.position.set(x, 0.6, -4.05);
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
    label.position.set(x, 0.46, -3.28);
    scene.add(label);
  });

  const lampMat = (color) => new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const cyanLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), lampMat(BRAND.atCyan));
  cyanLamp.position.set(19.6, 1.35, -4.8);
  scene.add(cyanLamp);
  const pinkLamp = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 12), lampMat(BRAND.questionPink));
  pinkLamp.position.set(11.1, 1.35, -4.8);
  scene.add(pinkLamp);
  addBox(scene, null, [0.08, 1.2, 0.08], [19.6, 0.6, -4.8], ink, false);
  addBox(scene, null, [0.08, 1.2, 0.08], [11.1, 0.6, -4.8], ink, false);

  const about = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.8),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('ABOUT', 'home'), transparent: true }),
  );
  about.position.set(11.4, 1.55, 6.35);
  scene.add(about);
  const contact = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 0.8),
    new THREE.MeshBasicMaterial({ map: makeLabelTexture('CONTACT', 'soon'), transparent: true }),
  );
  contact.position.set(18.3, 1.5, 6.35);
  scene.add(contact);

  const rug = new THREE.Mesh(
    new THREE.CircleGeometry(2.1, 32),
    new THREE.MeshStandardMaterial({ color: '#f3e2b0', roughness: 0.85 }),
  );
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(14.8, 0.03, 2.2);
  rug.receiveShadow = true;
  scene.add(rug);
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
