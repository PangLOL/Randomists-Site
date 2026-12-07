// Remote poses render a short moment in the past so 15 Hz updates look smooth.
// If a sample has not arrived, the last pose is held. That reads as a pause,
// not as two bodies stacked on the same spot.

export const POSE_HZ = 15;
export const POSE_INTERVAL_MS = 1000 / POSE_HZ;
export const INTERP_DELAY_MS = 100;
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

export function samplePoses(samples, now, delay = INTERP_DELAY_MS) {
  if (!samples || samples.length === 0) return null;
  const time = now - delay;
  const first = samples[0];
  if (samples.length === 1 || time <= first.t) return first;
  const last = samples[samples.length - 1];
  if (time >= last.t) return last;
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
    speed: after.speed,
    sitting: after.sitting,
    hash: after.hash,
    t: time,
  };
}
