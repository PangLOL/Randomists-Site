// Curbs are authored on the CAD asphalt boundary, in the GLB's own space
// (Y up). Nothing here is drawn until a start and an end are chosen.

const WELD = 0.05;

function weldKey(x, z) {
  return `${Math.round(x / WELD)},${Math.round(z / WELD)}`;
}

function outwardOf(ax, az, bx, bz, cx, cz) {
  const mx = (ax + bx) * 0.5;
  const mz = (az + bz) * 0.5;
  let nx = -(bz - az);
  let nz = bx - ax;
  const len = Math.hypot(nx, nz) || 1;
  nx /= len;
  nz /= len;
  if ((cx - mx) * nx + (cz - mz) * nz > 0) {
    nx = -nx;
    nz = -nz;
  }
  return [nx, nz];
}

// Boundary polylines of an asphalt mesh. Vertices are welded in XZ so a
// triangle soup still yields the track edge. Each point carries a unit
// outward normal in XZ, pointing off the asphalt.
export function boundaryChains(geometry) {
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  const verts = [];
  const map = new Map();
  const remap = new Map();
  const weld = (vertex) => {
    const x = position.getX(vertex);
    const y = position.getY(vertex);
    const z = position.getZ(vertex);
    const key = weldKey(x, z);
    let id = map.get(key);
    if (id === undefined) {
      id = verts.length;
      map.set(key, id);
      verts.push({ x, y, z, ox: 0, oz: 0, n: 0 });
    }
    remap.set(vertex, id);
    return id;
  };
  for (let i = 0; i < position.count; i += 1) weld(i);

  const edgeCount = new Map();
  const edgeOut = new Map();
  const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (let t = 0; t < count; t += 3) {
    const ids = [remap.get(at(t)), remap.get(at(t + 1)), remap.get(at(t + 2))];
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[2] === ids[0]) continue;
    for (let e = 0; e < 3; e += 1) {
      const a = ids[e];
      const b = ids[(e + 1) % 3];
      const c = ids[(e + 2) % 3];
      const key = edgeKey(a, b);
      edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
      if (!edgeOut.has(key)) {
        const pa = verts[a];
        const pb = verts[b];
        const pc = verts[c];
        edgeOut.set(key, outwardOf(pa.x, pa.z, pb.x, pb.z, pc.x, pc.z));
      }
    }
  }

  const adj = new Map();
  for (const [key, n] of edgeCount) {
    if (n !== 1) continue;
    const [a, b] = key.split('|').map(Number);
    const [ox, oz] = edgeOut.get(key);
    for (const id of [a, b]) {
      const vert = verts[id];
      vert.ox += ox;
      vert.oz += oz;
      vert.n += 1;
    }
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a).push(b);
    adj.get(b).push(a);
  }
  for (const vert of verts) {
    const len = Math.hypot(vert.ox, vert.oz);
    if (len > 1e-6) {
      vert.ox /= len;
      vert.oz /= len;
    }
  }

  const seen = new Set();
  const chains = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const end = [...adj.keys()].find((id) => !seen.has(id) && adj.get(id).length === 1 && componentHas(adj, start, id));
    const ordered = walk(adj, end ?? start, seen);
    if (ordered.length < 4) continue;
    const closed = adj.get(ordered[0])?.includes(ordered[ordered.length - 1]) && ordered.length > 3;
    chains.push({
      closed,
      points: ordered.map((id) => {
        const vert = verts[id];
        return { x: vert.x, y: vert.y, z: vert.z, ox: vert.ox, oz: vert.oz };
      }),
    });
  }
  chains.sort((a, b) => b.points.length - a.points.length);
  faceChainsOutward(chains, (x, z) => pointInGeometry(position, index, x, z));
  return chains;
}

