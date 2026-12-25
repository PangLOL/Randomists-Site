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

// Place a heading on the viewport rectangle. 0 is the top-edge centre.
export function headingOnScreenEdge(relative, width, height, inset = 18) {
  const left = inset;
  const right = Math.max(inset, width - inset);
  const top = inset;
  const bottom = Math.max(inset, height - inset);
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
