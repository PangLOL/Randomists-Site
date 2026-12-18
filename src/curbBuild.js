import * as THREE from 'three';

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

// Boundary polylines of an asphalt mesh. A small clean mesh keeps its
// triangle edges. A large CAD mesh is contoured on a grid so curves are
// not replaced by long chords that cut across the track.
// Curb edges taken from the grass-mesh boundary where it meets the asphalt.
// Those edges include the straights the asphalt grid contour was skipping.
export function trackEdgesFromGrass(grassGeometries, asphaltGeometry, moreAsphalt = [], blockers = []) {
  const asphaltGeometries = [asphaltGeometry, ...moreAsphalt].filter(Boolean);
  const chains = [];
  for (const geometry of grassGeometries) {
    for (const chain of edgeChains(geometry)) {
      for (const run of splitNearAsphalt(chain, asphaltGeometry, 0.8)) {
        if (run.length < 2) continue;
        const length = spanLength(run);
        if (length < 4) continue;
        const points = resampleOpen(run, 0.75);
        applyTangentNormals(points, false);
        chains.push({ closed: false, points });
      }
    }
  }
  if (asphaltGeometry) {
    faceChainsOutward(chains, (x, z) => pointInGeometry(
      asphaltGeometry.attributes.position,
      asphaltGeometry.index,
      x,
      z,
    ));
  }
  chains.sort((a, b) => spanLength(b.points) - spanLength(a.points));
  for (const chain of infieldEdges(asphaltGeometries, chains)) chains.push(chain);
  for (const chain of chains) chain.points = dropRetrace(chain.points);
  const field = grassShores(grassGeometries, asphaltGeometries, blockers);
  const shores = keepTrackShores(chains, field, blockers);
  return joinOpenEnds(shores, asphaltGeometries).filter((chain) => chain.points.length >= 4);
}

// Some edges run out along a straight and immediately back over the same
// line before continuing around a curve. Two marks a few metres apart on
// that curve then follow the out-and-back instead of the curve. Drop the
// outbound half when the return lies on top of it. A real hairpin bulges
// away from itself and is kept.
function dropRetrace(points) {
  if (points.length < 30) return points;
  const near = (a, b, limit) => Math.hypot(a.x - b.x, a.z - b.z) < limit;
  const keep = points.map(() => true);
  for (let i = 0; i < points.length; i += 2) {
    for (let j = 0; j < i - 24; j += 2) {
      if (!near(points[i], points[j], 6)) continue;
      const mid = Math.floor((j + i) / 2);
      let close = 0;
      let samples = 0;
      for (let k = j; k < mid; k += 2) {
        samples += 1;
        for (let m = mid; m <= i; m += 2) {
          if (near(points[k], points[m], 5)) {
            close += 1;
            break;
          }
        }
      }
      if (!samples || close / samples < 0.55) continue;
      let start = j;
      while (start > 0) {
        let shadowed = false;
        for (let m = mid; m <= i; m += 2) {
          if (near(points[start - 1], points[m], 6)) {
            shadowed = true;
            break;
          }
        }
        if (!shadowed) break;
        start -= 1;
      }
      for (let k = start; k < i; k += 1) keep[k] = false;
      break;
    }
  }
  return points.filter((_, index) => keep[index]);
}

const SHORE_CELL = 0.5;

