// Speed-scaled curb and grass drag for the kart.
//
// Each contacting wheel contributes an impulse along the ground plane.
// The impulse is the drag coefficient times the wheel's tangential
// velocity times dt, so it vanishes as the car stops and never takes a
// fixed bite out of the speed. Coefficients themselves rise with speed:
// a smoothstep from a walking pace up to a fast lap.

export const SURFACE_DRAG = {
  // Turns a contact force into yaw. Front-axle grass only.
  massOverInertia: 0.22,
  curb: {
    speedStart: 5,
    speedFull: 26,
    // A curb still scrubs a little speed. Grass is the surface that
    // actually slows the car, so these stay well below the grass drag.
    dragLow: 0.012,
    dragHigh: 0.09,
    lateralLow: 0.02,
    lateralHigh: 0.3,
    bumpLow: 0.16,
    bumpHigh: 0.04,
  },
  grass: {
    speedStart: 4,
    speedFull: 18,
    dragLow: 0.22,
    dragHigh: 0.9,
    yawLow: 0.16,
    yawHigh: 2.05,
  },
};

export function smoothstep(t) {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

// Coefficient at this speed. Flat below speedStart, full at speedFull.
export function ramped(speed, start, full, low, high) {
  const span = Math.max(1e-4, full - start);
  const t = smoothstep((Math.abs(speed) - start) / span);
  return low + (high - low) * t;
}

function curbRates(speed) {
  const c = SURFACE_DRAG.curb;
  return {
    drag: ramped(speed, c.speedStart, c.speedFull, c.dragLow, c.dragHigh),
    lateral: ramped(speed, c.speedStart, c.speedFull, c.lateralLow, c.lateralHigh),
    bump: ramped(speed, c.speedStart, c.speedFull, c.bumpLow, c.bumpHigh),
  };
}

function grassRates(speed) {
  const g = SURFACE_DRAG.grass;
  return {
    drag: ramped(speed, g.speedStart, g.speedFull, g.dragLow, g.dragHigh),
    yaw: ramped(speed, g.speedStart, g.speedFull, g.yawLow, g.yawHigh),
  };
}

// contacts: one per wheel that hit curb or grass.
//   surface 'curb' | 'grass'
//   axle 'front' | 'rear'
//   side +1 right, -1 left
//   nx, ny, nz  world hit normal
//   vx, vz      wheel velocity relative to the surface (world, m/s)
//   px, pz      contact point
// forward, right, origin: car heading and centre, world XZ.
// phase: along-track radians for the low-speed curb shake.
// Returns the change in centre velocity and yaw rate for this step.
export function surfaceContactImpulse({
  contacts,
  forward,
  right,
  origin,
  dt,
  phase = 0,
}) {
  let dvx = 0;
  let dvz = 0;
  let dyaw = 0;
  if (!(dt > 0) || !contacts?.length) return { dvx, dvz, dyaw };

  for (const hit of contacts) {
    let nx = hit.nx || 0;
    let ny = hit.ny || 0;
    let nz = hit.nz || 0;
    const nlen = Math.hypot(nx, ny, nz) || 1;
    nx /= nlen;
    ny /= nlen;
    nz /= nlen;
    if (ny < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    const vx = hit.vx || 0;
    const vz = hit.vz || 0;
    const vn = vx * nx + vz * nz;
    const tx = vx - nx * vn;
    const tz = vz - nz * vn;
    const slip = Math.hypot(tx, tz);
    if (slip < 1e-4) continue;

    if (hit.surface === 'curb') {
      const rates = curbRates(slip);
      // Oppose the tangential slip. Δv = -μ(v) v dt.
      dvx += -rates.drag * tx * dt;
      dvz += -rates.drag * tz * dt;
      // Small shove across the car, from n × forward, signed by which
      // side found the curb. Scales with slip, plus a shake at low speed.
      const across = (hit.side || 1) * (rates.lateral + rates.bump * Math.sin(phase));
      dvx += across * slip * dt * right.x;
      dvz += across * slip * dt * right.z;
    } else if (hit.surface === 'grass') {
      const rates = grassRates(slip);
      const ax = -rates.drag * tx;
      const az = -rates.drag * tz;
      dvx += ax * dt;
      dvz += az * dt;
      if (hit.axle === 'front') {
        const rx = (hit.px ?? origin.x) - origin.x;
        const rz = (hit.pz ?? origin.z) - origin.z;
        // Drive yaw increases for a left turn. A drag force on the right
        // wheels has to decrease yaw, otherwise one-sided grass turns the
        // kart back onto the track. The raw r × F sign is the opposite of
        // that drive-yaw direction, so the yaw impulse is negated.
        dyaw -= (rx * az - rz * ax) * SURFACE_DRAG.massOverInertia * dt * rates.yaw;
      }
    }
  }

  return { dvx, dvz, dyaw };
}
