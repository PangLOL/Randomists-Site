// Screen pixels map to meters with a fixed scale. The camera zoom does
// not change it. 100 pixels is one meter, so a thumb only has to travel
// about 50 pixels to cross from one whole meter to the next.
export const METERS_PER_PIXEL = 0.01;

// Live drag can pass through fractions. Release snaps to a whole meter
// and never collapses the primitive.
export const MIN_LIVE_METERS = 0.01;
export const MIN_RELEASE_METERS = 1;

export const DIMENSION_AXES = [
  { key: 'width', label: 'Width', scale: 'x' },
  { key: 'length', label: 'Length', scale: 'z' },
  { key: 'height', label: 'Height', scale: 'y' },
];

export function dimensionFromScreenDelta(startMeters, deltaPx, { release = false } = {}) {
  const next = Math.round((startMeters + deltaPx * METERS_PER_PIXEL) * 10000) / 10000;
  if (release) return Math.max(MIN_RELEASE_METERS, Math.round(next));
  return Math.max(MIN_LIVE_METERS, next);
}

export function scaleWithAxis(scale, axisKey, meters) {
  const axis = DIMENSION_AXES.find((item) => item.key === axisKey);
  if (!axis) throw new Error(`Unknown dimension ${axisKey}`);
  return { x: scale.x, y: scale.y, z: scale.z, [axis.scale]: meters };
}