// The outline of each visible grass patch where that patch touches the
// asphalt. A rounded end and a corner stay on the same chain as the sides,
// because they are the same patch boundary. Building footprints are not grass.
function grassShores(grassGeometries, asphaltGeometries, blockers) {
  const triangles = [];
  const add = (geometries, kind) => {
    for (const geometry of geometries) {
      if (!geometry?.attributes?.position) continue;
      const position = geometry.attributes.position;
      const index = geometry.index;
      const count = index ? index.count : position.count;
      const at = (i) => (index ? index.getX(i) : i);
      for (let t = 0; t < count; t += 3) {
        const a = at(t);
        const b = at(t + 1);
        const c = at(t + 2);
        triangles.push({
          kind,
          ax: position.getX(a), az: position.getZ(a),
          bx: position.getX(b), bz: position.getZ(b),
          cx: position.getX(c), cz: position.getZ(c),
        });
      }
    }
  };
  add(grassGeometries, 1);
  add(asphaltGeometries, 2);
  add(blockers, 4);
  if (!triangles.length) return { shores: [], nearTrack: () => true };
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const tri of triangles) {
    minX = Math.min(minX, tri.ax, tri.bx, tri.cx);
    maxX = Math.max(maxX, tri.ax, tri.bx, tri.cx);
    minZ = Math.min(minZ, tri.az, tri.bz, tri.cz);
    maxZ = Math.max(maxZ, tri.az, tri.bz, tri.cz);
  }
  const originX = minX - SHORE_CELL;
  const originZ = minZ - SHORE_CELL;
  const cols = Math.ceil((maxX - minX) / SHORE_CELL) + 3;
  const rows = Math.ceil((maxZ - minZ) / SHORE_CELL) + 3;
  if (cols < 2 || rows < 2 || cols * rows > 900000) return { shores: [], nearTrack: () => true };
  const grid = new Uint8Array(cols * rows);
  for (const tri of triangles) {
    const minCol = Math.max(0, Math.floor((Math.min(tri.ax, tri.bx, tri.cx) - originX) / SHORE_CELL));
    const maxCol = Math.min(cols - 1, Math.ceil((Math.max(tri.ax, tri.bx, tri.cx) - originX) / SHORE_CELL));
    const minRow = Math.max(0, Math.floor((Math.min(tri.az, tri.bz, tri.cz) - originZ) / SHORE_CELL));
    const maxRow = Math.min(rows - 1, Math.ceil((Math.max(tri.az, tri.bz, tri.cz) - originZ) / SHORE_CELL));
    for (let row = minRow; row <= maxRow; row += 1) {
      for (let col = minCol; col <= maxCol; col += 1) {
        const x = originX + (col + 0.5) * SHORE_CELL;
        const z = originZ + (row + 0.5) * SHORE_CELL;
        if (pointInTriangle(x, z, tri.ax, tri.az, tri.bx, tri.bz, tri.cx, tri.cz)) {
          grid[row * cols + col] |= tri.kind;
        }
      }
    }
  }
  const visible = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    const value = grid[row * cols + col];
    return (value & 1) !== 0 && (value & 2) === 0 && (value & 4) === 0;
  };
  const asphaltAt = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    const value = grid[row * cols + col];
    return (value & 2) !== 0 && (value & 4) === 0;
  };
  const besideTrack = (col, row) => {
    for (let dr = -6; dr <= 6; dr += 1) {
      for (let dc = -6; dc <= 6; dc += 1) {
        if (dc * dc + dr * dr > 36) continue;
        if (asphaltAt(col + dc, row + dr)) return true;
      }
    }
    return false;
  };
  const emptyAt = (col, row) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return false;
    return grid[row * cols + col] === 0;
  };
  const next = new Map();
  const link = (x0, z0, x1, z1) => {
    const from = `${x0},${z0}`;
    const to = `${x1},${z1}`;
    if (!next.has(from)) next.set(from, []);
    const outs = next.get(from);
    if (!outs.includes(to)) outs.push(to);
  };
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (!visible(col, row)) continue;
      // An empty cell in a break in the asphalt is still the grass corner.
      // Follow it when the grass is beside the track, so the corner stays one edge.
      const shore = (ncol, nrow) => asphaltAt(ncol, nrow) || (emptyAt(ncol, nrow) && besideTrack(col, row));
      if (!visible(col, row + 1) && shore(col, row + 1)) link(col + 1, row + 1, col, row + 1);
      if (!visible(col, row - 1) && shore(col, row - 1)) link(col, row, col + 1, row);
      if (!visible(col + 1, row) && shore(col + 1, row)) link(col + 1, row, col + 1, row + 1);
      if (!visible(col - 1, row) && shore(col - 1, row)) link(col, row + 1, col, row);
    }
  }
  const usedEdges = new Set();
  const edgeKey = (from, to) => `${from}>${to}`;
  const runs = [];
  for (const [start, outs] of next) {
    for (const first of outs) {
      if (usedEdges.has(edgeKey(start, first))) continue;
      const keys = [start];
      let prev = start;
      let cursor = first;
      usedEdges.add(edgeKey(start, first));
      let guard = 0;
      let closed = false;
      while (cursor && guard < next.size + 2) {
        if (cursor === start) {
          closed = true;
          break;
        }
        keys.push(cursor);
        const options = (next.get(cursor) || []).filter((to) => !usedEdges.has(edgeKey(cursor, to)));
        if (!options.length) break;
        const [px, py] = prev.split(',').map(Number);
        const [cx, cy] = cursor.split(',').map(Number);
        const ix = cx - px;
        const iy = cy - py;
        options.sort((a, b) => {
          const turn = (key) => {
            const [nx, ny] = key.split(',').map(Number);
            return -((nx - cx) * ix + (ny - cy) * iy);
          };
          return turn(a) - turn(b);
        });
        const chosen = options[0];
        usedEdges.add(edgeKey(cursor, chosen));
        prev = cursor;
        cursor = chosen;
        guard += 1;
      }
      if (keys.length < 6) continue;
      runs.push({ keys, closed });
    }
  }
  const shores = [];
  const toPoint = (key) => {
    const [gx, gz] = key.split(',').map(Number);
    return { x: originX + gx * SHORE_CELL, y: -3, z: originZ + gz * SHORE_CELL, ox: 0, oz: 0 };
  };
  for (let index = 0; index < runs.length; index += 1) {
    const run = runs[index];
    const raw = run.keys.map(toPoint);
    if (raw.length < 6) continue;
    const closed = run.closed || (raw.length > 8 && Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].z - raw[raw.length - 1].z) < SHORE_CELL * 1.5);
    let points = resampleOpen(raw, 0.75);
    applyTangentNormals(points, closed);
    shores.push({ closed, points });
  }
  faceChainsOutward(shores, (x, z) => {
    const col = Math.floor((x - originX) / SHORE_CELL);
    const row = Math.floor((z - originZ) / SHORE_CELL);
    return asphaltAt(col, row);
  });
  for (const chain of shores) {
    for (const point of chain.points) {
      point.x += point.ox * 0.35;
      point.z += point.oz * 0.35;
    }
  }
  return {
    shores: shores.filter((chain) => spanLength(chain.points) >= 4),
    nearTrack(x, z) {
      const col = Math.floor((x - originX) / SHORE_CELL);
      const row = Math.floor((z - originZ) / SHORE_CELL);
      for (let dr = -5; dr <= 5; dr += 1) {
        for (let dc = -5; dc <= 5; dc += 1) {
          if (dc * dc + dr * dr > 25) continue;
          if (asphaltAt(col + dc, row + dr)) return true;
        }
      }
      return false;
    },
  };
}

