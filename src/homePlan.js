// Home layout taken from the Planner 5D project (centimetres).
//
// Orientation: raw JSON +Y is not the screenshot's up. A vertical flip
// (X unchanged, no left-right mirror) puts the living room and its glazed
// wall at the top of those screenshots. This module then rotates that plan
// so the glazed wall faces west, toward the garage. Plan-right (kitchen,
// bedroom) becomes world north (−Z). The rotation preserves the plan:
// standing inside, looking out the glass, matches the screenshot with the
// garden at the top.
//
// The garden is not in the plan file. It is the open ground between the
// garage's east pedestrian door and this glazed wall.

export const PLAN_MIN_Y = 3391.203125;
export const PLAN_MIN_X = 3733.642578125;
export const PLAN_MAX_X = 4319.8935546875;
export const PLAN_MAX_Y = 4373.80859375;
export const PLAN_MID_X = (PLAN_MIN_X + PLAN_MAX_X) / 2;

// World X of the living-room glass line. The garage's east wall is at x≈9.5,
// so the garden between them is about 6.7 m deep.
export const GLASS_X = 16.2;

export const FLOOR_Y = 0.045;
export const GARDEN_Y = 0.02;
export const CEILING = 2.75;
// Driving camera stays under the ceiling. On foot the boom keeps its
// zoom and the ceiling is hidden instead of pulling the lens in.
export const CAMERA_CAP = 2.48;

export const WALL_T = 0.1;

// Slider opening, centred on the plan's garden door (id 756, x≈4029).
export const DOOR_HALF_Z = 1.4;

export function planToWorld(px, py) {
  return [GLASS_X + (py - PLAN_MIN_Y) / 100, (PLAN_MID_X - px) / 100];
}

export function planYaw(degrees) {
  return Math.PI / 2 - (degrees * Math.PI) / 180;
}

function ring(points) {
  return points.map(([px, py]) => planToWorld(px, py));
}

// Room polygons follow wall centre-lines. Shared edges belong to both
// neighbours; interiorAt() checks the smaller rooms first.
export const ROOMS = {
  // L-shaped. The long arm is the original narrow toilet. The short arm is
  // the half-height cupboard under the east end of the entrance stair,
  // against the south exterior.
  toilet: ring([
    [3828.8, 3820.8],
    [3926.6, 3820.8],
    [3926.6, 4165.6],
    [3742.2, 4165.6],
    [3742.2, 4050],
    [3828.8, 4050],
  ]),
  bath: ring([
    [3742.2, 4165.3],
    [3927.2, 4165.3],
    [3927.2, 4373.8],
    [3742.2, 4373.8],
  ]),
  kitchen: ring([
    [4020.4, 3925.9],
    [4319.9, 3925.9],
    [4319.9, 4085.4],
    [4020.4, 4085.4],
  ]),
  bedroom: ring([
    [3927.2, 4373.8],
    [3927.2, 4165.3],
    [3926.6, 4085],
    [4020.4, 4085.4],
    [4319.9, 4085.4],
    [4319.9, 4373.8],
  ]),
  living: ring([
    [3733.6, 3820.8],
    [3733.6, 3391.2],
    [4319.9, 3391.2],
    [4319.9, 3925.9],
    [4020.4, 3925.9],
    [4020.4, 4085],
    [3926.6, 4085],
    [3926.6, 3820.8],
  ]),
};

// Covered entrance in front of the main door, plus the stair footprint.
// The east cupboard is part of the toilet, not this patch. The south edge
// follows the old alcove line from the door wall toward the bath.
export const ALCOVE = ring([
  [3733.6, 3820.8],
  [3828.8, 3820.8],
  [3828.8, 4050],
  [3739.3, 4050],
]);

export const SHELL = ring([
  [3733.6, 3391.2],
  [4319.9, 3391.2],
  [4319.9, 4373.8],
  [3742.2, 4373.8],
  [3742.2, 4165.3],
  [3828.8, 4165.6],
  [3828.8, 3820.8],
  [3733.6, 3820.8],
]);

const ROOM_ORDER = ['toilet', 'bath', 'kitchen', 'bedroom', 'living'];

export function pointInPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const hit = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 0.0) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}

export function roomAt(x, z) {
  for (const name of ROOM_ORDER) {
    if (pointInPoly(x, z, ROOMS[name])) return name;
  }
  return null;
}

export function inAlcove(x, z) {
  return pointInPoly(x, z, ALCOVE);
}

// Garden bed between the garage door and the glass. The middle extends
// through the open slider so the floor does not dip on the threshold.
export function inGarden(x, z) {
  if (z < -4.7 || z > 4.7) return false;
  if (x < 9.15) return false;
  if (Math.abs(z) <= DOOR_HALF_Z + 0.05) return x <= GLASS_X + 0.06;
  return x <= GLASS_X - 0.08;
}

export function footprint() {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of SHELL) {
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minZ = Math.min(minZ, z);
    maxZ = Math.max(maxZ, z);
  }
  return { minX, maxX, minZ, maxZ, width: maxZ - minZ, depth: maxX - minX };
}

// Interior sample points from the plan, used by the layout self-check.
export const SAMPLES = {
  pole: [3922.1, 3595.4, 'living'],
  rug: [3922.8, 3601.5, 'living'],
  tv: [4295.1, 3672.4, 'living'],
  sofa: [3762.3, 3491.2, 'living'],
  dining: [4055.3, 3573.4, 'living'],
  sink: [3845.7, 3934.6, 'toilet'],
  toilet: [3878.5, 4029.7, 'toilet'],
  tub: [3807.6, 4308.8, 'bath'],
  bathToilet: [3894.6, 4341.8, 'bath'],
  bed: [4200.3, 4299.9, 'bedroom'],
  fridge: [4230.2, 3962.0, 'kitchen'],
  gardenDoor: [4029.0, 3391.2, null],
};

export function assertPlan() {
  const box = footprint();
  const width = Math.abs(box.width - 5.862);
  const depth = Math.abs(box.depth - 9.826);
  if (width > 0.02 || depth > 0.02) {
    throw new Error(`footprint ${box.width.toFixed(3)} x ${box.depth.toFixed(3)}`);
  }
  for (const [name, [px, py, room]] of Object.entries(SAMPLES)) {
    const [x, z] = planToWorld(px, py);
    const found = roomAt(x, z);
    if (room && found !== room) {
      throw new Error(`${name} expected ${room} at ${x.toFixed(2)},${z.toFixed(2)} got ${found}`);
    }
  }
  const [dx, dz] = planToWorld(4029, 3391.2);
  if (Math.abs(dx - GLASS_X) > 0.02 || Math.abs(dz) > 0.05) {
    throw new Error(`slider not on the garden axis (${dx}, ${dz})`);
  }
  if (roomAt(dx + 0.4, dz) !== 'living') throw new Error('inside the slider is not the living room');
  if (!inGarden(dx - 0.4, dz)) throw new Error('outside the slider is not the garden');
  if (roomAt(0, 0)) throw new Error('garage point fell inside the home');
  return box;
}
