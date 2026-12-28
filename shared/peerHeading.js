// Direction of another player relative to the viewing angle.
// 0 is straight ahead, positive is to the right, in radians.

export function peerRelativeHeading({ fromX, fromZ, toX, toZ, viewYaw }) {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  if (Math.hypot(dx, dz) < 1e-4) return 0;
  const worldYaw = Math.atan2(-dx, -dz);
  let delta = viewYaw - worldYaw;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

export function headingOffset(relative, radius) {
  return {
    x: Math.sin(relative) * radius,
    y: -Math.cos(relative) * radius,
  };
}

// Teammate icons travel a rectangle inset from each visible screen edge.
// Left and right use a fraction of the stage width. Top and bottom use a
// fraction of the stage height, including the rotated portrait drive hold.
export const TEAMMATE_EDGE_INSET = 0.05;

// Place a heading on the inset screen rectangle. 0 is the top-edge centre.
export function headingOnScreenEdge(relative, width, height, inset = TEAMMATE_EDGE_INSET) {
  const insetX = width * inset;
  const insetY = height * inset;
  const left = insetX;
  const right = Math.max(insetX, width - insetX);
  const top = insetY;
  const bottom = Math.max(insetY, height - insetY);
  const cx = width / 2;
  const cy = height / 2;
  const dx = Math.sin(relative);
  const dy = -Math.cos(relative);
  const tx = dx > 0 ? (right - cx) / dx : dx < 0 ? (left - cx) / dx : Infinity;
  const ty = dy > 0 ? (bottom - cy) / dy : dy < 0 ? (top - cy) / dy : Infinity;
  const t = Math.min(tx, ty);
  return {
    x: cx + dx * t,
    y: cy + dy * t,
  };
}
