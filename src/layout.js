import * as THREE from 'three';
import { CAMERA_CAP, DOOR_HALF_Z, FLOOR_Y, GARDEN_Y, GLASS_X, inAlcove, inGarden, roomAt } from './homePlan.js';
import { SHAJING_CENTER, SHAJING_LAP_M } from './shajingTrack.js';

// Square top-down map. North (−Z) is the street grid, southwest is the
// elevated off-road, southeast is the flat circuit, and the home building
// sits on the center plaza where those three meet.
export const MAP_HALF = 580;
export const MAP_SIZE = MAP_HALF * 2;

export const CITY_TIP_Z = 18;
export const CITY_EDGE_Z = -30;

export const PLAZA_RADIUS = 34;

export function cityEdgeZ(x) {
  const t = Math.min(1, Math.abs(x) / MAP_HALF);
  return CITY_TIP_Z + (CITY_EDGE_Z - CITY_TIP_Z) * t;
}

export function zoneAt(x, z) {
  if (z <= cityEdgeZ(x)) return 'city';
  return x < 0 ? 'offroad' : 'circuit';
}

// Pit paddock and pit lane in front of the Shajing pit buildings.
// The personal kart starts here. The racing straight sits further along +Z.
export const PIT = {
  minX: 150,
  maxX: 330,
  minZ: 168,
  maxZ: 181.8,
};

export function inPit(x, z) {
  return x >= PIT.minX && x <= PIT.maxX && z >= PIT.minZ && z <= PIT.maxZ;
}

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function gauss(x, z, cx, cz, radius) {
  const dx = x - cx;
  const dz = z - cz;
  return Math.exp(-(dx * dx + dz * dz) / (2 * radius * radius));
}

export function hillHeight(x, z) {
  if (zoneAt(x, z) !== 'offroad') return 0;
  const dist = Math.hypot(x, z);
  const pad = smoothstep(36, 64, dist);
  const distCity = z - cityEdgeZ(x);
  const distSplit = -x;
  const distEdge = MAP_HALF - Math.max(Math.abs(x), Math.abs(z));
  const edge = smoothstep(0, 18, Math.min(distCity, distSplit, distEdge));
  const height =
    16 * gauss(x, z, -100, 110, 70) +
    12 * gauss(x, z, -175, 70, 52) +
    10 * gauss(x, z, -130, 185, 58) +
    7 * gauss(x, z, -60, 165, 40);
  return height * pad * edge;
}

// Interior volumes. Walls live just outside these boxes; see world.js.
// The home replaces the old lounge and sits east of the garage, with the
// garden between the garage door and the living-room slider.
export function interiorAt(x, z) {
  if (x >= -9 && x <= 9.22 && z >= -8 && z <= 8) return 'garage';
  const room = roomAt(x, z);
  if (room) return room;
  if (x >= GLASS_X - 0.18 && x <= GLASS_X + 0.08 && Math.abs(z) <= DOOR_HALF_Z) return 'living';
  if (inGarden(x, z)) return 'garden';
  if (inAlcove(x, z)) return 'alcove';
  return null;
}

// Visible floor the avatar stands on. Interior planes sit a little above
// the world mesh; outdoors the mesh itself is the ground.
export function surfaceY(x, z) {
  const ground = hillHeight(x, z);
  const room = interiorAt(x, z);
  if (room === 'garage') return Math.max(ground, 0.02);
  if (room === 'garden' || room === 'alcove') return Math.max(ground, GARDEN_Y);
  if (room) return Math.max(ground, FLOOR_Y);
  return ground;
}

// Driving camera pulls in above this. The foot camera ignores it and
// hides the ceiling instead, so the chosen zoom stays put.
export function ceilingY(x, z) {
  const room = interiorAt(x, z);
  if (room === 'garage') return 4.72;
  if (room && room !== 'garden' && room !== 'alcove') return CAMERA_CAP;
  return null;
}

export function placeName(x, z) {
  const room = interiorAt(x, z);
  if (room === 'garage') return 'Garage';
  if (room === 'living') return 'Living Room';
  if (room === 'kitchen') return 'Kitchen';
  if (room === 'toilet') return 'Toilet';
  if (room === 'bath') return 'Bathroom';
  if (room === 'bedroom') return 'Bedroom';
  if (room === 'garden') return 'Garden';
  if (room === 'alcove') return 'Entrance';
  if (Math.hypot(x, z) < PLAZA_RADIUS) return 'Garage & Home';
  const zone = zoneAt(x, z);
  if (zone === 'city') return 'Street Racer';
  if (zone === 'offroad') return '4×4 / Off-road';
  return 'Time-attack';
}

// Shenzhen Shajing (深圳极速赛车场), traced from GL's approved drawing.
// Local +x is east and local +z is south, so the pits sit under the long
// straight. Parked in the southeast, clear of the plaza, the house, and the
// map edge. Flat: hillHeight() is zero on the circuit.
export const TRACK_ORIGIN_X = 100;
export const TRACK_ORIGIN_Z = 72;

export function trackLocalToWorld(x, z) {
  return [x + TRACK_ORIGIN_X, z + TRACK_ORIGIN_Z];
}

export function trackWorldPoints() {
  return SHAJING_CENTER.map(([x, z]) => trackLocalToWorld(x, z));
}

// The traced centerline still carries pixel steps. A few closed-loop
// averages take those kinks out, then the points are spaced evenly so the
// ribbon samples a continuous curve. The lap shape stays the traced one.
function smoothClosed(points, passes, amount) {
  let current = points.map(([x, z]) => [x, z]);
  for (let pass = 0; pass < passes; pass += 1) {
    const count = current.length;
    current = current.map((point, index) => {
      const prev = current[(index - 1 + count) % count];
      const next = current[(index + 1) % count];
      return [
        point[0] * (1 - amount) + ((prev[0] + next[0]) * 0.5) * amount,
        point[1] * (1 - amount) + ((prev[1] + next[1]) * 0.5) * amount,
      ];
    });
  }
  return current;
}

function resampleClosed(points, spacing) {
  const loop = points.concat([points[0]]);
  const spans = [];
  let length = 0;
  for (let i = 0; i < loop.length - 1; i += 1) {
    const span = Math.hypot(loop[i + 1][0] - loop[i][0], loop[i + 1][1] - loop[i][1]);
    spans.push(span);
    length += span;
  }
  const count = Math.max(12, Math.round(length / spacing));
  const step = length / count;
  const out = [];
  let walked = 0;
  let index = 0;
  for (let i = 0; i < count; i += 1) {
    const target = i * step;
    while (index < spans.length - 1 && walked + spans[index] < target) {
      walked += spans[index];
      index += 1;
    }
    const span = spans[index] || 1;
    const t = Math.min(1, Math.max(0, (target - walked) / span));
    const a = loop[index];
    const b = loop[index + 1];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

export function smoothTrackPoints(points) {
  return resampleClosed(smoothClosed(points, 6, 0.42), 1.6);
}

export function createTrackCurve() {
  const points = smoothTrackPoints(SHAJING_CENTER).map(([x, z]) => {
    const [wx, wz] = trackLocalToWorld(x, z);
    return new THREE.Vector3(wx, 0, wz);
  });
  return new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
}

export const TRACK_TARGET_LENGTH = SHAJING_LAP_M;