function nearChainPoint(chains, x, z, limit) {
  const limit2 = limit * limit;
  for (const chain of chains) {
    for (const point of chain.points) {
      const dx = point.x - x;
      const dz = point.z - z;
      if (dx * dx + dz * dz <= limit2) return true;
    }
  }
  return false;
}

function insideAny(geometries, x, z) {
  return geometries.some((geometry) => geometry && pointInGeometry(
    geometry.attributes.position,
    geometry.index,
    x,
    z,
  ));
}

// Building outlines and lines that wander off across open grass are not
// track edges. A grass shore replaces the stretch it covers, so a corner
// and a patch end stay on one chain instead of stopping short.
function keepTrackShores(chains, field, blockers) {
  const shores = field.shores;
  const kept = [];
  for (const chain of chains) {
    let run = [];
    const flush = () => {
      if (spanLength(run) >= 4 && run.length >= 4) {
        kept.push({ closed: false, points: run.map((point) => ({ ...point })) });
      }
      run = [];
    };
    for (const point of chain.points) {
      const blocked = blockers.length && insideAny(blockers, point.x, point.z);
      const covered = nearChainPoint(shores, point.x, point.z, 1.15);
      const offTrack = !field.nearTrack(point.x, point.z);
      const apron = point.x < -118 && point.z > 16 && point.z < 30;
      if (blocked || covered || offTrack || apron) flush();
      else run.push(point);
    }
    flush();
  }
  for (const shore of shores) {
    let run = [];
    const flush = () => {
      if (run.length >= 4 && spanLength(run) >= 4 && !apronWestOfStrip(run)) {
        kept.push({ closed: false, points: run });
      }
      run = [];
    };
    for (const point of shore.points) {
      if (point.x < -118 && point.z > 16 && point.z < 30) flush();
      else run.push(point);
    }
    flush();
  }
  return kept.filter((chain) => !apronWestOfStrip(chain.points));
}

