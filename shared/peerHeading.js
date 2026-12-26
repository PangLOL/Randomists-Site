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
// Raise fillet to round the diamond points and the corner-button dodges.
// Insets pull the diamond in from the screen edges. Corner boxes and the
// timer keep-out stay parameters so the track can be dialled in.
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
  timerWidth: 148,
  timerHeight: 74,
  timerTop: 78,
  timerClearance: 16,
  samplesPerSide: 18,
};

function orbitBox(width, height, orbit) {
  const margin = Math.max(12, orbit.fillet * 0.45);
  const bottomClear = Math.max(
    orbit.insetBottom,
    (orbit.cornerBottomLeft?.height || 0) + margin,
    (orbit.cornerBottomRight?.height || 0) + margin,
  );
  const left = orbit.insetLeft;
  const right = Math.max(left + 8, width - orbit.insetRight);
  const top = orbit.insetTop;
  const bottom = Math.max(top + 96, height - bottomClear);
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

function cornerRects(width, height, orbit) {
  const pad = 8;
  return [
    {
      left: -pad,
      top: -pad,
      right: (orbit.cornerTopLeft?.width || 0) + pad,
      bottom: (orbit.cornerTopLeft?.height || 0) + pad,
    },
    {
      left: width - (orbit.cornerTopRight?.width || 0) - pad,
      top: -pad,
      right: width + pad,
      bottom: (orbit.cornerTopRight?.height || 0) + pad,
    },
    {
      left: -pad,
      top: height - (orbit.cornerBottomLeft?.height || 0) - pad,
      right: (orbit.cornerBottomLeft?.width || 0) + pad,
      bottom: height + pad,
    },
    {
      left: width - (orbit.cornerBottomRight?.width || 0) - pad,
      top: height - (orbit.cornerBottomRight?.height || 0) - pad,
      right: width + pad,
      bottom: height + pad,
    },
  ].filter((box) => box.right - box.left > pad * 2 && box.bottom - box.top > pad * 2);
}

function timerRect(width, orbit) {
  const timerWidth = orbit.timerWidth || 0;
  const timerHeight = orbit.timerHeight || 0;
  if (timerWidth < 8 || timerHeight < 8) return null;
  const clearance = orbit.timerClearance ?? 16;
  const left = width / 2 - timerWidth / 2 - clearance;
  return {
    left,
    right: left + timerWidth + clearance * 2,
    top: (orbit.timerTop ?? 78) - clearance,
    bottom: (orbit.timerTop ?? 78) + timerHeight + clearance,
  };
}

function insideRect(point, box) {
  return point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom;
}

function roundedRectPoint(box, radius, angle) {
  const r = Math.max(4, Math.min(radius, (box.right - box.left) / 2 - 1, (box.bottom - box.top) / 2 - 1));
  const cx = (box.left + box.right) / 2;
  const cy = (box.top + box.bottom) / 2;
  const hx = (box.right - box.left) / 2 - r;
  const hy = (box.bottom - box.top) / 2 - r;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // Map the angle onto the rounded rectangle by clamping the ray to the
  // outer rounded boundary.
  const ax = Math.abs(c);
  const ay = Math.abs(s);
  let x;
  let y;
  if (ax * hy > ay * hx) {
    x = Math.sign(c || 1) * (hx + r);
    y = Math.sign(s || 1) * Math.min(hy + r, (ay / Math.max(ax, 1e-6)) * (hx + r));
    if (Math.abs(y) > hy) {
      const cornerX = Math.sign(c || 1) * hx;
      const cornerY = Math.sign(s || 1) * hy;
      const local = Math.atan2(s, c);
      x = cornerX + Math.cos(local) * r;
      y = cornerY + Math.sin(local) * r;
    }
  } else {
    y = Math.sign(s || 1) * (hy + r);
    x = Math.sign(c || 1) * Math.min(hx + r, (ax / Math.max(ay, 1e-6)) * (hy + r));
    if (Math.abs(x) > hx) {
      const cornerX = Math.sign(c || 1) * hx;
      const cornerY = Math.sign(s || 1) * hy;
      const local = Math.atan2(s, c);
      x = cornerX + Math.cos(local) * r;
      y = cornerY + Math.sin(local) * r;
    }
  }
  return { x: cx + x, y: cy + y };
}

function angleOf(point, box) {
  return Math.atan2(point.y - (box.top + box.bottom) / 2, point.x - (box.left + box.right) / 2);
}

function unwrapDelta(from, to) {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function arcAround(box, radius, from, to, prefer) {
  const start = angleOf(from, box);
  const end = angleOf(to, box);
  const short = unwrapDelta(start, end);
  const long = short > 0 ? short - Math.PI * 2 : short + Math.PI * 2;
  const candidates = [short, long];
  let best = short;
  let bestScore = Infinity;
  for (const delta of candidates) {
    const steps = Math.max(6, Math.ceil(Math.abs(delta) * 8));
    let score = 0;
    for (let i = 1; i < steps; i += 1) {
      const point = roundedRectPoint(box, radius, start + delta * (i / steps));
      score += prefer(point);
    }
    if (score < bestScore) {
      bestScore = score;
      best = delta;
    }
  }
  const steps = Math.max(8, Math.ceil(Math.abs(best) * 10));
  const points = [];
  for (let i = 1; i < steps; i += 1) {
    points.push(roundedRectPoint(box, radius, start + best * (i / steps)));
  }
  return points;
}

function routeAround(points, box, radius, prefer) {
  if (!box || points.length < 3) return points;
  const routed = [];
  let i = 0;
  while (i < points.length) {
    const point = points[i];
    if (!insideRect(point, box)) {
      routed.push(point);
      i += 1;
      continue;
    }
    const entry = routed.length ? routed[routed.length - 1] : points[(i + points.length - 1) % points.length];
    let exitIndex = i;
    while (exitIndex < points.length && insideRect(points[exitIndex], box)) exitIndex += 1;
    const exit = exitIndex < points.length ? points[exitIndex] : points[0];
    routed.push(...arcAround(box, radius, entry, exit, prefer));
    i = exitIndex;
  }
  return routed;
}

function diamondPoints(width, height, orbit) {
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
    if (i === 0) points.push(start);
    for (let step = 1; step <= 8; step += 1) {
      points.push(quad(start, current, end, step / 8));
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
      points.push(quad(end, control, sideEnd, step / samples));
    }
  }
  return points;
}

export function compassOrbitPoints(width, height, orbit = COMPASS_ORBIT) {
  const fillet = Math.max(8, orbit.fillet);
  let points = diamondPoints(width, height, orbit);
  const timer = timerRect(width, orbit);
  if (timer) {
    const timerCenterY = (timer.top + timer.bottom) / 2;
    points = routeAround(points, timer, fillet, (point) => {
      // Prefer the arc that passes over the timer, then the nearer side.
      const over = point.y < timerCenterY ? 0 : 40;
      const side = Math.min(Math.abs(point.x - timer.left), Math.abs(point.x - timer.right));
      return over + side * 0.15 + Math.max(0, timer.top - point.y);
    });
  }
  for (const box of cornerRects(width, height, orbit)) {
    const cx = (box.left + box.right) / 2;
    const cy = (box.top + box.bottom) / 2;
    points = routeAround(points, box, fillet, (point) => {
      const outward = Math.hypot(point.x - cx, point.y - cy);
      const edge = Math.min(point.x, width - point.x, point.y, height - point.y);
      return -outward + Math.max(0, 10 - edge) * 8;
    });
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
