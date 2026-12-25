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

// Tunable teammate orbit. Raise bulge to bow the diamond sides outward.
// Raise fillet to round the top, right, bottom, and left points.
// Insets and corner boxes keep the path inside the corner HUD buttons.
export const COMPASS_ORBIT = {
  bulge: 0.34,
  fillet: 28,
  insetTop: 16,
  insetRight: 20,
  insetBottom: 20,
  insetLeft: 20,
  cornerTopLeft: { width: 78, height: 78 },
  cornerTopRight: { width: 24, height: 24 },
  cornerBottomLeft: { width: 168, height: 176 },
  cornerBottomRight: { width: 188, height: 208 },
  samplesPerSide: 18,
};

function orbitBox(width, height, orbit) {
  const left = orbit.insetLeft;
  const right = Math.max(left + 8, width - orbit.insetRight);
  const top = orbit.insetTop;
  const bottom = Math.max(top + 8, height - orbit.insetBottom);
  return {
    left,
    right,
    top,
    bottom,
    cx: (left + right) / 2,
    cy: (top + bottom) / 2,
  };
}

function lerp(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function quad(a, control, b, t) {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * control.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * control.y + t * t * b.y,
  };
}

function clearCorner(point, width, height, orbit) {
  const boxes = [
    { x: 0, y: 0, w: orbit.cornerTopLeft.width, h: orbit.cornerTopLeft.height, ix: 1, iy: 1 },
    { x: width - orbit.cornerTopRight.width, y: 0, w: orbit.cornerTopRight.width, h: orbit.cornerTopRight.height, ix: -1, iy: 1 },
    { x: 0, y: height - orbit.cornerBottomLeft.height, w: orbit.cornerBottomLeft.width, h: orbit.cornerBottomLeft.height, ix: 1, iy: -1 },
    {
      x: width - orbit.cornerBottomRight.width,
      y: height - orbit.cornerBottomRight.height,
      w: orbit.cornerBottomRight.width,
      h: orbit.cornerBottomRight.height,
      ix: -1,
      iy: -1,
    },
  ];
  let next = { ...point };
  for (const box of boxes) {
    if (next.x < box.x || next.x > box.x + box.w || next.y < box.y || next.y > box.y + box.h) continue;
    const innerX = box.ix > 0 ? box.x + box.w + 8 : box.x - 8;
    const innerY = box.iy > 0 ? box.y + box.h + 8 : box.y - 8;
    next = {
      x: box.ix > 0 ? Math.max(next.x, innerX) : Math.min(next.x, innerX),
      y: box.iy > 0 ? Math.max(next.y, innerY) : Math.min(next.y, innerY),
    };
  }
  return next;
}

export function compassOrbitPoints(width, height, orbit = COMPASS_ORBIT) {
  const box = orbitBox(width, height, orbit);
  const center = { x: box.cx, y: box.cy };
  const vertices = [
    { x: box.cx, y: box.top },
    { x: box.right, y: box.cy },
    { x: box.cx, y: box.bottom },
    { x: box.left, y: box.cy },
  ];
  const points = [];
  const fillet = Math.max(0, orbit.fillet);
  const samples = Math.max(6, orbit.samplesPerSide);
  for (let i = 0; i < 4; i += 1) {
    const prev = vertices[(i + 3) % 4];
    const current = vertices[i];
    const next = vertices[(i + 1) % 4];
    const inLen = Math.hypot(current.x - prev.x, current.y - prev.y) || 1;
    const outLen = Math.hypot(next.x - current.x, next.y - current.y) || 1;
    const cutIn = Math.min(fillet, inLen * 0.42);
    const cutOut = Math.min(fillet, outLen * 0.42);
    const start = lerp(current, prev, cutIn / inLen);
    const end = lerp(current, next, cutOut / outLen);
    if (i === 0) points.push(clearCorner(start, width, height, orbit));
    for (let step = 1; step <= 6; step += 1) {
      points.push(clearCorner(quad(start, current, end, step / 6), width, height, orbit));
    }
    const after = vertices[(i + 1) % 4];
    const nextCut = Math.min(fillet, outLen * 0.42);
    const sideEnd = lerp(after, current, nextCut / outLen);
    const mid = lerp(end, sideEnd, 0.5);
    const control = {
      x: mid.x + (mid.x - center.x) * orbit.bulge,
      y: mid.y + (mid.y - center.y) * orbit.bulge,
    };
    for (let step = 1; step <= samples; step += 1) {
      points.push(clearCorner(quad(end, control, sideEnd, step / samples), width, height, orbit));
    }
  }
  return points;
}

function raySegment(origin, dir, a, b) {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const det = dir.x * vy - dir.y * vx;
  if (Math.abs(det) < 1e-8) return null;
  const wx = a.x - origin.x;
  const wy = a.y - origin.y;
  const t = (wx * vy - wy * vx) / det;
  const u = (wx * dir.y - wy * dir.x) / det;
  if (t < 0 || u < 0 || u > 1) return null;
  return t;
}

// Place a heading on the bulging diamond orbit. 0 is the top point.
export function headingOnOrbit(relative, width, height, orbit = COMPASS_ORBIT) {
  const points = compassOrbitPoints(width, height, orbit);
  const box = orbitBox(width, height, orbit);
  const origin = { x: box.cx, y: box.cy };
  const dir = { x: Math.sin(relative), y: -Math.cos(relative) };
  let best = Infinity;
  let hit = points[0];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const t = raySegment(origin, dir, a, b);
    if (t == null || t >= best) continue;
    best = t;
    hit = { x: origin.x + dir.x * t, y: origin.y + dir.y * t };
  }
  return hit;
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