// The short edge just west of the pit strip's rounded end borders the apron
// beside the buildings, not the track. Scrubbing must not be able to leave
// the strip and run out along it.
function apronWestOfStrip(points) {
  return points.length > 0 && points.every((point) => point.x < -118 && point.z > 16 && point.z < 30);
}

function joinOpenEnds(chains, asphaltGeometries) {
  const merged = chains.map((chain) => ({ closed: chain.closed, points: chain.points.slice() }));
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < merged.length; i += 1) {
      const chain = merged[i];
      if (!chain || chain.closed || chain.points.length < 2) continue;
      for (const end of ['start', 'end']) {
        const point = end === 'start' ? chain.points[0] : chain.points[chain.points.length - 1];
        let best = null;
        for (let j = 0; j < merged.length; j += 1) {
          const other = merged[j];
          if (!other || i === j || other.closed || other.points.length < 2) continue;
          for (const side of ['start', 'end']) {
            const next = side === 'start' ? other.points[0] : other.points[other.points.length - 1];
            const dist = Math.hypot(point.x - next.x, point.z - next.z);
            if (dist < 0.5 || dist > 11) continue;
            const midX = (point.x + next.x) * 0.5;
            const midZ = (point.z + next.z) * 0.5;
            if (insideAny(asphaltGeometries, midX, midZ)) continue;
            if (!best || dist < best.dist) best = { j, side, dist };
          }
        }
        if (!best) continue;
        let head = chain.points;
        let tail = merged[best.j].points;
        if (end === 'start') head = head.slice().reverse();
        if (best.side === 'end') tail = tail.slice().reverse();
        merged[i] = { closed: false, points: head.concat(tail) };
        merged[best.j] = null;
        changed = true;
        break;
      }
      if (changed) break;
    }
  }
  return merged.filter(Boolean);
}

// A pit-mouth contour can leave the grass, cross the asphalt corner, and
// end on the gray pavement. That pavement point is a selectable hook, so a
// curb placed there sits on the apron. Drop pavement points from either
// end and keep the grass shore of the curve.
function trimAsphaltEnds(points, geometries) {
  const inside = (point) => geometries.some((geometry) => geometry && pointInGeometry(
    geometry.attributes.position,
    geometry.index,
    point.x,
    point.z,
  ));
  let start = 0;
  let end = points.length;
  while (start < end && inside(points[start])) start += 1;
  while (end > start && inside(points[end - 1])) end -= 1;
  return points.slice(start, end);
}

