import { START_LINE } from './startLine.js';
import { SHAJING_LAP_M } from './shajingTrack.js';

// Racing direction on the main straight is toward decreasing world X.
// CAD local travel is +X, and the CAD placement flips X into the world.
export const RACING_CROSSES_TOWARD_NEG_X = true;

// A counted lap must cover most of the 1012 m circuit. Reverse hops back
// over the line, pit-lane cuts, and walking the paint never reach this.
export const MIN_LAP_TRAVEL_M = Math.round(SHAJING_LAP_M * 0.7);

export function startLineCrossing(prev, next) {
  if (!prev || !next) return null;
  const a = prev.x - START_LINE.x;
  const b = next.x - START_LINE.x;
  if (a === b) return null;
  if (a * b > 0) return null;
  const t = a / (a - b);
  if (t < 0 || t > 1) return null;
  const z = prev.z + (next.z - prev.z) * t;
  if (z < START_LINE.z0 || z > START_LINE.z1) return null;
  const towardNegX = next.x < prev.x || (next.x === prev.x && b < a);
  return {
    z,
    t,
    forward: RACING_CROSSES_TOWARD_NEG_X ? towardNegX : !towardNegX,
  };
}

export function createLapTimer({ minTravelM = MIN_LAP_TRAVEL_M } = {}) {
  let prev = null;
  let running = false;
  let startedAt = 0;
  let travelM = 0;
  let lapCount = 0;
  let lastLapMs = null;

  function reset() {
    prev = null;
    running = false;
    startedAt = 0;
    travelM = 0;
    lapCount = 0;
    lastLapMs = null;
  }

  function snapshot(now) {
    return {
      running,
      lapCount,
      travelM,
      lastLapMs,
      currentMs: running ? Math.max(0, now - startedAt) : 0,
    };
  }

  function update({ x, z, karting, now }) {
    const point = { x, z };
    if (!karting) {
      const cancelled = running;
      prev = point;
      running = false;
      travelM = 0;
      return { ...snapshot(now), event: cancelled ? 'cancel' : 'ignored' };
    }

    if (prev) {
      travelM += Math.hypot(point.x - prev.x, point.z - prev.z);
    }
    const crossing = prev ? startLineCrossing(prev, point) : null;
    prev = point;

    if (!crossing) return { ...snapshot(now), event: null };
    if (!crossing.forward) return { ...snapshot(now), event: 'reverse' };

    if (!running) {
      running = true;
      startedAt = now;
      travelM = 0;
      return { ...snapshot(now), event: 'start' };
    }

    if (travelM < minTravelM) {
      return { ...snapshot(now), event: 'short' };
    }

    const lapMs = Math.max(0, now - startedAt);
    lastLapMs = lapMs;
    lapCount += 1;
    startedAt = now;
    travelM = 0;
    running = true;
    return { ...snapshot(now), event: 'lap', lapMs };
  }

  return { reset, update, snapshot };
}
