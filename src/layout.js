import * as THREE from 'three';
import { CAMERA_CAP, DOOR_HALF_Z, FLOOR_Y, GARDEN_Y, GLASS_X, inAlcove, inGarden, roomAt } from './homePlan.js';
import { SHAJING_CENTER } from './shajingTrack.js';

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
  if (room === 'alcove') return 'Side court';
  if (Math.hypot(x, z) < PLAZA_RADIUS) return 'Garage & Home';
  const zone = zoneAt(x, z);
  if (zone === 'city') return 'Street Racer';
  if (zone === 'offroad') return '4×4 / Off-road';
  return 'Time-attack';
}

// Shenzhen Shajing (深圳极速赛车场), traced from the approved overhead.
// Local +x is east and local +z is south, so the pits sit under the long
// straight. The centerline is already 1200 m. Parked in the southeast,
// clear of the plaza, the house, and the map edge. Flat: hillHeight() is
// zero on the circuit.
export const TRACK_ORIGIN_X = 100;
export const TRACK_ORIGIN_Z = 72;

export function trackLocalToWorld(x, z) {
  return [x + TRACK_ORIGIN_X, z + TRACK_ORIGIN_Z];
}

export function trackWorldPoints() {
  return SHAJING_CENTER.map(([x, z]) => trackLocalToWorld(x, z));
}

export function createTrackCurve() {
  const points = trackWorldPoints().map(([x, z]) => new THREE.Vector3(x, 0, z));
  return new THREE.CatmullRomCurve3(points, true, 'centripetal', 0.5);
}

export const TRACK_TARGET_LENGTH = 1200;