// The grass borders above sit on the outside of the asphalt. A grass island
// inside a loop is the hole in that asphalt, so its shore comes from the
// asphalt contour where the contour faces the hole. The contour is already
// stepped onto the grass.
function infieldEdges(geometries, existing) {
  const covered = [];
  for (const chain of existing) {
    for (const point of chain.points) covered.push(point);
  }
  const field = enclosureGrid(geometries);
  if (!field) return [];
  const added = [];
  const sameEdge = (point) => {
    let best = null;
    let bestDist = 2;
    for (let i = 0; i < covered.length; i += 1) {
      const dist = Math.hypot(covered[i].x - point.x, covered[i].z - point.z);
      if (dist < bestDist) {
        bestDist = dist;
        best = covered[i];
      }
    }
    if (!best) return false;
    const dot = Math.abs((point.ox || 0) * (best.ox || 0) + (point.oz || 0) * (best.oz || 0));
    return dot > 0.75;
  };
  for (const geometry of geometries) {
    if (!geometry) continue;
    for (const chain of boundaryChains(geometry)) {
      const keep = chain.points.map((point) => field.nearHole(point.x, point.z));
      let run = [];
      const flush = () => {
        if (run.length < 8) {
          run = [];
          return;
        }
        const fresh = run.filter((point) => !sameEdge(point));
        const whole = run.length === chain.points.length && chain.closed && fresh.length === run.length;
        if (spanLength(fresh) >= 8) {
          const points = trimAsphaltEnds(run.map((point) => ({ ...point })), geometries);
          if (points.length < 8) {
            run = [];
            return;
          }
          added.push({ closed: whole && points.length === run.length, points });
          for (const point of points) covered.push(point);
        }
        run = [];
      };
      for (let i = 0; i < chain.points.length; i += 1) {
        if (keep[i]) run.push(chain.points[i]);
        else flush();
      }
      flush();
    }
  }
  return added;
}

function enclosureGrid(geometries) {
  const triangles = [];
  for (const geometry of geometries) {
    if (!geometry) continue;
    const position = geometry.attributes.position;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    const at = (i) => (index ? index.getX(i) : i);
    for (let t = 0; t < count; t += 3) {
      const a = at(t);
      const b = at(t + 1);
      const c = at(t + 2);
      triangles.push([
        position.getX(a), position.getZ(a),
        position.getX(b), position.getZ(b),
        position.getX(c), position.getZ(c),
      ]);
    }
  }
  if (!triangles.length) return null;
  let minX = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxZ = -Infinity;
  for (const tri of triangles) {
    for (let i = 0; i < 6; i += 2) {
      minX = Math.min(minX, tri[i]);
      maxX = Math.max(maxX, tri[i]);
      minZ = Math.min(minZ, tri[i + 1]);
      maxZ = Math.max(maxZ, tri[i + 1]);
    }
  }
  const cell = 1.5;
  minX -= 4;
  minZ -= 4;
  maxX += 4;
  maxZ += 4;
  const cols = Math.max(1, Math.ceil((maxX - minX) / cell));
  const rows = Math.max(1, Math.ceil((maxZ - minZ) / cell));
  if (cols * rows > 400000) return null;
  const grid = new Uint8Array(cols * rows);
  const mark = (x, z) => {
    const col = Math.floor((x - minX) / cell);
    const row = Math.floor((z - minZ) / cell);
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    grid[row * cols + col] = 1;
  };
  const draw = (ax, az, bx, bz) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 0.4));
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      mark(ax + (bx - ax) * t, az + (bz - az) * t);
    }
  };
  for (const tri of triangles) {
    draw(tri[0], tri[1], tri[2], tri[3]);
    draw(tri[2], tri[3], tri[4], tri[5]);
    draw(tri[4], tri[5], tri[0], tri[1]);
  }
  const barrier = new Uint8Array(grid);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (!grid[row * cols + col]) continue;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
          barrier[nr * cols + nc] = 1;
        }
      }
    }
  }
  const outside = new Uint8Array(cols * rows);
  const queue = [0];
  outside[0] = 1;
  for (let qi = 0; qi < queue.length; qi += 1) {
    const row = Math.floor(queue[qi] / cols);
    const col = queue[qi] % cols;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
      const next = nr * cols + nc;
      if (outside[next] || barrier[next]) continue;
      outside[next] = 1;
      queue.push(next);
    }
  }
  return {
    nearHole(x, z) {
      const col = Math.floor((x - minX) / cell);
      const row = Math.floor((z - minZ) / cell);
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const nr = row + dr;
          const nc = col + dc;
          if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue;
          const index = nr * cols + nc;
          if (!barrier[index] && !outside[index]) return true;
        }
      }
      return false;
    },
  };
}

