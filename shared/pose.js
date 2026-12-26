// Remote poses render a short moment in the past so network updates look
// continuous. If the next sample is late, motion is carried forward from the
// last velocity for a short window instead of stepping or freezing.

export const POSE_HZ = 15;
export const POSE_INTERVAL_MS = 1000 / POSE_HZ;
export const INTERP_DELAY_MS = 140;
export const EXTRAPOLATE_MS = 120;
export const POSE_MIN_GAP_MS = 40;

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function lerpAngle(a, b, t) {
  let delta = b - a;
  const turn = Math.PI * 2;
  while (delta > Math.PI) delta -= turn;
  while (delta < -Math.PI) delta += turn;
  return a + delta * t;
}

function poseFields(sample, extras = {}) {
  return {
    x: sample.x,
    y: sample.y,
    z: sample.z,
    yaw: sample.yaw,
    speed: sample.speed,
    sitting: sample.sitting,
    vx: sample.vx || 0,
    vz: sample.vz || 0,
    ride: sample.ride || '',
    rideId: sample.rideId || '',
    hash: sample.hash,
    t: sample.t,
    ...extras,
  };
}

export function samplePoses(samples, now, delay = INTERP_DELAY_MS) {
  if (!samples || samples.length === 0) return null;
  const time = now - delay;
  const first = samples[0];
  if (time <= first.t) return poseFields(first);
  const last = samples[samples.length - 1];
  if (samples.length === 1 || time >= last.t) {
    const extra = Math.min(EXTRAPOLATE_MS, Math.max(0, time - last.t));
    const dt = extra / 1000;
    return poseFields(last, {
      x: last.x + (last.vx || 0) * dt,
      y: last.y,
      z: last.z + (last.vz || 0) * dt,
      t: time,
    });
  }
  let index = 1;
  while (index < samples.length && samples[index].t < time) index += 1;
  const after = samples[index];
  const before = samples[index - 1];
  const span = after.t - before.t || 1;
  const mix = (time - before.t) / span;
  return {
    x: lerp(before.x, after.x, mix),
    y: lerp(before.y, after.y, mix),
    z: lerp(before.z, after.z, mix),
    yaw: lerpAngle(before.yaw, after.yaw, mix),
    speed: lerp(before.speed || 0, after.speed || 0, mix),
    sitting: after.sitting,
    vx: lerp(before.vx || 0, after.vx || 0, mix),
    vz: lerp(before.vz || 0, after.vz || 0, mix),
    ride: after.ride || '',
    rideId: after.rideId || '',
    hash: after.hash,
    t: time,
  };
}
