import { PLAN_MIN_X, PLAN_MIN_Y, planToWorld } from './homePlan.js';

// 10 cm lattice locked to the glazed living-room corner. planToWorld already
// applies the vertical flip and the turn that puts that glass wall on the
// west side of the house, so the lattice sits on the same walls as the mesh.
export const GRID_SIZE = 0.1;

const [originX, originZ] = planToWorld(PLAN_MIN_X, PLAN_MIN_Y);
export const GRID_ORIGIN = [originX, 0, originZ];

// Just above the house floor sheet (FLOOR_Y is 0.045).
export const PROP_FLOOR_Y = 0.05;

export function snapToGrid(x, z, origin = GRID_ORIGIN, size = GRID_SIZE) {
  return [
    origin[0] + Math.round((x - origin[0]) / size) * size,
    origin[2] + Math.round((z - origin[2]) / size) * size,
  ];
}

// 15° steps. Yaw only; the gizmo does not tilt props off the floor.
export function snapAngle(radians, step = Math.PI / 12) {
  return Math.round(radians / step) * step;
}