function nearAsphalt(geometry, x, z, limit) {
  if (!geometry) return false;
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  for (let t = 0; t < count; t += 3) {
    const a = at(t);
    const b = at(t + 1);
    const c = at(t + 2);
    if (distToTriangle(x, z, position.getX(a), position.getZ(a), position.getX(b), position.getZ(b), position.getX(c), position.getZ(c)) <= limit) {
      return true;
    }
  }
  return false;
}

function distToTriangle(px, pz, ax, az, bx, bz, cx, cz) {
  const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
  const ab = (px - ax) * (bz - az) - (bx - ax) * (pz - az);
  const bc = (px - bx) * (cz - bz) - (cx - bx) * (pz - bz);
  const ca = (px - cx) * (az - cz) - (ax - cx) * (pz - cz);
  if ((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) {
    if (area !== 0) return 0;
  }
  return Math.min(
    distToSegment(px, pz, ax, az, bx, bz),
    distToSegment(px, pz, bx, bz, cx, cz),
    distToSegment(px, pz, cx, cz, ax, az),
  );
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function splitNearAsphalt(chain, geometry, limit) {
  const runs = [];
  let run = [];
  const push = () => {
    if (run.length > 1) runs.push(run);
    run = [];
  };
  for (let i = 1; i < chain.points.length; i += 1) {
    const a = chain.points[i - 1];
    const b = chain.points[i];
    const close = nearAsphalt(geometry, (a.x + b.x) * 0.5, (a.z + b.z) * 0.5, limit);
    if (close) {
      if (!run.length) run.push({ ...a });
      run.push({ ...b });
    } else push();
  }
  push();
  return runs;
}

export function boundaryChains(geometry) {
  if (geometry.attributes.position.count > 80) return contourChains(geometry);
  return edgeChains(geometry);
}

const CELL = 0.4;

function contourChains(geometry) {
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  const at = (i) => (index ? index.getX(i) : i);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < position.count; i += 1) {
    minX = Math.min(minX, position.getX(i));
    maxX = Math.max(maxX, position.getX(i));
    minZ = Math.min(minZ, position.getZ(i));
    maxZ = Math.max(maxZ, position.getZ(i));
  }
  const originX = minX - CELL;
  const originZ = minZ - CELL;
  const cols = Math.ceil((maxX - minX) / CELL) + 3;
  const rows = Math.ceil((maxZ - minZ) / CELL) + 3;
  const grid = new Uint8Array(cols * rows);
  const fill = (x, z) => {
    const c = Math.floor((x - originX) / CELL);
    const r = Math.floor((z - originZ) / CELL);
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    grid[r * cols + c] = 1;
  };
  for (let t = 0; t < count; t += 3) {
    const a = at(t);
    const b = at(t + 1);
    const c = at(t + 2);
    const ax = position.getX(a);
    const az = position.getZ(a);
    const bx = position.getX(b);
    const bz = position.getZ(b);
    const cx = position.getX(c);
    const cz = position.getZ(c);
    const minCX = Math.floor((Math.min(ax, bx, cx) - originX) / CELL);
    const maxCX = Math.ceil((Math.max(ax, bx, cx) - originX) / CELL);
    const minRZ = Math.floor((Math.min(az, bz, cz) - originZ) / CELL);
    const maxRZ = Math.ceil((Math.max(az, bz, cz) - originZ) / CELL);
    for (let r = minRZ; r <= maxRZ; r += 1) {
      for (let col = minCX; col <= maxCX; col += 1) {
        const x = originX + (col + 0.5) * CELL;
        const z = originZ + (r + 0.5) * CELL;
        if (pointInTriangle(x, z, ax, az, bx, bz, cx, cz)) fill(x, z);
      }
    }
  }
  const next = new Map();
  const occupied = (col, row) => col >= 0 && row >= 0 && col < cols && row < rows && grid[row * cols + col] === 1;
  const link = (x0, z0, x1, z1) => next.set(`${x0},${z0}`, `${x1},${z1}`);
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      if (!occupied(col, row)) continue;
      if (!occupied(col, row + 1)) link(col + 1, row + 1, col, row + 1);
      if (!occupied(col, row - 1)) link(col, row, col + 1, row);
      if (!occupied(col + 1, row)) link(col + 1, row, col + 1, row + 1);
      if (!occupied(col - 1, row)) link(col, row + 1, col, row);
    }
  }
  const used = new Set();
  const chains = [];
  for (const start of next.keys()) {
    if (used.has(start)) continue;
    const raw = [];
    let cursor = start;
    let guard = 0;
    while (cursor && !used.has(cursor) && guard < next.size + 2) {
      used.add(cursor);
      const [gx, gz] = cursor.split(',').map(Number);
      raw.push({ x: originX + gx * CELL, y: -3, z: originZ + gz * CELL, ox: 0, oz: 0 });
      cursor = next.get(cursor);
      guard += 1;
    }
    if (raw.length < 8) continue;
    let points = chaikin(chaikin(raw, true), true);
    points = resampleOpen(points, 0.5);
    applyTangentNormals(points, true);
    chains.push({ closed: true, points });
  }
  chains.sort((a, b) => b.points.length - a.points.length);
  faceChainsOutward(chains, (x, z) => pointInGeometry(position, index, x, z));
  // The grid contour sits inside the filled cells. Step it out so the
  // curb's inner edge is off the asphalt, including on a bend.
  for (const chain of chains) {
    for (const point of chain.points) {
      point.x += point.ox * (CELL + 0.25);
      point.z += point.oz * (CELL + 0.25);
    }
  }
  return chains;
}