function pointInTriangle(px, pz, ax, az, bx, bz, cx, cz) {
  const v0x = cx - ax;
  const v0z = cz - az;
  const v1x = bx - ax;
  const v1z = bz - az;
  const v2x = px - ax;
  const v2z = pz - az;
  const dot00 = v0x * v0x + v0z * v0z;
  const dot01 = v0x * v1x + v0z * v1z;
  const dot02 = v0x * v2x + v0z * v2z;
  const dot11 = v1x * v1x + v1z * v1z;
  const dot12 = v1x * v2x + v1z * v2z;
  const denom = dot00 * dot11 - dot01 * dot01;
  if (Math.abs(denom) < 1e-8) return false;
  const inv = 1 / denom;
  const u = (dot11 * dot02 - dot01 * dot12) * inv;
  const v = (dot00 * dot12 - dot01 * dot02) * inv;
  return u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001;
}

function pointInGeometry(position, index, x, z) {
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  for (let t = 0; t < count; t += 3) {
    const a = at(t);
    const b = at(t + 1);
    const c = at(t + 2);
    if (pointInTriangle(
      x, z,
      position.getX(a), position.getZ(a),
      position.getX(b), position.getZ(b),
      position.getX(c), position.getZ(c),
    )) return true;
  }
  return false;
}

// A sample just off each vertex must land off the asphalt. Outer edges then
// point out of the circuit, and hole edges point into the grass island.
// The stored normal does not depend on which way the curb is walked.
function faceChainsOutward(chains, insideAsphalt) {
  for (const chain of chains) {
    for (const point of chain.points) {
      if (Math.hypot(point.ox, point.oz) < 1e-6) continue;
      const sx = point.x + point.ox * 0.4;
      const sz = point.z + point.oz * 0.4;
      if (insideAsphalt(sx, sz)) {
        point.ox = -point.ox;
        point.oz = -point.oz;
      }
    }
  }
}

// Move along the outline by about `distance` metres. Positive direction
// follows the chain order. Closed outlines wrap. Open ones stop at the end.
export function stepAlong(chain, index, direction, distance = 0.55) {
  const count = chain.points.length;
  if (count < 2) return index;
  const sign = direction < 0 ? -1 : 1;
  let walked = 0;
  let current = index;
  for (let n = 0; n < count; n += 1) {
    const next = chain.closed ? (current + sign + count) % count : current + sign;
    if (!chain.closed && (next < 0 || next >= count)) return current;
    const a = chain.points[current];
    const b = chain.points[next];
    walked += Math.hypot(b.x - a.x, b.z - a.z);
    current = next;
    if (walked >= distance) return current;
  }
  return current;
}

function componentHas(adj, start, target) {
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const id = stack.pop();
    if (id === target) return true;
    for (const next of adj.get(id) || []) {
      if (!seen.has(next)) {
        seen.add(next);
        stack.push(next);
      }
    }
  }
  return false;
}

function walk(adj, start, seen) {
  const ordered = [];
  let prev = null;
  let cur = start;
  while (cur !== null && !seen.has(cur)) {
    seen.add(cur);
    ordered.push(cur);
    const nexts = (adj.get(cur) || []).filter((id) => id !== prev && !seen.has(id));
    prev = cur;
    cur = nexts[0] ?? null;
  }
  return ordered;
}

export function snapToChain(chain, x, z) {
  let best = 0;
  let bestDist = Infinity;
  chain.points.forEach((point, index) => {
    const dist = Math.hypot(point.x - x, point.z - z);
    if (dist < bestDist) {
      bestDist = dist;
      best = index;
    }
  });
  const point = chain.points[best];
  return { index: best, x: point.x, y: point.y, z: point.z, dist: bestDist };
}

export function snapToChains(chains, x, z) {
  let best = null;
  chains.forEach((chain, chainIndex) => {
    const hit = snapToChain(chain, x, z);
    if (!best || hit.dist < best.dist) best = { ...hit, chainIndex };
  });
  return best;
}

function spanLength(points) {
  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z);
  }
  return length;
}

