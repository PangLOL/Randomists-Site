// Simple vehicle bounce. Collision direction comes from relative velocity
// when the pair is moving, otherwise from the overlap. The faster vehicle
// keeps more of its motion; the slower one is pushed off. Every overlapping
// vehicle contributes.

export const KART_BUMP_RADIUS = 0.85;
export const CAR_BUMP_RADIUS = 1.6;

export function vehicleBumpRadius(ride) {
  if (ride === 'kart') return KART_BUMP_RADIUS;
  if (ride === 'car') return CAR_BUMP_RADIUS;
  return 0;
}

function hypot2(x, z) {
  return Math.hypot(x, z);
}

export function bounceVehicles(local, others) {
  const radius = Number(local?.radius) || 0;
  const start = {
    x: Number(local?.x) || 0,
    z: Number(local?.z) || 0,
    vx: Number(local?.vx) || 0,
    vz: Number(local?.vz) || 0,
    hit: false,
  };
  if (!(radius > 0) || !Array.isArray(others) || others.length === 0) return start;

  const hits = [];
  for (const other of others) {
    const otherRadius = Number(other?.radius) || 0;
    if (!(otherRadius > 0)) continue;
    const dx = start.x - (Number(other.x) || 0);
    const dz = start.z - (Number(other.z) || 0);
    const dist = hypot2(dx, dz);
    const minDist = radius + otherRadius;
    if (dist >= minDist) continue;
    hits.push({
      other,
      dx,
      dz,
      dist,
      overlap: minDist - dist,
    });
  }
  if (!hits.length) return start;

  let { x, z, vx, vz } = start;
  const localSpeed = hypot2(vx, vz);

  for (const hit of hits) {
    const other = hit.other;
    const ovx = Number(other.vx) || 0;
    const ovz = Number(other.vz) || 0;
    const otherSpeed = hypot2(ovx, ovz);
    const rvx = vx - ovx;
    const rvz = vz - ovz;
    const rel = hypot2(rvx, rvz);

    let dirX;
    let dirZ;
    if (rel > 0.2) {
      dirX = rvx / rel;
      dirZ = rvz / rel;
    } else if (hit.dist > 1e-4) {
      dirX = hit.dx / hit.dist;
      dirZ = hit.dz / hit.dist;
    } else {
      dirX = 1;
      dirZ = 0;
    }

    const total = localSpeed + otherSpeed;
    const localShare = total > 0.05 ? otherSpeed / total : 0.5;
    const mag = Math.max(rel, 1.2) * localShare;
    vx += -dirX * mag;
    vz += -dirZ * mag;

    const sep = (hit.overlap + 0.02) * (total > 0.05 ? Math.max(localShare, 0.15) : 0.5);
    if (hit.dist > 1e-4) {
      x += (hit.dx / hit.dist) * sep;
      z += (hit.dz / hit.dist) * sep;
    } else {
      x += -dirX * sep;
      z += -dirZ * sep;
    }
  }

  return { x, z, vx, vz, hit: true };
}