function chaikin(points, closed) {
  const out = [];
  const count = points.length;
  const last = closed ? count : count - 1;
  for (let i = 0; i < last; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % count];
    out.push({
      x: a.x * 0.75 + b.x * 0.25, y: a.y, z: a.z * 0.75 + b.z * 0.25, ox: 0, oz: 0,
    });
    out.push({
      x: a.x * 0.25 + b.x * 0.75, y: b.y, z: a.z * 0.25 + b.z * 0.75, ox: 0, oz: 0,
    });
  }
  return out;
}

function applyTangentNormals(points, closed) {
  const count = points.length;
  for (let i = 0; i < count; i += 1) {
    const prev = points[(i - 1 + count) % count];
    const next = points[(i + 1) % count];
    if (!closed && (i === 0 || i === count - 1)) continue;
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    points[i].ox = dz / len;
    points[i].oz = -dx / len;
  }
  if (!closed && count > 1) {
    points[0].ox = points[1].ox;
    points[0].oz = points[1].oz;
    points[count - 1].ox = points[count - 2].ox;
    points[count - 1].oz = points[count - 2].oz;
  }
}

export function edgeChains(geometry) {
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

function alignNormals(points) {
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const point = points[i];
    if (prev.ox * point.ox + prev.oz * point.oz < 0) {
      point.ox = -point.ox;
      point.oz = -point.oz;
    }
  }
}

