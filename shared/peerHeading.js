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
  fillet: 64,
  insetTop: 16,
  insetRight: 20,
  insetBottom: 20,
  insetLeft: 20,
  // Centre strip reserved for the bottom driving controls. Side widgets are
  // taller than this strip, so the diamond dodges those boxes locally
  // instead of lifting the whole track above them.
  bottomBand: 132,
  cornerTopLeft: { width: 78, height: 78 },
  cornerTopRight: { width: 24, height: 24 },
  cornerBottomLeft: { width: 168, height: 186 },
  cornerBottomRight: { width: 188, height: 224 },
  timerWidth: 148,
  timerHeight: 74,
  timerTop: 78,
  timerClearance: 16,
  samplesPerSide: 18,
  // Landscape only. The lower curve drops toward this inset so teammate
  // icons can travel closer to the bottom edge. Portrait ignores it.
  landscapeBottomInset: 20,
  landscapeClearance: 16,
};

function orbitBox(width, height, orbit) {
  const left = orbit.insetLeft;
  const right = Math.max(left + 8, width - orbit.insetRight);
  const top = orbit.insetTop;
  const bottomBand = Math.max(orbit.insetBottom, orbit.bottomBand || 0);
  const bottom = Math.max(top + 96, height - bottomBand);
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

function unionCornerBoxes(boxes, width, gap = 22) {
  const next = boxes.map((box) => ({ ...box }));
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < next.length; i += 1) {
      for (let j = i + 1; j < next.length; j += 1) {
        const a = next[i];
        const b = next[j];
        const sideA = (a.left + a.right) / 2 < width / 2;
        const sideB = (b.left + b.right) / 2 < width / 2;
        if (sideA !== sideB) continue;
        const apart = a.right + gap < b.left || b.right + gap < a.left
          || a.bottom + gap < b.top || b.bottom + gap < a.top;
        if (apart) continue;
        next[i] = {
          left: Math.min(a.left, b.left),
          top: Math.min(a.top, b.top),
          right: Math.max(a.right, b.right),
          bottom: Math.max(a.bottom, b.bottom),
        };
        next.splice(j, 1);
        merged = true;
        break;
      }
      if (merged) break;
    }
  }
  return next;
}