// The edge path from start index to end index. `long` takes the long way
// around a closed outline; otherwise the shorter way.
export function pathBetween(chain, startIndex, endIndex, long = false) {
  const { points, closed } = chain;
  if (!closed) {
    const lo = Math.min(startIndex, endIndex);
    const hi = Math.max(startIndex, endIndex);
    const slice = points.slice(lo, hi + 1);
    return startIndex <= endIndex ? slice : [...slice].reverse();
  }
  const count = points.length;
  const forward = [];
  for (let i = 0; i < count; i += 1) {
    const index = (startIndex + i) % count;
    forward.push(points[index]);
    if (index === endIndex && i > 0) break;
  }
  if (startIndex === endIndex) return forward;
  const backward = [];
  for (let i = 0; i < count; i += 1) {
    const index = (startIndex - i + count) % count;
    backward.push(points[index]);
    if (index === endIndex && i > 0) break;
  }
  const useLong = long ? spanLength(forward) < spanLength(backward) : spanLength(forward) > spanLength(backward);
  return useLong ? backward : forward;
}

function offsetPath(points, distance) {
  return points.map((point) => ({
    x: point.x + point.ox * distance,
    y: point.y,
    z: point.z + point.oz * distance,
    ox: point.ox,
    oz: point.oz,
  }));
}

function pushQuad(target, a, b, c, d, y) {
  // Two triangles, a thin lift so the block sits on the asphalt.
  const lift = 0.04;
  target.push(
    a.x, y + lift, a.z,
    b.x, y + lift, b.z,
    c.x, y + lift, c.z,
    a.x, y + lift, a.z,
    c.x, y + lift, c.z,
    d.x, y + lift, d.z,
  );
}

// Solid alternating blocks along an offset of the edge. The inner edge of
// each block lies on the asphalt boundary, so the curb sits outside the
// driving surface. A chicane is a second solid band further outside, in
// one of the two curb colours.
export function buildCurbBlocks(points, options) {
  const thickness = Math.max(0.05, options.thickness);
  const span = Math.max(0.05, options.span);
  const center = offsetPath(points, thickness * 0.5);
  const blocks = { a: [], b: [] };
  let cursor = 0;
  let colour = 0;
  let walked = 0;
  for (let i = 1; i < center.length; i += 1) {
    let ax = center[i - 1].x;
    let az = center[i - 1].z;
    const bx = center[i].x;
    const bz = center[i].z;
    let remain = Math.hypot(bx - ax, bz - az);
    if (remain < 1e-4) continue;
    const ox = center[i].ox;
    const oz = center[i].oz;
    while (remain > 1e-4) {
      const room = span - walked;
      const step = Math.min(room, remain);
      const t = step / Math.hypot(bx - ax, bz - az);
      const nx = ax + (bx - ax) * t;
      const nz = az + (bz - az) * t;
      const half = thickness * 0.5;
      const y = center[i].y;
      pushQuad(
        colour % 2 === 0 ? blocks.a : blocks.b,
        { x: ax - ox * half, z: az - oz * half },
        { x: ax + ox * half, z: az + oz * half },
        { x: nx + ox * half, z: nz + oz * half },
        { x: nx - ox * half, z: nz - oz * half },
        y,
      );
      walked += step;
      remain -= step;
      ax = nx;
      az = nz;
      cursor += step;
      if (walked >= span - 1e-4) {
        walked = 0;
        colour += 1;
      }
    }
  }

  const chicane = [];
  if (options.chicane) {
    const outer = offsetPath(points, thickness * 1.5);
    for (let i = 1; i < outer.length; i += 1) {
      const a = outer[i - 1];
      const b = outer[i];
      const half = thickness * 0.5;
      pushQuad(
        chicane,
        { x: a.x - a.ox * half, z: a.z - a.oz * half },
        { x: a.x + a.ox * half, z: a.z + a.oz * half },
        { x: b.x + b.ox * half, z: b.z + b.oz * half },
        { x: b.x - b.ox * half, z: b.z - b.oz * half },
        b.y,
      );
    }
  }
  return { blocks, chicane, length: cursor };
}