function resampleOpen(points, step) {
  if (points.length < 2) return points.map((point) => ({ ...point }));
  const out = [{ ...points[0] }];
  let carry = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    if (len < 1e-6) continue;
    let walked = 0;
    while (carry + (len - walked) >= step - 1e-6) {
      const need = step - carry;
      walked += need;
      const t = walked / len;
      const ox = a.ox + (b.ox - a.ox) * t;
      const oz = a.oz + (b.oz - a.oz) * t;
      const nlen = Math.hypot(ox, oz) || 1;
      out.push({
        x: a.x + (b.x - a.x) * t,
        y: a.y,
        z: a.z + (b.z - a.z) * t,
        ox: ox / nlen,
        oz: oz / nlen,
      });
      carry = 0;
    }
    carry += len - walked;
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

function crossSection(point, inner, outer) {
  return {
    y: point.y,
    ix: point.x + point.ox * inner,
    iz: point.z + point.oz * inner,
    ox: point.x + point.ox * outer,
    oz: point.z + point.oz * outer,
  };
}

function lerpSection(a, b, t) {
  return {
    y: a.y,
    ix: a.ix + (b.ix - a.ix) * t,
    iz: a.iz + (b.iz - a.iz) * t,
    ox: a.ox + (b.ox - a.ox) * t,
    oz: a.oz + (b.oz - a.oz) * t,
  };
}

// One continuous ribbon. Consecutive blocks share an edge, so a curve
// stays flush instead of leaving gaps or spiked corners.
function appendRibbon(target, samples, inner, outer, span) {
  if (samples.length < 2) return 0;
  const sections = samples.map((point) => crossSection(point, inner, outer));
  let colour = 0;
  let walked = 0;
  let cursor = 0;
  for (let i = 1; i < sections.length; i += 1) {
    const start = sections[i - 1];
    const end = sections[i];
    const seg = Math.hypot(samples[i].x - samples[i - 1].x, samples[i].z - samples[i - 1].z);
    if (seg < 1e-6) continue;
    let remain = seg;
    let from = start;
    while (remain > 1e-4) {
      const room = span ? span - walked : remain;
      const step = Math.min(room, remain);
      const cut = step >= remain - 1e-6 ? end : lerpSection(start, end, (seg - remain + step) / seg);
      const bucket = span && colour % 2 === 1 ? target.b : target.a;
      pushQuad(
        bucket,
        { x: from.ix, z: from.iz },
        { x: from.ox, z: from.oz },
        { x: cut.ox, z: cut.oz },
        { x: cut.ix, z: cut.iz },
        from.y,
      );
      walked += step;
      remain -= step;
      cursor += step;
      from = cut;
      if (span && walked >= span - 1e-4) {
        walked = 0;
        colour += 1;
      }
    }
  }
  return cursor;
}

// Solid alternating blocks along the outside of the edge. Samples follow
// the curve, and each block meets the next on a shared edge.
export function buildCurbBlocks(points, options) {
  const thickness = Math.max(0.05, options.thickness);
  const span = Math.max(0.05, options.span);
  const samples = resampleOpen(points.map((point) => ({ ...point })), Math.min(0.45, span));
  alignNormals(samples);
  const blocks = { a: [], b: [] };
  const length = appendRibbon(blocks, samples, 0, thickness, span);
  const chicane = options.chicane ? chicanePatch(points) : [];
  return { blocks, chicane, length };
}

// The chicane is the area whose rim is the curb edge from start to end
// and the straight line that joins those two points.
function chicanePatch(points) {
  if (points.length < 3) return [];
  const shape = new THREE.Shape();
  shape.moveTo(points[0].x, points[0].z);
  for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i].x, points[i].z);
  shape.closePath();
  const geometry = new THREE.ShapeGeometry(shape);
  const position = geometry.attributes.position;
  const index = geometry.index;
  const y = (points[0].y || 0) + 0.025;
  const out = [];
  const push = (i) => out.push(position.getX(i), y, position.getY(i));
  if (index) {
    for (let i = 0; i < index.count; i += 1) push(index.getX(i));
  } else {
    for (let i = 0; i < position.count; i += 1) push(i);
  }
  geometry.dispose();
  return out;
}