function cornerRects(width, height, orbit) {
  const pad = 8;
  if (Array.isArray(orbit.obstacles) && orbit.obstacles.length) {
    return unionCornerBoxes(
      orbit.obstacles
        .map((box) => ({
          left: box.left - pad,
          top: box.top - pad,
          right: box.right + pad,
          bottom: box.bottom + pad,
        }))
        .filter((box) => box.right - box.left > pad * 2 && box.bottom - box.top > pad * 2),
      width,
    );
  }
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

// A narrow portrait gap between the bottom buttons turns the diamond tip
// into a spike. Lift the bottom of the track above those buttons instead.
function withRoomForBottomTip(width, height, orbit) {
  const boxes = cornerRects(width, height, orbit).filter((box) => box.top > height * 0.42);
  const left = boxes.filter((box) => (box.left + box.right) / 2 < width / 2);
  const right = boxes.filter((box) => (box.left + box.right) / 2 >= width / 2);
  if (!left.length || !right.length) return orbit;
  const gap = Math.min(...right.map((box) => box.left)) - Math.max(...left.map((box) => box.right));
  const need = Math.max(56, (orbit.fillet || 64) * 1.7);
  if (gap >= need) return orbit;
  const top = Math.min(...boxes.map((box) => box.top));
  const lift = height - top + (orbit.insetBottom || 20);
  return { ...orbit, bottomBand: Math.max(orbit.bottomBand || 0, lift) };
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

function interiorAngle(prev, current, next) {
  const ax = prev.x - current.x;
  const ay = prev.y - current.y;
  const bx = next.x - current.x;
  const by = next.y - current.y;
  const la = Math.hypot(ax, ay) || 1;
  const lb = Math.hypot(bx, by) || 1;
  const dot = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
  return Math.acos(dot);
}

// Cut far enough back that an acute tip still turns with the requested radius.
function cornerCut(prev, current, next, radius) {
  const angle = interiorAngle(prev, current, next);
  const inLen = Math.hypot(current.x - prev.x, current.y - prev.y) || 1;
  const outLen = Math.hypot(next.x - current.x, next.y - current.y) || 1;
  const half = Math.max(0.2, Math.min(1.35, angle / 2));
  const desired = radius / Math.tan(half);
  // An obtuse diamond tip needs a longer cut before the arc reads as round.
  // The depth target stays tied to fillet so the track can still be dialled in.
  const depthTarget = Math.max(11, radius * 0.2);
  const depthPerCut = Math.max(0.08, (1 - Math.sin(half)) / Math.max(0.2, Math.cos(half)));
  const depthCut = depthTarget / depthPerCut;
  return Math.min(Math.max(desired, depthCut), desired * 1.7, inLen * 0.28, outLen * 0.28);
}

function filletArc(prev, current, next, radius, steps = 8) {
  const angle = interiorAngle(prev, current, next);
  const inLen = Math.hypot(current.x - prev.x, current.y - prev.y) || 1;
  const outLen = Math.hypot(next.x - current.x, next.y - current.y) || 1;
  if (angle < 0.2 || angle > Math.PI - 0.04 || inLen < 0.4 || outLen < 0.4) return [current];
  const cut = cornerCut(prev, current, next, radius);
  const start = lerp(current, prev, cut / inLen);
  const end = lerp(current, next, cut / outLen);
  const achieved = Math.max(4, cut * Math.tan(angle / 2));
  let bx = (prev.x - current.x) / inLen + (next.x - current.x) / outLen;
  let by = (prev.y - current.y) / inLen + (next.y - current.y) / outLen;
  const bl = Math.hypot(bx, by) || 1;
  bx /= bl;
  by /= bl;
  const centerDist = achieved / Math.sin(angle / 2);
  const center = { x: current.x + bx * centerDist, y: current.y + by * centerDist };
  const a0 = Math.atan2(start.y - center.y, start.x - center.x);
  const a1 = Math.atan2(end.y - center.y, end.x - center.x);
  let delta = a1 - a0;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const points = [];
  for (let step = 0; step <= steps; step += 1) {
    const angleAt = a0 + delta * (step / steps);
    points.push({
      x: center.x + Math.cos(angleAt) * achieved,
      y: center.y + Math.sin(angleAt) * achieved,
    });
  }
  return points;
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
  const fillet = Math.max(8, orbit.fillet);
  const samples = Math.max(6, orbit.samplesPerSide);
  const cuts = vertices.map((current, i) => cornerCut(
    vertices[(i + 3) % 4],
    current,
    vertices[(i + 1) % 4],
    fillet,
  ));
  for (let i = 0; i < 4; i += 1) {
    const prev = vertices[(i + 3) % 4];
    const current = vertices[i];
    const next = vertices[(i + 1) % 4];
    const arc = filletArc(prev, current, next, fillet, 10);
    if (i === 0) points.push(arc[0]);
    points.push(...arc.slice(1));
    const outLen = Math.hypot(next.x - current.x, next.y - current.y) || 1;
    const end = arc[arc.length - 1];
    const sideEnd = lerp(next, current, cuts[(i + 1) % 4] / outLen);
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

function cubic(a, c1, c2, b, t) {
  const u = 1 - t;
  return {
    x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
    y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
  };
}

function pathHits(points, box) {
  return Boolean(box) && points.some((point) => insideRect(point, box));
}

// Replace the diamond top with one smooth arch that passes over the timer.
// Tracing the timer box itself leaves waves and corners.
function archOverTimer(points, timer, topY, fillet) {
  if (!pathHits(points, timer) || points.length < 8) return points;
  const peakY = Math.max(8, Math.min(topY, timer.top - Math.max(10, fillet * 0.35)));
  const peak = { x: (timer.left + timer.right) / 2, y: peakY };
  // Join the arch at the diamond's side tips so the top stays a wide
  // bulge over the timer instead of pinching in beside it.
  const crest = Math.max(16, fillet * 0.42);
  let left = 0;
  let right = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (points[i].x < points[left].x) left = i;
    if (points[i].x > points[right].x) right = i;
  }
  if (left < 0 || right < 0 || left === right) return points;
  const from = points[left];
  const to = points[right];
  const arch = [];
  const leftCrest = { x: peak.x - crest, y: peak.y };
  const rightCrest = { x: peak.x + crest, y: peak.y };
  const leftCtrl1 = { x: from.x, y: peak.y };
  const leftCtrl2 = { x: leftCrest.x - crest * 0.35, y: peak.y };
  const rightCtrl1 = { x: rightCrest.x + crest * 0.35, y: peak.y };
  const rightCtrl2 = { x: to.x, y: peak.y };
  for (let step = 1; step <= 12; step += 1) arch.push(cubic(from, leftCtrl1, leftCtrl2, leftCrest, step / 12));
  for (let step = 1; step <= 8; step += 1) arch.push(lerp(leftCrest, rightCrest, step / 8));
  for (let step = 1; step <= 12; step += 1) arch.push(cubic(rightCrest, rightCtrl1, rightCtrl2, to, step / 12));

  const walk = (fromIndex, toIndex, dir) => {
    const out = [];
    let i = fromIndex;
    while (true) {
      out.push(points[i]);
      if (i === toIndex) break;
      i = (i + dir + points.length) % points.length;
    }
    return out;
  };
  const forward = walk(left, right, 1);
  const backward = walk(left, right, -1);
  const forwardBottom = Math.max(...forward.map((point) => point.y));
  const backwardBottom = Math.max(...backward.map((point) => point.y));
  // Shoulders sit beside the timer, so the lower walk is the long way around
  // the bottom and still reaches the side tips.
  const bottom = forwardBottom >= backwardBottom ? forward : backward;
  return [...bottom, ...arch.slice().reverse()];
}

function distOutside(point, box) {
  const dx = point.x < box.left ? box.left - point.x : point.x > box.right ? point.x - box.right : 0;
  const dy = point.y < box.top ? box.top - point.y : point.y > box.bottom ? point.y - box.bottom : 0;
  if (dx === 0 && dy === 0) {
    return -Math.min(point.x - box.left, box.right - point.x, point.y - box.top, box.bottom - point.y);
  }
  return Math.hypot(dx, dy);
}

function tangentAt(points, index) {
  const prev = points[(index + points.length - 1) % points.length];
  const next = points[(index + 1) % points.length];
  const x = next.x - prev.x;
  const y = next.y - prev.y;
  const len = Math.hypot(x, y) || 1;
  return { x: x / len, y: y / len };
}

function maxTurn(points) {
  let max = 0;
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    if (Math.hypot(current.x - prev.x, current.y - prev.y) < 0.5) continue;
    if (Math.hypot(next.x - current.x, next.y - current.y) < 0.5) continue;
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    if (turn > max) max = turn;
  }
  return max;
}

function curveClearance(point, box) {
  return distOutside(point, box);
}

// Rebuild the diamond tip as one tangent-matched bulge that stays outside
// the corner button. Tracing the button edge leaves a sharp notch.
function bulgeAroundBox(points, box, width, height, fillet) {
  if (!pathHits(points, box) || points.length < 12) return points;
  const right = (box.left + box.right) / 2 > width / 2;
  let tip = 0;
  for (let i = 1; i < points.length; i += 1) {
    if (right ? points[i].x > points[tip].x : points[i].x < points[tip].x) tip = i;
  }
  const reach = Math.max(8, Math.round(points.length * 0.16));
  let start = tip;
  let end = tip;
  for (let step = 0; step < reach; step += 1) {
    start = (start + points.length - 1) % points.length;
    end = (end + 1) % points.length;
  }
  // Keep walking the exit until the original path is clear of the button.
  let guard = 0;
  while (guard < points.length && (insideRect(points[end], box) || curveClearance(points[end], box) < fillet * 0.35)) {
    end = (end + 1) % points.length;
    guard += 1;
  }
  if (start === end) return points;

  const entry = points[start];
  const exit = points[end];
  const tin = tangentAt(points, start);
  const tipPoint = points[tip];
  const dir = right ? 1 : -1;
  let best = null;
  // Slide the diamond tip inward and up only as far as needed to clear the
  // button, keeping a downward tangent so the tip stays round.
  for (let inset = 0; inset <= 96; inset += 8) {
    for (const rise of [0, 10, 20]) {
      const crest = {
        x: tipPoint.x - dir * inset,
        y: tipPoint.y - rise,
      };
      if (curveClearance(crest, box) < 8) continue;
      for (const up of [fillet * 0.4, fillet * 0.7]) {
        for (const down of [fillet * 0.28, fillet * 0.5]) {
          for (const out of [fillet * 0.55, fillet, fillet * 1.35]) {
            const clearX = right ? box.left - out : box.right + out;
            const c1 = {
              x: entry.x + tin.x * Math.max(48, Math.abs(crest.x - entry.x) * 0.45),
              y: Math.min(crest.y - 8, entry.y + tin.y * 36),
            };
            const c2 = { x: crest.x, y: crest.y - up };
            const c3 = { x: crest.x - dir * 8, y: crest.y + down };
            const c4 = {
              x: clearX,
              y: Math.min(exit.y - 8, Math.max(box.top + 12, crest.y + down + 16)),
            };
            const arc = [];
            let hits = 0;
            let clear = Infinity;
            let bulge = right ? -Infinity : Infinity;
            for (let step = 1; step <= 16; step += 1) {
              const point = step === 16 ? crest : cubic(entry, c1, c2, crest, step / 16);
              const gap = curveClearance(point, box);
              if (gap < 6) hits += 1;
              clear = Math.min(clear, gap);
              bulge = right ? Math.max(bulge, point.x) : Math.min(bulge, point.x);
              if (step < 16) arc.push(point);
            }
            arc.push(crest);
            for (let step = 1; step < 18; step += 1) {
              const point = cubic(crest, c3, c4, exit, step / 18);
              const gap = curveClearance(point, box);
              if (gap < 6) hits += 1;
              clear = Math.min(clear, gap);
              bulge = right ? Math.max(bulge, point.x) : Math.min(bulge, point.x);
              arc.push(point);
            }
            if (hits) continue;
            const candidate = spliceArc(points, start, end, arc);
            const sharp = maxTurn(candidate);
            if (sharp > 0.68) continue;
            const score = (right ? bulge : -bulge) - sharp * 24 + Math.min(clear, 16);
            if (!best || score > best.score) best = { score, points: candidate };
          }
        }
      }
    }
  }
  return best ? best.points : points;
}

function spliceArc(points, start, end, arc) {
  if (start < end) return [...points.slice(0, start + 1), ...arc, ...points.slice(end)];
  // The replaced span wraps past the end of the list.
  return [...arc, ...points.slice(end, start + 1)];
}

function dodgeCorners(points, width, height, orbit, fillet) {
  let next = points;
  for (const box of cornerRects(width, height, orbit)) {
    next = bulgeAroundBox(next, box, width, height, fillet);
  }
  return next;
}

export function compassOrbitPoints(width, height, orbit = COMPASS_ORBIT) {
  // A short stage cannot take the full fillet without collapsing the diamond
  // into the timer or the corner buttons. The fillet parameter still sets
  // the radius wherever the stage has room for it.
  const fitted = withRoomForBottomTip(width, height, orbit);
  const box = orbitBox(width, height, fitted);
  const span = Math.min(box.right - box.left, box.bottom - box.top);
  const fillet = Math.max(8, Math.min(fitted.fillet, Math.min(width, height) * 0.16, span * 0.16));
  const shaped = { ...fitted, fillet };
  let points = diamondPoints(width, height, shaped);
  const timer = timerRect(width, fitted);
  if (timer && pathHits(points, timer)) {
    points = archOverTimer(points, timer, fitted.insetTop ?? 16, fillet);
  } else if (timer) {
    const timerCenterY = (timer.top + timer.bottom) / 2;
    points = routeAround(points, timer, fillet, (point) => {
      const over = point.y < timerCenterY ? 0 : 40;
      const side = Math.min(Math.abs(point.x - timer.left), Math.abs(point.x - timer.right));
      return over + side * 0.15 + Math.max(0, timer.top - point.y);
    });
  }
  points = dodgeCorners(points, width, height, fitted, fillet);
  points = dropHairpins(points);
  points = dropDuplicatePoints(smoothCorners(points, fillet));
  return lowerLandscapeBottom(points, width, height, fitted);
}

// Stretch only the lower half of a landscape orbit toward the bottom edge.
// The top arch and the side tips stay put. Portrait never sets this flag.
function lowerLandscapeBottom(points, width, height, orbit) {
  if (!orbit.lowerLandscape || points.length < 8) return points;
  const inset = orbit.landscapeBottomInset ?? orbit.insetBottom ?? 20;
  const clearance = orbit.landscapeClearance ?? 16;
  // Clear the real controls. The padded corner union is only for dodging,
  // and it joins the speedometer to the steering slider.
  const boxes = Array.isArray(orbit.obstacles) && orbit.obstacles.length
    ? orbit.obstacles
    : cornerRects(width, height, orbit);
  let maxY = 0;
  let minY = Infinity;
  for (const point of points) {
    maxY = Math.max(maxY, point.y);
    minY = Math.min(minY, point.y);
  }
  const target = height - inset;
  if (maxY >= target - 1) return points;
  const mid = (minY + maxY) / 2;
  const room = target - maxY;
  const build = (scale) => points.map((point) => {
    if (point.y <= mid) return point;
    const t = (point.y - mid) / Math.max(1, maxY - mid);
    const ease = t * t * (3 - 2 * t);
    return { x: point.x, y: point.y + room * ease * scale };
  });
  let scale = 1;
  for (let step = 0; step < 14; step += 1) {
    const trial = build(scale);
    const clear = trial.every((point) => (
      point.y <= height - Math.min(8, inset)
      && boxes.every((box) => distOutside(point, box) >= clearance)
    ));
    if (clear && maxTurn(trial) < 0.68) return trial;
    scale *= 0.84;
  }
  return points;
}

function dropHairpins(points) {
  if (points.length < 4) return points;
  const kept = [];
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    const short = Math.hypot(current.x - prev.x, current.y - prev.y) < 5
      || Math.hypot(next.x - current.x, next.y - current.y) < 5;
    if (turn > 0.85 && short) continue;
    kept.push(current);
  }
  return kept.length >= 4 ? kept : points;
}

function dropDuplicatePoints(points) {
  const kept = [];
  for (const point of points) {
    const prev = kept[kept.length - 1];
    if (prev && Math.hypot(point.x - prev.x, point.y - prev.y) < 0.4) continue;
    kept.push(point);
  }
  if (kept.length > 2) {
    const first = kept[0];
    const last = kept[kept.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < 0.4) kept.pop();
  }
  return kept;
}

function smoothCorners(points, fillet) {
  if (points.length < 4) return points;
  const smoothed = [];
  const radius = Math.max(10, fillet);
  for (let i = 0; i < points.length; i += 1) {
    const prev = points[(i + points.length - 1) % points.length];
    const current = points[i];
    const next = points[(i + 1) % points.length];
    const a1 = Math.atan2(current.y - prev.y, current.x - prev.x);
    const a2 = Math.atan2(next.y - current.y, next.x - current.x);
    let turn = Math.abs(a2 - a1);
    if (turn > Math.PI) turn = Math.PI * 2 - turn;
    if (turn < 0.38) {
      smoothed.push(current);
      continue;
    }
    smoothed.push(...filletArc(prev, current, next, radius, 7));
  }
  return smoothed;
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
